import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { worksAt } from './estimate';
import type { Schedule } from './model';

test('V2 planning : horaires de ressource, changement de créneau, archivage et transfert de propriété', async t => {
  // Lundi 4 janvier 2027 à 10:00 (Casablanca = UTC+1).
  const monday = new Date('2027-01-04T09:00:00Z');
  const schedule: Schedule = { week: { 1: [['09:00', '12:00'], ['14:00', '18:00']] }, exceptions: { '2027-01-11': [] } };
  assert.equal(worksAt({ schedule }, monday), true);
  assert.equal(worksAt({ schedule }, new Date('2027-01-04T12:00:00Z')), false);
  assert.equal(worksAt({ schedule }, new Date('2027-01-11T09:00:00Z')), false);
  assert.equal(worksAt({ schedule: {} }, monday), true);

  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', { ...commerceFixture('Planning V2', 'coiffeur', ['Chaise 1', 'Chaise 2']),
    services: [{ name: 'Coupe', minutes: 25 }, { name: 'Barbe', minutes: 15 }] }, owner), 201);
  const pro = '/pro/' + shop.slug, pub = '/public/' + shop.slug;
  const snapshot = async () => json(await h.request(pub));
  let data = await snapshot();
  const [first, second] = data.resources;
  const coupe = data.services.find((s: any) => s.name === 'Coupe');
  const barbe = data.services.find((s: any) => s.name === 'Barbe');

  // Deux clients, la dernière place d'un créneau : le second changement est refusé et l'ancien créneau reste.
  const mine = data.slots.filter((s: any) => s.resource_id === first.id);
  const book = async (name: string, phone: string, slot: string) => json(await h.request(pub + '/tickets',
    { name, phone, serviceId: coupe.id, resourceId: first.id, slot }), 201);
  const a = await book('Amal', '+212611000001', mine[0].starts_at);
  const b = await book('Badr', '+212611000002', mine[1].starts_at);
  await h.request(pro + '/catalog/archive', { kind: 'resource', id: second.id, archived: true }, owner);
  await json(await h.request(`${pub}/t/${a.token}/reschedule`, { slot: mine[2].starts_at }));
  assert.equal((await h.request(`${pub}/t/${b.token}/reschedule`, { slot: mine[2].starts_at })).status, 409);
  const kept = await json(await h.request(`${pub}/t/${b.token}`));
  assert.equal(kept.ticket.reservation.starts_at, mine[1].starts_at);
  await json(await h.request(`${pro}/tickets/${b.id}/reschedule`, { slot: mine[3].starts_at }, owner));

  // Archivage : plus proposé, historique intact, refusé tant qu'un ticket est en cours.
  data = await snapshot();
  assert.equal(data.resources.length, 1);
  assert.equal((await h.request(pro + '/catalog/archive', { kind: 'resource', id: first.id, archived: true }, owner)).status, 409);
  assert.equal((await h.request(pro + '/catalog/archive', { kind: 'service', id: coupe.id, archived: true }, owner)).status, 409);
  assert.equal((await h.request(pro + '/catalog/archive', { kind: 'service', id: barbe.id, archived: true }, owner)).status, 204);
  const catalog = await json(await h.request(pro + '/catalog', undefined, owner));
  assert.equal(catalog.services.filter((s: any) => s.archived).length, 1);
  assert.equal((await h.request(pro + '/catalog/archive', { kind: 'service', id: barbe.id, archived: false }, owner)).status, 204);

  // Un jour fermé pour la ressource retire ses créneaux et signale les réservations existantes sans les annuler.
  const day = mine[1].starts_at.slice(0, 10);
  const saved = await json(await h.request(`${pro}/resources/${first.id}/schedule`, { exceptions: { [day]: [] } }, owner));
  assert.ok(saved.conflicts.length >= 1);
  assert.ok(!(await snapshot()).slots.some((s: any) => s.starts_at.startsWith(day + 'T12')));

  // Transfert de propriété : proposition, acceptation unique, ancien propriétaire devenu gérant.
  const heirPhone = '+212699000111';
  const invite = await json(await h.request(pro + '/team/invite', { phone: heirPhone, role: 'employee' }, owner), 201);
  const heir = await h.login(heirPhone);
  await json(await h.request('/invitation/' + invite.url.split('/').pop(), {}, heir));
  const member = (await json(await h.request(pro + '/team', undefined, owner))).members.find((m: any) => m.role === 'employee');
  assert.equal((await h.request(pro + '/ownership', { userId: member.user_id }, heir)).status, 403);
  await json(await h.request(pro + '/ownership', { userId: member.user_id }, owner), 201);
  assert.equal((await json(await h.request(pro, undefined, heir))).ownershipOffered, true);
  assert.equal((await h.request(pro + '/ownership/accept', {}, owner)).status, 404);
  await json(await h.request(pro + '/ownership/accept', {}, heir));
  assert.equal((await h.request(pro + '/ownership/accept', {}, heir)).status, 404);
  assert.equal((await json(await h.request(pro, undefined, heir))).member.role, 'owner');
  assert.equal((await json(await h.request(pro, undefined, owner))).member.role, 'manager');
});
