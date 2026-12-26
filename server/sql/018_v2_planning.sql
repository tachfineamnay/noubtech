-- Check-in réglable, horaires par ressource, archivage du catalogue et transfert de propriété.
ALTER TABLE shops ADD COLUMN IF NOT EXISTS checkin_minutes integer NOT NULL DEFAULT 10 CHECK (checkin_minutes BETWEEN 0 AND 240);
ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS schedule jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE services ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE TABLE IF NOT EXISTS ownership_transfers (
  shop_id uuid PRIMARY KEY REFERENCES shops ON DELETE CASCADE,
  from_user uuid NOT NULL REFERENCES pro_users ON DELETE CASCADE,
  to_user uuid NOT NULL REFERENCES pro_users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
ALTER TABLE ownership_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON ownership_transfers;
CREATE POLICY tenant_isolation ON ownership_transfers
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
