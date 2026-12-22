import { one, type Connection, type Database } from './db';
import { HttpError } from './http';

export type LedgerEntryType = 'topup' | 'reserve' | 'capture' | 'release' | 'adjust';
export type NotificationChannel = 'web' | 'push' | 'whatsapp' | 'sms';

export type LedgerEntry = {
  id: string;
  shop_id: string;
  entry_type: LedgerEntryType;
  amount: number;
  balance_after: number;
  reserved_after: number;
  unit_cost_cents: number;
  channel: NotificationChannel | null;
  idempotency_key: string;
  reference: string;
  pack_id: string | null;
  actor_id: string | null;
  meta: Record<string, unknown>;
  created_at: Date;
};

type ShopBalance = {
  id: string;
  sms_balance: number;
  sms_reserved: number;
  demo: boolean;
};

function assertPositiveInt(value: number, label: string) {
  if (!Number.isInteger(value) || value <= 0) throw new HttpError(400, `${label} doit être un entier strictement positif.`);
}

async function lockShopBalance(tx: Connection, shopId: string): Promise<ShopBalance> {
  const shop = await one<ShopBalance>(
    tx,
    'SELECT id, sms_balance, sms_reserved, demo FROM shops WHERE id = $1 FOR UPDATE',
    [shopId],
  );
  if (!shop) throw new HttpError(404, 'Commerce introuvable.');
  return shop;
}

async function findExisting(tx: Connection, shopId: string, idempotencyKey: string) {
  return one<LedgerEntry>(
    tx,
    'SELECT * FROM ledger_entries WHERE shop_id = $1 AND idempotency_key = $2',
    [shopId, idempotencyKey],
  );
}

/** Recharge prépayée idempotente (pack activé manuellement par l'admin). */
export async function topupCredits(
  tx: Connection,
  input: {
    shopId: string;
    credits: number;
    reference: string;
    packId: string;
    actorId: string | null;
    idempotencyKey?: string;
    meta?: Record<string, unknown>;
  },
): Promise<{ balance: number; reserved: number; available: number; added: number; duplicate: boolean }> {
  assertPositiveInt(input.credits, 'Le nombre de crédits');
  const key = input.idempotencyKey ?? `topup:${input.packId}:${input.reference}`;
  const shop = await lockShopBalance(tx, input.shopId);
  if (shop.demo) throw new HttpError(409, 'Les crédits de démonstration sont désactivés.');

  const prevPack = await one<{ pack_id: string | null }>(
    tx,
    `SELECT pack_id FROM sms_movements WHERE shop_id = $1 AND kind = 'pack' AND reference = $2`,
    [input.shopId, input.reference],
  );
  if (prevPack) {
    if (prevPack.pack_id !== input.packId) {
      throw new HttpError(409, 'Référence de paiement déjà utilisée pour un autre pack.');
    }
    return {
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
      added: 0,
      duplicate: true,
    };
  }

  const existing = await findExisting(tx, input.shopId, key);
  if (existing) {
    return {
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
      added: 0,
      duplicate: true,
    };
  }

  const nextBalance = shop.sms_balance + input.credits;
  await tx.query('UPDATE shops SET sms_balance = $2, revision = revision + 1 WHERE id = $1', [input.shopId, nextBalance]);
  await tx.query(
    `INSERT INTO sms_movements (shop_id, delta, kind, reference, pack_id, actor_id)
     VALUES ($1, $2, 'pack', $3, $4, $5)`,
    [input.shopId, input.credits, input.reference, input.packId, input.actorId],
  );
  await tx.query(
    `INSERT INTO ledger_entries
      (shop_id, entry_type, amount, balance_after, reserved_after, unit_cost_cents, channel, idempotency_key, reference, pack_id, actor_id, meta)
     VALUES ($1, 'topup', $2, $3, $4, 0, NULL, $5, $6, $7, $8, $9::jsonb)`,
    [
      input.shopId,
      input.credits,
      nextBalance,
      shop.sms_reserved,
      key,
      input.reference,
      input.packId,
      input.actorId,
      JSON.stringify(input.meta ?? {}),
    ],
  );

  return {
    balance: nextBalance,
    reserved: shop.sms_reserved,
    available: nextBalance - shop.sms_reserved,
    added: input.credits,
    duplicate: false,
  };
}

