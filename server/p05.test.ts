import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { featuredTemplateIds, templates } from '../shared/templates';
import { commerceFixture, harness, json } from './harness';

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const c = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('T17 — design tokens, contrastes WCAG AA, accessibilité et impression A4', () => {
  const css = readFileSync(resolve('src/field/field.css'), 'utf8');
  const html = readFileSync(resolve('index.html'), 'utf8');
  const manifest = readFileSync(resolve('public/manifest.webmanifest'), 'utf8');

  for (const token of ['#3B38D1', '#1E1B5E', '#F43F5E', '#F4F5FB', '#E0F2FE']) {
    assert.ok(css.includes(token), `Token manquant dans field.css : ${token}`);
  }
  assert.ok(html.includes('#1E1B5E'));
  assert.ok(manifest.includes('#F4F5FB'));
  assert.ok(manifest.includes('#1E1B5E'));

  const pairs: [string, string, string][] = [
    ['Encre sombre / Fond', '#1E1B5E', '#F4F5FB'],
    ['Encre sombre / Carte blanche', '#1E1B5E', '#FFFFFF'],
    ['Texte secondaire / Blanc', '#4A5170', '#FFFFFF'],
    ['Texte secondaire / Fond', '#4A5170', '#F4F5FB'],
    ['Bouton Primary / Blanc', '#FFFFFF', '#3B38D1'],
    ['Hero Dark / Blanc', '#FFFFFF', '#1E1B5E'],
    ['CTA Corail renforcé / Blanc', '#FFFFFF', '#BE123C'],
    ['Accent Azur / Blanc', '#FFFFFF', '#0369A1'],
    ['Accent Océan / Blanc', '#FFFFFF', '#0F766E'],
    ['Accent Prune / Blanc', '#FFFFFF', '#75265C'],
    ['Statut Azur / Hero Dark', '#E0F2FE', '#1E1B5E'],
    ['Erreur / Fond alerte', '#9F1239', '#FFF1F3'],
  ];
  for (const [label, fg, bg] of pairs) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `Contraste insuffisant (${ratio.toFixed(2)}:1) pour ${label}`);
  }

  for (const marker of [':focus-visible', 'prefers-reduced-motion', 'tabular-nums', '@page { size: A4', '@media print', 'min-height: 48px']) {
    assert.ok(css.includes(marker), `Règle CSS manquante : ${marker}`);
  }
  assert.ok(!css.includes('border-left:'));

  // Aucune image cassée vers noubtech_logo_indigo.webp absent du repo
  for (const file of ['src/field/FieldApp.tsx', 'src/field/Brand.tsx', 'src/field/pro/Owner.tsx']) {
    const content = readFileSync(resolve(file), 'utf8');
    assert.ok(!content.includes('noubtech_logo_indigo.webp'), `Référence cassée dans ${file}`);
  }
});

test('T17 — 8 templates métiers PRD complets et génération QR/affiche marque blanche', async (t) => {
  const expected = ['coiffeur', 'lavage', 'garage', 'reparation', 'pressing', 'cabinet', 'laboratoire', 'opticien'];
  assert.deepEqual([...featuredTemplateIds].sort(), [...expected].sort());
  assert.equal(Object.keys(templates).length, 13);

  for (const id of expected) {
    const item = templates[id];
    assert.ok(item.featured);
    assert.ok(item.posterHeadline.length > 0);
    assert.ok(item.posterSub.length > 0);
    assert.ok(item.posterCta.length > 0);
    assert.equal(item.posterPlacements.length, 3);
    assert.ok(['indigo', 'azur', 'ocean', 'prune'].includes(item.defaultAccent));
  }

  const h = await harness();
  t.after(h.close);
  const owner = await h.login('+212682000001');

  for (const id of expected) {
    const shop = await json(
      await h.request('/shops', commerceFixture(`Test ${id}`, id, ['Poste 1']), owner),
      201,
    );
    const qrRes = await fetch(`${h.base}/api/pro/${shop.slug}/qr`, { headers: { Cookie: owner } });
    assert.equal(qrRes.status, 200, `QR échoué pour ${id}`);
    assert.match(qrRes.headers.get('content-type') || '', /image\/png/);
    const buf = Buffer.from(await qrRes.arrayBuffer());
    assert.deepEqual(buf.subarray(0, 8), pngSignature, `Signature PNG invalide pour ${id}`);

    const pub = await json(await h.request(`/public/${shop.slug}`));
    assert.equal(pub.shop.template, id);
  }
});
