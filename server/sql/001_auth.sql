CREATE TABLE pro_users (
  id uuid PRIMARY KEY,
  phone text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE otp_challenges (
  phone text PRIMARY KEY,
  digest text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);
CREATE TABLE sessions (
  digest text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES pro_users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE rate_windows (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  resets_at timestamptz NOT NULL
);
