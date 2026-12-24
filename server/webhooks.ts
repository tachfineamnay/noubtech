import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Config } from './config';
import { bypassRls, one, type Database } from './db';
import { HttpError, route } from './http';
import { settleIntent } from './notifications';

const webhookPayload = z.object({
  eventId: z.string().min(1).max(160),
  providerId: z.string().min(1).max(200),
  outcome: z.enum(['sent', 'delivered', 'failed']),
});

export function signWebhookBody(secret: string, rawBody: string | Buffer): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

function verifySignature(secret: string, rawBody: Buffer, provided: string | undefined): boolean {
  if (!provided || !/^[a-f0-9]{64}$/i.test(provided)) return false;
  const expected = Buffer.from(signWebhookBody(secret, rawBody), 'hex');
  const received = Buffer.from(provided, 'hex');
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}

export function webhookRoutes(db: Database, config: Config) {
  const router = Router();
  router.post(
    '/webhooks/notifications/:provider',
    route(async (req: Request & { rawBody?: Buffer }, res) => {
      if (!config.WEBHOOK_SECRET) {
        throw new HttpError(503, 'Webhook non configuré.');
      }
      const provider = z.enum(['push', 'whatsapp', 'sms']).parse(req.params.provider);
      const rawBody = req.rawBody;
      if (!rawBody || !verifySignature(config.WEBHOOK_SECRET, rawBody, req.get('x-noubtech-signature'))) {
        throw new HttpError(401, 'Signature webhook invalide.');
      }

      const input = webhookPayload.parse(req.body);
      const intent = await one<{ id: string; shop_id: string }>(
        bypassRls(db),
        `SELECT id, shop_id FROM notification_intents
         WHERE provider_name = $1 AND provider_id = $2
         ORDER BY created_at DESC LIMIT 1`,
        [provider, input.providerId],
      );

      const inserted = await one<{ event_id: string }>(
        db,
        `INSERT INTO notification_webhook_events (provider, event_id, intent_id, outcome)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (provider, event_id) DO NOTHING
         RETURNING event_id`,
        [provider, input.eventId, intent?.id ?? null, input.outcome],
      );
      if (!inserted) {
        res.json({ ok: true, duplicate: true });
        return;
      }

      if (intent) {
        await settleIntent(db, config, {
          shopId: intent.shop_id,
          intentId: intent.id,
          outcome: input.outcome,
          providerId: input.providerId,
        });
      }

      res.json({ ok: true, duplicate: false, matched: Boolean(intent) });
    }),
  );
  return router;
}
