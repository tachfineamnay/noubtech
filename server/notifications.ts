import { translate } from '../shared/i18n';
import { randomUUID } from 'node:crypto';
import type { Config } from './config';
import { forTenant, one, withTenant, type Connection, type Database } from './db';
import {
  captureCredits,
  releaseCredits,
  reserveCredits,
  type NotificationChannel,
} from './ledger';
import { decrypt, encrypt, type Shop, type Ticket } from './model';
import { buildAdapters, channelUnitCost, type ProviderAdapters, type ProviderResult } from './providers';
import { templates } from '../shared/templates';

const ESCALATING_EVENTS = new Set([
  'ticket.ready',
  'ticket.near_ready',
  'ticket.called',
  'ticket.approaching',
  'ticket.stagnation_reminder',
  'ticket.booking_reminder',
  'cod.confirmee',
  'cod.expediee',
  'cod.livraison',
]);

const CASCADE_ORDER: NotificationChannel[] = ['web', 'push', 'whatsapp', 'sms'];

type OutboxRow = {
  id: string;
  shop_id: string;
  ticket_id: string;
  event_type: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  attempts: number;
};

export type IntentRow = {
  id: string;
  shop_id: string;
  ticket_id: string | null;
  review_id: string | null;
  outbox_id: string | null;
  event_type: string;
  idempotency_key: string;
  target_channel: NotificationChannel;
  attempted_channels: string[];
  state: string;
  priority: number;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  deadline_at: Date;
  leased_at: Date | null;
  lease_owner: string | null;
  provider_name: string | null;
  provider_id: string | null;
  reserved_credits: number;
  captured_credits: number;
  cost_cents: number;
  simulated: boolean;
  last_error: string | null;
  body_cipher: string | null;
  created_at: Date;
  updated_at: Date;
};

type Prefs = {
  web_enabled: boolean;
  push_enabled: boolean;
  push_endpoint_cipher: string | null;
  whatsapp_enabled: boolean;
  sms_enabled: boolean;
  quiet_until: Date | null;
};

export async function setNotificationPreferences(
  tx: Connection,
  config: Config,
  input: {
    shopId: string;
    ticketId: string;
    pushEnabled?: boolean;
    pushEndpoint?: string;
    whatsappEnabled?: boolean;
    smsEnabled?: boolean;
    quietUntil?: Date | null;
  },
) {
  const endpointCipher =
    input.pushEndpoint !== undefined
      ? encrypt(config, input.pushEndpoint, `push:${input.ticketId}`)
      : null;
  await tx.query(
    `INSERT INTO notification_preferences
      (shop_id, ticket_id, web_enabled, push_enabled, push_endpoint_cipher, whatsapp_enabled, sms_enabled, quiet_until, updated_at)
     VALUES ($1, $2, true, COALESCE($3, false), $4, COALESCE($5, false), COALESCE($6, false), $7, now())
     ON CONFLICT (shop_id, ticket_id) DO UPDATE SET
       push_enabled = COALESCE($3, notification_preferences.push_enabled),
       push_endpoint_cipher = COALESCE($4, notification_preferences.push_endpoint_cipher),
       whatsapp_enabled = COALESCE($5, notification_preferences.whatsapp_enabled),
       sms_enabled = COALESCE($6, notification_preferences.sms_enabled),
       quiet_until = CASE WHEN $7::timestamptz IS NULL THEN notification_preferences.quiet_until ELSE $7 END,
       updated_at = now()`,
    [
      input.shopId,
      input.ticketId,
      input.pushEnabled ?? null,
      endpointCipher,
      input.whatsappEnabled ?? null,
      input.smsEnabled ?? null,
      input.quietUntil ?? null,
    ],
  );
}

