import { z } from 'zod';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Config } from './config';
import type { Mode, Pattern, Presence, Status, TicketOrigin } from '../shared/templates';

export const roles = ['owner','manager','secretary','employee','viewer'] as const;
export type Role = typeof roles[number];
export const permissions = ['numbers','pause','reservations','priority','team','sms'] as const;
export type Permission = typeof permissions[number];
export type Rights = Record<Permission, boolean>;
export type Member = {role: Role; permissions: Partial<Rights>; resource_id: string|null};
export function rights(member: Member): Rights {
  const full = member.role === 'owner' || member.role === 'manager';
  const secretary = member.role === 'secretary';
  const defaults: Rights = { numbers: full || secretary, pause: full, reservations: full || secretary, priority: full, team: full, sms: full };
  if (member.role === 'owner') return defaults;
  if (member.role === 'viewer') return {numbers:false,pause:false,reservations:false,priority:false,team:false,sms:false};
  return {...defaults, ...member.permissions};
}
export function resourceScope(member: Member) {
  return member.role === 'employee' ? member.resource_id : null;
}
export const uuid = z.uuid();
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64);
export const tokenInput = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const text = (max: number) => z.string().trim().min(1).max(max);
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const queueWaiting: Status[] = ['route','present','late','called','deposited','waiting'];
export const inProgress: Status[] = ['active','soon'];

export type ShopPlan = 'free' | 'premium';
export type Shop = {
  id:string; slug:string; name:string; city:string; whatsapp:string; template:string; mode:Mode; pattern:Pattern;
  plan:ShopPlan; nouba_enabled:boolean; wajed_enabled:boolean;
  avg_minutes:number; opens:string; closes:string; days:number[]; slot_minutes:number; capacity:number;
  paused:boolean; closed:boolean; self_drop:boolean; call_policy:'present'|'confirm'; accent:string; appearance:string;
  logo:string|null; revision:string|number; sms_balance:number; sms_reserved?:number; notify_turn:boolean; pickup_minutes:number;
  reminder_minutes:number; no_show_minutes:number; booking_reminder_minutes:number; demo:boolean;
  google_place_id:string|null; google_review_url:string|null; reviews_enabled:boolean; reviews_automatic:boolean;
  review_reminder_minutes:number; review_reminder_sms:boolean; google_start_rating:string|null; google_start_count:number|null;
  checkin_minutes:number; cod_enabled:boolean; district:string; lat:number|null; lng:number|null; qrib_visible:boolean;
  google_rating:string|null; google_rating_count:number|null; loyalty_every:number; loyalty_reward:string; delay_positions:number; max_delays:number; absent_requeue_positions:number; max_absences:number; protect_slots:boolean;
};
export type Intervals = [string, string][];
export type Schedule = {week?: Record<string, Intervals>; exceptions?: Record<string, Intervals>};
export type Resource = {id:string; name:string; available?:boolean; skills?:string[]|null; schedule?:Schedule; offShift?:boolean};
export type Service = {id:string; name:string; minutes:number};
export type Ticket = {
  id:string; shop_id:string; resource_id:string; service_id:string; mode:Mode|'cod'; lang:'fr'|'darija'|'ar'; name:string; phone_cipher:string|null;
  phone_hash:string|null; consent:boolean; detail:Record<string,string>; status:Status; presence:Presence;
  origin:TicketOrigin; template_id:string|null; template_version:number; version:number; priority:boolean;
  priority_reason:string|null;
  delay_count:number; absent_count:number;
  pickup_attempts:number; pickup_locked_until:Date|null; pickup_used_at:Date|null; pickup_override_reason:string|null;
  public_digest:string|null; access_expires_at:Date|null; pickup_digest:string|null; pickup_cipher:string|null;
  history:Partial<Record<Status,string>>; created_at:Date; queued_at:Date|null; called_at:Date|null; started_at:Date|null;
  finished_at:Date|null; ready_at:Date|null;
};
export function encrypt(config: Config, value: string, purpose: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.DATA_KEY, 'hex'), nonce);
  cipher.setAAD(Buffer.from(purpose));
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64url');
}
export function decrypt(config: Config, value: string, purpose: string) {
  const data = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.DATA_KEY, 'hex'), data.subarray(0, 12));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}
