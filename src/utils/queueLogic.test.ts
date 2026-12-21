import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIER_A_PRESETS,
  TIER_B_PRESETS,
  advanceChairQueue,
  buildMapsUrls,
  buildSlots,
  buildTvDisplaySnapshot,
  claimFlashOffer,
  computeDepartureAdvice,
  computeReviewStats,
  computeTvPairingCode,
  confirmPendingTransaction,
  createFlashOfferFromCancellation,
  createPaymentTransaction,
  defaultPerms,
  depositAmountForMetier,
  forcePriorityInQueue,
  formatSmsMessage,
  formatTvAnnouncement,
  formatWhatsAppMessage,
  getPreset,
  initials,
  markFirstWaitingAbsent,
  maskPhone,
  normalizeMoroccanPhone,
  ordinal,
  respondToQuote,
  seedState,
  shopShortSlug,
  submitReview,
  switchMetierState,
  updateTicketProof,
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
  assert.equal(initials('Atelier Ofon Tech'), 'AO');
  assert.equal(initials('Clinique Vétérinaire Anfa'), 'CV');
  assert.equal(shopShortSlug('Atelier Ofon Tech'), 'ofon-tech');
  assert.equal(shopShortSlug('Lapaire Studio Maârif'), 'lapaire-studio-maarif');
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
    visitorDetail: 'iPhone 15 · Écran',
    chairs: base.chairs.map((c) =>
      c.id === 'chaise1'
        ? { ...c, queue: [...c.queue, { id: visitorId, name: 'Amine', status: 'en_route' as const, visitor: true, phone: '0661998877', detail: 'iPhone 15 · Écran' }] }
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
  const salimId = base.chairs[0].queue[2].id;
  const res = forcePriorityInQueue(base, 'chaise1', salimId, 'Écran express (30 min)', owner, '18:06');
  assert.equal(res.next.chairs[0].queue[0].name, 'Omar');
  assert.equal(res.next.chairs[0].queue[1].name, 'Salim');
  assert.equal(res.next.chairs[0].queue[1].priorityReason, 'Écran express (30 min)');
  assert.equal(res.next.journal[0].motif, 'Écran express (30 min)');
});

