-- N05 : plusieurs parcours distincts autorisés pour un même numéro (limite appliquée par l'API).
DROP INDEX IF EXISTS ticket_one_active_per_phone;
CREATE INDEX IF NOT EXISTS ticket_phone_lookup ON tickets (shop_id, phone_hash) WHERE phone_hash IS NOT NULL;
