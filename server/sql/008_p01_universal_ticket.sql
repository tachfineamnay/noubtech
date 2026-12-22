-- Mission P01 : agrégat ticket universel (présence indépendante, template versionné,
-- contrôle de version optimiste, déduplication active par téléphone, expiration d'accès,
-- historique append-only et outbox transactionnelle). Compatible PostgreSQL 17 et PGlite.

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN IF NOT EXISTS presence text NOT NULL DEFAULT 'unknown' CHECK (presence IN ('unknown','on_site','remote','delayed')),
  ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'onsite_qr' CHECK (origin IN ('counter','onsite_qr','remote','whatsapp','instagram')),
  ADD COLUMN IF NOT EXISTS template_id text,
  ADD COLUMN IF NOT EXISTS template_version integer NOT NULL DEFAULT 1 CHECK (template_version >= 1),
  ADD COLUMN IF NOT EXISTS phone_hash text,
  ADD COLUMN IF NOT EXISTS access_expires_at timestamptz;

UPDATE tickets t
SET
  template_id = COALESCE(t.template_id, s.template),
  presence = CASE
    WHEN t.status IN ('present','active','done','picked_up') THEN 'on_site'
    WHEN t.status IN ('route','reserved') THEN 'remote'
    WHEN t.status = 'late' THEN 'delayed'
    ELSE t.presence
  END,
  access_expires_at = COALESCE(t.access_expires_at, t.created_at + interval '7 days')
FROM shops s
WHERE s.id = t.shop_id;

-- Un seul ticket actif par numéro (HMAC propre au commerce) et par commerce.
CREATE UNIQUE INDEX IF NOT EXISTS ticket_one_active_per_phone
  ON tickets (shop_id, phone_hash)
  WHERE phone_hash IS NOT NULL
    AND status NOT IN ('done','picked_up','absent','cancelled','no_show');

-- Historique append-only du cycle de vie ticket.
CREATE TABLE IF NOT EXISTS ticket_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  ticket_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  event_type text NOT NULL,
  from_status text,
  to_status text,
  from_presence text,
  to_presence text,
  actor_id uuid REFERENCES pro_users ON DELETE SET NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, ticket_id, version, event_type),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ticket_events_lookup ON ticket_events (shop_id, ticket_id, id);

CREATE OR REPLACE FUNCTION prevent_ticket_events_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La table ticket_events est immuable.' USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS ticket_events_no_update ON ticket_events;
CREATE TRIGGER ticket_events_no_update
  BEFORE UPDATE ON ticket_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ticket_events_update();

-- Outbox transactionnelle écrite dans la même transaction que chaque mutation du ticket.
CREATE TABLE IF NOT EXISTS ticket_outbox (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  ticket_id uuid NOT NULL,
  event_type text NOT NULL,
  idempotency_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','dispatched','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, idempotency_key),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ticket_outbox_pending ON ticket_outbox (state, available_at, created_at);

-- Isolation RLS fail-closed alignée sur P00.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['ticket_events','ticket_outbox']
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
