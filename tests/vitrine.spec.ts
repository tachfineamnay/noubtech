import { test,expect,type Browser,type Page } from '@playwright/test';
import { commerceFixture,harness,json } from '../server/harness';

let h:Awaited<ReturnType<typeof harness>>;
test.beforeEach(async()=>{h=await harness(true);});
test.afterEach(async()=>{await h?.close();});

function collectErrors(page:Page) {
  const issues:string[]=[];
  page.on('pageerror',error=>issues.push(error.message));
  page.on('console',message=>{if(message.type()==='error') issues.push(message.text());});
  return issues;
}
async function fit(page:Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
async function commerce(browser:Browser,name:string,template:string) {
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const pro=await context.newPage();
  const cookie=await h.login();
  const [key,value]=cookie.split('=');
  await context.addCookies([{name:key,value,url:h.base,httpOnly:true,sameSite:'Lax'}]);
  const shop=await json(await h.request('/shops',commerceFixture(name,template,['Poste 1']),cookie),201);
  return {context,pro,cookie,shop};
}
async function order(page:Page,action:string,client:string,number:string) {
  await page.getByRole('button',{name:new RegExp('^Voir l’offre')}).first().click();
  const detail=page.getByRole('region',{name:'Détail de l’offre'});
  await detail.getByRole('button',{name:action,exact:true}).click();
  await detail.getByLabel('Prénom').fill(client);
  await detail.getByLabel('Téléphone').fill(number);
  await detail.getByLabel('Note courte (facultatif)').fill('Note de '+client);
  await detail.getByRole('button',{name:/^Envoyer la demande/}).click();
  await page.getByRole('link',{name:'Suivre ma demande'}).click();
}

test('Vitrine : offre publiée, commande au prix figé, prestation depuis le tableau de bord',async({browser,page})=>{
  test.setTimeout(120_000);
  const clientErrors=collectErrors(page);
  const {context,pro,shop}=await commerce(browser,'Salon Vitrine QA','coiffeur');
  const proErrors=collectErrors(pro);
  await pro.goto(h.base+'/pro/'+shop.slug);
  await pro.getByRole('button',{name:'Offres',exact:true}).click();
  await pro.getByRole('button',{name:'Ajouter une offre'}).click();
  await pro.getByLabel('Titre').fill('Coupe et barbe');
  await pro.getByLabel('Action principale').selectOption('reserver');
  await pro.getByLabel('Prix (MAD)').fill('80');
  await pro.getByLabel('Conditions visibles avant commande').fill('Annulation gratuite 2 h avant.');
  await pro.getByLabel(/^Photo facultative/).setInputFiles('public/icon-512.png');
  await expect(pro.getByAltText('Aperçu de l’offre')).toBeVisible();
  await pro.getByRole('button',{name:'Créer l’offre'}).click();
  const offer=pro.locator('article').filter({hasText:'Coupe et barbe'}).first();
  await expect(offer).toContainText('80 MAD');
  await offer.getByRole('button',{name:'Dupliquer'}).click();
  await expect(pro.locator('article').filter({hasText:'(copie)'})).toContainText('Masquée');
  await fit(pro);

  await page.goto(h.base+'/'+shop.slug);
  await expect(page.locator('#vitrine article')).toHaveCount(1);
  await fit(page);
  await order(page,'Réserver','Sara','0680000071');
  const mine=page.getByRole('region',{name:'Détails de la commande Vitrine'});
  await expect(mine).toContainText('Demande envoyée');
  await expect(mine).toContainText('Annulation gratuite 2 h avant.');
  await fit(page);

  await offer.getByRole('button',{name:'Modifier'}).click();
  await pro.getByLabel('Prix (MAD)').fill('150');
  await pro.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await expect(offer).toContainText('150 MAD');
  await pro.getByRole('button',{name:/^Commandes/}).click();
  const row=pro.locator('article').filter({hasText:'Sara'});
  await expect(row).toContainText('80 MAD');
  await row.getByRole('button',{name:'Confirmer'}).click();
  await expect(mine).toContainText('Confirmée');
  await fit(pro);

  await pro.getByRole('button',{name:'Tableau de bord'}).click();
  await pro.getByRole('button',{name:'Appeler le suivant'}).first().click();
  await pro.getByRole('button',{name:'Démarrer'}).first().click();
  await expect(mine).toContainText('En cours');
  await pro.getByRole('button',{name:/^Termin/}).first().click();
  await expect(mine).toContainText('Terminée');
  expect(clientErrors).toEqual([]);
  expect(proErrors).toEqual([]);
  await context.close();
});

test('Vitrine : commande Wajed refusée avec motif, puis préparée et récupérée',async({browser,page})=>{
  const {context,pro,cookie,shop}=await commerce(browser,'Pressing Vitrine QA','pressing');
  await json(await h.request('/pro/'+shop.slug+'/offers',{title:'Housse de couette',kind:'produit',action:'commander',
    price_type:'a_partir_de',price_mad:45,conditions:'Retrait sous 7 jours.'},cookie),201);
  const mine=page.getByRole('region',{name:'Détails de la commande Vitrine'});
  await page.goto(h.base+'/'+shop.slug);
  await order(page,'Commander','Nora','0680000072');
  await expect(mine).toContainText('Demande envoyée');
  await pro.goto(h.base+'/pro/'+shop.slug);
  await pro.getByRole('button',{name:/^Commandes/}).click();
  const refused=pro.locator('article').filter({hasText:'Nora'});
  await refused.getByRole('button',{name:'Refuser'}).click();
  await refused.getByLabel(/^Motif du refus/).fill('Machine en panne');
  await refused.getByRole('button',{name:'Confirmer le refus'}).click();
  await expect(mine).toContainText('Motif du refus : Machine en panne');

  await page.goto(h.base+'/'+shop.slug);
  await order(page,'Commander','Imane','0680000072');
  const row=pro.locator('article').filter({hasText:'Imane'});
  for (const [button,status] of [['Confirmer','Confirmée'],['En préparation','En préparation'],['Prête','Prête']] as const) {
    await row.getByRole('button',{name:button,exact:true}).click();
    await expect(mine).toContainText(status);
  }
  // Un dépôt ne se clôt qu'avec le code du client, depuis le tableau de bord.
  await expect(row.getByRole('button',{name:/^Récupérée/})).toHaveCount(0);
  const code=await page.locator('.field-code').innerText();
  await pro.getByRole('button',{name:/^Tableau de bord/}).click();
  await row.getByRole('button',{name:'Récupéré',exact:true}).click();
  await row.getByLabel('Code de retrait').fill(code);
  await row.getByRole('button',{name:'Valider le retrait'}).click();
  await expect(mine).toContainText('Récupérée');
  await context.close();
});
