# k6 load tests

`health.js` measures one API's health endpoint. `round.js` runs a complete game
through Accounts, Lobby, Orchestrator, Chat, and Questions (through
Orchestrator). It uses a constant arrival rate: `ROUNDS_PER_SECOND` is complete
games per second, not player or HTTP requests per second. k6 reports actual
`http_reqs` per second and `dropped_iterations`.

The round test can use `ANSWER_MODE=direct` to submit synthetic image keys and
avoid image storage, or `ANSWER_MODE=files` to upload, download, and delete
[`Colette/image.png`](../Colette/image.png) through Files and Cloud Storage.
Cloud Build uses `files` mode by default.
Each game is driven sequentially by one k6 VU, while separate games run
concurrently. This provides a complete-game throughput test, not a simulation
of independently timing every player action or browser/WebSocket behavior.
Player sign-ins happen once during k6 setup, so Accounts is not under sustained
authentication load during the game iterations.

## Run manually in the GKE cluster

The Cloud Build config starts a temporary k6 Kubernetes Job in the cluster.
That lets k6 use the service DNS names for the independently deployed APIs;
the services do not need public ingress. The Cloud Build service account needs
access to Secret Manager and Kubernetes permission to create/read/delete Jobs,
ConfigMaps, and Secrets in the `load-tests` namespace. The namespace must
exist:

```bash
kubectl create namespace load-tests
```

Create at least 32 dedicated AccountsApi users for the default profile
(`MAX_VUS=8`, `PLAYERS=4`). The helper creates users through `POST /sign_up`
and prints a JSON credentials array; signup tokens are not printed:

The `*.svc.cluster.local` address only resolves inside Kubernetes. From your
machine, open a port-forward in one terminal:

```bash
kubectl -n accounts port-forward service/accounts-api-service 18000:8000
```

In another terminal, run the helper through that local port:

```bash
python3 load-tests/create_test_users.py \
  --accounts-url "http://127.0.0.1:18000" \
  --count 32
```

Leave the port-forward running until account creation finishes. Keep the output
private, then store the entire JSON array as the value for the Secret Manager
secret `loadtest-user-credentials` in the same project used by Cloud Build:

```bash
gcloud secrets create loadtest-user-credentials \
  --project="$PROJECT_ID" \
  --replication-policy=automatic

gcloud secrets versions add loadtest-user-credentials \
  --project="$PROJECT_ID" \
  --data-file=/secure/path/loadtest-users.json
```

If that secret already exists, skip `secrets create` and add a version. Grant
the Cloud Build service account `roles/secretmanager.secretAccessor` on this
secret. These test accounts remain in AccountsApi because it has no user-delete
endpoint; reuse the same credentials for later runs.

From the repository root, invoke the separate load-test build manually. The
defaults below use the internal service names in the checked-in Kubernetes
manifests and run one files-mode game per second for one minute:

```bash
gcloud builds submit . \
  --project="$PROJECT_ID" \
  --region=us-central1 \
  --config=load-tests/cloudbuild.yaml \
  --substitutions="_CLUSTER_NAME=imposter-cluster,_CLUSTER_LOCATION=us-central1,_ROUNDS_PER_SECOND=1,_DURATION=1m,_PLAYERS=4,_ANSWER_MODE=files,_PRE_ALLOCATED_VUS=2,_MAX_VUS=8,_ROUND_P95_MS=15000"
```

The Cloud Build service account also needs permission to use the target GKE
cluster. Override the API URL substitutions if service DNS names differ. Do not
overlap runs using the same accounts. Start conservatively and only raise the
arrival rate after inspecting the previous result.

The k6 Job runs inside the cluster, so its CPU and memory use contributes to
cluster load and can compete with the application. The Job requests 500m CPU
and 512 MiB and can use up to 2 CPU and 2 GiB. If your cluster has a separate
node pool for tooling, schedule the Job there before using results as an
application capacity limit. If not, report the test as measuring the
application and in-cluster generator together.

Cloud Build logs contain k6's summaries: `http_reqs`, failed requests, p95/p99
latency, `rounds_completed`, `round_success`, `round_duration_ms`, and
`dropped_iterations`. The summary also breaks out `http_reqs`, errors, and
latency for each API that k6 calls directly, using the `service` tag. These
per-service request rates help explain how complete-game throughput translates
to HTTP load. Calls made internally by one API to another are not counted as
separate k6 requests; use service logs and GKE/Cloud Monitoring metrics to
identify those downstream bottlenecks.

The application requests carry an `X-Trace-ID` per game. Use that ID to
correlate Orchestrator and downstream service log entries in Cloud Logging.
Compare the k6 output with pod CPU/memory, restarts, Redis, PostgreSQL,
Firestore, Cloud Storage, and node metrics. A high requested rate with dropped
iterations means the generator did not achieve that game rate. The initial
thresholds are guardrails, not a service-level objective.

## Local runs

Start the app with `docker compose up --build`, then run:

```bash
k6 run -e SERVICE=orchestrator -e RATE=10 -e DURATION=30s load-tests/health.js
```

Generate or export `TEST_USERS_JSON` with at least `MAX_VUS * PLAYERS` users,
then run the round test against Compose:

```bash
export TEST_USERS_JSON="$(python3 load-tests/create_test_users.py \
  --accounts-url http://127.0.0.1:8000 --count 32)"
k6 run \
  -e TEST_USERS_JSON \
  -e ROUNDS_PER_SECOND=1 -e DURATION=1m -e PLAYERS=4 \
  -e PRE_ALLOCATED_VUS=2 -e MAX_VUS=8 -e ANSWER_MODE=direct \
  load-tests/round.js
```

Use `ANSWER_MODE=files` only when Files has valid Cloud Storage credentials; the
local Compose configuration does not emulate Cloud Storage.
