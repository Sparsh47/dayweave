\set ON_ERROR_STOP on
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Preserve the actual installation schema of pgcrypto on an existing database.
SELECT set_config('search_path', 'pg_catalog, ' || quote_ident(n.nspname), true)
FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pgcrypto';

CREATE SCHEMA IF NOT EXISTS dayweave_jobs;
REVOKE ALL ON SCHEMA dayweave_jobs FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS dayweave_jobs.reminder_requests (
  request_id bigint PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON dayweave_jobs.reminder_requests FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION dayweave_jobs.enqueue_reminders(probe boolean DEFAULT false)
RETURNS bigint LANGUAGE plpgsql SET search_path FROM CURRENT AS $function$
DECLARE
  minute_key text := floor(extract(epoch FROM clock_timestamp()) / 60)::bigint::text;
  scheduler_key text;
  signature text;
  request_id bigint;
BEGIN
  IF NOT probe AND NOT EXISTS (SELECT 1 FROM public."PushSubscription") THEN
    RETURN NULL;
  END IF;
  SELECT secret INTO STRICT scheduler_key FROM public."ReminderScheduler" WHERE id = 1;
  signature := encode(hmac('dayweave:reminders:' || minute_key, scheduler_key, 'sha256'), 'hex');
  SELECT net.http_post(
    url := 'https://dayweave-nine.vercel.app/api/reminders/dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer v1.' || minute_key || '.' || signature
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  ) INTO request_id;
  INSERT INTO dayweave_jobs.reminder_requests (request_id) VALUES (request_id);
  DELETE FROM dayweave_jobs.reminder_requests WHERE queued_at < now() - interval '24 hours';
  RETURN request_id;
END
$function$;
REVOKE ALL ON FUNCTION dayweave_jobs.enqueue_reminders(boolean) FROM PUBLIC, anon, authenticated;

DO $setup$
DECLARE job_id bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."ReminderScheduler" WHERE id = 1 AND secret ~ '^[0-9a-f]{64}$') THEN
    RAISE EXCEPTION 'Apply the Dayweave reminder migration before enabling the scheduler.';
  END IF;
  SELECT cron.schedule('dayweave-reminders', '* * * * *', 'SELECT dayweave_jobs.enqueue_reminders()') INTO job_id;
  PERFORM cron.alter_job(job_id, active := true);
END
$setup$;
COMMIT;

-- pg_net processes a request after its enqueue transaction commits. Keep only its ID.
SELECT set_config('dayweave.probe_request_id', dayweave_jobs.enqueue_reminders(true)::text, false);
DO $verify$
DECLARE
  request_id bigint := current_setting('dayweave.probe_request_id')::bigint;
  response_code integer;
  timed_out boolean;
BEGIN
  FOR attempt IN 1..45 LOOP
    SELECT r.status_code, r.timed_out INTO response_code, timed_out
    FROM net._http_response r WHERE r.id = request_id;
    IF FOUND THEN
      IF timed_out OR response_code IS NULL OR response_code < 200 OR response_code >= 300 THEN
        RAISE EXCEPTION 'Dispatch probe failed (HTTP %, timeout %).', response_code, timed_out;
      END IF;
      RAISE NOTICE 'Authenticated dispatch probe returned HTTP %.', response_code;
      RETURN;
    END IF;
    PERFORM pg_sleep(1);
  END LOOP;
  RAISE EXCEPTION 'No dispatch response after 45 seconds. Check pg_net worker health.';
END
$verify$;
