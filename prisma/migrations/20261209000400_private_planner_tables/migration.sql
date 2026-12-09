-- Dayweave authenticates through its server. Supabase's browser API roles
-- should have no direct access to credentials or account-owned planner rows.
DO $$
DECLARE
  table_name text;
  api_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'User', 'Session', 'Settings', 'Entity', 'Activity', 'HabitLog', 'Book',
    'BookHeading', 'TaskRule', 'TimeSlot', 'DayTemplate', 'EntityLink'
  ] LOOP
    EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', table_name);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', table_name, api_role);
      END IF;
    END LOOP;
  END LOOP;
END $$;
