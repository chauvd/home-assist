#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C TZ=UTC PGCONNECT_TIMEOUT=5
cd /backups
case "${1:-run}" in
  run)
    while true; do
      if timeout 15m bash "$0" once; then
        touch /tmp/healthy
      else
        rm -f /tmp/healthy
        echo 'Backup failed. Existing archives retained. Retrying in 15 minutes.' >&2
      fi
      sleep 900
    done
    ;;
  health)
    test -n "$(find /tmp -maxdepth 1 -name healthy -mmin -35 -print)"
    ;;
  once)
    exec 9>.assistant-backup.lock
    flock -n 9
    day=$(date +%Y%m%d)
    archive="assistant-auto-$day.dump"
    # Use a fixed staging name to bound debris after crashes. Only the
    # backup process writes in this directory.
    stage=.assistant-incomplete
    rm -f -- "$stage"
    trap 'rm -f -- "$stage"' EXIT
    if [[ ! -s "$archive" ]] || ! pg_restore --exit-on-error --file=/dev/null "$archive"; then
      # Bash uses 1024-byte blocks. Bound the file even on a full database.
      (
        ulimit -f 131072
        export PGPASSWORD="$(cat /run/secrets/postgres_backup)"
        exec pg_dump --no-password --format=custom --lock-wait-timeout=10s --file="$stage"
      )
      pg_restore --exit-on-error --file=/dev/null "$stage"
      mv -f -- "$stage" "$archive"
      echo "Verified $archive"
    fi
    shopt -s nullglob
    files=(assistant-auto-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9].dump)
    for ((i=0; i<${#files[@]}-7; i++)); do
      if [[ "${files[i]}" < "$archive" ]]; then
        rm -- "${files[i]}"
      fi
    done
    ;;
  *) exit 2 ;;
esac
