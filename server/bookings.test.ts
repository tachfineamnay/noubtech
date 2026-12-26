import test from 'node:test';
import assert from 'node:assert/strict';
import { sameClock, slots } from './bookings';
import { migrate } from './db';
import type { Resource, Shop } from './model';
import { testDatabase } from './testing';

const shop = { id: '00000000-0000-4000-8000-000000000001', nouba_enabled: true, closed: false, capacity: 1,
  opens: '00:00', closes: '23:59', slot_minutes: 30, days: [0, 1, 2, 3, 4, 5, 6] } as unknown as Shop;
const resources = [{ id: '00000000-0000-4000-8000-000000000002', available: true }] as unknown as Resource[];
const localTime = (date: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' }).format(date);

test('R06 : créneaux au changement de jour, à l’heure du Maroc', async t => {
  const { owner: db, close } = await testDatabase();
  t.after(close);
  await migrate(db);
  const first = async (now: string, overrides: Partial<Shop> = {}) =>
    localTime((await slots(db, { ...shop, ...overrides } as Shop, resources, new Date(now)))[0].starts_at);

  // Maroc à GMT depuis le 20/09/2026 ; UTC+1 avant.
  assert.equal(localTime(new Date('2026-12-24T12:00:00Z')), '2026-12-24 12:00');
  assert.ok(await sameClock(db, new Date('2026-12-24T12:00:00Z')));
  assert.ok(await sameClock(db, new Date('2026-07-15T12:00:00Z')));
  assert.equal(await sameClock({ query: async () => ({ rows: [{ local: '2026-12-24 13:00' }] as never }) }, new Date('2026-12-24T12:00:00Z')), false);

  assert.equal(await first('2026-12-24T23:50:00Z'), '2026-12-25 00:00');
  assert.equal(await first('2026-12-25T00:10:00Z'), '2026-12-25 00:30');
  // En UTC+1, 23:10 UTC est déjà le lendemain au Maroc.
  assert.equal(await first('2026-07-15T23:10:00Z'), '2026-07-16 00:30');
  // Vendredi fermé : après minuit, le premier créneau est celui de samedi.
  assert.equal(await first('2026-12-25T00:10:00Z', { days: [0, 1, 2, 3, 4, 6], opens: '09:00', closes: '18:00' }), '2026-12-26 09:00');
  // Dernier créneau de la journée passé : on enchaîne sur le lendemain.
  assert.equal(await first('2026-12-24T17:30:00Z', { opens: '09:00', closes: '18:00' }), '2026-12-25 09:00');
});
