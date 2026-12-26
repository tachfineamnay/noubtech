-- Qrib : découverte de proximité, ouverte zone par zone par l'administration.
ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS district text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lat double precision CHECK (lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS lng double precision CHECK (lng BETWEEN -180 AND 180),
  ADD COLUMN IF NOT EXISTS qrib_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS google_rating numeric(2,1) CHECK (google_rating BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS google_rating_count integer CHECK (google_rating_count >= 0),
  ADD COLUMN IF NOT EXISTS google_rating_at timestamptz,
  ADD COLUMN IF NOT EXISTS sponsored_until timestamptz;

-- Villes et quartiers en minuscules ; aucune donnée propre à un commerce.
CREATE TABLE IF NOT EXISTS qrib_zones (
  city text NOT NULL,
  district text NOT NULL,
  open boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (city, district)
);
CREATE TABLE IF NOT EXISTS qrib_requests (
  id uuid PRIMARY KEY,
  city text NOT NULL,
  district text NOT NULL,
  query text NOT NULL,
  phone_cipher text,
  created_at timestamptz NOT NULL DEFAULT now()
);
