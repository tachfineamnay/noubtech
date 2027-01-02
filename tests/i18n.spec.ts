import { expect, test } from '@playwright/test';
import { commerceFixture, harness, json } from '../server/harness';

let h: Awaited<ReturnType<typeof harness>>;
let slug: string;
test.beforeAll(async () => {
  h = await harness(true);
  const cookie = await h.login();
  slug = (await json(await h.request('/shops', commerceFixture('Salon Arabe', 'coiffeur'), cookie), 201)).slug;
});
test.afterAll(async () => { await h?.close(); });

for (const width of [320, 393]) {
  test(`Arabe de droite à gauche à ${width} px : navigation traduite, sans débordement`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(() => localStorage.setItem('noubtech:lang', 'ar'));
    for (const path of ['/', '/qrib', '/une/page/inconnue', '/' + slug]) {
      await page.goto(h.base + path);
      await expect(page.getByText(/[\u0600-\u06FF]{3}/).first()).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
  });
}

test('Accueil : français ou arabe, avec une touche de darija, jamais tout en darija', async ({ page }) => {
  await page.goto(h.base + '/');
  await page.evaluate(() => localStorage.setItem('noubtech:lang', 'darija'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Kifach ça marche ?' })).toBeVisible();
  const choice = page.getByRole('combobox', { name: 'Langue' });
  await expect(choice.locator('option')).toHaveText(['Français', 'العربية']);
  await choice.selectOption('ar');
  await expect(page.getByRole('heading', { name: 'كيفاش كيخدم؟' })).toBeVisible();
});
