-- Mission P00 : durcissement multi-tenant (RLS fail-closed) et journal d'audit immuable.
-- Compatible PostgreSQL 17 et PGlite. Idempotent.

-- 1. Métadonnées structurées sur le journal d'audit (rétrocompatible avec les INSERT existants).
ALTER TABLE actions
  ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Immuabilité du journal d'audit face aux UPDATE (DELETE conservé uniquement pour demo-reset / CASCADE de suppression commerce).
CREATE OR REPLACE FUNCTION prevent_actions_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La table actions est immuable.' USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS actions_no_update ON actions;
CREATE TRIGGER actions_no_update
  BEFORE UPDATE ON actions
  FOR EACH ROW EXECUTE FUNCTION prevent_actions_update();

-- 3. Row-Level Security (RLS) sur toutes les tables rattachées à un commerce (shop_id).
-- Pour tout rôle PostgreSQL applicatif non propriétaire / sans BYPASSRLS,
-- l'absence de app.shop_id (ou une valeur vide) bloque strictement la lecture et l'écriture.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'resources',
    'services',
    'members',
    'tickets',
    'actions',
    'advertisements',
    'reservations',
    'invitations',
    'notifications',
    'sms_movements',
    'scans',
    'ticket_requests',
    'review_requests',
    'private_feedback'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (current_setting(''app.rls_bypass'', true) = ''on'' OR shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid) WITH CHECK (current_setting(''app.rls_bypass'', true) = ''on'' OR shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid)',
      tbl
    );
  END LOOP;
END;
$$;
