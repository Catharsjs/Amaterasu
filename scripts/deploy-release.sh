#!/usr/bin/env bash
# Run as the deployment user from an exact release checkout; sudo is used for Docker.
set -Eeuo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
release="${1:-1.1.0}"
if [[ ! "$release" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Invalid release version" >&2
  exit 1
fi
if [[ "$(git rev-parse HEAD)" != "$(git rev-parse "v$release^{commit}")" ]]; then
  echo "Check out v$release before deploying" >&2
  exit 1
fi
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Tracked files have local changes; inspect them before deployment" >&2
  exit 1
fi
command -v python3 >/dev/null
sudo -v
python3 scripts/prepare-release-env.py .env
sudo docker compose config -q
# Build before taking the running application offline.
sudo docker compose build
sudo docker compose up -d --wait db backup-verify
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
prefix="backups/pre-v${release}-${stamp}"
cp .env "${prefix}.env"
sudo docker compose logs --no-color log-collector > "${prefix}-collector.log" 2>/dev/null || true
stopped=false
on_error() {
  status=$?
  echo "Deployment failed (exit $status). Private backup prefix: $prefix" >&2
  if [[ "$stopped" == true ]]; then
    echo "Application writers remain stopped. Inspect migration/service logs before restarting." >&2
  fi
  exit "$status"
}
trap on_error ERR
sudo docker compose stop app security-monitor news-translation audit-retention backup
stopped=true
# No application writers run while the SQL/uploads rollback pair is captured.
sudo docker compose exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" PGCONNECT_TIMEOUT=10 pg_dump -w -U "$POSTGRES_USER" "$POSTGRES_DB"' </dev/null > "${prefix}.sql"
test -s "${prefix}.sql"
sudo docker compose run --rm -T --no-deps --entrypoint tar app -czf - -C /app/data/uploads . </dev/null > "${prefix}-uploads.tar.gz"
test -s "${prefix}-uploads.tar.gz"
tar -tzf "${prefix}-uploads.tar.gz" >/dev/null
sudo docker compose run --rm -T --no-deps migrate </dev/null
sudo docker compose up -d --no-deps --force-recreate log-collector
sudo docker compose up -d --no-deps --force-recreate app security-monitor news-translation audit-retention caddy backup
stopped=false
sudo docker compose ps
sudo docker compose logs --tail=100 app backup security-monitor audit-retention
# Exercise the local Caddy path; do not disable certificate validation or expose Next.
python3 - <<'PY'
import time
import urllib.request
for attempt in range(30):
    try:
        request = urllib.request.Request("http://127.0.0.1:8080/api/health", headers={"CF-Connecting-IP": "127.0.0.1"})
        with urllib.request.urlopen(request, timeout=5) as response:
            if response.status == 200:
                print("Local Caddy/application health: OK")
                break
    except OSError:
        pass
    time.sleep(2)
else:
    raise SystemExit("Health check failed; inspect docker compose logs app caddy")
PY
echo "Release v$release deployed. Keep protected pre-update backups until validation is complete."
