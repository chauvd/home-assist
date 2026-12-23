CREATE TABLE assistant.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL CHECK (user_id ~ '^[0-9a-f]{32}$'),
  kind text NOT NULL CHECK (kind IN ('audit','trace','consent')),
  turn_id uuid,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK ((kind = 'consent') = (turn_id IS NULL)),
  CHECK (jsonb_typeof(details) = 'object' AND octet_length(details::text) <= 32768),
  CHECK (expires_at <= created_at + CASE WHEN kind='audit' THEN interval '30 days' ELSE interval '7 days' END)
) WITH (autovacuum_vacuum_threshold=20, autovacuum_vacuum_scale_factor=0.05,
        autovacuum_analyze_threshold=10, autovacuum_analyze_scale_factor=0.05);
CREATE INDEX events_owner ON assistant.events(user_id,kind,created_at DESC);
CREATE INDEX events_expiry ON assistant.events(expires_at);
ALTER TABLE assistant.events ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_events ON assistant.events TO assistant_runtime
  USING (user_id=current_setting('assistant.user_id',true) AND expires_at>now())
  WITH CHECK (user_id=current_setting('assistant.user_id',true) AND expires_at>now());
GRANT SELECT, INSERT, DELETE ON assistant.events TO assistant_runtime;
GRANT SELECT ON assistant.events TO assistant_backup;

INSERT INTO assistant.storage_limits VALUES ('events',8192,33554432,67108864);
CREATE FUNCTION assistant.guard_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  budget assistant.storage_limits%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION 'Unsupported isolation';
  END IF;
  SELECT * INTO STRICT budget FROM assistant.storage_limits WHERE relation_name='events' FOR UPDATE;
  IF pg_total_relation_size(TG_RELID)>=budget.max_relation OR
     (SELECT count(*) >= budget.max_rows OR
      coalesce(sum(octet_length(details::text)),0)+octet_length(NEW.details::text)>budget.max_payload
      FROM assistant.events) THEN
    RAISE EXCEPTION 'Event capacity reached' USING ERRCODE='54000';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION assistant.guard_events() FROM PUBLIC;
CREATE TRIGGER event_capacity BEFORE INSERT ON assistant.events
FOR EACH ROW EXECUTE FUNCTION assistant.guard_events();

CREATE OR REPLACE FUNCTION assistant.purge_expired() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  DELETE FROM assistant.personal_records WHERE expires_at <= now();
  DELETE FROM assistant.events WHERE expires_at <= now();
$$;
