-- Fidélité (carte de passages, accord marketing séparé du SMS) et mise en avant payée hors ligne.
ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS loyalty_every integer NOT NULL DEFAULT 0 CHECK (loyalty_every BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS loyalty_reward text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS loyalty_members (
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  phone_hash text NOT NULL,
  marketing_consent boolean NOT NULL DEFAULT false,
  consent_at timestamptz,
  rewards_used integer NOT NULL DEFAULT 0 CHECK (rewards_used >= 0),
  PRIMARY KEY (shop_id, phone_hash)
);
ALTER TABLE loyalty_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON loyalty_members;
CREATE POLICY tenant_isolation ON loyalty_members
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS sponsorships (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  days integer NOT NULL CHECK (days BETWEEN 1 AND 366),
  price_dh integer NOT NULL CHECK (price_dh >= 0),
  reference text NOT NULL UNIQUE,
  actor_id uuid REFERENCES pro_users ON DELETE SET NULL,
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sponsorships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON sponsorships;
CREATE POLICY tenant_isolation ON sponsorships
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
