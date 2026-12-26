-- E-commerce COD : une commande est un ticket « cod » (lien privé, événements, notifications, avis) et sa fiche de livraison.
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_mode_check;
ALTER TABLE tickets ADD CONSTRAINT tickets_mode_check CHECK (mode IN ('nouba','wajed','cod'));
ALTER TABLE shops ADD COLUMN IF NOT EXISTS cod_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS cod_orders (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  ticket_id uuid NOT NULL,
  product text NOT NULL,
  amount_mad integer NOT NULL CHECK (amount_mad BETWEEN 0 AND 1000000),
  city text NOT NULL,
  address_cipher text NOT NULL,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'recue' CHECK (status IN ('recue','confirmee','preparation','expediee','livraison','livree','refusee','retour')),
  delivery_slot text NOT NULL DEFAULT '',
  unavailable_note text NOT NULL DEFAULT '',
  client_confirmed_at timestamptz,
  rating integer CHECK (rating BETWEEN 1 AND 5),
  rating_comment text,
  external_ref text,
  link_cipher text NOT NULL,
  history jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, ticket_id),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS cod_orders_external ON cod_orders (shop_id, external_ref) WHERE external_ref IS NOT NULL;
ALTER TABLE cod_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON cod_orders;
CREATE POLICY tenant_isolation ON cod_orders
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);