/** Réserve atomique avant tout envoi payant. Refuse si le solde disponible est insuffisant. */
export async function reserveCredits(
  tx: Connection,
  input: {
    shopId: string;
    credits: number;
    channel: NotificationChannel;
    reference: string;
    idempotencyKey: string;
    unitCostCents: number;
    meta?: Record<string, unknown>;
  },
): Promise<{ ok: boolean; duplicate?: boolean; balance: number; reserved: number; available: number }> {
  assertPositiveInt(input.credits, 'La réservation');
  const shop = await lockShopBalance(tx, input.shopId);
  const existing = await findExisting(tx, input.shopId, input.idempotencyKey);
  if (existing) {
    return {
      ok: true,
      duplicate: true,
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
    };
  }
  const available = shop.sms_balance - shop.sms_reserved;
  if (available < input.credits) {
    return { ok: false, balance: shop.sms_balance, reserved: shop.sms_reserved, available };
  }
  const nextReserved = shop.sms_reserved + input.credits;
  await tx.query('UPDATE shops SET sms_reserved = $2, revision = revision + 1 WHERE id = $1', [input.shopId, nextReserved]);
  await tx.query(
    `INSERT INTO ledger_entries
      (shop_id, entry_type, amount, balance_after, reserved_after, unit_cost_cents, channel, idempotency_key, reference, meta)
     VALUES ($1, 'reserve', $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      input.shopId,
      -input.credits,
      shop.sms_balance,
      nextReserved,
      Math.max(0, Math.trunc(input.unitCostCents)),
      input.channel,
      input.idempotencyKey,
      input.reference,
      JSON.stringify(input.meta ?? {}),
    ],
  );
  return {
    ok: true,
    balance: shop.sms_balance,
    reserved: nextReserved,
    available: shop.sms_balance - nextReserved,
  };
}

/** Capture atomique d'une réservation après acceptation fournisseur. */
export async function captureCredits(
  tx: Connection,
  input: {
    shopId: string;
    credits: number;
    channel: NotificationChannel;
    reference: string;
    idempotencyKey: string;
    unitCostCents: number;
    actorId?: string | null;
    recordLegacyMovement?: boolean;
    meta?: Record<string, unknown>;
  },
): Promise<{ applied: boolean; balance: number; reserved: number; available: number }> {
  assertPositiveInt(input.credits, 'La capture');
  const shop = await lockShopBalance(tx, input.shopId);
  const existing = await findExisting(tx, input.shopId, input.idempotencyKey);
  if (existing) {
    return {
      applied: false,
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
    };
  }
  if (shop.sms_reserved < input.credits || shop.sms_balance < input.credits) {
    throw new HttpError(409, 'Réservation insuffisante pour capture.');
  }
  const nextBalance = shop.sms_balance - input.credits;
  const nextReserved = shop.sms_reserved - input.credits;
  await tx.query(
    'UPDATE shops SET sms_balance = $2, sms_reserved = $3, revision = revision + 1 WHERE id = $1',
    [input.shopId, nextBalance, nextReserved],
  );
  if (input.recordLegacyMovement !== false) {
    await tx.query(
      `INSERT INTO sms_movements (shop_id, delta, kind, reference, actor_id)
       VALUES ($1, $2, 'envoi', $3, $4)
       ON CONFLICT (shop_id, kind, reference) DO NOTHING`,
      [input.shopId, -input.credits, input.reference, input.actorId ?? null],
    );
  }
  await tx.query(
    `INSERT INTO ledger_entries
      (shop_id, entry_type, amount, balance_after, reserved_after, unit_cost_cents, channel, idempotency_key, reference, actor_id, meta)
     VALUES ($1, 'capture', $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      input.shopId,
      -input.credits,
      nextBalance,
      nextReserved,
      Math.max(0, Math.trunc(input.unitCostCents)),
      input.channel,
      input.idempotencyKey,
      input.reference,
      input.actorId ?? null,
      JSON.stringify(input.meta ?? {}),
    ],
  );
  return { applied: true, balance: nextBalance, reserved: nextReserved, available: nextBalance - nextReserved };
}

/** Libération atomique d'une réservation (échec définitif, blocage, expiration). */
export async function releaseCredits(
  tx: Connection,
  input: {
    shopId: string;
    credits: number;
    channel: NotificationChannel;
    reference: string;
    idempotencyKey: string;
    actorId?: string | null;
    meta?: Record<string, unknown>;
  },
): Promise<{ applied: boolean; balance: number; reserved: number; available: number }> {
  assertPositiveInt(input.credits, 'La libération');
  const shop = await lockShopBalance(tx, input.shopId);
  const existing = await findExisting(tx, input.shopId, input.idempotencyKey);
  if (existing) {
    return {
      applied: false,
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
    };
  }
  if (shop.sms_reserved < input.credits) {
    return {
      applied: false,
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
    };
  }
  const nextReserved = shop.sms_reserved - input.credits;
  await tx.query('UPDATE shops SET sms_reserved = $2, revision = revision + 1 WHERE id = $1', [input.shopId, nextReserved]);
  await tx.query(
    `INSERT INTO ledger_entries
      (shop_id, entry_type, amount, balance_after, reserved_after, unit_cost_cents, channel, idempotency_key, reference, actor_id, meta)
     VALUES ($1, 'release', $2, $3, $4, 0, $5, $6, $7, $8, $9::jsonb)`,
    [
      input.shopId,
      input.credits,
      shop.sms_balance,
      nextReserved,
      input.channel,
      input.idempotencyKey,
      input.reference,
      input.actorId ?? null,
      JSON.stringify(input.meta ?? {}),
    ],
  );
  return { applied: true, balance: shop.sms_balance, reserved: nextReserved, available: shop.sms_balance - nextReserved };
}

