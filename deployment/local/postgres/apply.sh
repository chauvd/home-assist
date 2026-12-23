#!/bin/sh
# Run explicitly inside the database container as the postgres OS user.
set -eu
cd /opt/assistant/migrations
for file in [0-9][0-9][0-9][0-9]_*.sql; do
  test -f "$file"
  version=${file%%_*}
  checksum=$(sha256sum "$file")
  psql -X -v ON_ERROR_STOP=1 -d assistant -v version="$version" -v file="$file" -v digest="${checksum%% *}" <<'SQL'
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(130013);
CREATE SCHEMA IF NOT EXISTS assistant;
CREATE TABLE IF NOT EXISTS assistant.migrations (
  version integer PRIMARY KEY,
  filename text UNIQUE NOT NULL,
  digest text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SELECT EXISTS (SELECT FROM assistant.migrations WHERE version = :'version'
    AND filename = :'file' AND digest = :'digest') AS applied,
  coalesce(max(version), 0) + 1 = :'version'::integer AS next
  FROM assistant.migrations \gset
\if :applied
  \echo Already applied :file
\elif :next
  \i :file
  INSERT INTO assistant.migrations (version,filename,digest)
    VALUES (:'version', :'file', :'digest');
\else
  DO $$ BEGIN RAISE EXCEPTION 'Migration checksum mismatch or version gap'; END $$;
\endif
COMMIT;
SQL
done
