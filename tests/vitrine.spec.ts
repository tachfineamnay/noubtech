import { test,expect,type Page } from '@playwright/test';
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
async function shot(page:Page,name:string) {
  if (process.env.VITRINE_SHOTS) await page.screenshot({path:`${process.env.VITRINE_SHOTS}/${name}.png`,fullPage:name.startsWith('pro')||name.startsWith('client-suivi')});
}

test('Vitrine : offre publiée, commande, contre-proposition, prestation et Avis Daba',async({browser,page})=>{
  test.setTimeout(120_000);
  const clientErrors=collectErrors(page);
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const pro=await context.newPage();
  const proErrors=collectErrors(pro);
  const cookie=await h.login();
  const [name,value]=cookie.split('=');
  await context.addCookies([{name,value,url:h.base,httpOnly:true,sameSite:'Lax'}]);
  const shop=await json(await h.request('/shops',commerceFixture('Salon Vitrine QA','coiffeur',['Chaise 1']),cookie),201);
  expect((await h.request(`/pro/${shop.slug}/reviews/settings`,{google:'ChIJnoubtechPlaywright',enabled:true,automatic:true,
    reminderMinutes:120,reminderSms:false,startRating:null,startCount:null},cookie)).status).toBe(204);

  // Le patron publie une offre avec photo, puis la duplique.
  await pro.goto(`${h.base}/pro/${shop.slug}`);
  await pro.getByRole('button',{name:'Offres',exact:true}).click();
  await pro.getByRole('button',{name:'Ajouter une offre'}).click();
  await pro.getByLabel('Titre').fill('Coupe et barbe');
  await pro.getByLabel('Prix (MAD)').fill('80');
  await pro.getByLabel('Conditions visibles avant commande').fill('Annulation gratuite 2 h avant.');
  await pro.getByLabel('Photo (facultatif)').setInputFiles('public/icon-512.png');
  await expect(pro.getByAltText('Aperçu de la photo')).toBeVisible();
  await pro.getByText('Description, durée, délai et catégorie').click();
  await pro.getByLabel('Durée (min)').fill('30');
  await pro.getByRole('button',{name:'Publier l’offre'}).click();
  const offer=pro.getByRole('article',{name:'Coupe et barbe',exact:true});
  await expect(offer).toContainText('80 MAD');
  await offer.getByRole('button',{name:'Dupliquer'}).click();
  await expect(pro.getByRole('article',{name:'Coupe et barbe (copie)'})).toContainText('Masquée');
  await fit(pro);await shot(pro,'pro-offres');

  // Le client voit l’offre active seulement, lit prix et conditions, puis commande sans compte.
  await page.goto(`${h.base}/${shop.slug}`);
  await expect(page.getByRole('link',{name:/Coupe et barbe/})).toHaveCount(1);
  await fit(page);await shot(page,'client-commerce');
  await page.getByRole('link',{name:/Coupe et barbe/}).click();
  await expect(page.getByRole('heading',{name:'Coupe et barbe',level:1})).toBeVisible();
  await expect(page.getByText('Annulation gratuite 2 h avant.')).toBeVisible();
  const cta=page.getByRole('button',{name:'Réserver',exact:true});
  await expect(cta).toBeInViewport();
  await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  await expect(cta).toBeInViewport();
  await fit(page);await shot(page,'client-offre');
  await cta.click();
  await page.getByLabel('Prénom').fill('Sara');
  await page.getByLabel('Téléphone').fill('0680000071');
  await page.getByLabel('Note courte (facultatif)').fill('Cheveux longs');
  await expect(page.getByText(/simulation : aucun message ne sera envoyé/)).toBeVisible();
  await fit(page);await shot(page,'client-formulaire');
  await page.getByRole('button',{name:/Envoyer ma demande/}).click();
  await expect(page.getByRole('heading',{name:'Commande de Sara'})).toBeVisible();
  await expect(page.locator('.field-status')).toHaveText('Demande envoyée');

  // Le patron change le prix : la commande garde le sien.
  await offer.getByRole('button',{name:'Modifier'}).click();
  await pro.getByLabel('Prix (MAD)').fill('150');
  await pro.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await expect(offer).toContainText('150 MAD');
  await pro.getByRole('button',{name:/^Commandes/}).click();
  const order=pro.getByRole('article',{name:'Commande de Sara'});
  await expect(order).toContainText('80 MAD');
  await expect(order).toContainText('Cheveux longs');
  await expect(pro.getByText('Notifications en simulation.')).toBeVisible();
  await order.getByRole('button',{name:'Proposer un autre créneau'}).click();
  await order.getByLabel('Créneau proposé').selectOption({index:5});
  await fit(pro);await shot(pro,'pro-commandes');
  await order.getByRole('button',{name:'Envoyer la proposition'}).click();
  await expect(order).toContainText('En attente de la réponse du client');
  await expect(order).toContainText('Simulation : aucun message envoyé.');

  await expect(page.getByRole('heading',{name:'Le commerce propose un autre créneau'})).toBeVisible();
  await fit(page);await shot(page,'client-suivi-proposition');
  await page.getByRole('button',{name:'Accepter ce créneau'}).click();
  await expect(page.locator('.field-status')).toHaveText('Confirmée');
  await expect(order).toContainText('Confirmée');

  // L’arrivée n’ouvre que dix minutes avant le créneau : on le rapproche au lieu d’attendre.
  await h.db.query("UPDATE reservations SET starts_at=now()+interval '5 minutes',ends_at=now()+interval '35 minutes' WHERE shop_id=$1",[shop.id]);
  // La prestation suit le parcours Nouba habituel, puis Avis Daba s’affiche sur le même lien.
  await page.getByRole('button',{name:'Je suis là'}).click();
  await pro.getByRole('button',{name:'Tableau de bord'}).click();
  await pro.getByRole('button',{name:'Appeler le suivant'}).first().click();
  await pro.getByRole('button',{name:'Démarrer'}).first().click();
  await expect(page.locator('.field-status')).toHaveText('En cours');
  const row=pro.locator('article').filter({hasText:'Sara'});
  await expect(row).toContainText('80 MAD');
  await pro.getByRole('button',{name:/^Terminé/}).first().click();
  await expect(page.getByRole('heading',{name:'Merci Sara, c’est terminé.'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Donner mon avis sur Google'})).toBeVisible();
  expect(clientErrors).toEqual([]);
  expect(proErrors).toEqual([]);
  await context.close();
});

test('Vitrine : commande Wajed refusée avec motif, puis préparée et récupérée',async({browser,page})=>{
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  const pro=await context.newPage();
  const cookie=await h.login();
  const [name,value]=cookie.split('=');
  await context.addCookies([{name,value,url:h.base,httpOnly:true,sameSite:'Lax'}]);
  const shop=await json(await h.request('/shops',commerceFixture('Pressing Vitrine QA','pressing',['Poste 1']),cookie),201);
  const {id}=await json(await h.request(`/pro/${shop.slug}/offers`,{action:'save',offer:{title:'Housse de couette',kind:'produit',action:'commander',
    price_type:'a_partir_de',price_mad:45,conditions:'Retrait sous 7 jours.'}},cookie));
  const send=async(client:string)=>{
    await page.goto(`${h.base}/${shop.slug}/o/${id}`);
    await page.getByRole('button',{name:'Commander',exact:true}).click();
    await expect(page.getByRole('group',{name:'Quand venir'})).toHaveCount(0);
    await page.getByLabel('Prénom').fill(client);
    await page.getByLabel('Téléphone').fill('0680000072');
    await page.getByRole('button',{name:/Envoyer ma demande/}).click();
    await expect(page.getByRole('heading',{name:'Commande de '+client})).toBeVisible();
  };
  await send('Nora');
  await pro.goto(`${h.base}/pro/${shop.slug}`);
  await pro.getByRole('button',{name:'Répondre'}).click();
  const first=pro.getByRole('article',{name:'Commande de Nora'});
  await first.getByRole('button',{name:'Refuser'}).click();
  await first.getByLabel('Motif transmis au client').fill('Machine en panne');
  await first.getByRole('button',{name:'Confirmer le refus'}).click();
  await expect(page.getByText('Motif du commerce : Machine en panne')).toBeVisible();

  await send('Imane');
  await pro.getByRole('article',{name:'Commande de Imane'}).getByRole('button',{name:'Confirmer'}).click();
  await expect(page.locator('.field-status')).toHaveText('Confirmée');
  await pro.getByRole('button',{name:'Tableau de bord'}).click();
  const row=pro.locator('article').filter({hasText:'Imane'});
  await row.getByRole('button',{name:'En cours'}).click();
  await expect(page.locator('.field-status')).toHaveText('En préparation');
  await row.getByRole('button',{name:'Linge prêt'}).click();
  await expect(page.locator('.field-status')).toHaveText('Prête');
  const code=await page.locator('.field-code').innerText();
  await row.getByRole('button',{name:/^Récupéré/}).click();
  await row.getByLabel('Code de retrait').fill(code);
  await row.locator('form').getByRole('button').first().click();
  await expect(page.getByRole('heading',{name:/Merci|récupérée/i}).or(page.getByText('Votre commande a bien été récupérée.')).first()).toBeVisible();
  await context.close();
});
