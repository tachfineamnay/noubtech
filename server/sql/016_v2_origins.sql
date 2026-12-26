-- Sources de commande V2 : annuaire Qrib, saisie manuelle et boutiques connectées.
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_origin_check;
ALTER TABLE tickets ADD CONSTRAINT tickets_origin_check
  CHECK (origin IN ('counter','onsite_qr','remote','whatsapp','instagram','qrib','manual','shopify','woocommerce'));
