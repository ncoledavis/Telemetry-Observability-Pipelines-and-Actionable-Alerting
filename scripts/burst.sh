#!/usr/bin/env bash
# Usage: scripts/burst.sh <error|slow|mixed> [seconds=90]
# Sends steady synthetic traffic so alerts go INACTIVE -> PENDING -> FIRING.
MODE=${1:-error}; DURATION=${2:-90}; BASE=${BASE:-http://localhost:3000}
end=$((SECONDS + DURATION))
while [ $SECONDS -lt $end ]; do
  case "$MODE" in
    error) curl -s -o /dev/null -w "%{http_code} " "$BASE/api/error?fail=1" ;;
    slow)  curl -s -o /dev/null -w "%{http_code} " "$BASE/api/slow" & ;;
    mixed) curl -s -o /dev/null -w "%{http_code} " "$BASE/api/fast"; curl -s -o /dev/null -w "%{http_code} " "$BASE/api/error" ;;
  esac
  sleep 0.2
done
wait
echo
