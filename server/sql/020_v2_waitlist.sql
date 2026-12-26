-- Nouba digitale : liste d'attente restock ou précommande sur une offre.
ALTER TABLE offers ADD COLUMN IF NOT EXISTS waitlist text NOT NULL DEFAULT '' CHECK (waitlist IN ('','restock','precommande'));

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  offer_id uuid NOT NULL,
  position bigint GENERATED ALWAYS AS IDENTITY,
  name text NOT NULL,
  phone_cipher text NOT NULL,
  phone_hash text NOT NULL,
  consent boolean NOT NULL DEFAULT false,
  token_digest text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  left_at timestamptz,
  FOREIGN KEY (shop_id, offer_id) REFERENCES offers(shop_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_one_active ON waitlist_entries (shop_id, offer_id, phone_hash) WHERE notified_at IS NULL AND left_at IS NULL;
ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON waitlist_entries;
CREATE POLICY tenant_isolation ON waitlist_entries
  USING (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid)
  WITH CHECK (current_setting('app.rls_bypass', true) = 'on' OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid);

-- Un SMS peut viser un destinataire seul (ni ticket ni avis) : liste d'attente.
DO $$
DECLARE cname text;
BEGIN
  SELECT conname INTO cname FROM pg_constraint
  WHERE conrelid = 'notifications'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%review_id%';
  IF cname IS NOT NULL THEN EXECUTE format('ALTER TABLE notifications DROP CONSTRAINT %I', cname); END IF;
  ALTER TABLE notifications ADD CONSTRAINT notifications_one_subject CHECK (ticket_id IS NULL OR review_id IS NULL);
END;
$$;
