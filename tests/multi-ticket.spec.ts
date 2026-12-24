import { test,expect } from '@playwright/test';
import { commerceFixture,harness,json } from '../server/harness';

let h:Awaited<ReturnType<typeof harness>>;
test.beforeEach(async()=>{h=await harness(true);});
test.afterEach(async()=>{await h?.close();});

test('Même numéro : second ticket seulement après confirmation explicite',async({page})=>{
  const cookie=await h.login();
  const shop=await json(await h.request('/shops',commerceFixture('Lavage Double','lavage'),cookie),201);
  const create=async(name:string)=>{
    await page.goto(h.base+'/'+shop.slug);
    await page.getByLabel('Prénom').fill(name);
    await page.getByLabel(/^Téléphone/).first().fill('0680000009');
    await page.getByLabel('Plaque d’immatriculation').fill('QA '+name);
    await page.getByRole('button',{name:'Créer le dépôt'}).click();
  };
  await create('Imane');
  await expect(page.getByRole('heading',{name:'Ticket de Imane'})).toBeVisible();
  await create('Salma');
  await expect(page.getByRole('alert')).toContainText('Créer un nouveau ticket distinct');
  await page.getByRole('button',{name:'Créer un nouveau ticket distinct'}).click();
  await expect(page.getByRole('heading',{name:'Ticket de Salma'})).toBeVisible();
});
