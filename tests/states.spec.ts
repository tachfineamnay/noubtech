import { test,expect,type Page } from '@playwright/test';
import { commerceFixture,harness,json } from '../server/harness';

let h:Awaited<ReturnType<typeof harness>>;
let cookie:string;
let slug:string;
test.beforeEach(async()=>{
  h=await harness(true);
  cookie=await h.login();
  slug=(await json(await h.request('/shops',commerceFixture('Salon Etats','coiffeur'),cookie),201)).slug;
});
test.afterEach(async()=>{await h?.close();});

/** Coupe une route API, vérifie l'erreur et « Réessayer », puis la reprise. */
async function recovers(page:Page,url:RegExp,open:()=>Promise<unknown>,ready:()=>Promise<unknown>) {
  await page.route(url,route=>route.fulfill({status:500,contentType:'application/json',body:'{"error":"Panne simulée."}'}));
  await open();
  await expect(page.getByText('Panne simulée.').first()).toBeVisible();
  await page.unroute(url);
  await page.getByRole('button',{name:'Réessayer'}).first().click();
  await ready();
  await expect(page.getByText('Panne simulée.')).toHaveCount(0);
}

test('États publics : introuvable, panne, hors connexion',async({page,context})=>{
  await page.goto(h.base+'/commerce-inconnu');
  await expect(page.getByRole('heading',{name:'Commerce introuvable'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Réessayer'})).toHaveCount(0);
  await page.goto(h.base+`/${slug}/t/${'x'.repeat(43)}`);
  await expect(page.getByRole('heading',{name:/introuvable/i})).toBeVisible();
  await page.goto(h.base+'/une/adresse/inconnue');
  await expect(page.getByRole('heading',{name:'Page introuvable'})).toBeVisible();

  const shopReady=()=>expect(page.getByLabel('Prénom')).toBeVisible();
  await recovers(page,new RegExp(`/api/public/${slug}\\?`),()=>page.goto(h.base+'/'+slug),shopReady);
  await context.setOffline(true);
  await expect(page.getByText('Hors connexion.')).toBeVisible();
  await shopReady();
  await context.setOffline(false);
  await expect(page.getByText('Hors connexion.')).toHaveCount(0);
});

test('États pro et admin : panne puis reprise sur chaque écran',async({page,context})=>{
  const [name,value]=cookie.split('=');
  await context.addCookies([{name,value,url:h.base}]);
  // Sans flux direct, l'écran ne se rétablit pas tout seul avant le clic sur « Réessayer ».
  await page.addInitScript(()=>{window.EventSource=class extends EventTarget {close(){}} as unknown as typeof EventSource;});
  const tab=(title:string)=>()=>page.getByRole('button',{name:title,exact:true}).click();
  await recovers(page,/\/api\/shops$/,()=>page.goto(h.base+'/pro'),()=>expect(page.getByRole('heading',{name:'Mes commerces'})).toBeVisible());
  await recovers(page,new RegExp(`/api/pro/${slug}$`),()=>page.goto(h.base+'/pro/'+slug),()=>expect(page.getByRole('button',{name:'Offres',exact:true})).toBeVisible());
  await recovers(page,/\/orders$/,tab('Commandes'),()=>expect(page.getByText('Chargement des commandes…')).toHaveCount(0));
  await recovers(page,/\/offers$/,tab('Offres'),()=>expect(page.getByText('Chargement des offres…')).toHaveCount(0));
  await recovers(page,/\/stats$/,tab('Statistiques'),()=>expect(page.getByText('Chargement')).toHaveCount(0));
  await recovers(page,/\/api\/admin\?/,()=>page.goto(h.base+'/admin'),()=>expect(page.locator('.field-skeleton')).toHaveCount(0));
  await page.goto(h.base+'/pro/commerce-inconnu');
  await expect(page.getByRole('heading',{name:/introuvable|refusé/i})).toBeVisible();
});
