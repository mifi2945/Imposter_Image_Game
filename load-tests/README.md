# k6 load tests

Run these from the repository root. The tests send real HTTP requests; they do not
mock any service. Start with a low rate, then increase it until latency, errors,
or `dropped_iterations` rise. Use a test environment for `round.js`: it creates
Accounts users and, in `files` mode, writes images to the configured bucket.
The script removes its lobby members and successfully uploaded images after
each round, but Accounts has no user-deletion endpoint, so test users remain.

## What is measured

- `health.js` sends one request per iteration to one service's health endpoint.
  This measures an HTTP baseline, not game throughput.
- `round.js` creates one lobby per iteration, joins 2–20 players, starts a game,
  fetches each private question, submits answers, casts votes, and checks the
  finished result. It exercises Accounts, Lobby, Questions (through Orchestrator),
  Orchestrator, Redis, PostgreSQL, and Firestore. It uses one fresh set of player
  accounts per k6 virtual user and reuses those accounts across rounds. The
  first round on each VU includes account creation time.
- `ANSWER_MODE=direct` (default) submits synthetic image keys to Orchestrator.
  It isolates the game flow from image storage. `ANSWER_MODE=files` uploads and
  downloads a tiny PNG through Files, then deletes it after the round. This
  exercises Cloud Storage too, but the tiny image does not represent realistic
  image bandwidth. Replace the PNG in `round.js` if image size is the variable
  you want to measure.

Both scripts use a fixed arrival rate. `RATE` is health requests per second;
`ROUNDS_PER_SECOND` is *complete games started per second*, each of which makes
many HTTP requests. k6 reports actual `http_reqs` per second and
`dropped_iterations` when it cannot sustain the target rate.

## Prerequisites

Install [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) or use the
Docker commands below. For local testing, run `docker compose up --build` and
ensure a normal game works first. `round.js` needs an Orchestrator service-account
password configured as described in
[Orchestrator deployment notes](../OrchestratorApi/DEPLOYMENT.md#orchestrator-service-account)
and at least two unused Questions in the same category. Each iteration creates
a new game, so the same question pair may be reused in another game. The
`files` mode also needs Files to have working bucket credentials; the local
Compose configuration alone does not emulate Cloud Storage.

## Native k6

The defaults target the Compose ports on `127.0.0.1`. These examples use Bash:

```bash
k6 run -e SERVICE=orchestrator -e RATE=10 -e DURATION=30s \
  --summary-export=load-tests/results/health-summary.json load-tests/health.js

k6 run -e ROUNDS_PER_SECOND=1 -e DURATION=1m -e PLAYERS=3 \
  --summary-export=load-tests/results/round-summary.json load-tests/round.js

k6 run -e ROUNDS_PER_SECOND=1 -e DURATION=1m -e ANSWER_MODE=files \
  --summary-export=load-tests/results/files-round-summary.json load-tests/round.js
```

Set `PRE_ALLOCATED_VUS` and `MAX_VUS` high enough for the rate you request.
For example, if a round takes 5 seconds at 2 rounds/s, start with at least 10
VUs. Increase one load variable at a time and repeat each run. Set
`ROUND_P95_MS` (default 15000) or `P95_MS` for the health test (default 1000)
to change the pass/fail latency threshold.

For deployed services, set `ACCOUNTS_URL`, `LOBBY_URL`,
`ORCHESTRATOR_URL`, and optionally `FILES_URL` to reachable base URLs. They
can be public gateway paths such as `https://example.com/api/lobby`, or local
`kubectl port-forward` addresses. Questions is called internally by
Orchestrator, so k6 does not need its URL. To test a single deployed service's
health endpoint, set `SERVICE` and `BASE_URL` instead. Use native k6 when
targeting loopback-only port forwards.

## k6 in Docker with local Compose

Run the containers first. The k6 container joins their Compose network and
uses service DNS names, so it does not depend on host port forwarding:

```bash
docker compose up -d --build

docker run --rm --network imposter-image-game_default \
  --mount "type=bind,source=$PWD/load-tests,target=/scripts,readonly" \
  -e SERVICE=orchestrator -e BASE_URL=http://orchestrator-api:8080 \
  -e RATE=10 -e DURATION=30s \
  grafana/k6:latest run /scripts/health.js

docker run --rm --network imposter-image-game_default \
  --mount "type=bind,source=$PWD/load-tests,target=/scripts,readonly" \
  -e ACCOUNTS_URL=http://accounts-api:8000 \
  -e LOBBY_URL=http://lobby-api:8080 \
  -e ORCHESTRATOR_URL=http://orchestrator-api:8080 \
  -e FILES_URL=http://files-api:8080 \
  -e ROUNDS_PER_SECOND=1 -e DURATION=1m \
  grafana/k6:latest run /scripts/round.js
```

The Docker image must be able to reach the same backend dependencies as the
services. For a deployed cluster, use native k6 with public URLs or local
port forwards rather than this Compose network command.

## Reading the results

Record `http_reqs` (actual requests/s), `http_req_failed`, p95/p99
`http_req_duration`, `rounds_completed`, `round_success`,
`round_duration_ms`, and `dropped_iterations` for each run. The requests carry
`service` and `operation` tags, so raw metrics can be split by service or
route. Compare the health baseline with `direct` and `files` rounds to see
which extra dependencies reduce throughput. A successful run should have
`round_success` near 100% and no dropped iterations; a high target with many
dropped iterations is a load-generator capacity limit, not a measured server
throughput result.

Run the test from a separate machine when measuring GKE capacity, and note
that k6's network path and any ingress or port forward will be part of the
measurement. The 1x1 PNG mode mainly measures request and storage operation
latency; test realistic file sizes separately before making claims about image
throughput.
