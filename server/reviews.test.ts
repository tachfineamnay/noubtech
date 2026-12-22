import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture,harness,json } from './harness';
import { googleDestination } from './reviews';
import { dispatchOne } from './sms';
import { maintenance } from './jobs';

const google='ChIJnoubtechTestingPlace';
const settings={google,enabled:true,automatic:true,reminderMinutes:120,reminderSms:false,startRating:4.2,startCount:34};
const googleUrl='https://search.google.com/local/writereview?placeid='+google;

test('lien Google direct normalisé et destinations externes refusées',()=>{
  assert.deepEqual(googleDestination(google),{placeId:google,url:googleUrl});
  assert.equal(googleDestination('https://www.google.com/maps/search/?api=1&query_place_id='+google).url,googleUrl);
  assert.equal(googleDestination('https://www.google.com/maps/place/Salon/data=!1s'+google+'!8m2').url,googleUrl);
  assert.equal(googleDestination('https://g.page/r/Abc123_review/review?share').url,'https://g.page/r/Abc123_review/review');
  for (const url of ['https://g.page.evil.test/r/abc/review','https://google.com/url?q=https://evil.test','http://g.page/r/test/review',
    'https://g.page:8888/r/test/review','https://maps.app.goo.gl/abcdef','https://search.google.com/local/writereview?placeid=bad']) {
    assert.throws(()=>googleDestination(url),/lien|HTTPS|Place ID/);
  }
});
test('Avis Daba transactionnels, relances, SMS et isolation',async t=>{
  const h=await harness();
  t.after(h.close);
  const {db,request,login}=h;
  const owner=await login();
  const make=async(name:string,template='coiffeur',cookie=owner)=>{
    const shop=await json(await request('/shops',commerceFixture(name,template),cookie),201);
    const snap=await json(await request('/public/'+shop.slug));
    return {...shop,resources:snap.resources,serviceId:snap.services[0].id};
  };
  const shop=await make('Salon avis test');
  const path='/pro/'+shop.slug;
  const pub='/public/'+shop.slug;
  const set=async(input=settings)=>assert.equal((await request(path+'/reviews/settings',input,owner)).status,204);
  const act=(body:object,cookie=owner)=>request(path+'/actions',body,cookie);
  const add=async(name:string,number?:string,consent=false,resourceId=shop.resources[0].id)=>{
    const receipt=await json(await request(pub+'/tickets',{name,phone:number,consent,resourceId,serviceId:shop.serviceId}),201);
    return {...receipt,resourceId};
  };
  async function start(ticket:{id:string;token:string;resourceId:string}) {
    assert.equal((await request(pub+'/t/'+ticket.token,{action:'check-in'})).status,204);
    assert.equal((await act({action:'next',resourceId:ticket.resourceId,activeId:null,candidateId:ticket.id})).status,204);
  }
  const finish=(id:string)=>act({action:'finish',id});
  const follow=async (token:string)=>json(await request(pub+'/t/'+token));
  const manual=(input:object,cookie=owner)=>request(path+'/reviews',input,cookie);
  const dashboard=async(cookie=owner)=>json(await request(path+'/reviews',undefined,cookie));
  const reviewPath=(token:string)=>pub+'/reviews/'+token;
  const updateDue=async(id:string)=>db.query("UPDATE review_requests SET reminder_due_at=now()-interval '1 minute' WHERE id=$1",[id]);

  await t.test('sans lien Google, le ticket se clôture et l’écran reste le suivi',async()=>{
    const ticket=await add('Sans fiche');
    await start(ticket);
    assert.equal((await finish(ticket.id)).status,204);
    const view=await follow(ticket.token);
    assert.equal(view.ticket.status,'done');
    assert.equal(view.review,null);
    assert.equal((await dashboard()).stats.automatic,0);
    assert.equal((await manual({phone:'+212680000040',channel:'link'})).status,409);
  });
  let automatic:{ticket:any;review:any};
  await t.test('double clôture, même écran, clic Google et déduplication 90 jours',async()=>{
    await set();
    const ticket=await add('Nora','0680000041',true);
    await start(ticket);
    const closes=await Promise.all([finish(ticket.id),finish(ticket.id)]);
    assert(closes.every(result=>result.status===204));
    const {review}=await follow(ticket.token);
    assert(review);
    assert.equal(review.title,'Merci Nora, c’est terminé.');
    assert.equal((await dashboard()).stats.automatic,1);
    assert.equal((await request(reviewPath(review.token),{action:'display'})).status,204);
    const clicked=await fetch(h.base+review.googlePath,{redirect:'manual'});
    assert.equal(clicked.status,303);
    assert.equal(clicked.headers.get('location'),googleUrl);
    assert.equal((await dashboard()).stats.clicks,1);
    await updateDue(review.id);
    await maintenance(db,h.settings);
    assert.equal((await dashboard()).requests.find(item=>item.id===review.id).reminded_at,null);
    const duplicate=await manual({ticketId:ticket.id,channel:'link'});
    assert.equal(duplicate.status,409);
    assert.match((await duplicate.json()).error,/Avis déjà demandé le .* écran automatique/);
    const second=await add('Même numéro','+212680000041',true);
    await start(second);
    assert.equal((await finish(second.id)).status,204);
    assert.equal((await follow(second.token)).review,null);
    assert.equal((await manual({ticketId:second.id,channel:'link'})).status,409);
    automatic={ticket,review};
  });
  await t.test('retour privé, relance unique sur le ticket, refus et expiration',async()=>{
    const build=async (name:string,number:string,consent:boolean)=>{
      const ticket=await add(name,number,consent);
      await start(ticket);
      assert.equal((await finish(ticket.id)).status,204);
      return {ticket,review:(await follow(ticket.token)).review};
    };
    const later=await build('Yasmina','0680000042',true);
    assert.equal((await request(reviewPath(later.review.token),{action:'later'})).status,204);
    assert.equal((await follow(later.ticket.token)).review,null);
    await updateDue(later.review.id);
    await maintenance(db,h.settings);
    const reopened=(await follow(later.ticket.token)).review;
    assert.equal(reopened.token,later.review.token);
    assert.equal(reopened.reminded,true);
    const once=(await dashboard()).requests.find(item=>item.id===reopened.id).reminded_at;
    await maintenance(db,h.settings);
    assert.equal((await dashboard()).requests.find(item=>item.id===reopened.id).reminded_at,once);
    assert.equal((await request(reviewPath(reopened.token),{action:'feedback',message:'Attente à l’accueil.'})).status,204);
    const panel=await dashboard();
    assert.equal(panel.stats.unread,1);
    assert.equal(panel.feedback[0].message,'Attente à l’accueil.');
    assert.equal((await request(path+'/reviews/feedback/'+panel.feedback[0].id+'/read',{},owner)).status,204);
    assert.equal((await dashboard()).stats.unread,0);
    const decline=await build('Refus','0680000043',true);
    assert.equal((await request(reviewPath(decline.review.token),{action:'decline'})).status,204);
    await updateDue(decline.review.id);
    await maintenance(db,h.settings);
    assert.equal((await follow(decline.ticket.token)).review,null);
    assert.equal((await dashboard()).requests.find(item=>item.id===decline.review.id).reminded_at,null);
    const noConsent=await build('Sans accord','0680000044',false);
    assert.equal((await oneRow(noConsent.review.id)).reminder_due_at,null);
    await db.query("UPDATE review_requests SET expires_at=now()-interval '1 minute' WHERE id=$1",[noConsent.review.id]);
    assert.equal((await follow(noConsent.ticket.token)).review,null);
    await maintenance(db,h.settings);
    assert.equal((await oneRow(noConsent.review.id)).state,'expired');
  });
  async function oneRow(id:string) {
    return (await db.query('SELECT * FROM review_requests WHERE id=$1',[id])).rows[0];
  }
  await t.test('WhatsApp et SMS manuels, échec sans débit et crédit réservé',async()=>{
    const whatsapp=await json(await manual({name:'Samir',phone:'06 80 00 00 45',channel:'whatsapp'}),201);
    const contact=new URL(whatsapp.whatsapp);
    assert.equal(contact.pathname,'/212680000045');
    assert.match(contact.searchParams.get('text')!,/Salon avis test/);
    assert(contact.searchParams.get('text')!.includes(whatsapp.link));
    assert.equal((await manual({phone:'+212680000045',channel:'qr'})).status,409);
    assert.equal((await manual({phone:'+212680000046',channel:'sms'})).status,503);
    h.settings.SMS_HTTP_URL='https://provider.invalid';
    const balance=async()=>Number((await db.query('SELECT sms_balance FROM shops WHERE id=$1',[shop.id])).rows[0].sms_balance);
    const initial=await balance();
    const failure=await json(await manual({phone:'+212680000046',channel:'sms'}),201);
    assert.equal(await balance(),initial);
    await dispatchOne(db,h.settings,async job=>{
      assert.equal(job.to,'+212680000046');
      assert(job.message.includes(failure.link));
      return {accepted:false};
    });
    assert.equal(await balance(),initial);
    assert.equal((await json(await request(path+'/reviews/'+failure.id+'/status',undefined,owner))).state,'failed');
    const okay=await json(await manual({phone:'+212680000047',channel:'sms'}),201);
    await dispatchOne(db,h.settings,async job=>({accepted:true,id:job.idempotencyKey}));
    assert.equal(await balance(),initial-1);
    assert.equal((await json(await request(path+'/reviews/'+okay.id+'/status',undefined,owner))).state,'sent');
    await set({...settings,reminderSms:true});
    const reminder=await add('Accord SMS','0680000049',true);
    await start(reminder);
    assert.equal((await finish(reminder.id)).status,204);
    const display=(await follow(reminder.token)).review;
    await updateDue(display.id);
    await maintenance(db,h.settings);
    await maintenance(db,h.settings);
    const reminderJobs=(await db.query("SELECT id FROM notifications WHERE review_id=$1 AND event='review_reminder'",[display.id])).rows;
    assert.equal(reminderJobs.length,1);
    await dispatchOne(db,h.settings,async job=>{
      assert.equal(job.to,'+212680000049');
      assert(job.message.includes('/avis/'+display.token));
      return {accepted:true,id:job.idempotencyKey};
    });
    assert.equal(await balance(),initial-2);
    await set();
    await db.query('UPDATE shops SET sms_balance=0 WHERE id=$1',[shop.id]);
    const rejected=await manual({phone:'+212680000048',channel:'sms'});
    assert.equal(rejected.status,409);
    assert.match((await rejected.json()).error,/Solde SMS insuffisant/);
  });
  await t.test('réglage automatique et confidentialité des faits issus des tickets de santé',async()=>{
    await set({...settings,automatic:false});
    const solo=await add('Manuel seulement','0680000070');
    await start(solo);
    assert.equal((await finish(solo.id)).status,204);
    assert.equal((await follow(solo.token)).review,null);
    const link=await json(await manual({ticketId:solo.id,channel:'link'}),201);
    assert.equal((await request(path+'/reviews/'+link.id+'/copied',{},owner)).status,204);
    assert((await dashboard()).requests.find(item=>item.id===link.id).copied_at);
    await set();
    const lab=await make('Résultats avis test','laboratoire');
    const proLab='/pro/'+lab.slug;
    const publicLab='/public/'+lab.slug;
    assert.equal((await request(proLab+'/reviews/settings',settings,owner)).status,204);
    assert.equal((await request(proLab+'/catalog',{kind:'service',id:lab.serviceId,name:'Libellé confidentiel',minutes:45},owner)).status,204);
    const item=await json(await request(publicLab+'/tickets',{name:'Client',serviceId:lab.serviceId}),201);
    for (const action of ['active','ready']) assert.equal((await request(proLab+'/actions',{id:item.id,action},owner)).status,204);
    const check=await json(await request(publicLab+'/t/'+item.token));
    assert.equal((await request(proLab+'/actions',{id:item.id,action:'picked_up',code:check.ticket.pickupCode},owner)).status,204);
    const view=(await json(await request(publicLab+'/t/'+item.token))).review;
    assert.equal(view.title,'Merci Client, c’est terminé.');
    assert.deepEqual(view.facts,[]);
    assert(!JSON.stringify(view).includes('Libellé confidentiel'));
  });
  await t.test('isolation, employés affectés, secrétaire masquée et lecture seule',async()=>{
    const employee=await invite('+212680000050','employee',shop.resources[1].id);
    assert.equal((await dashboard(employee)).requests.length,0);
    assert.equal((await manual({ticketId:automatic.ticket.id,channel:'qr'},employee)).status,404);
    assert.equal((await manual({phone:'+212680000051',resourceId:shop.resources[0].id,channel:'link'},employee)).status,404);
    await json(await manual({phone:'+212680000051',channel:'link'},employee),201);
    assert.equal((await dashboard(employee)).requests.length,1);
    const unassigned=await invite('+212680000058','employee');
    assert.equal((await request(path+'/reviews',undefined,unassigned)).status,403);
    assert.equal((await manual({phone:'+212680000059',channel:'link'},unassigned)).status,403);
    const viewer=await invite('+212680000052','viewer');
    assert.equal((await manual({phone:'+212680000053',channel:'link'},viewer)).status,403);
    assert.equal((await request(path+'/reviews/counter/qr',undefined,viewer)).status,403);
    const secretary=await invite('+212680000056','secretary');
    const secondary=await add('Annulation','0680000057');
    assert.equal((await request(pub+'/t/'+secondary.token,{action:'cancel'})).status,204);
    assert.equal((await manual({ticketId:secondary.id,channel:'whatsapp'},secretary)).status,403);
    const sms=await manual({ticketId:secondary.id,channel:'link'},secretary);
    assert.equal(sms.status,201);
    assert(!JSON.stringify(await dashboard(secretary)).includes('+212680000057'));
    const outsider=await login('+212680000054');
    const other=await make('Commerce neuf','coiffeur',outsider);
    assert.equal((await request(path+'/reviews',undefined,outsider)).status,404);
    assert.equal((await request('/public/'+other.slug+'/reviews/'+automatic.review.token)).status,404);
    assert.equal((await request('/pro/'+other.slug+'/reviews/settings',settings,outsider)).status,204);
    assert.equal((await request('/pro/'+other.slug+'/reviews',{ticketId:automatic.ticket.id,channel:'qr'},outsider)).status,404);
    await json(await request('/pro/'+other.slug+'/reviews',{phone:'0680000041',channel:'link'},outsider),201);
    const privateLog=await dashboard();
    assert(!JSON.stringify(privateLog).includes('+212680000051'));
  });
  async function invite(number:string,role:string,resource_id?:string) {
    const {url}=await json(await request(path+'/team/invite',{phone:number,role,resource_id,permissions:{numbers:false}},owner),201);
    const cookie=await login(number);
    await json(await request(new URL(url).pathname,{},cookie));
    return cookie;
  }
});
