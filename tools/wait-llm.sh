#!/usr/bin/env bash
# wait-llm.sh — wait until the model server (SSH tunnel at 127.0.0.1:8090) responds.
# Usage: bash tools/wait-llm.sh [seconds=300]
# Polls /v1/models every 10 s; exit 0 on HTTP 200, or print "model server down" and exit 1.

TIMEOUT="${1:-300}"
URL="http://127.0.0.1:8090/v1/models"
DEADLINE=$(( $(date +%s) + TIMEOUT ))

while true; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -m 5 "$URL")
  if [ "$code" = "200" ]; then
    exit 0
  fi
  if [ "$(date +%s)" -ge "$DEADLINE" ]; then
    echo "model server down"
    exit 1
  fi
  sleep 10
done