ALTER TABLE tickets ADD COLUMN queued_at timestamptz;
UPDATE tickets SET queued_at=created_at WHERE status<>'reserved';
CREATE INDEX ticket_queue_order ON tickets(shop_id,resource_id,status,priority DESC,queued_at,id);
