import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { currentUser, type User } from './auth';
import type { Config } from './config';
import { one, setTenant, type Connection } from './db';
import { HttpError, phone } from './http';
import { clock, type Member, type Resource, type Service, type Shop, text } from './model';
import { ACTIVE_STATUSES, templates } from '../shared/templates';

export const accents = ['indigo','azur','ocean','prune'] as const;
const appearances = ['soft','flat','bento'] as const;
export const settingsFields = {
  opens: clock, closes: clock,
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7).transform(days => Array.from(new Set(days))),
  slot_minutes: z.number().int().min(10).max(240),
  capacity: z.number().int().min(1).max(20),
  self_drop: z.boolean(), call_policy: z.enum(['present','confirm']),
  accent: z.enum(accents), appearance: z.enum(appearances),
  notify_turn: z.boolean(), pickup_minutes: z.number().int().min(10).max(10080),
  reminder_minutes: z.number().int().min(1).max(10080), no_show_minutes: z.number().int().min(1).max(120),
  booking_reminder_minutes: z.number().int().min(0).max(1440),
  checkin_minutes: z.number().int().min(0).max(240),
  cod_enabled: z.boolean(),
  loyalty_every: z.number().int().min(0).max(100),
  loyalty_reward: z.string().trim().max(120),
  district: z.string().trim().max(80),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  qrib_visible: z.boolean(),
  google_rating: z.number().min(0).max(5).nullable(),
  google_rating_count: z.number().int().min(0).max(10_000_000).nullable(),
  delay_positions: z.number().int().min(0).max(20),
  max_delays: z.number().int().min(0).max(5),
  absent_requeue_positions: z.number().int().min(0).max(20),
  max_absences: z.number().int().min(1).max(5),
  protect_slots: z.boolean(),
  nouba_enabled: z.boolean(),
  wajed_enabled: z.boolean(),
  reviews_enabled: z.boolean(),
};
const nameInputs = { name: text(80), city:text(80), whatsapp: text(40).transform(phone) };
const scheduleDefaults = {opens:'09:00',closes:'19:00',days:[1,2,3,4,5,6],slot_minutes:60,capacity:1,
  self_drop:false,call_policy:'present' as const,accent:'indigo' as const,appearance:'soft' as const,
  notify_turn:false,pickup_minutes:1440,reminder_minutes:120,no_show_minutes:15,booking_reminder_minutes:0,
  delay_positions:2,max_delays:1,absent_requeue_positions:2,max_absences:1,protect_slots:true};
const servicesInput = z.array(z.object({name:text(60),minutes:z.number().int().min(1).max(480)})).min(1).max(20)
  .refine(items => new Set(items.map(item => item.name.toLowerCase())).size === items.length);
export const shopInput = z.object({
  ...nameInputs,
  template: z.string().refine(key => Object.hasOwn(templates,key)),
  avg_minutes: z.number().int().min(1).max(480),
  resources: z.array(text(50)).min(1).max(20).refine(items => new Set(items.map(item => item.toLowerCase())).size === items.length),
  services: servicesInput,
  settings: z.object(settingsFields).partial().default({}),
});
export const shopSettings = z.object({...nameInputs, ...settingsFields, avg_minutes:z.number().int().min(1).max(480),
  logo:z.string().max(450000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/).nullable(),
}).partial();

