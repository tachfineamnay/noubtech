CREATE TABLE reservations (
  ticket_id uuid PRIMARY KEY,
  shop_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  FOREIGN KEY(shop_id,ticket_id) REFERENCES tickets(shop_id,id) ON DELETE CASCADE,
  FOREIGN KEY(shop_id,resource_id) REFERENCES resources(shop_id,id)
);
CREATE INDEX reservation_capacity ON reservations(shop_id,resource_id,starts_at);
CREATE TABLE invitations (
  digest text PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  phone text NOT NULL,
  role text NOT NULL,
  permissions jsonb NOT NULL,
  resource_id uuid,
  created_by uuid NOT NULL REFERENCES pro_users,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY(shop_id,resource_id) REFERENCES resources(shop_id,id)
);
CREATE TABLE sms_packs (
  id text PRIMARY KEY,
  credits integer NOT NULL CHECK(credits>0),
  price_dh integer NOT NULL CHECK(price_dh>=0)
);
INSERT INTO sms_packs VALUES ('100',100,99),('300',300,249),('1000',1000,699);
CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  event text NOT NULL,
  body_cipher text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed','no_balance','unknown','disabled')),
  provider_id text,
  attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  FOREIGN KEY(shop_id,ticket_id) REFERENCES tickets(shop_id,id) ON DELETE CASCADE,
  UNIQUE(shop_id,ticket_id,event)
);
CREATE INDEX notification_work ON notifications(state,created_at);
CREATE TABLE sms_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  delta integer NOT NULL,
  kind text NOT NULL,
  reference text NOT NULL,
  pack_id text REFERENCES sms_packs,
  actor_id uuid REFERENCES pro_users,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(shop_id,kind,reference)
);
CREATE TABLE scans (
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  scan_day date NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY(shop_id,scan_day)
);
