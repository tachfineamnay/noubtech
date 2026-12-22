ALTER TABLE shops
  ADD COLUMN google_place_id text,
  ADD COLUMN google_review_url text,
  ADD COLUMN reviews_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN reviews_automatic boolean NOT NULL DEFAULT true,
  ADD COLUMN review_reminder_minutes integer NOT NULL DEFAULT 120 CHECK(review_reminder_minutes BETWEEN 1 AND 10079),
  ADD COLUMN review_reminder_sms boolean NOT NULL DEFAULT false,
  ADD COLUMN google_start_rating numeric(2,1) CHECK(google_start_rating BETWEEN 0 AND 5),
  ADD COLUMN google_start_count integer CHECK(google_start_count>=0);

CREATE TABLE review_requests (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  ticket_id uuid,
  resource_id uuid,
  actor_id uuid REFERENCES pro_users ON DELETE SET NULL,
  guest_name text,
  phone_hash text,
  reminder_phone_cipher text,
  public_digest text NOT NULL UNIQUE,
  public_cipher text NOT NULL,
  source text NOT NULL CHECK(source IN ('automatic','manual')),
  channel text NOT NULL CHECK(channel IN ('screen','whatsapp','sms','qr','link')),
  state text NOT NULL DEFAULT 'created' CHECK(state IN ('created','displayed','clicked','reminded','later','declined','expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
  displayed_at timestamptz,
  copied_at timestamptz,
  clicked_at timestamptz,
  later_at timestamptz,
  declined_at timestamptz,
  reminder_due_at timestamptz,
  reminded_at timestamptz,
  expired_at timestamptz,
  UNIQUE(shop_id,id),
  UNIQUE(shop_id,ticket_id),
  FOREIGN KEY(shop_id,ticket_id) REFERENCES tickets(shop_id,id) ON DELETE CASCADE,
  FOREIGN KEY(shop_id,resource_id) REFERENCES resources(shop_id,id)
);
CREATE INDEX review_phone_window ON review_requests(shop_id,phone_hash,created_at DESC);
CREATE INDEX review_due ON review_requests(reminder_due_at) WHERE reminded_at IS NULL AND declined_at IS NULL AND clicked_at IS NULL;
CREATE INDEX review_inbox_scope ON review_requests(shop_id,resource_id,created_at DESC);

CREATE TABLE private_feedback (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL,
  review_id uuid NOT NULL,
  ticket_id uuid,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE(shop_id,review_id),
  FOREIGN KEY(shop_id,review_id) REFERENCES review_requests(shop_id,id) ON DELETE CASCADE,
  FOREIGN KEY(shop_id,ticket_id) REFERENCES tickets(shop_id,id) ON DELETE CASCADE
);

ALTER TABLE notifications
  ALTER COLUMN ticket_id DROP NOT NULL,
  ADD COLUMN review_id uuid,
  ADD COLUMN recipient_cipher text,
  ADD FOREIGN KEY(shop_id,review_id) REFERENCES review_requests(shop_id,id) ON DELETE CASCADE,
  ADD UNIQUE(shop_id,review_id,event),
  ADD CHECK ((ticket_id IS NOT NULL) <> (review_id IS NOT NULL));