export async function addShop(tx: Connection, user: User, input: z.infer<typeof shopInput>, credits: number, demo = false) {
  const id = randomUUID();
  const base = input.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,46).replace(/-$/,'') || 'commerce';
  const slug = ['pro','api','demo','admin','t','invitation','assets','nouveau','qrib'].includes(base) ? `commerce-${base}` : base;
  const pattern = templates[input.template].pattern;
  const defaultNouba = pattern === 'nouba';
  const values = {
    ...scheduleDefaults,
    nouba_enabled: defaultNouba,
    wajed_enabled: !defaultNouba,
    reviews_enabled: false,
    ...input.settings,
  };
  if (values.opens >= values.closes) throw new HttpError(400,'La fermeture doit suivre l’ouverture.');
  const fields = ['id','name','city','whatsapp','template','pattern','mode','avg_minutes','sms_balance','demo', ...Object.keys(values)];
  const primaryMode = defaultNouba
    ? (values.nouba_enabled || !values.wajed_enabled ? 'nouba' : 'wajed')
    : (values.wajed_enabled || !values.nouba_enabled ? 'wajed' : 'nouba');
  const args = [id,input.name,input.city,input.whatsapp,input.template,pattern,primaryMode,input.avg_minutes,credits,demo,...Object.values(values)];
  let created: Shop | undefined;
  for (const candidate of [slug, `${slug}-${id.slice(0,8)}`]) {
    created = await one<Shop>(tx, `INSERT INTO shops (slug,${fields.join(',')}) VALUES (${[candidate,...args].map((_,index) => '$'+(index+1)).join(',')})
      ON CONFLICT (slug) DO NOTHING RETURNING *`, [candidate,...args]);
    if (created) break;
  }
  if (!created) throw new HttpError(409,'Le lien du commerce est déjà utilisé.');
  await setTenant(tx,id);
  await tx.query(`INSERT INTO members (shop_id,user_id,role) VALUES ($1,$2,'owner')`, [id,user.id]);
  for (const name of input.resources) await tx.query('INSERT INTO resources (id,shop_id,name) VALUES ($1,$2,$3)',[randomUUID(),id,name]);
  for (const service of input.services) await tx.query('INSERT INTO services VALUES ($1,$2,$3,$4)',[randomUUID(),id,service.name,service.minutes]);
  if (credits) await tx.query(`INSERT INTO sms_movements (shop_id,delta,kind,reference,actor_id) VALUES ($1,$2,'activation','activation',$3)`,[id,credits,user.id]);
  await log(tx,id,user.id,null,'création');
  return created;
}
/** Résout le commerce et y limite la transaction `tx` (RLS) ; les tables tenant restent vides hors transaction. */
export async function shopBySlug(tx: Connection, slug: string, lock = false) {
  const shop = await one<Shop>(tx, 'SELECT * FROM shops WHERE slug=$1' + (lock ? ' FOR UPDATE' : ''), [slug]);
  if (!shop) throw new HttpError(404,'Commerce introuvable.');
  await setTenant(tx,shop.id);
  return shop;
}
export async function access(tx: Connection, config: Config, req: Request, slug: string, options: {write?:boolean;lock?:boolean} = {}) {
  const user = await currentUser(tx, config, req);
  let shop = await shopBySlug(tx,slug);
  const membership = () => one<Member>(tx,`SELECT role,permissions,resource_id FROM members WHERE shop_id=$1 AND user_id=$2 AND active`,[shop.id,user.id]);
  let member = await membership();
  if (member && options.lock) {
    shop = await shopBySlug(tx,slug,true);
    member = await membership();
  }
  if (!member) throw new HttpError(404,'Commerce introuvable.');
  if (options.write && member.role === 'viewer') throw new HttpError(403,'Accès en lecture seule.');
  return {user,member,shop};
}
export function visibleShop(shop: Shop) {
  const {id,slug,name,city,whatsapp,template,mode,pattern,plan,nouba_enabled,wajed_enabled,reviews_enabled,accent,appearance,logo,paused,closed,self_drop,opens,closes,days,cod_enabled} = shop;
  return {id,slug,name,city,whatsapp,template,mode,pattern,plan,nouba_enabled,wajed_enabled,reviews_enabled,accent,appearance,logo,paused,closed,self_drop,opens,closes,days,cod_enabled};
}
/** L'appelant verrouille le commerce : aucun ticket ne peut apparaître entre le comptage et la mise à jour. */
export async function assertModulesFree(tx: Connection, shop: Shop, next: {nouba_enabled?:boolean;wajed_enabled?:boolean}) {
  for (const mode of ['nouba','wajed'] as const) {
    if (!shop[`${mode}_enabled`] || next[`${mode}_enabled`] !== false) continue;
    const row = await one<{count:number}>(tx,'SELECT count(*)::int AS count FROM tickets WHERE shop_id=$1 AND mode=$2 AND status=ANY($3::text[])',
      [shop.id,mode,ACTIVE_STATUSES]);
    if (row!.count) throw new HttpError(409,`Impossible de désactiver ${mode === 'nouba' ? 'Nouba' : 'Wajed'} : ${row!.count} ticket(s) encore en cours.`,'ACTIVE_TICKETS');
  }
}
export async function catalog(db: Connection, shopId: string) {
  const {rows: resources} = await db.query<Resource>('SELECT id,name,available,skills,schedule FROM resources WHERE shop_id=$1 AND archived_at IS NULL ORDER BY name,id',[shopId]);
  const {rows: services} = await db.query<Service>('SELECT id,name,minutes FROM services WHERE shop_id=$1 AND archived_at IS NULL ORDER BY name,id',[shopId]);
  return {resources,services};
}
export async function log(tx: Connection, shop: string, actor: string|null, ticket: string|null, action: string, meta: Record<string, unknown> = {}) {
  await tx.query('INSERT INTO actions (shop_id,actor_id,ticket_id,action,meta) VALUES ($1,$2,$3,$4,$5)',[shop,actor,ticket,action,meta]);
}
export async function touch(tx: Connection, shop: string) {
  await tx.query('UPDATE shops SET revision=revision+1 WHERE id=$1',[shop]);
}
const local = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function openNow(shop: Shop, now = new Date()) {
  const parts = Object.fromEntries(local.formatToParts(now).map(({type,value}) => [type,value]));
  const day = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.weekday);
  const time = parts.hour+':'+parts.minute;
  return !shop.closed && shop.days.includes(day) && time >= shop.opens && time < shop.closes;
}