function buildMessage(config: Config, shop: Shop, ticket: Ticket, eventType: string): string {
  const pickup =
    ticket.pickup_cipher && (eventType === 'ticket.ready' || eventType === 'ticket.stagnation_reminder')
      ? ' ' + translate(ticket.lang, 'Code de retrait : {code}.', { code: decrypt(config, ticket.pickup_cipher, `pickup:${ticket.id}`) })
      : '';
  const bodyByEvent: Record<string, string> = {
    'ticket.created': 'Votre ticket est actif. Suivez-le en direct.',
    'ticket.called': 'C’est votre tour. Daba !',
    'ticket.approaching': 'Votre tour approche. Qreb dourk !',
    'ticket.near_ready': 'Votre dépôt sera bientôt disponible. Chwiya !',
    'ticket.ready': translate(ticket.lang, '{template} Wajed !', { template: translate(ticket.lang, templates[shop.template].sms) }),
    'ticket.stagnation_reminder': 'Votre dépôt vous attend au comptoir.',
    'ticket.booking_reminder': 'Votre créneau approche.',
    'ticket.completed': 'Merci de votre visite.',
    'cod.recue': 'Votre commande est reçue. Ouvrez votre lien pour confirmer l’adresse.',
    'cod.confirmee': 'Votre commande est confirmée.',
    'cod.preparation': 'Votre commande est en préparation.',
    'cod.expediee': 'Votre commande est expédiée.',
    'cod.livraison': 'Votre commande est en cours de livraison.',
    'cod.livree': 'Votre commande est livrée. Merci !',
    'cod.refusee': 'Votre commande a été refusée.',
    'cod.retour': 'Le retour de votre commande est enregistré.',
    'ticket.rescheduled': 'Votre nouveau créneau est enregistré.',
    'ticket.slot_proposed': 'Le commerce vous propose un autre créneau. Ouvrez votre lien pour répondre.',
  };
  return `${shop.name} · ${translate(ticket.lang, bodyByEvent[eventType] ?? 'Mise à jour de votre ticket.')}${pickup}`;
}

function eventPriority(eventType: string): number {
  if (eventType === 'ticket.ready' || eventType === 'ticket.called') return 3;
  if (eventType === 'ticket.near_ready' || eventType === 'ticket.approaching') return 2;
  if (eventType === 'ticket.stagnation_reminder' || eventType === 'ticket.booking_reminder') return 1;
  return 0;
}

function eventDeadlineInterval(eventType: string): string {
  if (eventType === 'ticket.stagnation_reminder') return '6 hours';
  if (eventType === 'ticket.ready') return '4 hours';
  return '2 hours';
}

