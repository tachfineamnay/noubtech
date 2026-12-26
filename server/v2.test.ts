import test from 'node:test';
import assert from 'node:assert/strict';
import { translate } from '../shared/i18n';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 socle : repli français et nouvelles sources de commande', async t => {
  const h = await harness();
  t.after(h.close);
  assert.equal(translate('ar', 'Phrase non traduite {n}', { n: 2 }), 'Phrase non traduite 2');
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Socle V2', 'pressing'), owner), 201);
  const serviceId = (await json(await h.request('/public/' + shop.slug))).services[0].id;
  const ticket = await json(await h.request('/pro/' + shop.slug + '/tickets', { name: 'Sara', serviceId, detail: { pieces: '1' } }, owner), 201);
  for (const origin of ['qrib', 'manual', 'shopify', 'woocommerce'])
    await h.db.query('UPDATE tickets SET origin=$2 WHERE id=$1', [ticket.id, origin]);
  await assert.rejects(h.db.query(`UPDATE tickets SET origin='inconnu' WHERE id=$1`, [ticket.id]));
});
