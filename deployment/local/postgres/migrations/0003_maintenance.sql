-- Keep vacuum and statistics responsive even for small, high-churn tables.
ALTER TABLE assistant.personal_records SET (
  autovacuum_enabled = true,
  autovacuum_vacuum_threshold = 20,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_threshold = 10,
  autovacuum_analyze_scale_factor = 0.05
);
ALTER TABLE assistant.preferences SET (
  autovacuum_enabled = true,
  autovacuum_vacuum_threshold = 10,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_threshold = 5,
  autovacuum_analyze_scale_factor = 0.05
);

-- The application has no access to quota settings. Lock before counting so
-- concurrent writers cannot both consume the last available space.
CREATE TABLE assistant.storage_limits (
  relation_name text PRIMARY KEY,
  max_rows integer NOT NULL CHECK (max_rows > 0),
  max_payload bigint NOT NULL CHECK (max_payload > 0),
  max_relation bigint NOT NULL CHECK (max_relation >= max_payload)
);
INSERT INTO assistant.storage_limits VALUES
  ('personal_records', 4096, 67108864, 134217728),
  ('preferences', 512, 65536, 8388608);

CREATE FUNCTION assistant.guard_storage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  limits assistant.storage_limits%ROWTYPE;
  records bigint;
  payload bigint;
BEGIN
  -- The serialized count must see the last committed writer.
  IF current_setting('transaction_isolation') NOT IN ('read committed', 'read uncommitted') THEN
    RAISE EXCEPTION 'Quota checks require a fresh statement snapshot';
  END IF;
  SELECT * INTO STRICT limits FROM assistant.storage_limits
    WHERE relation_name = TG_TABLE_NAME FOR UPDATE;
  IF pg_total_relation_size(TG_RELID) >= limits.max_relation THEN
    RAISE EXCEPTION 'Assistant relation size threshold reached' USING ERRCODE = '54000';
  END IF;
  IF TG_TABLE_NAME = 'personal_records' THEN
    SELECT count(*), coalesce(sum(octet_length(message) + coalesce(octet_length(reply), 0)), 0)
      INTO records, payload FROM assistant.personal_records;
    payload := payload + octet_length(NEW.message) + coalesce(octet_length(NEW.reply), 0);
  ELSE
    SELECT count(*), coalesce(sum(octet_length(user_id) + octet_length(light_order)), 0)
      INTO records, payload FROM assistant.preferences WHERE user_id <> NEW.user_id;
    payload := payload + octet_length(NEW.user_id) + octet_length(NEW.light_order);
  END IF;
  IF records >= limits.max_rows OR payload > limits.max_payload THEN
    RAISE EXCEPTION 'Assistant table quota reached' USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION assistant.guard_storage() FROM PUBLIC;
CREATE TRIGGER limit_records BEFORE INSERT ON assistant.personal_records
  FOR EACH ROW EXECUTE FUNCTION assistant.guard_storage();
CREATE TRIGGER limit_preferences BEFORE INSERT OR UPDATE ON assistant.preferences
  FOR EACH ROW EXECUTE FUNCTION assistant.guard_storage();

-- pg_dump needs complete reads across owners. Grant no data modification,
-- membership, administrative privileges or access to future tables.
DO $$
DECLARE
  secret text := btrim(pg_read_file('/run/secrets/postgres_backup'), E' \r\n');
BEGIN
  IF secret !~ '^[a-f0-9]{64}$' OR secret IN (
    btrim(pg_read_file('/run/secrets/postgres_admin'), E' \r\n'),
    btrim(pg_read_file('/run/secrets/postgres_runtime'), E' \r\n')
  ) THEN
    RAISE EXCEPTION 'Expected a distinct backup secret';
  END IF;
  EXECUTE format('CREATE ROLE assistant_backup LOGIN BYPASSRLS PASSWORD %L', secret);
END $$;
GRANT USAGE ON SCHEMA assistant TO assistant_backup;
GRANT SELECT ON assistant.migrations, assistant.preferences, assistant.personal_records,
  assistant.storage_limits TO assistant_backup;
