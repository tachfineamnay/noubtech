import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PATTERN_LIST,
  advanceWajedStage,
  buildWajedTvSnapshot,
  createWajedItem,
  defaultPatternForMetier,
  filterWajedItems,
  formatWajedMessage,
  getPublicWajedLabel,
  nextWajedCode,
  remindWajedItem,
  respondToWajedQuote,
  seedWajedItems,
  updateWajedProof,
} from './patternLogic';
import { seedState } from './queueLogic';

test('4 Noubtech patterns map default Moroccan verticals accurately', () => {
  assert.equal(PATTERN_LIST.length, 4);
  assert.equal(defaultPatternForMetier('Réparation téléphone'), 'wajed');
  assert.equal(defaultPatternForMetier('Lavage auto & detailing'), 'wajed');
  assert.equal(defaultPatternForMetier('Opticien en chaîne'), 'commande');
  assert.equal(defaultPatternForMetier('Restaurant & brunch'), 'nouba');
  assert.equal(defaultPatternForMetier('Clinique vétérinaire'), 'nouba');
});

test('nextWajedCode generates unique prefixed pickup codes per pattern', () => {
  const seq = { wajed: 105, commande: 204, resultat: 304 };
  const w = nextWajedCode('wajed', seq);
  assert.equal(w.code, 'W-106');
  const c = nextWajedCode('commande', w.nextSeq);
  assert.equal(c.code, 'C-205');
  const r = nextWajedCode('resultat', c.nextSeq);
  assert.equal(r.code, 'R-305');
});

test('Wajed lifecycle progresses depose -> en_cours -> pret -> recupere and sends alert once at pret', () => {
  const base = { ...seedState(), pattern: 'wajed' as const };
  const owner = base.members[0];

  const created = createWajedItem(
    base,
    { name: 'Nadia', detail: 'iPhone 14 · Batterie', phone: '0661223344', quoteAmountDh: 350 },
    owner,
    '17:00',
  );
  assert.equal(created.item.code, 'W-106');
  assert.equal(created.item.stage, 'depose');
  assert.equal(created.item.proof?.quoteStatus, 'en_attente');

  const quoted = respondToWajedQuote(created.next, created.item.id, true, '17:05');
  assert.equal(quoted.next.wajedItems[0].stage, 'en_cours');
  assert.equal(quoted.next.wajedItems[0].proof?.quoteStatus, 'accepte');

  const ready = advanceWajedStage(quoted.next, created.item.id, 'pret', owner, '17:25');
  assert.equal(ready.smsSentNow, true);
  assert.equal(ready.next.smsRemaining, base.smsRemaining - 1);
  assert.equal(ready.next.wajedItems[0].stage, 'pret');

  const reminded = remindWajedItem(ready.next, created.item.id, owner, '18:00');
  assert.equal(reminded.next.wajedItems[0].remindersCount, 1);

  const picked = advanceWajedStage(reminded.next, created.item.id, 'recupere', owner, '18:10');
  assert.equal(picked.smsSentNow, false);
  assert.equal(picked.next.wajedItems[0].stage, 'recupere');
  assert.equal(picked.next.wajedItems[0].pickedUpAt, '18:10');
});

test('Wajed proof updates and search filter match code, name, and phone', () => {
  const base = { ...seedState(), pattern: 'wajed' as const };
  const owner = base.members[0];
  const target = base.wajedItems[2];

  const updated = updateWajedProof(
    base,
    target.id,
    { photoUrl: 'data:image/png;base64,xyz', note: 'Écran fêlé', quoteAmountDh: 600, quoteStatus: 'en_attente', stage: 'diagnostic' },
    owner,
    '17:15',
  );
  assert.equal(updated.next.wajedItems.find((i) => i.id === target.id)?.stage, 'en_cours');

  assert.equal(filterWajedItems(updated.next.wajedItems, 'W-101').length, 1);
  assert.equal(filterWajedItems(updated.next.wajedItems, 'youssef').length, 1);
  assert.equal(filterWajedItems(updated.next.wajedItems, 'ZZZ-999').length, 0);
});

test('Résultat prêt enforces strict privacy on public labels, messages, and TV snapshot', () => {
  const items = seedWajedItems('resultat');
  const readyItem = items[0];
  assert.equal(readyItem.stage, 'pret');

  const pub = getPublicWajedLabel(readyItem, 'resultat');
  assert.equal(pub.isConfidential, true);
  assert.equal(pub.primary, readyItem.code);
  assert.doesNotMatch(pub.secondary, /Benali|482|analyse|radio/i);

  const msg = formatWajedMessage(readyItem, 'resultat', 'Labo Atlas', 'francais');
  assert.match(msg, /R-301/);
  assert.doesNotMatch(msg, /Benali|482/);

  const tv = buildWajedTvSnapshot(items);
  assert.equal(tv.readyItems.length, 1);
  assert.equal(tv.preparingItems.length, 2);
  assert.equal(tv.readySignature, readyItem.id);
});
