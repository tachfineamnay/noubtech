import { randomUUID } from 'node:crypto';
import type { Config } from './config';
import { addShop,catalog,shopInput,log,touch } from './commerce';
import { one,setTenant,type Connection } from './db';
import { addTicket,findTicket,ticketInput,transition } from './tickets';


const demonstrations = [
  {slug:'salon-yassine',name:'Salon Yassine',template:'coiffeur',resource:'Chaise',count:2,service:'Coupe',minutes:25},
  {slug:'lavage-atlas',name:'Lavage Atlas',template:'lavage',resource:'Poste',count:3,service:'Lavage complet',minutes:35},
];
export async function seedDemo(tx: Connection, settings: Config, number: string) {
  const user=await one<{id:string;phone:string}>(tx,`INSERT INTO pro_users(id,phone) VALUES ($1,$2)
    ON CONFLICT (phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id,phone`,[randomUUID(),number]);
  const result:string[]=[];
  for (const item of demonstrations) {
    const existing=await one<{id:string;demo:boolean}>(tx,'SELECT id,demo FROM shops WHERE slug=$1',[item.slug]);
    if (existing) {
      await setTenant(tx,existing.id);
      const owner=await one(tx,`SELECT 1 FROM members WHERE shop_id=$1 AND user_id=$2 AND role='owner' AND active`,[existing.id,user!.id]);
      if (!existing.demo || !owner) throw new Error('Le slug de démonstration est déjà utilisé.');
      result.push(item.slug);
      continue;
    }
    const shop=await addShop(tx,user!,shopInput.parse({
      name:item.name,city:'Casablanca',whatsapp:number,template:item.template,avg_minutes:item.minutes,
      resources:Array.from({length:item.count},(_,i)=>item.resource+' '+(i+1)),
      services:[{name:item.service,minutes:item.minutes}],
      settings:{opens:'00:00',closes:'23:59',days:[0,1,2,3,4,5,6],self_drop:true},
    }),0,true);
    await populateDemo(tx,settings,shop,user!.id);
    result.push(shop.slug);
  }
  return result;
}
export async function populateDemo(tx: Connection, settings: Config, shop: Parameters<typeof addTicket>[2], actor: string) {
  const {resources,services}=await catalog(tx,shop.id);
  for (const [index,resource] of resources.entries()) {
    for (const [n,given] of ['Amine','Salma','Mehdi'].entries()) {
      const receipt=await addTicket(tx,settings,shop,ticketInput.parse({
        name:given,resourceId:resource.id,serviceId:services[0].id,
        detail:shop.mode==='wajed'?{plate:`DEMO-${index+1}${n+1}`}:{},
      }),actor);
      if (n===0) {
        const ticket=await findTicket(tx,shop,receipt.id);
        const active=await transition(tx,settings,shop,ticket,'active',actor);
        if (shop.mode==='wajed' && index===0) await transition(tx,settings,shop,active,'soon',actor);
      }
    }
  }
  await log(tx,shop.id,actor,null,'données de démonstration');
  await touch(tx,shop.id);
}