/** Ajustement comptable manuel réservé à l'admin (interdit de descendre sous sms_reserved ou 0). */
export async function adjustCredits(
  tx: Connection,
  input: {
    shopId: string;
    delta: number;
    reason: string;
    reference: string;
    actorId: string;
    idempotencyKey?: string;
  },
): Promise<{ applied: boolean; balance: number; reserved: number; available: number }> {
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    throw new HttpError(400, 'L’ajustement doit être un entier non nul.');
  }
  const key = input.idempotencyKey ?? `adjust:${input.reference}`;
  const shop = await lockShopBalance(tx, input.shopId);
  const existing = await findExisting(tx, input.shopId, key);
  if (existing) {
    return {
      applied: false,
      balance: shop.sms_balance,
      reserved: shop.sms_reserved,
      available: shop.sms_balance - shop.sms_reserved,
    };
  }
  const nextBalance = shop.sms_balance + input.delta;
  if (nextBalance < 0 || nextBalance < shop.sms_reserved) {
    throw new HttpError(409, 'Ajustement refusé : solde insuffisant pour couvrir les crédits réservés.');
  }
  await tx.query('UPDATE shops SET sms_balance = $2, revision = revision + 1 WHERE id = $1', [input.shopId, nextBalance]);
  await tx.query(
    `INSERT INTO sms_movements (shop_id, delta, kind, reference, actor_id)
     VALUES ($1, $2, 'adjust', $3, $4)
     ON CONFLICT (shop_id, kind, reference) DO NOTHING`,
    [input.shopId, input.delta, input.reference, input.actorId],
  );
  await tx.query(
    `INSERT INTO ledger_entries
      (shop_id, entry_type, amount, balance_after, reserved_after, unit_cost_cents, channel, idempotency_key, reference, actor_id, meta)
     VALUES ($1, 'adjust', $2, $3, $4, 0, NULL, $5, $6, $7, $8::jsonb)`,
    [
      input.shopId,
      input.delta,
      nextBalance,
      shop.sms_reserved,
      key,
      input.reference,
      input.actorId,
      JSON.stringify({ reason: input.reason }),
    ],
  );
  return { applied: true, balance: nextBalance, reserved: shop.sms_reserved, available: nextBalance - shop.sms_reserved };
}

export async function getLedgerSummary(db: Database, shopId?: string) {
  const params = shopId ? [shopId] : [];
  const where = shopId ? 'WHERE shop_id = $1' : '';
  const totals = await one<{
    topup: number;
    reserve: number;
    capture: number;
    release: number;
    adjust: number;
    total_cost_cents: number;
  }>(
    db,
    `SELECT
      COALESCE(SUM(amount) FILTER (WHERE entry_type = 'topup'), 0)::int AS topup,
      COALESCE(SUM(-amount) FILTER (WHERE entry_type = 'reserve'), 0)::int AS reserve,
      COALESCE(SUM(-amount) FILTER (WHERE entry_type = 'capture'), 0)::int AS capture,
      COALESCE(SUM(amount) FILTER (WHERE entry_type = 'release'), 0)::int AS release,
      COALESCE(SUM(amount) FILTER (WHERE entry_type = 'adjust'), 0)::int AS adjust,
      COALESCE(SUM(unit_cost_cents * (-amount)) FILTER (WHERE entry_type = 'capture'), 0)::int AS total_cost_cents
     FROM ledger_entries ${where}`,
    params,
  );
  const recent = (
    await db.query<LedgerEntry & { slug?: string }>(
      shopId
        ? `SELECT id, shop_id, entry_type, amount, balance_after, reserved_after, unit_cost_cents, channel, reference, pack_id, meta, created_at
           FROM ledger_entries WHERE shop_id = $1 ORDER BY id DESC LIMIT 25`
        : `SELECT l.id, l.shop_id, s.slug, l.entry_type, l.amount, l.balance_after, l.reserved_after, l.unit_cost_cents, l.channel, l.reference, l.pack_id, l.meta, l.created_at
           FROM ledger_entries l JOIN shops s ON s.id = l.shop_id ORDER BY l.id DESC LIMIT 40`,
      params,
    )
  ).rows;
  return {
    totals: totals ?? { topup: 0, reserve: 0, capture: 0, release: 0, adjust: 0, total_cost_cents: 0 },
    recent,
  };
}
