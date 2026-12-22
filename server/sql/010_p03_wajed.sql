-- Mission P03 : Wajed sur ticket universel (code de retrait à usage unique,
-- compteur d'essais / verrouillage anti-brute-force et dérogation pro motivée).

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS pickup_attempts integer NOT NULL DEFAULT 0 CHECK (pickup_attempts >= 0),
  ADD COLUMN IF NOT EXISTS pickup_locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS pickup_used_at timestamptz,
  ADD COLUMN IF NOT EXISTS pickup_override_reason text;
