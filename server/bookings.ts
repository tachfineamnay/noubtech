import { one, type Connection } from './db';
import { HttpError } from './http';
import type { Resource, Shop } from './model';
import { resourceCanServe, worksAt } from './estimate';

const tz = 'Africa/Casablanca';
const dayFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
/** Heure du Maroc identique dans Node et PostgreSQL : sinon les créneaux sont décalés (retour à GMT le 20/09/2026, absent des anciens tzdata). */
export async function sameClock(db: Connection, now = new Date()) {
  const row = await one<{local:string}>(db,"SELECT to_char($1::timestamptz AT TIME ZONE 'Africa/Casablanca','YYYY-MM-DD HH24:MI') AS local",[now]);
  return row!.local === new Intl.DateTimeFormat('sv-SE',{timeZone:tz,dateStyle:'short',timeStyle:'short'}).format(now);
}
export type Slot = {starts_at:Date;ends_at:Date;resource_id:string;available:number};

export async function slots(db: Connection, shop: Shop, resources: Resource[], now: Date, serviceId?: string | string[]) {
  // PRD §13 : même lorsque Daba est en pause ou hors horaires, la réservation Men be3d reste possible
  // sur les créneaux futurs des ressources disponibles et compétentes (sauf fermeture définitive `closed`).
  if (!shop.nouba_enabled || shop.closed) return [];
  // La pause en cours d'une ressource ne ferme pas ses créneaux futurs : son planning est vérifié créneau par créneau.
  const eligible = resources.filter(resource => serviceId ? resourceCanServe({...resource, offShift: false}, serviceId) : resource.available !== false);
  if (!eligible.length) return [];
  const rows = await db.query<{starts_at:Date;ends_at:Date;day:number}>(`
    WITH periods AS (
      SELECT (((($1::date + n) + $2::time) + p * $4::int * interval '1 minute') AT TIME ZONE 'Africa/Casablanca') AS starts_at,
             (((($1::date + n) + $2::time) + (p+1) * $4::int * interval '1 minute') AT TIME ZONE 'Africa/Casablanca') AS ends_at,
             extract(dow FROM $1::date+n) AS day
      FROM generate_series(0,6) n
      CROSS JOIN generate_series(0, floor(extract(epoch FROM ($3::time-$2::time))/60/$4::int)::int-1) p
    ) SELECT * FROM periods WHERE starts_at>$5 AND day=ANY($6::int[]) ORDER BY starts_at`,
    [dayFormatter.format(now),shop.opens,shop.closes,shop.slot_minutes,now,shop.days]);
  const existing = await db.query<{resource_id:string;starts_at:Date;ends_at:Date}>(`
    SELECT r.resource_id,r.starts_at,r.ends_at FROM reservations r JOIN tickets t ON t.shop_id=r.shop_id AND t.id=r.ticket_id
    WHERE r.shop_id=$1 AND r.ends_at>$2::timestamptz AND t.status NOT IN ('cancelled','no_show','absent')`,[shop.id,now]);
  const available: Slot[] = [];
  for (const slot of rows.rows) {
    const start = new Date(slot.starts_at);
    const end = new Date(slot.ends_at);
    for (const resource of eligible) {
      if (!worksAt(resource, start, end)) continue;
      const occupied = existing.rows.filter(row => row.resource_id === resource.id && new Date(row.starts_at)<end && new Date(row.ends_at)>start).length;
      if (occupied < shop.capacity) available.push({starts_at:start,ends_at:end,resource_id:resource.id,available:shop.capacity-occupied});
    }
  }
  return available;
}
export async function reservation(db: Connection, shop: Shop, ticketId: string) {
  return one<Omit<Slot,'available'>>(db,'SELECT resource_id,starts_at,ends_at FROM reservations WHERE shop_id=$1 AND ticket_id=$2',[shop.id,ticketId]);
}
export async function reservedLoad(db: Connection, shop: Shop, now: Date) {
  const result = await db.query<{resource_id:string;load:number}>(`
    SELECT r.resource_id, count(*)::int*$3::int AS load FROM reservations r JOIN tickets t ON t.id=r.ticket_id AND t.shop_id=r.shop_id
    WHERE r.shop_id=$1 AND t.status='reserved' AND r.ends_at>$2::timestamptz
    AND r.starts_at <= $2::timestamptz + $3::int * interval '1 minute'
    GROUP BY r.resource_id`,[shop.id,now,shop.avg_minutes]);
  return Object.fromEntries(result.rows.map(row => [row.resource_id,row.load]));
}
export async function confirmWindow(db: Connection, shop: Shop, ticketId: string, now: Date) {
  const slot = await reservation(db,shop,ticketId);
  if (!slot || now.getTime() < new Date(slot.starts_at).getTime() - shop.checkin_minutes*60000 ||
      now.getTime() > new Date(slot.starts_at).getTime() + shop.no_show_minutes*60000)
    throw new HttpError(409,`Le check-in ouvre ${shop.checkin_minutes} minutes avant le créneau et ferme après le délai de présence.`);
}
