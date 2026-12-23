CREATE TABLE assistant.personal_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL CHECK (user_id ~ '^[0-9a-f]{32}$'),
  kind text NOT NULL CHECK (kind IN ('history', 'memory')),
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 4096),
  reply text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK ((kind = 'history' AND reply IS NOT NULL AND length(reply) BETWEEN 1 AND 16384)
      OR (kind = 'memory' AND reply IS NULL AND length(message) <= 256))
);
CREATE INDEX personal_by_owner ON assistant.personal_records(user_id, kind, created_at DESC);
CREATE INDEX personal_expiry ON assistant.personal_records(expires_at);
ALTER TABLE assistant.personal_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_records ON assistant.personal_records TO assistant_runtime
  USING (user_id = current_setting('assistant.user_id', true) AND expires_at > now())
  WITH CHECK (user_id = current_setting('assistant.user_id', true) AND expires_at > now());
GRANT SELECT, INSERT, DELETE ON assistant.personal_records TO assistant_runtime;

-- Expired rows are immediately invisible. Only this fixed operation may
-- remove them across owners, including inactive accounts.
CREATE FUNCTION assistant.purge_expired() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  DELETE FROM assistant.personal_records WHERE expires_at <= now();
$$;
REVOKE ALL ON FUNCTION assistant.purge_expired() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION assistant.purge_expired() TO assistant_runtime;
