-- Langue choisie par le client, mémorisée pour les messages envoyés ensuite.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr','darija','ar'));
