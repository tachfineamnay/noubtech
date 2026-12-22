-- Vitrine V1.1 : offres du commerce et commandes liées au ticket universel.
-- Additive. Compatible PostgreSQL 17 et PGlite.
-- Le statut 'requested' (Demande envoyée) reste hors file et hors estimations jusqu’à la confirmation du pro.

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_status_check;
ALTER TABLE tickets
  ADD CONSTRAINT tickets_status_check CHECK (
    status IN (
      'requested','route','present','late','called','active','done','absent','cancelled',
      'deposited','waiting','soon','ready','picked_up','unclaimed','reserved','no_show'
    )
  );

CREATE TABLE offers (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  service_id uuid NOT NULL,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('produit','service')),
  category text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  conditions text NOT NULL DEFAULT '',
  price_type text NOT NULL CHECK (price_type IN ('fixe','a_partir_de','sur_devis')),
  price_mad numeric(10,2) CHECK (price_mad >= 0),
  duration_minutes integer CHECK (duration_minutes BETWEEN 1 AND 480),
  lead_time text NOT NULL DEFAULT '',
  photo text,
  action text NOT NULL CHECK (action IN ('commander','reserver','deposer','devis')),
  active boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, id),
  CHECK ((price_type = 'sur_devis') = (price_mad IS NULL)),
  FOREIGN KEY (shop_id, service_id) REFERENCES services(shop_id, id)
);
CREATE INDEX offers_display ON offers (shop_id, active, position);

-- Une commande = un ticket. L’état vit dans tickets.status, seule la partie figée est copiée ici.
CREATE TABLE orders (
  shop_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  title text NOT NULL,
  kind text NOT NULL,
  action text NOT NULL,
  price_type text NOT NULL,
  price_mad numeric(10,2),
  conditions text NOT NULL,
  duration_minutes integer,
  lead_time text NOT NULL,
  note text NOT NULL DEFAULT '',
  proposed_at timestamptz,
  decided_at timestamptz,
  refusal_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, ticket_id),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE,
  FOREIGN KEY (shop_id, offer_id) REFERENCES offers(shop_id, id)
);
CREATE INDEX orders_offer ON orders (shop_id, offer_id);

CREATE FUNCTION prevent_order_snapshot_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.offer_id, OLD.title, OLD.kind, OLD.action, OLD.price_type, OLD.price_mad, OLD.conditions, OLD.duration_minutes, OLD.lead_time)
    IS DISTINCT FROM
     (NEW.offer_id, NEW.title, NEW.kind, NEW.action, NEW.price_type, NEW.price_mad, NEW.conditions, NEW.duration_minutes, NEW.lead_time)
  THEN
    RAISE EXCEPTION 'Le prix et les conditions d’une commande sont figés.' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER orders_snapshot_frozen
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION prevent_order_snapshot_update();

-- Isolation RLS fail-closed alignée sur P00.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['offers','orders']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (current_setting(''app.rls_bypass'', true) = ''on'' OR shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid) WITH CHECK (current_setting(''app.rls_bypass'', true) = ''on'' OR shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid)',
      tbl
    );
  END LOOP;
END;
$$;
