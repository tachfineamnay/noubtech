import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { dictionary } from '../shared/dictionary';
import { translate } from '../shared/i18n';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 langues : chaque texte de l’interface a sa traduction arabe, et darija côté client', () => {
  const missing: string[] = [];
  for (const file of readdirSync('src/field', { recursive: true, encoding: 'utf8' }).map(name => name.replace(/\\/g, '/'))) {
    if (!/\.tsx?$/.test(file) || file.startsWith('admin/')) continue;
    const client = /^(FieldApp|TicketForm|LoyaltyCard|SlotPicker)|^public\/(?!Login)/.test(file);
    const source = ts.createSourceFile(file, readFileSync('src/field/' + file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    (function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && node.expression.getText() === 't' && ts.isStringLiteralLike(node.arguments[0])) {
        const key = node.arguments[0].text, found = dictionary[key];
        if (!found?.ar || client && !found.darija) missing.push(`${file} : ${key}`);
      }
      ts.forEachChild(node, visit);
    })(source);
  }
  assert.deepEqual(missing, []);
  assert.equal(translate('ar', 'Texte sans traduction {n}', { n: 2 }), 'Texte sans traduction 2');
});

test('V2 langues : les messages suivent la langue choisie sur la page de suivi', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Salon Langue', 'coiffeur', ['P']), owner), 201);
  await h.request(`/pro/${shop.slug}/settings`, { cod_enabled: true }, owner);
  const created = await json(await h.request(`/pro/${shop.slug}/cod`, { name: 'Salma', phone: '0611999888', product: 'Sac', amount_mad: 100, city: 'Fès', address: '2 rue Nil', note: '', consent: false, requestId: crypto.randomUUID() }, owner), 201);
  const { url } = await json(await h.request(`/pro/${shop.slug}/cod/${created.id}/link`, {}, owner));
  const response = await fetch(`${h.base}/api/public/${shop.slug}/t/${url.split('/').pop()}`, { headers: { 'x-lang': 'ar' } });
  assert.equal(response.status, 200);
  assert.equal((await h.db.query<{ lang: string }>('SELECT lang FROM tickets')).rows[0].lang, 'ar');
});
