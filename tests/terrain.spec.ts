import { test,expect,type Browser,type Page } from '@playwright/test';
import { commerceFixture,harness,json,sampleOwner } from '../server/harness';
import { dispatchOne } from '../server/sms';
import { maintenance } from '../server/jobs';

let h:Awaited<ReturnType<typeof harness>>;
test.beforeEach(async()=>{h=await harness(true);});
test.afterEach(async()=>{await h?.close();});

function collectErrors(page:Page) {
  const issues:string[]=[];
  page.on('pageerror',error=>issues.push(error.message));
  page.on('console',message=>{if(message.type()==='error') issues.push(message.text());});
  return issues;
}
async function account(browser:Browser) {
  const pro=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const page=await pro.newPage();
  const issues=collectErrors(page);
  const cookie=await h.login();
  const [name,value]=cookie.split('=');
  await pro.addCookies([{name,value,url:h.base,httpOnly:true,sameSite:'Lax'}]);
  return {page,pro,cookie,issues};
}
async function seed(cookie:string,name:string,template:string,resources=['Poste 1']) {
  const shop=await json(await h.request('/shops',commerceFixture(name,template,resources),cookie),201);
  const data=await json(await h.request('/public/'+shop.slug));
  return {shop,data,serviceId:data.services[0].id,resourceId:data.resources[0].id};
}
async function sms() {
  const sent:{to:string;message:string}[]=[];
  while(await dispatchOne(h.db,h.settings,async job=>{sent.push(job);return {accepted:true,id:job.idempotencyKey};})) {
    if (sent.length>20) throw new Error('Trop de SMS pendant le scénario.');
  }
  return sent;
}
async function fit(page:Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
test('Lavage : trois véhicules devant, suivi SSE et retrait vérifié',async({browser,page})=>{
  const publicErrors=collectErrors(page);
  const {page:pro,cookie,pro:context,issues}=await account(browser);
  const {shop,resourceId,serviceId}=await seed(cookie,'Lavage Atlas QA','lavage',['Poste 1','Poste 2','Poste 3']);
  for (let i=0;i<3;i++) await json(await h.request('/pro/'+shop.slug+'/tickets',{name:'Auto '+i,resourceId,serviceId,detail:{plate:'TEST '+i}},cookie),201);
  await page.goto(h.base+'/'+shop.slug+'?resource='+resourceId);
  await expect(page.getByText('3 dépôt(s) en cours ou en attente')).toBeVisible();
  await expect(page.getByText('Devant vous').locator('..')).toContainText('3');
  await expect(page.getByText('Début estimé').locator('..')).toContainText('min');
  await expect(page.getByText('Prêt dans environ').locator('..')).toContainText('min');
  await page.getByLabel('Prénom').fill('Imane');
  await page.getByLabel('Téléphone facultatif').fill('0680000001');
  await page.getByLabel('Plaque d’immatriculation').fill('QA 001');
  await page.getByLabel('Recevoir les alertes utiles par SMS').check();
  await page.getByRole('button',{name:'Créer le dépôt'}).click();
  await expect(page.getByRole('heading',{name:'Ticket de Imane'})).toBeVisible();
  await pro.goto(h.base+'/pro/'+shop.slug);
  const row=pro.locator('article').filter({hasText:'Imane'});
  await row.getByRole('button',{name:'En cours'}).click();
  await expect(page.locator('.field-status')).toHaveText('En cours');
  await row.getByRole('button',{name:'Bientôt prêt'}).click();
  await expect(page.locator('.field-status')).toHaveText('Bientôt prêt');
  await row.getByRole('button',{name:'Véhicule prêt'}).click();
  await expect(page.locator('.field-status')).toHaveText('Véhicule prêt');
  const code=await page.locator('.field-code').innerText();
  const sent=await sms();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatchObject({to:'+212680000001',message:expect.stringContaining(code)});
  await row.getByRole('button',{name:'Récupéré',exact:true}).click();
  await row.getByLabel('Code de retrait').fill(code);
  await row.getByRole('button',{name:'Valider le retrait'}).click();
  await expect(page.locator('.field-status')).toHaveText('Récupéré');
  await fit(page);await fit(pro);
  expect(publicErrors).toEqual([]);
  expect(issues).toEqual([]);
  await context.close();
});
test('Coiffeur : OTP, onboarding et Nouba avec arrivée, retard, Suivant et alerte',async({browser,page})=>{
  const publicErrors=collectErrors(page);
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const pro=await context.newPage();
  const issues=collectErrors(pro);
  await pro.goto(h.base+'/pro');
  await pro.getByLabel('Téléphone').fill(sampleOwner);
  await pro.getByRole('button',{name:'Recevoir un code'}).click();
  await expect(pro.getByLabel('Code à six chiffres')).toBeVisible();
  await pro.getByLabel('Code à six chiffres').fill(h.codes.get(sampleOwner)!);
  await pro.getByRole('button',{name:'Se connecter'}).click();
  await pro.getByLabel('Nom du commerce').fill('Salon terrain');
  await pro.getByLabel('Ville').fill('Casablanca');
  await pro.getByLabel('Ouverture').fill('00:00');
  await pro.getByLabel('Fermeture').fill('23:59');
  await pro.getByLabel('Dim',{exact:true}).check();
  await pro.getByRole('button',{name:'Créer et générer l’affiche'}).click();
  await expect(pro.getByRole('img',{name:'QR de Salon terrain'})).toBeVisible();
  const cookie=(await context.cookies()).find(cookie=>cookie.name==='nt_session')!;
  const session=cookie.name+'='+cookie.value;
  const slug='salon-terrain';
  const data=await json(await h.request('/public/'+slug));
  const serviceId=data.services[0].id;
  await json(await h.request('/pro/'+slug+'/tickets',{name:'Devant',serviceId},session),201);
  await page.goto(h.base+'/'+slug);
  await page.getByLabel('Prénom').fill('Sara');
  await page.getByLabel('Téléphone facultatif').fill('0680000002');
  await page.getByLabel('Recevoir les alertes utiles par SMS').check();
  await page.getByRole('button',{name:'Rejoindre la file'}).click();
  await expect(page.getByText('Position 2')).toBeVisible();
  await page.getByRole('button',{name:'Je suis là'}).click();
  await expect(page.locator('.field-status')).toHaveText('Présent');
  await page.getByRole('button',{name:'Je retarde'}).click();
  await expect(page.locator('.field-status')).toHaveText('Retardé');
  await pro.getByRole('link',{name:'Ouvrir mon tableau de bord'}).click();
  await pro.getByRole('button',{name:'Appeler le suivant'}).click();
  await pro.getByRole('button',{name:'Démarrer'}).first().click();
  await expect(pro.locator('article').filter({hasText:'Devant'})).toContainText('En cours');
  await page.getByRole('button',{name:'Je suis là'}).click();
  await expect(pro.locator('article').filter({hasText:'Sara'})).toContainText('Présent');
  await pro.getByRole('button',{name:/^Termin/}).first().click();
  await pro.getByRole('button',{name:'Appeler le suivant'}).click();
  await pro.getByRole('button',{name:'Démarrer'}).first().click();
  await expect(page.locator('.field-status')).toHaveText('En cours');
  await pro.getByRole('button',{name:/^Termin/}).first().click();
  await expect(page.locator('.field-status')).toHaveText('Terminé');
  const sent=await sms();
  expect(sent.filter(item=>item.message.includes('Votre tour approche'))).toHaveLength(1);
  await fit(page);await fit(pro);
  expect(publicErrors).toEqual([]);
  expect(issues).toEqual([]);
  await context.close();
});
test('Pressing : dépôt manuel, rappel unique et récupération depuis le code client',async({browser,page})=>{
  const publicErrors=collectErrors(page);
  const {page:pro,cookie,pro:context,issues}=await account(browser);
  const {shop}=await seed(cookie,'Pressing terrain','pressing');
  await pro.goto(h.base+'/pro/'+shop.slug);
  await pro.getByText('Enregistrer un dépôt',{exact:true}).click();
  await pro.getByLabel('Prénom').fill('Nora');
  await pro.getByLabel('Téléphone facultatif').fill('0680000003');
  await pro.getByLabel('Nombre de pièces').fill('4');
  await pro.getByLabel('Recevoir les alertes utiles par SMS').check();
  await pro.getByRole('button',{name:'Créer le dépôt'}).click();
  const link=pro.getByRole('link',{name:'Ouvrir le ticket'});
  await expect(link).toBeVisible();
  await page.goto(h.base+await link.getAttribute('href'));
  await expect(page.locator('.field-status')).toHaveText('Déposé');
  const row=pro.locator('article').filter({hasText:'Nora'});
  await row.getByRole('button',{name:'En cours'}).click();
  await row.getByRole('button',{name:'Linge prêt'}).click();
  await expect(page.locator('.field-status')).toHaveText('Linge prêt');
  const code=await page.locator('.field-code').innerText();
  await h.db.query(`UPDATE tickets SET ready_at=now()-interval '3 hours' WHERE shop_id=$1`,[shop.id]);
  await maintenance(h.db,h.settings);
  await maintenance(h.db,h.settings);
  const sent=await sms();
  expect(sent.filter(item=>item.message.includes('attend au comptoir'))).toHaveLength(1);
  await row.getByRole('button',{name:'Récupéré',exact:true}).click();
  await row.getByLabel('Code de retrait').fill(code);
  await row.getByRole('button',{name:'Valider le retrait'}).click();
  await expect(page.locator('.field-status')).toHaveText('Récupéré');
  await fit(page);await fit(pro);
  expect(publicErrors).toEqual([]);
  expect(issues).toEqual([]);
  await context.close();
});
