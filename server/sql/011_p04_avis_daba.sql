-- Mission P04 : Avis Daba (distinction explicite composeur WhatsApp ouvert,
-- envoi confirmé, clic Google et avis Google réellement constaté manuellement).
-- Aucun scraping, aucun review gating, aucune récompense.

ALTER TABLE review_requests
  ADD COLUMN IF NOT EXISTS whatsapp_opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS observed_at timestamptz,
  ADD COLUMN IF NOT EXISTS observed_by uuid REFERENCES pro_users ON DELETE SET NULL;
