-- Existing exchanges remain independent. Never infer conversation boundaries.
ALTER TABLE assistant.personal_records
  ADD COLUMN conversation_id uuid,
  ADD COLUMN transcript text CHECK (length(transcript) BETWEEN 1 AND 4096),
  ADD COLUMN feedback text CHECK (feedback IN ('up','down')),
  ADD COLUMN reaction text CHECK (length(reaction) BETWEEN 1 AND 80),
  ADD COLUMN audio bytea CHECK (transcript IS NOT NULL OR audio IS NULL),
  ADD CHECK (octet_length(audio) BETWEEN 46 AND 960044),
  ADD CHECK (kind = 'history' OR (conversation_id IS NULL AND transcript IS NULL AND feedback IS NULL AND reaction IS NULL));
GRANT UPDATE (feedback,reaction,audio) ON assistant.personal_records TO assistant_runtime;

-- Count transcripts and recorded WAVs against the existing table budget.
CREATE OR REPLACE FUNCTION assistant.guard_storage() RETURNS trigger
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
    SELECT count(*), coalesce(sum(octet_length(message) + coalesce(octet_length(reply), 0) + coalesce(octet_length(transcript), 0) + coalesce(octet_length(audio), 0)), 0)
      INTO records, payload FROM assistant.personal_records WHERE id <> NEW.id;
    payload := payload + octet_length(NEW.message) + coalesce(octet_length(NEW.reply), 0) + coalesce(octet_length(NEW.transcript), 0) + coalesce(octet_length(NEW.audio), 0);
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
CREATE TRIGGER limit_record_updates BEFORE UPDATE OF audio,feedback,reaction ON assistant.personal_records
  FOR EACH ROW EXECUTE FUNCTION assistant.guard_storage();
