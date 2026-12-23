-- Vitrine V1.1 : offres commerciales et commandes liées aux tickets universels (Nouba / Wajed).
-- Additive et idempotente. Compatible PostgreSQL 17 et PGlite.

-- Une première version (014_v11_vitrine.sql) créait offers/orders avec d’autres colonnes : on archive ses données.
DO $archive$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'offers' AND column_name = 'lead_time'
  ) THEN
    ALTER TABLE offers RENAME TO offers_v11_archive;
    ALTER TABLE orders RENAME TO orders_v11_archive;
  END IF;
END;
$archive$;

CREATE TABLE IF NOT EXISTS offers (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('produit','service')),
  category text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  conditions text NOT NULL DEFAULT '',
  price_type text NOT NULL CHECK (price_type IN ('fixe','a_partir_de','sur_devis')),
  price_mad integer CHECK (price_mad IS NULL OR price_mad BETWEEN 0 AND 1000000),
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 1440),
  delay_text text NOT NULL DEFAULT '',
  photo text CHECK (
    photo IS NULL
    OR (octet_length(photo) <= 450000 AND photo ~ '^data:image/(png|jpeg|webp);base64,')
  ),
  action text NOT NULL CHECK (action IN ('commander','reserver','deposer','devis')),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  ticket_mode text NOT NULL DEFAULT 'nouba' CHECK (ticket_mode IN ('nouba','wajed')),
  service_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, id),
  FOREIGN KEY (shop_id, service_id) REFERENCES services(shop_id, id),
  CONSTRAINT offers_price_consistency CHECK (
    (price_type = 'sur_devis' AND price_mad IS NULL)
    OR (price_type IN ('fixe','a_partir_de') AND price_mad IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS offers_shop_order_idx
  ON offers (shop_id, active, sort_order, created_at);

CREATE TABLE IF NOT EXISTS vitrine_orders (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  customer_name text NOT NULL,
  phone_cipher text,
  phone_hash text,
  timing_choice text NOT NULL DEFAULT 'daba' CHECK (timing_choice IN ('daba','men_be3d')),
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'demande' CHECK (
    status IN ('demande','confirmee','en_cours','prete','terminee','annulee')
  ),
  refusal_reason text,
  ticket_mode text NOT NULL CHECK (ticket_mode IN ('nouba','wajed')),
  snapshot_title text NOT NULL,
  snapshot_kind text NOT NULL CHECK (snapshot_kind IN ('produit','service')),
  snapshot_category text NOT NULL DEFAULT '',
  snapshot_description text NOT NULL DEFAULT '',
  snapshot_conditions text NOT NULL DEFAULT '',
  snapshot_price_type text NOT NULL CHECK (snapshot_price_type IN ('fixe','a_partir_de','sur_devis')),
  snapshot_price_mad integer CHECK (snapshot_price_mad IS NULL OR snapshot_price_mad BETWEEN 0 AND 1000000),
  snapshot_duration_minutes integer CHECK (snapshot_duration_minutes IS NULL OR snapshot_duration_minutes BETWEEN 1 AND 1440),
  snapshot_delay_text text NOT NULL DEFAULT '',
  snapshot_action text NOT NULL CHECK (snapshot_action IN ('commander','reserver','deposer','devis')),
  request_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, id),
  UNIQUE (shop_id, ticket_id),
  FOREIGN KEY (shop_id, offer_id) REFERENCES offers(shop_id, id),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS vitrine_orders_shop_status_idx
  ON vitrine_orders (shop_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS vitrine_orders_request_unique
  ON vitrine_orders (shop_id, request_id)
  WHERE request_id IS NOT NULL;

ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON offers;
CREATE POLICY tenant_isolation ON offers
  USING (
    current_setting('app.rls_bypass', true) = 'on'
    OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.rls_bypass', true) = 'on'
    OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid
  );

ALTER TABLE vitrine_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON vitrine_orders;
CREATE POLICY tenant_isolation ON vitrine_orders
  USING (
    current_setting('app.rls_bypass', true) = 'on'
    OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.rls_bypass', true) = 'on'
    OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid
  );
