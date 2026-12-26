import { Router, type Request } from 'express';
import { z } from 'zod';
import { digest } from './auth';
import { slots } from './bookings';
import { access, log, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Database } from './db';
import { worksAt } from './estimate';
import { HttpError, limit, route } from './http';
import { clock, rights, slug, tokenInput, uuid, type Member, type Schedule, type Shop, type Ticket } from './model';
import { findPublic, findTicket, reschedule, waitData } from './tickets';
import { ACTIVE_STATUSES } from '../shared/templates';
import type { Connection } from './db';

const slotInput = z.object({ slot: z.iso.datetime({ offset: true }) });
const intervals = z.array(z.tuple([clock, clock]).refine(([from, to]) => from < to, 'La fin doit suivre le début.')).max(6);
const scheduleInput = z.object({
  week: z.partialRecord(z.enum(['0', '1', '2', '3', '4', '5', '6']), intervals).optional(),
  exceptions: z.record(z.iso.date(), intervals).refine(value => Object.keys(value).length <= 60, '60 exceptions au maximum.').optional(),
});

export function planningRoutes(db: Database, config: Config) {
  const router = Router();

  router.post('/public/:shop/t/:token/reschedule', route(async (req, res) => {
    const value = tokenInput.parse(req.params.token);
    const input = slotInput.parse(req.body);
    await limit(db, `reschedule:${digest(config, 'ticket-rate', value)}`, 10, 3600);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop), true);
      const ticket = await findPublic(tx, config, shop, value);
      if (ticket.status !== 'reserved') throw new HttpError(409, 'Ce ticket ne peut plus changer de créneau.');
      await reschedule(tx, config, shop, ticket, input.slot, null);
    });
    res.json({ ok: true });
  }));

  async function proTicket(tx: Connection, req: Request, write: boolean): Promise<{ shop: Shop; member: Member; userId: string; ticket: Ticket }> {
    const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: write, write });
    if (!rights(member).reservations) throw new HttpError(403, 'Permission réservations insuffisante.');
    const ticket = await findTicket(tx, shop, uuid.parse(req.params.id), member.role === 'employee' ? member.resource_id : null);
    return { shop, member, userId: user.id, ticket };
  }

  router.get('/pro/:shop/tickets/:id/slots', route((req, res) => db.transaction(async tx => {
    const { shop, ticket } = await proTicket(tx, req, false);
    const now = new Date();
    res.json({ slots: await slots(tx, shop, (await waitData(tx, shop, now)).resources, now, [ticket.service_id]) });
  })));

  router.post('/pro/:shop/tickets/:id/reschedule', route(async (req, res) => {
    const input = slotInput.parse(req.body);
    await db.transaction(async tx => {
      const { shop, ticket, userId } = await proTicket(tx, req, true);
      await reschedule(tx, config, shop, ticket, input.slot, userId);
    });
    res.json({ ok: true });
  }));

  async function manager(tx: Connection, req: Request, write: boolean) {
    const context = await access(tx, config, req, slug.parse(req.params.shop), { lock: write, write });
    if (!['owner', 'manager'].includes(context.member.role)) throw new HttpError(403, 'Catalogue réservé au responsable.');
    return context;
  }

  router.get('/pro/:shop/catalog', route((req, res) => db.transaction(async tx => {
    const { shop } = await manager(tx, req, false);
    const { rows: resources } = await tx.query('SELECT id,name,schedule,archived_at IS NOT NULL AS archived FROM resources WHERE shop_id=$1 ORDER BY name,id', [shop.id]);
    const { rows: services } = await tx.query('SELECT id,name,archived_at IS NOT NULL AS archived FROM services WHERE shop_id=$1 ORDER BY name,id', [shop.id]);
    res.json({ resources, services });
  })));

  router.post('/pro/:shop/catalog/archive', route(async (req, res) => {
    const input = z.object({ kind: z.enum(['resource', 'service']), id: uuid, archived: z.boolean() }).parse(req.body);
    await db.transaction(async tx => {
      const { shop, user } = await manager(tx, req, true);
      const table = input.kind === 'resource' ? 'resources' : 'services';
      if (!await one(tx, `SELECT id FROM ${table} WHERE shop_id=$1 AND id=$2`, [shop.id, input.id])) throw new HttpError(404, 'Élément introuvable.');
      if (input.archived) {
        const used = input.kind === 'resource'
          ? `SELECT 1 FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND mode<>'cod' AND status=ANY($3::text[])`
          : `SELECT 1 FROM tickets t WHERE t.shop_id=$1 AND t.mode<>'cod' AND t.status=ANY($3::text[]) AND (t.service_id=$2
             OR EXISTS(SELECT 1 FROM ticket_services s WHERE s.shop_id=t.shop_id AND s.ticket_id=t.id AND s.service_id=$2))`;
        if (await one(tx, used, [shop.id, input.id, ACTIVE_STATUSES]))
          throw new HttpError(409, 'Des tickets ou réservations sont en cours : terminez-les ou déplacez-les d’abord.', 'ACTIVE_TICKETS');
        const left = await one<{ count: number }>(tx, `SELECT count(*)::int AS count FROM ${table} WHERE shop_id=$1 AND id<>$2 AND archived_at IS NULL`, [shop.id, input.id]);
        if (!left!.count) throw new HttpError(409, 'Gardez au moins un élément actif.');
      }
      await tx.query(`UPDATE ${table} SET archived_at=CASE WHEN $3 THEN now() END WHERE shop_id=$1 AND id=$2`, [shop.id, input.id, input.archived]);
      await log(tx, shop.id, user.id, null, `catalogue · ${input.archived ? 'archivé' : 'réactivé'} · ${input.id}`);
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.post('/pro/:shop/resources/:id/schedule', route(async (req, res) => {
    const input = scheduleInput.parse(req.body) as Schedule;
    const conflicts = await db.transaction(async tx => {
      const { shop, user } = await manager(tx, req, true);
      const id = uuid.parse(req.params.id);
      if (!await one(tx, 'UPDATE resources SET schedule=$3 WHERE shop_id=$1 AND id=$2 RETURNING id', [shop.id, id, input]))
        throw new HttpError(404, 'Ressource introuvable.');
      await log(tx, shop.id, user.id, null, 'planning ressource · ' + id);
      await touch(tx, shop.id);
      // Les réservations existantes ne sont jamais annulées : le responsable décide.
      const { rows } = await tx.query<{ starts_at: Date; ends_at: Date; name: string }>(
        `SELECT r.starts_at,r.ends_at,t.name FROM reservations r JOIN tickets t ON t.shop_id=r.shop_id AND t.id=r.ticket_id
         WHERE r.shop_id=$1 AND r.resource_id=$2 AND r.starts_at>now() AND t.status='reserved' ORDER BY r.starts_at`, [shop.id, id]);
      return rows.filter(row => !worksAt({ schedule: input }, row.starts_at, row.ends_at)).map(({ starts_at, name }) => ({ starts_at, name }));
    });
    res.json({ conflicts });
  }));
  return router;
}
