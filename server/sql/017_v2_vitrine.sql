-- Vitrine : autre créneau proposé, vues, masquage et signalements.
ALTER TABLE vitrine_orders ADD COLUMN IF NOT EXISTS proposed_slot timestamptz;
ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS views integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_reason text;

CREATE TABLE IF NOT EXISTS offer_reports (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  offer_id uuid NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution text CHECK (resolution IN ('hidden','dismissed')),
  FOREIGN KEY (shop_id, offer_id) REFERENCES offers(shop_id, id) ON DELETE CASCADE
);
ALTER TABLE offer_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON offer_reports;
CREATE POLICY tenant_isolation ON offer_reports
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
