import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceChairQueue,
  buildSlots,
  computeDepartureAdvice,
  defaultPerms,
  forcePriorityInQueue,
  initials,
  markFirstWaitingAbsent,
  maskPhone,
  normalizeMoroccanPhone,
  ordinal,
  seedState,
  shopShortSlug,
  validateManualName,
  validateMemberInvite,
  validateTicketForm,
  waitRange,
} from './queueLogic';

test('waitRange produces honest increasing range and never inverted bounds', () => {
  const [l0, h0] = waitRange(0, 25);
  assert.equal(l0, 0);
  assert.ok(h0 > l0);

  const [l1, h1] = waitRange(1, 25);
  const [l3, h3] = waitRange(3, 25);
  assert.ok(l1 > 0 && h1 > l1);
  assert.ok(l3 > l1 && h3 > h1);
});

test('ordinal formats French positions correctly', () => {
  assert.equal(ordinal(1), '1er');
  assert.equal(ordinal(2), '2e');
  assert.equal(ordinal(5), '5e');
});

test('maskPhone hides middle digits and normalizeMoroccanPhone handles 06/07', () => {
  assert.equal(maskPhone('06 61 12 34 56'), '06 ** ** 34 56');
  assert.equal(normalizeMoroccanPhone('06 61 12 34 56'), '+212661123456');
  assert.equal(normalizeMoroccanPhone('0770112233'), '+212770112233');
  assert.equal(normalizeMoroccanPhone('00212661123456'), '+212661123456');
});

test('initials and shopShortSlug handle French/Moroccan shop names', () => {
  assert.equal(initials('Salon Yassine'), 'SY');
  assert.equal(initials('Cabinet Dr. Amine'), 'CD');
  assert.equal(shopShortSlug('Salon Yassine'), 'yassine');
  assert.equal(shopShortSlug('Barber Atlas'), 'barber-atlas');
});

test('computeDepartureAdvice switches to urgent when wait <= distance', () => {
  const calm = computeDepartureAdvice(30, 10);
  assert.equal(calm.urgent, false);
  assert.equal(calm.minutesUntilLeave, 20);
  assert.match(calm.message, /20 minutes/);

  const urgent = computeDepartureAdvice(15, 20);
  assert.equal(urgent.urgent, true);
  assert.equal(urgent.minutesUntilLeave, 0);
  assert.match(urgent.message, /Pars daba/);
});

test('advanceChairQueue promotes next client and triggers SMS strictly once at index 1', () => {
  const base = seedState();
  const owner = base.members[0];
  const visitorId = 'vis-123';
  const withVisitor = {
    ...base,
    visitorId,
    visitorName: 'Amine',
    chairs: base.chairs.map((c) =>
      c.id === 'chaise1'
        ? { ...c, queue: [...c.queue, { id: visitorId, name: 'Amine', status: 'en_route' as const, visitor: true, phone: '0661998877' }] }
        : c,
    ),
  };

  // Waiting before click: [Youssef (0), Salim (1), Amine (2)] -> click Suivant promotes Youssef
  // Waiting after click: [Salim (0), Amine (1)] -> SMS triggers!
  const step1 = advanceChairQueue(withVisitor, 'chaise1', owner, '18:00');
  assert.equal(step1.next.chairs[0].queue[0].name, 'Youssef');
  assert.equal(step1.next.chairs[0].queue[0].status, 'en_cours');
  assert.equal(step1.next.smsSent, true);
  assert.equal(step1.next.smsVisible, true);
  assert.equal(step1.next.smsRemaining, 19);

  // Second click promotes Salim -> SMS must NOT decrement twice
  const step2 = advanceChairQueue(step1.next, 'chaise1', owner, '18:10');
  assert.equal(step2.next.chairs[0].queue[0].name, 'Salim');
  assert.equal(step2.next.smsRemaining, 19);

  // Third click promotes Amine -> status en_cours
  const step3 = advanceChairQueue(step2.next, 'chaise1', owner, '18:20');
  assert.equal(step3.next.chairs[0].queue[0].id, visitorId);
  assert.equal(step3.next.chairs[0].queue[0].status, 'en_cours');

  // Fourth click finishes Amine -> visitorDone = true, smsVisible = false
  const step4 = advanceChairQueue(step3.next, 'chaise1', owner, '18:35');
  assert.equal(step4.next.visitorDone, true);
  assert.equal(step4.next.smsVisible, false);
});

test('markFirstWaitingAbsent removes first waiting person and preserves en_cours', () => {
  const base = seedState();
  const owner = base.members[0];
  const res = markFirstWaitingAbsent(base, 'chaise1', owner, '18:05');
  assert.equal(res.next.chairs[0].queue[0].name, 'Omar');
  assert.equal(res.next.chairs[0].queue[1].name, 'Salim');
  assert.equal(res.tone, 'warning');
});

test('forcePriorityInQueue moves target ahead of other waiting clients and logs motif', () => {
  const base = seedState();
  const owner = base.members[0];
  const res = forcePriorityInQueue(base, 'chaise1', 'salim', 'Urgence', owner, '18:06');
  assert.equal(res.next.chairs[0].queue[0].name, 'Omar');
  assert.equal(res.next.chairs[0].queue[1].name, 'Salim');
  assert.equal(res.next.chairs[0].queue[1].priorityReason, 'Urgence');
  assert.equal(res.next.journal[0].motif, 'Urgence');
});

test('defaultPerms enforces role boundaries', () => {
  assert.equal(defaultPerms('proprietaire').voirNumeros, true);
  assert.equal(defaultPerms('secretaire').voirNumeros, false);
  assert.equal(defaultPerms('secretaire').pause, true);
  assert.equal(defaultPerms('employe').pause, false);
  assert.equal(defaultPerms('employe').reservations, false);
  assert.equal(defaultPerms('lecture').priorite, false);
});

test('buildSlots and validators enforce expected constraints', () => {
  const slots = buildSlots('9h', '21h', '1 heure');
  assert.equal(slots.length, 3);
  assert.match(slots[2], /^Demain 9h/);

  assert.ok(validateManualName('') !== null);
  assert.equal(validateManualName('Hamza'), null);
  assert.ok(validateTicketForm('A') !== null);
  assert.equal(validateTicketForm('Karim'), null);
  assert.ok(validateMemberInvite('Ali', '0612') !== null);
  assert.equal(validateMemberInvite('Ali', '06 61 12 34 56'), null);
});
