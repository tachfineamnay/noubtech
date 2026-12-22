CREATE TABLE ticket_requests (
  shop_id uuid NOT NULL,
  request_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  actor_id uuid REFERENCES pro_users,
  token_cipher text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(shop_id,request_id),
  FOREIGN KEY(shop_id,ticket_id) REFERENCES tickets(shop_id,id) ON DELETE CASCADE
);
