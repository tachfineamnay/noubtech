-- Boutiques connectées : une clé de signature par commerce et par plateforme (réception seule).
CREATE TABLE IF NOT EXISTS shop_integrations (
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('shopify','woocommerce')),
  secret_cipher text NOT NULL,
  last_event_at timestamptz,
  last_error text,
  PRIMARY KEY (shop_id, provider)
);
ALTER TABLE shop_integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON shop_integrations;
CREATE POLICY tenant_isolation ON shop_integrations
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
