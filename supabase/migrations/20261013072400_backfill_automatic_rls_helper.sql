-- Restore the hosted prerequisite for 20261013072430 on a fresh local stack.
DO $migration$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NULL THEN
    CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
    DECLARE
      relation record;
    BEGIN
      FOR relation IN
        SELECT c.relname
        FROM pg_event_trigger_ddl_commands() AS command
        JOIN pg_class AS c ON command.classid = 'pg_class'::regclass AND c.oid = command.objid
        WHERE command.schema_name = 'public' AND c.relkind IN ('r', 'p')
      LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation.relname);
      END LOOP;
    END;
    $function$;
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated, service_role;
  END IF;

  IF NOT EXISTS (SELECT FROM pg_event_trigger WHERE evtfoid = 'public.rls_auto_enable()'::regprocedure) THEN
    CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
      WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      EXECUTE FUNCTION public.rls_auto_enable();
  END IF;
END;
$migration$;
