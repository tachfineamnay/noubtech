-- Mission P06 : notifications durables (cascade Web > Push > WhatsApp officiel > SMS,
-- intents idempotents, préférences/consentements, deadlines, retry, baux et réconciliation),
-- webhooks dédupliqués et ledger prépayée en entiers (topup/reserve/capture/release/adjust).
-- Compatible PostgreSQL 17 et PGlite.

ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS sms_reserved integer NOT NULL DEFAULT 0 CHECK (sms_reserved >= 0);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'shops_sms_balance_covers_reserved' AND conrelid = 'shops'::regclass
  ) THEN
    ALTER TABLE shops ADD CONSTRAINT shops_sms_balance_covers_reserved CHECK (sms_balance >= sms_reserved);
  END IF;
END;
$$;

-- Journal comptable prépayé append-only (en entiers stricts, solde jamais négatif).
CREATE TABLE IF NOT EXISTS ledger_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  entry_type text NOT NULL CHECK (entry_type IN ('topup','reserve','capture','release','adjust')),
  amount integer NOT NULL CHECK (amount <> 0),
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  reserved_after integer NOT NULL CHECK (reserved_after >= 0 AND reserved_after <= balance_after),
  unit_cost_cents integer NOT NULL DEFAULT 0 CHECK (unit_cost_cents >= 0),
  channel text CHECK (channel IS NULL OR channel IN ('web','push','whatsapp','sms')),
  idempotency_key text NOT NULL,
  reference text NOT NULL,
  pack_id text REFERENCES sms_packs,
  actor_id uuid REFERENCES pro_users ON DELETE SET NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS ledger_entries_shop_created ON ledger_entries (shop_id, id DESC);

CREATE OR REPLACE FUNCTION prevent_ledger_entries_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La table ledger_entries est immuable.' USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS ledger_entries_no_update ON ledger_entries;
CREATE TRIGGER ledger_entries_no_update
  BEFORE UPDATE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entries_update();

-- Préférences / consentements par ticket (Web toujours gratuit, canaux payants explicites).
CREATE TABLE IF NOT EXISTS notification_preferences (
  shop_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  web_enabled boolean NOT NULL DEFAULT true,
  push_enabled boolean NOT NULL DEFAULT false,
  push_endpoint_cipher text,
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  sms_enabled boolean NOT NULL DEFAULT false,
  quiet_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, ticket_id),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE
);

-- Intents de notification durables issus de ticket_outbox (idempotents, bail, deadline, cascade).
CREATE TABLE IF NOT EXISTS notification_intents (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  ticket_id uuid,
  review_id uuid,
  outbox_id uuid REFERENCES ticket_outbox(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  idempotency_key text NOT NULL,
  target_channel text NOT NULL CHECK (target_channel IN ('web','push','whatsapp','sms')),
  attempted_channels text[] NOT NULL DEFAULT ARRAY[]::text[],
  state text NOT NULL DEFAULT 'pending' CHECK (state IN (
    'pending','leased','sent','delivered','failed','blocked','expired','unknown','skipped_no_consent','no_balance'
  )),
  priority integer NOT NULL DEFAULT 0 CHECK (priority >= 0 AND priority <= 10),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts >= 1 AND max_attempts <= 10),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  deadline_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  leased_at timestamptz,
  lease_owner text,
  provider_name text,
  provider_id text,
  reserved_credits integer NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
  captured_credits integer NOT NULL DEFAULT 0 CHECK (captured_credits >= 0),
  cost_cents integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  simulated boolean NOT NULL DEFAULT false,
  last_error text,
  body_cipher text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, idempotency_key),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS notification_intents_work ON notification_intents (state, next_attempt_at, priority DESC, created_at);
CREATE INDEX IF NOT EXISTS notification_intents_lease ON notification_intents (state, leased_at) WHERE state = 'leased';
CREATE INDEX IF NOT EXISTS notification_intents_provider ON notification_intents (provider_name, provider_id) WHERE provider_id IS NOT NULL;

-- Déduplication globale des webhooks fournisseurs (replay-safe).
CREATE TABLE IF NOT EXISTS notification_webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  intent_id uuid REFERENCES notification_intents(id) ON DELETE SET NULL,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

-- Isolation RLS fail-closed alignée sur P00/P01.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['ledger_entries','notification_preferences','notification_intents']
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