test('Tier A and Tier B presets map accurately with dynamic SMS templates and sector switching', () => {
  assert.equal(TIER_A_PRESETS.length, 6);
  assert.equal(TIER_B_PRESETS.length, 4);

  const sav = getPreset('Réparation téléphone');
  assert.match(formatSmsMessage(sav, 'Atelier Ofon Tech', 'iPhone 15 · Écran'), /iPhone 15 · Écran est prêt/);

  const base = { ...seedState(), smsRemaining: 14 };
  const resto = switchMetierState(base, 'Restaurant & brunch');
  assert.equal(resto.profile.metier, 'Restaurant & brunch');
  assert.equal(resto.smsRemaining, 14);
  assert.match(resto.chairs[0].queue[0].detail ?? '', /pers\./);
  assert.equal(getPreset(resto.profile.metier).absentActionLabel, 'No-show');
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

test('WhatsApp multilingual messages and Maps/Waze URLs work across languages', () => {
  const sav = getPreset('Réparation téléphone');
  assert.match(formatWhatsAppMessage(sav, 'Atelier Ofon Tech', 'iPhone 15', 'darija', 'ready'), /wajed/);
  assert.match(formatWhatsAppMessage(sav, 'Atelier Ofon Tech', 'iPhone 15', 'bilingue', 'review'), /Chokran/);
  assert.match(formatWhatsAppMessage(sav, 'Atelier Ofon Tech', 'iPhone 15', 'francais', 'offer'), /place vient de se libérer/);

  const urls = buildMapsUrls('Maison Atlas Brunch', 'Guéliz, Marrakech');
  assert.match(urls.googleMaps, /^https:\/\/www\.google\.com\/maps\/search/);
  assert.match(urls.waze, /^https:\/\/waze\.com\/ul\?q=/);
});

test('photo proof and quote approval transition cleanly and record journal entries', () => {
  const base = seedState();
  const owner = base.members[0];
  const personId = base.chairs[0].queue[1].id;

  const saved = updateTicketProof(
    base,
    'chaise1',
    personId,
    { photoUrl: 'data:image/png;base64,abc', note: 'Écran fissuré', quoteAmountDh: 850, quoteStatus: 'en_attente', stage: 'depose' },
    owner,
    '18:10',
  );
  assert.equal(saved.next.chairs[0].queue[1].proof?.quoteAmountDh, 850);
  assert.equal(saved.next.chairs[0].queue[1].proof?.quoteStatus, 'en_attente');

  const accepted = respondToQuote(saved.next, personId, true, '18:12');
  assert.equal(accepted.next.chairs[0].queue[1].proof?.quoteStatus, 'accepte');
  assert.equal(accepted.next.chairs[0].queue[1].proof?.stage, 'diagnostic');
  assert.equal(accepted.tone, 'success');
});

test('cancellation flash offer promotes claimer and increments recoveredSlotsCount', () => {
  const base = seedState();
  const candidate = base.chairs[0].queue[2];
  const { offer, journal } = createFlashOfferFromCancellation(base, 'chaise1', 'Karim', "Aujourd'hui 18h à 19h", '4 pers.', '18:15');
  assert.ok(offer !== null);
  const withOffer = { ...base, flashOffer: offer, journal };

  const claimed = claimFlashOffer(withOffer, offer!.id, candidate.name, candidate.id, '18:16');
  assert.equal(claimed.next.flashOffer, null);
  assert.equal(claimed.next.recoveredSlotsCount, base.recoveredSlotsCount + 1);
  assert.equal(claimed.next.chairs[0].queue[1].id, candidate.id);
  assert.equal(claimed.next.chairs[0].queue[1].priorityReason, 'Créneau libéré');
});

test('smart review gating routes 4-5 stars to Google Maps and 1-3 stars privately to owner', () => {
  const base = seedState();
  const good = submitReview(base, 'Sara', 5, 'Top !', '18:20');
  assert.equal(good.routedToGoogle, true);
  assert.equal(good.next.reviews[0].channel, 'google_maps');

  const low = submitReview(good.next, 'Omar', 2, 'Attente longue', '18:22');
  assert.equal(low.routedToGoogle, false);
  assert.equal(low.next.reviews[0].channel, 'prive_patron');

  const stats = computeReviewStats(low.next.reviews);
  assert.equal(stats.privateCount, 1);
  assert.equal(stats.googleCount, 3);
  assert.ok(stats.average < 5);
});

test('Moroccan payment methods handle instant CMI and pending Cash Plus/Wafacash confirmation', () => {
  const base = seedState();
  const owner = base.members[0];

  assert.equal(depositAmountForMetier('Restaurant & brunch'), 100);
  assert.equal(depositAmountForMetier('Réparation téléphone'), 0);

  const pending = createPaymentTransaction(base, 'Pack 300 SMS', 249, 'cash_plus', owner, 300, '18:30');
  assert.equal(pending.tx.status, 'en_attente_agence');
  assert.match(pending.tx.reference, /^CP-\d{4}$/);
  assert.equal(pending.next.smsRemaining, base.smsRemaining);

  const confirmed = confirmPendingTransaction(pending.next, pending.tx.id, owner, '18:35');
  assert.equal(confirmed.next.smsRemaining, base.smsRemaining + 300);
  assert.equal(confirmed.next.transactions[0].status, 'valide');

  const instant = createPaymentTransaction(confirmed.next, 'Pack 100 SMS', 99, 'carte', owner, 100, '18:40');
  assert.equal(instant.tx.status, 'valide');
  assert.equal(instant.next.smsRemaining, confirmed.next.smsRemaining + 100);
});

test('TV display snapshot interleaves waiting tickets fairly and computes pairing code', () => {
  const base = seedState();
  const snap = buildTvDisplaySnapshot(base.chairs, 15, 5);

  assert.equal(snap.activeCalls.length, 2);
  assert.equal(snap.activeCalls[0].ticketNumber, 1);
  assert.equal(snap.totalWaiting, 3);
  // Interleaved across chairs: index 0 from Atelier 1, index 1 from Atelier 2, index 2 from Atelier 1
  assert.equal(snap.upcoming[0].chairId, 'chaise1');
  assert.equal(snap.upcoming[1].chairId, 'chaise2');
  assert.equal(snap.upcoming[2].chairId, 'chaise1');
  assert.match(snap.callSignature, /chaise1:.+\|chaise2:.+/);

  const codeA = computeTvPairingCode('Atelier Ofon Tech');
  const codeB = computeTvPairingCode('atelier ofon tech');
  assert.match(codeA, /^\d{3}-\d{3}$/);
  assert.equal(codeA, codeB);

  assert.match(formatTvAnnouncement(snap.activeCalls[0], 'darija'), /marhba f/);
  assert.match(formatTvAnnouncement(snap.activeCalls[0], 'francais'), /veuillez vous présenter/);
});
