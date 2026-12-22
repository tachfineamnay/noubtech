-- Mission A01 : complétude produit alignée sur les 9 décisions du PRD définitif.
-- Additive et idempotente. Compatible PostgreSQL 17 et PGlite.
-- Contenu :
--   1. Offre commerce (free / premium) — publicité strictement interdite en premium.
--   2. Activation indépendante des modules Nouba / Wajed (Avis Daba déjà via reviews_enabled).
--   3. Statut 'called' séparé de 'active' (horodatage called_at distinct de started_at).
--   4. Motif de priorité forcée (tickets.priority_reason).
--   5. Table de liaison ticket_services (prestations distinctes sur ticket universel) avec RLS fail-closed.

ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','premium')),
  ADD COLUMN IF NOT EXISTS nouba_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS wajed_enabled boolean NOT NULL DEFAULT false;

-- Rétrocompatibilité des commerces existants : alignement initial sur mode et achats packs.
UPDATE shops
SET
  nouba_enabled = (mode = 'nouba'),
  wajed_enabled = (mode = 'wajed')
WHERE nouba_enabled = true AND wajed_enabled = false AND mode = 'wajed';

UPDATE shops s
SET plan = 'premium'
WHERE plan = 'free'
  AND EXISTS (
    SELECT 1 FROM sms_movements m
    WHERE m.shop_id = s.id AND m.kind = 'pack'
  );

UPDATE advertisements a
SET enabled = false
FROM shops s
WHERE s.id = a.shop_id AND s.plan = 'premium' AND a.enabled = true;

-- Ajout du statut 'called' et des colonnes called_at / priority_reason sur tickets.
ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS called_at timestamptz,
  ADD COLUMN IF NOT EXISTS priority_reason text;

DO $$
DECLARE
  cname text;
BEGIN
  SELECT conname INTO cname
  FROM pg_constraint
  WHERE conrelid = 'tickets'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%route%active%';
  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE tickets DROP CONSTRAINT %I', cname);
  END IF;
END;
$$;

ALTER TABLE tickets
  ADD CONSTRAINT tickets_status_check CHECK (
    status IN (
      'route','present','late','called','active','done','absent','cancelled',
      'deposited','waiting','soon','ready','picked_up','unclaimed','reserved','no_show'
    )
  );

-- Prestations distinctes rattachées au ticket universel (tickets.service_id reste la prestation principale).
CREATE TABLE IF NOT EXISTS ticket_services (
  shop_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  service_id uuid NOT NULL,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 480),
  PRIMARY KEY (shop_id, ticket_id, service_id),
  FOREIGN KEY (shop_id, ticket_id) REFERENCES tickets(shop_id, id) ON DELETE CASCADE,
  FOREIGN KEY (shop_id, service_id) REFERENCES services(shop_id, id)
);
CREATE INDEX IF NOT EXISTS ticket_services_ticket_pos ON ticket_services (shop_id, ticket_id, position);

INSERT INTO ticket_services (shop_id, ticket_id, service_id, position, duration_minutes)
SELECT t.shop_id, t.id, t.service_id, 0, s.minutes
FROM tickets t
JOIN services s ON s.shop_id = t.shop_id AND s.id = t.service_id
ON CONFLICT (shop_id, ticket_id, service_id) DO NOTHING;

-- Isolation RLS fail-closed alignée sur P00/P01/P06.
ALTER TABLE ticket_services ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON ticket_services;
CREATE POLICY tenant_isolation ON ticket_services
  USING (
    current_setting('app.rls_bypass', true) = 'on'
    OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.rls_bypass', true) = 'on'
    OR shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid
  );
