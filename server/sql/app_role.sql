-- Rôle applicatif soumis à la RLS. Rejoué à chaque migration pour couvrir les nouvelles tables.
DO $$
DECLARE
  tbl text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'noubtech_app') THEN
    CREATE ROLE noubtech_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'noubtech_app' AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'noubtech_app doit être NOSUPERUSER NOBYPASSRLS.';
  END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO noubtech_app', current_schema());
  -- Les archives (014) n'ont pas de garantie RLS et ne servent pas à l'application.
  FOR tbl IN SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> 'schema_migrations' AND tablename NOT LIKE '%\_archive'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO noubtech_app', tbl);
  END LOOP;
  GRANT SELECT ON schema_migrations TO noubtech_app;
END;
$$;
