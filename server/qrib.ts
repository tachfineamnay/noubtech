import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { openNow } from './commerce';
import type { Config } from './config';
import { bypassRls, type Database } from './db';
import { estimate } from './estimate';
import { HttpError, limit, phone, route } from './http';
import { encrypt, text, type Shop } from './model';
import { waitData } from './tickets';

const place = z.object({ city: text(80).transform(value => value.toLowerCase()), district: text(80).transform(value => value.toLowerCase()) });
const flag = z.enum(['0', '1']).optional().transform(value => value === '1');
const searchInput = place.extend({
  q: z.string().trim().max(80).default(''),
  category: z.string().trim().max(50).default(''),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  maxKm: z.coerce.number().positive().max(100).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  open: flag,
  daba: flag,
});
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

type Candidate = Shop & {
  district: string; lat: number | null; lng: number | null; google_rating: string | null; google_rating_count: number | null;
  google_rating_at: Date | null; sponsored_until: Date | null;
  offer_id: string; title: string; category: string; description: string; offer_conditions: string; price_type: string; price_mad: number | null;
  photo: string | null; waitlist: string;
};

export function qribRoutes(database: Database, config: Config) {
  const db = bypassRls(database);
  const router = Router();

  router.get('/qrib/zones', route(async (_req, res) => {
    const { rows } = await db.query('SELECT city,district FROM qrib_zones WHERE open ORDER BY city,district');
    res.json({ zones: rows });
  }));

  router.get('/qrib/search', route(async (req, res) => {
    const input = searchInput.parse(req.query);
    await limit(database, `qrib:${req.ip}`, 120, 600);
    if (!(await db.query('SELECT 1 FROM qrib_zones WHERE city=$1 AND district=$2 AND open', [input.city, input.district])).rows.length)
      throw new HttpError(404, 'Qrib n’est pas encore ouvert dans cette zone.');
    // shortcut: filtre et classement en mémoire sur 1000 offres par zone ; passer à une recherche SQL au-delà.
    const { rows } = await db.query<Candidate>(
      `SELECT s.*, o.id AS offer_id, o.title, o.category, o.description, o.conditions AS offer_conditions, o.price_type, o.price_mad, o.photo, o.waitlist
       FROM shops s JOIN offers o ON o.shop_id=s.id
       WHERE s.qrib_visible AND NOT s.demo AND lower(s.city)=$1 AND lower(s.district)=$2 AND o.active AND o.hidden_at IS NULL
       ORDER BY o.sort_order LIMIT 1000`, [input.city, input.district]);

    const now = new Date();
    const wanted = plain(input.q);
    const categories = [...new Set(rows.map(row => row.category).filter(Boolean))].sort();
    const best = new Map<string, { row: Candidate; open: boolean; km: number | null; relevance: number; sponsored: boolean; rank: number[] }>();
    for (const row of rows) {
      const relevance = !wanted ? 1 : plain(row.title).includes(wanted) ? 4 : plain(row.category).includes(wanted) ? 3
        : plain(row.name).includes(wanted) ? 2 : plain(row.description).includes(wanted) ? 1 : 0;
      const open = !row.closed && !row.paused && openNow(row, now);
      const km = input.lat !== undefined && input.lng !== undefined && row.lat !== null && row.lng !== null
        ? distanceKm({ lat: input.lat, lng: input.lng }, { lat: row.lat, lng: row.lng }) : null;
      const rating = row.google_rating === null ? null : Number(row.google_rating);
      if (row.closed || !relevance
        || input.category && row.category !== input.category
        || input.open && !open
        || input.daba && !(open && !row.waitlist)
        || input.maxKm !== undefined && (km === null || km > input.maxKm)
        || input.maxPrice !== undefined && (row.price_mad === null || row.price_mad > input.maxPrice)
        || input.minRating !== undefined && (rating === null || rating < input.minRating)) continue;
      // Un sponsorisé fermé perd sa mise en avant : il n'est jamais présenté comme disponible.
      const sponsored = open && Boolean(row.sponsored_until && row.sponsored_until > now);
      const completeness = [row.photo, row.description, row.offer_conditions, rating].filter(Boolean).length;
      const rank = [Number(sponsored), relevance, Number(open), -(km ?? 1000), rating ?? 0, completeness];
      const current = best.get(row.id);
      if (!current || compare(rank, current.rank) < 0) best.set(row.id, { row, open, km, relevance, sponsored, rank });
    }
    const results = [];
    for (const { row, open, km, sponsored } of [...best.values()].sort((a, b) => compare(a.rank, b.rank)).slice(0, 30)) {
      let wait: [number, number] | null = null;
      if (open && row.nouba_enabled) {
        const data = await waitData(db, row, now);
        wait = estimate({ ...data, service: { id: 'default', name: '', minutes: row.avg_minutes }, paused: false, now, lastPassage: data.lastPassage }).start;
      }
      results.push({
        slug: row.slug, shop: row.name, district: row.district, logo: row.logo, offerId: row.offer_id, title: row.title, category: row.category,
        priceType: row.price_type, priceMad: row.price_mad, photo: row.photo, open, sponsored, distanceKm: km === null ? null : Math.round(km * 10) / 10,
        wait, rating: row.google_rating === null ? null : Number(row.google_rating), ratingCount: row.google_rating_count,
        ratingDate: row.google_rating_at, waitlist: row.waitlist,
      });
    }
    res.json({ results, categories });
  }));

  router.post('/qrib/requests', route(async (req, res) => {
    const input = place.extend({ q: text(80), phone: z.string().trim().max(40).transform(value => value ? phone(value) : '').default('') }).parse(req.body);
    await limit(database, `qrib-request:${req.ip}`, 5, 3600);
    await db.query('INSERT INTO qrib_requests (id,city,district,query,phone_cipher) VALUES ($1,$2,$3,$4,$5)',
      [randomUUID(), input.city, input.district, input.q, input.phone ? encrypt(config, input.phone, 'qrib-request') : null]);
    res.status(201).json({ ok: true });
  }));
  return router;
}
function compare(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}
