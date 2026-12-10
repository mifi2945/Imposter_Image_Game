#!/usr/bin/env bash
set -euo pipefail

: "${BUILD_ID:?Cloud Build BUILD_ID is required}"
: "${CLOUDSDK_CONTAINER_CLUSTER:?GKE cluster name is required}"
: "${CLOUDSDK_COMPUTE_REGION:?GKE cluster region is required}"
: "${CLOUDSDK_CORE_PROJECT:?GKE project ID is required}"
: "${TEST_USERS_JSON:?Secret Manager test-user secret is required}"
: "${ACCOUNTS_URL:?Accounts API URL is required}"
: "${FILES_URL:?Files API URL is required}"
: "${LOBBY_URL:?Lobby API URL is required}"
: "${ORCHESTRATOR_URL:?Orchestrator API URL is required}"
: "${ROUNDS_PER_SECOND:?ROUNDS_PER_SECOND is required}"
: "${DURATION:?DURATION is required}"
: "${PLAYERS:?PLAYERS is required}"
: "${ANSWER_MODE:?ANSWER_MODE is required}"
: "${PRE_ALLOCATED_VUS:?PRE_ALLOCATED_VUS is required}"
: "${MAX_VUS:?MAX_VUS is required}"
: "${ROUND_P95_MS:?ROUND_P95_MS is required}"

gcloud container clusters get-credentials "$CLOUDSDK_CONTAINER_CLUSTER" \
  --region="$CLOUDSDK_COMPUTE_REGION" \
  --project="$CLOUDSDK_CORE_PROJECT"

namespace="load-tests"
suffix="${BUILD_ID//-/}"
run_id="${suffix:0:30}"
job_name="k6-round-${suffix}"
config_map_name="k6-round-script-${suffix}"
secret_name="k6-round-users-${suffix}"
credentials_file="$(mktemp)"
result=1

cleanup() {
  kubectl delete job "$job_name" -n "$namespace" --ignore-not-found --wait=false
  kubectl delete configmap "$config_map_name" -n "$namespace" --ignore-not-found
  kubectl delete secret "$secret_name" -n "$namespace" --ignore-not-found
  rm -f "$credentials_file"
}
trap cleanup EXIT

umask 077
printf '%s' "$TEST_USERS_JSON" > "$credentials_file"

kubectl get namespace "$namespace" >/dev/null
kubectl create configmap "$config_map_name" \
  --from-file=round.js=load-tests/round.js \
  --from-file=colette.png=Colette/image.png \
  --namespace="$namespace" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic "$secret_name" \
  --from-file=users.json="$credentials_file" \
  --namespace="$namespace" \
  --dry-run=client -o yaml | kubectl apply -f -

cat <<EOF | kubectl apply -f -
apiVersion: batch/v1
kind: Job
metadata:
  name: ${job_name}
  namespace: ${namespace}
spec:
  backoffLimit: 0
  activeDeadlineSeconds: 1800
  ttlSecondsAfterFinished: 3600
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: k6
          image: grafana/k6:0.54.0
          args: ["run", "/scripts/load-tests/round.js"]
          env:
            - name: TEST_USERS_JSON
              valueFrom:
                secretKeyRef:
                  name: ${secret_name}
                  key: users.json
            - name: ACCOUNTS_URL
              value: "${ACCOUNTS_URL}"
            - name: FILES_URL
              value: "${FILES_URL}"
            - name: LOBBY_URL
              value: "${LOBBY_URL}"
            - name: ORCHESTRATOR_URL
              value: "${ORCHESTRATOR_URL}"
            - name: ROUNDS_PER_SECOND
              value: "${ROUNDS_PER_SECOND}"
            - name: DURATION
              value: "${DURATION}"
            - name: PLAYERS
              value: "${PLAYERS}"
            - name: ANSWER_MODE
              value: "${ANSWER_MODE}"
            - name: PRE_ALLOCATED_VUS
              value: "${PRE_ALLOCATED_VUS}"
            - name: MAX_VUS
              value: "${MAX_VUS}"
            - name: ROUND_P95_MS
              value: "${ROUND_P95_MS}"
            - name: RUN_ID
              value: "${run_id}"
          resources:
            requests:
              cpu: 500m
              memory: 512Mi
            limits:
              cpu: "2"
              memory: 2Gi
          volumeMounts:
            - name: k6-script
              mountPath: /scripts
              readOnly: true
      volumes:
        - name: k6-script
          configMap:
            name: ${config_map_name}
            items:
              - key: round.js
                path: load-tests/round.js
              - key: colette.png
                path: Colette/image.png
EOF

deadline=$((SECONDS + 1860))
while (( SECONDS < deadline )); do
  succeeded="$(kubectl get job "$job_name" -n "$namespace" -o jsonpath='{.status.succeeded}')"
  failed="$(kubectl get job "$job_name" -n "$namespace" -o jsonpath='{.status.failed}')"
  if [[ "$succeeded" == "1" ]]; then
    result=0
    break
  fi
  if [[ "$failed" =~ ^[0-9]+$ ]] && (( failed > 0 )); then
    break
  fi
  sleep 5
done

if ! kubectl logs "job/$job_name" -n "$namespace" --all-containers=true; then
  echo "Could not retrieve k6 Job logs." >&2
  result=1
fi

if (( result != 0 )); then
  echo "The k6 Job failed or exceeded its 31-minute wait limit." >&2
fi
exit "$result"
