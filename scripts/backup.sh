#!/bin/sh
set -eu
: "${PGHOST:?}" "${PGUSER:?}" "${PGDATABASE:?}" "${PGPASSWORD:?}" "${BACKUP_ENCRYPTION_PASSWORD:?}"
umask 077
mkdir -p /backups
while :; do
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  work=$(mktemp -d /backups/.work-XXXXXX)
  restore_db=""
  cleanup() {
    case "$restore_db" in
      amaterasu_restore_[0-9]*)
        if [ "$restore_db" != "$PGDATABASE" ]; then dropdb --if-exists "$restore_db" || true; fi
        ;;
    esac
    rm -rf "$work"
  }
  trap cleanup EXIT INT TERM
  pg_dump -Fc --no-owner --no-acl -f "$work/database.dump"
  # Restore into an isolated temporary database; never overwrite the application DB.
  restore_db="amaterasu_restore_$(date -u +%s)"
  createdb "$restore_db"
  if pg_restore --exit-on-error --no-owner --no-acl -d "$restore_db" "$work/database.dump"; then
    psql -v ON_ERROR_STOP=1 -d "$restore_db" -c 'SELECT count(*) FROM users; SELECT count(*) FROM sessions;' >/dev/null
    dropdb "$restore_db"
    restore_db=""
  else
    dropdb "$restore_db"
    exit 1
  fi
  # Uploads are immutable files except avatars; restore verification covers SQL.
  tar -czf "$work/uploads.tar.gz" -C /uploads .
  tar -tzf "$work/uploads.tar.gz" >/dev/null
  tar -cf "$work/archive.tar" -C "$work" database.dump uploads.tar.gz
  node /usr/local/bin/encrypt-backup.mjs encrypt "$work/archive.tar" "/backups/$stamp.tar.enc.partial"
  # Verify encryption round-trip before marking the backup complete.
  node /usr/local/bin/encrypt-backup.mjs decrypt "/backups/$stamp.tar.enc.partial" "$work/verify.tar"
  cmp "$work/archive.tar" "$work/verify.tar"
  mv "/backups/$stamp.tar.enc.partial" "/backups/$stamp.tar.enc"
  sha256sum "/backups/$stamp.tar.enc" > "/backups/$stamp.tar.enc.sha256"
  rm -rf "$work"
  trap - EXIT INT TERM
  echo "Backup and isolated SQL restore verified: $stamp"
  find /backups -maxdepth 1 -type f \( -name '*.tar.enc' -o -name '*.tar.enc.sha256' \) -mtime +30 -delete
  sleep 86400
done
