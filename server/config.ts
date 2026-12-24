import 'dotenv/config';
import { z } from 'zod';
const endpoint = z.url().refine(value => /^(http|https):\/\//i.test(value));
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  APP_URL: endpoint.default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  APP_SECRET: z.string().min(32),
  DATA_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
  OTP_HTTP_URL: endpoint.optional(),
  OTP_HTTP_TOKEN: z.string().min(1).optional(),
  PUSH_HTTP_URL: endpoint.optional(),
  PUSH_HTTP_TOKEN: z.string().min(1).optional(),
  WA_HTTP_URL: endpoint.optional(),
  WA_HTTP_TOKEN: z.string().min(1).optional(),
  SMS_HTTP_URL: endpoint.optional(),
  SMS_HTTP_TOKEN: z.string().min(1).optional(),
  WEBHOOK_SECRET: z.string().min(24).optional(),
  SMS_UNIT_COST_CENTS: z.coerce.number().int().min(0).max(100000).default(100),
  WA_UNIT_COST_CENTS: z.coerce.number().int().min(0).max(100000).default(60),
  WELCOME_SMS: z.coerce.number().int().min(0).max(100).default(5),
  ADMIN_PHONES: z.string().default(''),
  TRUST_PROXY: z.enum(['0','1']).default('0'),
  DEMO_MODE: z.enum(['0','1']).default('0'),
  ADS_ENABLED: z.enum(['0','1']).default('0'),
  RUN_JOBS: z.enum(['0','1']).default('1'),
});
export type Config = z.infer<typeof schema>;
export function config(input: NodeJS.ProcessEnv = process.env): Config {
  const environment = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== ''));
  if (environment.NODE_ENV === 'test') environment.DATA_KEY ??= 'a0'.repeat(32);
  const values = schema.parse(environment);
  if (new URL(values.APP_URL).origin !== values.APP_URL.replace(/\/$/, '')) throw new Error('APP_URL doit être une origine');
  if (values.NODE_ENV === 'production' &&
      (!values.OTP_HTTP_URL?.startsWith('https://') || !values.OTP_HTTP_TOKEN ||
       !values.APP_URL.startsWith('https://') || new Set(values.APP_SECRET).size < 12 || new Set(values.DATA_KEY).size < 12))
    throw new Error('En production, configurer HTTPS, le fournisseur OTP et un APP_SECRET aléatoire');
  if (values.NODE_ENV === 'production' && values.SMS_HTTP_URL && (!values.SMS_HTTP_URL.startsWith('https://') || !values.SMS_HTTP_TOKEN)) throw new Error('Le fournisseur SMS de production requiert HTTPS et un jeton.');
  if (values.NODE_ENV === 'production' && values.PUSH_HTTP_URL && (!values.PUSH_HTTP_URL.startsWith('https://') || !values.PUSH_HTTP_TOKEN)) throw new Error('Le fournisseur Push de production requiert HTTPS et un jeton.');
  if (values.NODE_ENV === 'production' && values.WA_HTTP_URL && (!values.WA_HTTP_URL.startsWith('https://') || !values.WA_HTTP_TOKEN)) throw new Error('Le fournisseur WhatsApp de production requiert HTTPS et un jeton.');
  if (values.NODE_ENV === 'production' && values.WEBHOOK_SECRET && new Set(values.WEBHOOK_SECRET).size < 12) throw new Error('WEBHOOK_SECRET insuffisamment aléatoire en production.');
  return values;
}