/** Consomme un événement pending de ticket_outbox et crée un intent durable idempotent. */
export async function processOutboxOnce(db: Database, config: Config): Promise<boolean> {
  const outbox = await db.transaction(async tx => {
    const row = await one<OutboxRow>(
      tx,
      `SELECT id, shop_id, ticket_id, event_type, idempotency_key, payload, attempts
       FROM ticket_outbox
       WHERE state = 'pending' AND available_at <= now()
       ORDER BY created_at, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    if (!row) return null;
    await tx.query(
      `UPDATE ticket_outbox SET state = 'processing', attempts = attempts + 1 WHERE id = $1`,
      [row.id],
    );
    return row;
  });
  if (!outbox) return false;
  db = forTenant(db, outbox.shop_id);

  try {
    await db.transaction(async tx => {
      const shop = await one<Shop>(tx, 'SELECT * FROM shops WHERE id = $1', [outbox.shop_id]);
      const ticket = await one<Ticket>(tx, 'SELECT * FROM tickets WHERE shop_id = $1 AND id = $2', [
        outbox.shop_id,
        outbox.ticket_id,
      ]);
      if (!shop || !ticket) {
        await tx.query(`UPDATE ticket_outbox SET state = 'dispatched', dispatched_at = now() WHERE id = $1`, [outbox.id]);
        return;
      }

      const id = randomUUID();
      const message = buildMessage(config, shop, ticket, outbox.event_type);
      const intentKey = `outbox:${outbox.idempotency_key}`;
      await tx.query(
        `INSERT INTO notification_intents
          (id, shop_id, ticket_id, outbox_id, event_type, idempotency_key, target_channel, priority, deadline_at, body_cipher)
         VALUES ($1, $2, $3, $4, $5, $6, 'web', $7, now() + $8::interval, $9)
         ON CONFLICT (shop_id, idempotency_key) DO NOTHING`,
        [
          id,
          shop.id,
          ticket.id,
          outbox.id,
          outbox.event_type,
          intentKey,
          eventPriority(outbox.event_type),
          eventDeadlineInterval(outbox.event_type),
          encrypt(config, message, `intent:${id}`),
        ],
      );
      await tx.query(
        `UPDATE ticket_outbox SET state = 'dispatched', dispatched_at = now() WHERE id = $1`,
        [outbox.id],
      );
    });
  } catch (error) {
    const failed = outbox.attempts + 1 >= 5;
    await db.query(
      `UPDATE ticket_outbox
       SET state = $2, available_at = now() + ($3 * interval '10 seconds')
       WHERE id = $1`,
      [outbox.id, failed ? 'failed' : 'pending', Math.pow(2, outbox.attempts)],
    );
    console.warn('Traitement outbox', outbox.id, error instanceof Error ? error.name : '');
  }
  return true;
}

function resolveChannelConsent(
  channel: NotificationChannel,
  ticket: Ticket | null,
  prefs: Prefs | null,
): { allowed: boolean; target?: string; note?: string } {
  if (channel === 'web') return { allowed: true, target: 'web' };
  if (prefs?.quiet_until && new Date(prefs.quiet_until).getTime() > Date.now()) {
    return { allowed: false, note: 'quiet_hours' };
  }
  if (channel === 'push') {
    if (!prefs?.push_enabled || !prefs.push_endpoint_cipher) return { allowed: false, note: 'no_consent' };
    return { allowed: true, target: 'push' };
  }
  if (!ticket || !ticket.phone_cipher) return { allowed: false, note: 'no_phone' };
  if (channel === 'whatsapp') {
    if (!prefs?.whatsapp_enabled) return { allowed: false, note: 'no_consent' };
    return { allowed: true, target: 'phone' };
  }
  const smsOk = prefs ? prefs.sms_enabled || ticket.consent : ticket.consent;
  if (!smsOk) return { allowed: false, note: 'no_consent' };
  return { allowed: true, target: 'phone' };
}

function nextRetryDelaySeconds(attempts: number): number {
  return Math.min(300, 5 * Math.pow(2, Math.max(0, attempts - 1)));
}

/** Exécute un intent durable avec cascade Web > Push > WhatsApp officiel > SMS, bail et ledger atomique. */
export async function dispatchIntentOnce(
  db: Database,
  config: Config,
  opts?: { adapters?: ProviderAdapters; workerId?: string; allowDemo?: boolean; forceEscalate?: boolean },
): Promise<boolean> {
  const workerId = opts?.workerId ?? `worker:${process.pid}`;
  const adapters = opts?.adapters ?? buildAdapters(config);

  const leased = await db.transaction(async tx => {
    const row = await one<IntentRow>(
      tx,
      `SELECT * FROM notification_intents
       WHERE state = 'pending' AND next_attempt_at <= now()
       ORDER BY priority DESC, created_at, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    if (!row) return null;

    if (new Date(row.deadline_at).getTime() <= Date.now()) {
      if (row.reserved_credits > 0) {
        await releaseCredits(tx, {
          shopId: row.shop_id,
          credits: row.reserved_credits,
          channel: row.target_channel,
          reference: row.id,
          idempotencyKey: `intent:${row.id}:release:expired:${row.attempts}`,
          meta: { reason: 'deadline_expired' },
        });
      }
      await tx.query(
        `UPDATE notification_intents
         SET state = 'expired', reserved_credits = 0, leased_at = NULL, lease_owner = NULL,
             last_error = 'Deadline dépassée.', updated_at = now()
         WHERE id = $1`,
        [row.id],
      );
      return null;
    }

    const updated = await one<IntentRow>(
      tx,
      `UPDATE notification_intents
       SET state = 'leased', leased_at = now(), lease_owner = $2, attempts = attempts + 1, updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [row.id, workerId],
    );
    return updated;
  });

  if (!leased) return false;
  db = forTenant(db, leased.shop_id);

  const context = await db.transaction(async tx => {
    const shop = await one<Shop>(tx, 'SELECT * FROM shops WHERE id = $1', [leased.shop_id]);
    const ticket = leased.ticket_id
      ? await one<Ticket>(tx, 'SELECT * FROM tickets WHERE shop_id = $1 AND id = $2', [leased.shop_id, leased.ticket_id])
      : null;
    const prefs = leased.ticket_id
      ? await one<Prefs>(tx, 'SELECT * FROM notification_preferences WHERE shop_id = $1 AND ticket_id = $2', [
          leased.shop_id,
          leased.ticket_id,
        ])
      : null;
    return { shop, ticket, prefs };
  });

  if (!context.shop) {
    await db.query(
      `UPDATE notification_intents SET state = 'failed', last_error = 'Commerce introuvable.', leased_at = NULL, lease_owner = NULL, updated_at = now() WHERE id = $1`,
      [leased.id],
    );
    return true;
  }

  const attemptsLog = [...leased.attempted_channels];
  const needsEscalation = opts?.forceEscalate || ESCALATING_EVENTS.has(leased.event_type);

  // Canal Web gratuit toujours tenté en premier si non encore tenté.
  if (!attemptsLog.some(item => item.startsWith('web:'))) {
    attemptsLog.push('web:delivered');
    await db.query('UPDATE shops SET revision = revision + 1 WHERE id = $1', [leased.shop_id]);
  }

  if (!needsEscalation) {
    await db.query(
      `UPDATE notification_intents
       SET state = 'delivered', target_channel = 'web', attempted_channels = $2,
           provider_name = 'web', provider_id = $3, leased_at = NULL, lease_owner = NULL,
           cost_cents = 0, last_error = NULL, updated_at = now()
       WHERE id = $1 AND lease_owner = $4`,
      [leased.id, attemptsLog, `web:${leased.id}`, workerId],
    );
    return true;
  }

  const startIdx = Math.max(1, CASCADE_ORDER.indexOf(leased.target_channel));
  let sawBlocked = false;
  let sawNoConsent = false;
  let sawRetryable: string | null = null;
  let sawError: string | null = null;
  const allowDemo = opts?.allowDemo ?? config.NODE_ENV === 'test';

  for (let i = startIdx; i < CASCADE_ORDER.length; i++) {
    const channel = CASCADE_ORDER[i];
    if (attemptsLog.some(item => item === `${channel}:failed` || item === `${channel}:blocked`)) continue;

    const consent = resolveChannelConsent(channel, context.ticket, context.prefs);
    if (!consent.allowed) {
      sawNoConsent = true;
      attemptsLog.push(`${channel}:skip:${consent.note}`);
      continue;
    }

    if (context.shop.demo && !allowDemo && channel !== 'push') {
      sawBlocked = true;
      attemptsLog.push(`${channel}:blocked:demo`);
      continue;
    }

    const adapter = adapters[channel];
    if (!adapter || !adapter.available) {
      sawBlocked = true;
      attemptsLog.push(`${channel}:blocked`);
      continue;
    }

    const cost = channelUnitCost(config, channel);
    let reserved = 0;

    if (cost.credits > 0) {
      const reserveKey = `intent:${leased.id}:reserve:${channel}`;
      const reservation = await db.transaction(async tx =>
        reserveCredits(tx, {
          shopId: leased.shop_id,
          credits: cost.credits,
          channel,
          reference: leased.id,
          idempotencyKey: reserveKey,
          unitCostCents: cost.cents,
          meta: { event_type: leased.event_type, attempt: leased.attempts },
        }),
      );
      if (!reservation.ok) {
        attemptsLog.push(`${channel}:no_balance`);
        await db.query(
          `UPDATE notification_intents
           SET state = 'no_balance', target_channel = $2, attempted_channels = $3,
               provider_name = $4, leased_at = NULL, lease_owner = NULL,
               last_error = 'Crédit insuffisant pour envoi payant.', updated_at = now()
           WHERE id = $1 AND lease_owner = $5`,
          [leased.id, channel, attemptsLog, adapter.name, workerId],
        );
        return true;
      }
      reserved = cost.credits;
      await db.query(
        `UPDATE notification_intents SET target_channel = $2, reserved_credits = $3, provider_name = $4, updated_at = now() WHERE id = $1`,
        [leased.id, channel, reserved, adapter.name],
      );
    }

    let to = '';
    if (channel === 'push' && context.prefs?.push_endpoint_cipher) {
      to = decrypt(config, context.prefs.push_endpoint_cipher, `push:${leased.ticket_id}`);
    } else if (context.ticket?.phone_cipher) {
      to = decrypt(config, context.ticket.phone_cipher, `phone:${leased.ticket_id}`);
    }
    const message = leased.body_cipher
      ? decrypt(config, leased.body_cipher, `intent:${leased.id}`)
      : `${context.shop.name} · Mise à jour de votre ticket.`;

    let result: ProviderResult;
    try {
      result = await adapter.send({
        channel,
        to,
        message,
        idempotencyKey: `${leased.id}:${channel}`,
      });
    } catch (error) {
      // Timeout ou réponse indéterminée : on garde la réservation et on passe en 'unknown' pour réconciliation.
      attemptsLog.push(`${channel}:unknown`);
      await db.query(
        `UPDATE notification_intents
         SET state = 'unknown', target_channel = $2, attempted_channels = $3,
             provider_name = $4, reserved_credits = $5, simulated = $6,
             leased_at = NULL, lease_owner = NULL,
             last_error = $7, updated_at = now()
         WHERE id = $1 AND lease_owner = $8`,
        [
          leased.id,
          channel,
          attemptsLog,
          adapter.name,
          reserved,
          Boolean(adapter.simulated),
          error instanceof Error ? error.message.slice(0, 180) : 'Timeout fournisseur.',
          workerId,
        ],
      );
      return true;
    }

    if (result.status === 'sent') {
      await db.transaction(async tx => {
        if (reserved > 0) {
          await captureCredits(tx, {
            shopId: leased.shop_id,
            credits: reserved,
            channel,
            reference: leased.id,
            idempotencyKey: `intent:${leased.id}:capture:${channel}`,
            unitCostCents: cost.cents,
            recordLegacyMovement: channel === 'sms',
            meta: { provider_id: result.providerId, simulated: Boolean(result.simulated) },
          });
        }
        attemptsLog.push(`${channel}:sent`);
        await tx.query(
          `UPDATE notification_intents
           SET state = 'sent', target_channel = $2, attempted_channels = $3,
               provider_name = $4, provider_id = $5, reserved_credits = 0,
               captured_credits = captured_credits + $6,
               cost_cents = cost_cents + $7, simulated = $8,
               leased_at = NULL, lease_owner = NULL, last_error = NULL, updated_at = now()
           WHERE id = $1`,
          [
            leased.id,
            channel,
            attemptsLog,
            result.providerName,
            result.providerId,
            reserved,
            reserved * cost.cents,
            Boolean(result.simulated),
          ],
        );
      });
      return true;
    }

    if (reserved > 0) {
      await db.transaction(async tx =>
        releaseCredits(tx, {
          shopId: leased.shop_id,
          credits: reserved,
          channel,
          reference: leased.id,
          idempotencyKey: `intent:${leased.id}:release:${channel}:${leased.attempts}`,
          meta: { reason: result.error },
        }),
      );
    }

    if (result.status === 'blocked') {
      sawBlocked = true;
      sawError = result.error;
      attemptsLog.push(`${channel}:blocked`);
      continue;
    }

    if (result.retryable && leased.attempts < leased.max_attempts) {
      sawRetryable = result.error;
      attemptsLog.push(`${channel}:retry`);
      const delay = nextRetryDelaySeconds(leased.attempts);
      await db.query(
        `UPDATE notification_intents
         SET state = 'pending', target_channel = $2, attempted_channels = $3,
             provider_name = $4, reserved_credits = 0, leased_at = NULL, lease_owner = NULL,
             next_attempt_at = now() + ($5 * interval '1 second'),
             last_error = $6, updated_at = now()
         WHERE id = $1`,
        [leased.id, channel, attemptsLog, result.providerName, delay, result.error],
      );
      return true;
    }

    sawError = result.error;
    attemptsLog.push(`${channel}:failed`);
  }

  // Aucun canal externe n'a accepté l'envoi : état final honnête.
  const finalState = sawBlocked ? 'blocked' : sawRetryable || sawError ? 'failed' : sawNoConsent ? 'skipped_no_consent' : 'delivered';
  await db.query(
    `UPDATE notification_intents
     SET state = $2, attempted_channels = $3, reserved_credits = 0,
         leased_at = NULL, lease_owner = NULL, last_error = $4, updated_at = now()
     WHERE id = $1`,
    [
      leased.id,
      finalState,
      attemptsLog,
      sawError ?? (finalState === 'blocked' ? 'BLOCKED: aucun fournisseur externe configuré.' : finalState === 'skipped_no_consent' ? 'Aucun consentement canal externe.' : null),
    ],
  );
  return true;
}

/** Récupération après redémarrage ou crash worker : jamais de double envoi ni de crédit perdu. */
export async function recoverStaleIntents(db: Database, leaseTimeoutSeconds = 120): Promise<number> {
  return db.transaction(async tx => {
    const stale = (
      await tx.query<IntentRow>(
        `SELECT * FROM notification_intents
         WHERE state = 'leased' AND leased_at < now() - ($1 * interval '1 second')
         FOR UPDATE`,
        [leaseTimeoutSeconds],
      )
    ).rows;
    let recovered = 0;
    for (const intent of stale) {
      if (intent.reserved_credits > 0) {
        // Un appel payant a pu partir avant le crash -> réconciliation obligatoire ('unknown').
        await tx.query(
          `UPDATE notification_intents
           SET state = 'unknown', leased_at = NULL, lease_owner = NULL,
               last_error = 'Bail expiré pendant un envoi payant : rapprochement requis.', updated_at = now()
           WHERE id = $1`,
          [intent.id],
        );
      } else if (intent.attempts >= intent.max_attempts) {
        await tx.query(
          `UPDATE notification_intents
           SET state = 'failed', leased_at = NULL, lease_owner = NULL,
               last_error = 'Bail expiré (tentatives épuisées).', updated_at = now()
           WHERE id = $1`,
          [intent.id],
        );
      } else {
        await tx.query(
          `UPDATE notification_intents
           SET state = 'pending', leased_at = NULL, lease_owner = NULL,
               next_attempt_at = now(), last_error = 'Bail expiré, replanifié.', updated_at = now()
           WHERE id = $1`,
          [intent.id],
        );
      }
      recovered++;
    }
    return recovered;
  });
}

/** Réconciliation d'un intent 'unknown' ou mise à jour par webhook authentifié. */
export async function settleIntent(
  db: Database,
  config: Config,
  input: {
    shopId: string;
    intentId: string;
    outcome: 'sent' | 'delivered' | 'failed';
    providerId?: string;
    actorId?: string | null;
  },
): Promise<boolean> {
  return withTenant(db, input.shopId, async tx => {
    await tx.query('SELECT id FROM shops WHERE id = $1 FOR UPDATE', [input.shopId]);
    const intent = await one<IntentRow>(
      tx,
      'SELECT * FROM notification_intents WHERE id = $1 AND shop_id = $2 FOR UPDATE',
      [input.intentId, input.shopId],
    );
    if (!intent) return false;
    if (!['unknown', 'sent', 'leased'].includes(intent.state)) return false;

    const cost = channelUnitCost(config, intent.target_channel);
    if (input.outcome === 'sent' || input.outcome === 'delivered') {
      if (intent.reserved_credits > 0 && intent.captured_credits === 0) {
        await captureCredits(tx, {
          shopId: intent.shop_id,
          credits: intent.reserved_credits,
          channel: intent.target_channel,
          reference: intent.id,
          idempotencyKey: `intent:${intent.id}:capture:${intent.target_channel}`,
          unitCostCents: cost.cents,
          actorId: input.actorId ?? null,
          recordLegacyMovement: intent.target_channel === 'sms',
          meta: { reconciled: Boolean(input.actorId), provider_id: input.providerId ?? intent.provider_id },
        });
      }
      await tx.query(
        `UPDATE notification_intents
         SET state = $2, provider_id = COALESCE($3, provider_id),
             captured_credits = captured_credits + reserved_credits,
             cost_cents = cost_cents + (reserved_credits * $4),
             reserved_credits = 0, leased_at = NULL, lease_owner = NULL,
             last_error = NULL, updated_at = now()
         WHERE id = $1`,
        [intent.id, input.outcome, input.providerId ?? null, cost.cents],
      );
    } else {
      if (intent.reserved_credits > 0) {
        await releaseCredits(tx, {
          shopId: intent.shop_id,
          credits: intent.reserved_credits,
          channel: intent.target_channel,
          reference: intent.id,
          idempotencyKey: `intent:${intent.id}:release:settle:${intent.attempts}`,
          actorId: input.actorId ?? null,
          meta: { reconciled: Boolean(input.actorId) },
        });
      }
      await tx.query(
        `UPDATE notification_intents
         SET state = 'failed', provider_id = COALESCE($2, provider_id),
             reserved_credits = 0, leased_at = NULL, lease_owner = NULL,
             last_error = 'Refus ou échec confirmé.', updated_at = now()
         WHERE id = $1`,
        [intent.id, input.providerId ?? null],
      );
    }
    if (input.actorId) {
      await tx.query(
        'INSERT INTO actions (shop_id, actor_id, action) VALUES ($1, $2, $3)',
        [intent.shop_id, input.actorId, `rapprochement notification · ${intent.id} · ${input.outcome}`],
      );
    }
    await tx.query('UPDATE shops SET revision = revision + 1 WHERE id = $1', [intent.shop_id]);
    return true;
  });
}
