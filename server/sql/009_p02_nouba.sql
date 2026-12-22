-- Mission P02 : file hybride Nouba, affectation par disponibilité/compétence,
-- retards/absences avec repositionnement configurable, créneaux protégés
-- et prévention DB de la double affectation active sur une même ressource.

ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS available boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS skills uuid[];

ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS delay_positions integer NOT NULL DEFAULT 2 CHECK (delay_positions BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS max_delays integer NOT NULL DEFAULT 1 CHECK (max_delays BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS absent_requeue_positions integer NOT NULL DEFAULT 2 CHECK (absent_requeue_positions BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS max_absences integer NOT NULL DEFAULT 1 CHECK (max_absences BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS protect_slots boolean NOT NULL DEFAULT true;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS delay_count integer NOT NULL DEFAULT 0 CHECK (delay_count >= 0),
  ADD COLUMN IF NOT EXISTS absent_count integer NOT NULL DEFAULT 0 CHECK (absent_count >= 0);

-- Garde DB contre la double affectation active sur une même ressource.
CREATE UNIQUE INDEX IF NOT EXISTS ticket_one_active_per_resource
  ON tickets (shop_id, resource_id)
  WHERE status = 'active';
