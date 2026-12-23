-- Provision the login only during explicit operator migration.
DO $$
DECLARE
  secret text := btrim(pg_read_file('/run/secrets/postgres_runtime'), E' \r\n');
BEGIN
  IF secret !~ '^[a-f0-9]{64}$' OR
     secret = btrim(pg_read_file('/run/secrets/postgres_admin'), E' \r\n') THEN
    RAISE EXCEPTION 'Expected a distinct random 32-byte runtime secret in lowercase hex';
  END IF;
  EXECUTE format('CREATE ROLE assistant_runtime LOGIN PASSWORD %L', secret);
END $$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA assistant TO assistant_runtime;
CREATE TABLE assistant.preferences (
  user_id text PRIMARY KEY CHECK (user_id ~ '^[0-9a-f]{32}$'),
  light_order text NOT NULL CHECK (light_order IN ('name', 'on-first'))
);
ALTER TABLE assistant.preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_preferences ON assistant.preferences TO assistant_runtime
  USING (user_id = current_setting('assistant.user_id', true))
  WITH CHECK (user_id = current_setting('assistant.user_id', true));
GRANT SELECT, INSERT, UPDATE (light_order), DELETE
  ON assistant.preferences TO assistant_runtime;
