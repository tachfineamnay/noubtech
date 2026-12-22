CREATE TABLE shops (
  id uuid PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  city text NOT NULL,
  whatsapp text NOT NULL,
  template text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('nouba','wajed')),
  pattern text NOT NULL CHECK (pattern IN ('nouba','wajed','commande','resultat')),
  avg_minutes integer NOT NULL CHECK (avg_minutes BETWEEN 1 AND 480),
  opens text NOT NULL,
  closes text NOT NULL,
  days integer[] NOT NULL,
  slot_minutes integer NOT NULL,
  capacity integer NOT NULL,
  paused boolean NOT NULL DEFAULT false,
  closed boolean NOT NULL DEFAULT false,
  self_drop boolean NOT NULL DEFAULT false,
  call_policy text NOT NULL DEFAULT 'present' CHECK (call_policy IN ('present','confirm')),
  accent text NOT NULL DEFAULT 'indigo',
  appearance text NOT NULL DEFAULT 'soft',
  logo text,
  revision bigint NOT NULL DEFAULT 1,
  sms_balance integer NOT NULL DEFAULT 0 CHECK (sms_balance>=0),
  notify_turn boolean NOT NULL DEFAULT false,
  pickup_minutes integer NOT NULL DEFAULT 1440,
  reminder_minutes integer NOT NULL DEFAULT 120,
  no_show_minutes integer NOT NULL DEFAULT 15,
  booking_reminder_minutes integer NOT NULL DEFAULT 0,
  demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE resources (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (shop_id,id),
  UNIQUE (shop_id,name)
);
CREATE TABLE services (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  name text NOT NULL,
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 480),
  UNIQUE (shop_id,id),
  UNIQUE (shop_id,name)
);
CREATE TABLE members (
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES pro_users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','manager','secretary','employee','viewer')),
  permissions jsonb NOT NULL DEFAULT '{}',
  resource_id uuid,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(shop_id,user_id),
  FOREIGN KEY(shop_id,resource_id) REFERENCES resources(shop_id,id)
);
CREATE TABLE tickets (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  resource_id uuid NOT NULL,
  service_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('nouba','wajed')),
  name text NOT NULL,
  phone_cipher text,
  consent boolean NOT NULL DEFAULT false,
  detail jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL CHECK (status IN ('route','present','late','active','done','absent','cancelled','deposited','waiting','soon','ready','picked_up','unclaimed','reserved','no_show')),
  priority boolean NOT NULL DEFAULT false,
  public_digest text UNIQUE,
  pickup_digest text,
  pickup_cipher text,
  history jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  ready_at timestamptz,
  UNIQUE(shop_id,id),
  FOREIGN KEY(shop_id,resource_id) REFERENCES resources(shop_id,id),
  FOREIGN KEY(shop_id,service_id) REFERENCES services(shop_id,id)
);
CREATE INDEX ticket_queue ON tickets(shop_id,resource_id,status,priority DESC,created_at);
CREATE INDEX ticket_history ON tickets(shop_id,service_id,finished_at DESC);
CREATE TABLE actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shops ON DELETE CASCADE,
  actor_id uuid REFERENCES pro_users ON DELETE SET NULL,
  ticket_id uuid,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(shop_id,ticket_id) REFERENCES tickets(shop_id,id) ON DELETE CASCADE
);
CREATE INDEX action_history ON actions(shop_id,id DESC);
CREATE TABLE advertisements (
  shop_id uuid PRIMARY KEY REFERENCES shops ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  title text NOT NULL,
  body text NOT NULL
);
