import { createServer } from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { bypassRls,migrate } from './db';
import { testDatabase } from './testing';

export const sampleOwner='+212612345678';
export async function harness(serve=false) {
  const {owner,appDb,close}=await testDatabase();
  await migrate(owner);
  const server=createServer();
  // Comme server/index.ts : évite un ECONNRESET sur une connexion restée inactive plus de 5 s.
  server.keepAliveTimeout=125_000;
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  if (!address || typeof address==='string') throw new Error('Port de test indisponible');
  const base=`http://127.0.0.1:${address.port}`;
  const settings=config({NODE_ENV:'test',DATABASE_URL:'unused',APP_SECRET:'integration-only account/session secret',APP_URL:base,ADMIN_PHONES:sampleOwner,WELCOME_SMS:'5'});
  const codes=new Map<string,string>();
  const app=createApp(appDb,settings,async (to,code)=>{codes.set(to,code);},serve);
  server.on('request',app);
  async function request(path:string,body?:unknown,cookie?:string) {
    return fetch(base+'/api'+path,{
      method:body===undefined?'GET':'POST',
      headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{cookie}:{})},
      body:body===undefined?undefined:JSON.stringify(body),
    });
  }
  async function login(phone=sampleOwner) {
    const sent=await request('/auth/request',{phone});
    if (sent.status!==202) throw new Error('Échec OTP test '+sent.status);
    const result=await request('/auth/verify',{phone,code:codes.get(phone)});
    if (!result.ok) throw new Error('Échec connexion test '+result.status);
    return result.headers.get('set-cookie')!.split(';')[0];
  }
  return {owner,appDb,db:bypassRls(appDb),base,request,login,codes,settings,close:async()=>{
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    await close();
  }};
}
export const fullSchedule={opens:'00:00',closes:'23:59',days:[0,1,2,3,4,5,6],self_drop:true};
export function commerceFixture(name:string,template:string,resources=['Poste 1','Poste 2']) {
  return {name,city:'Casablanca',whatsapp:sampleOwner,template,avg_minutes:25,resources,
    services:[{name:'Service terrain',minutes:25}],settings:fullSchedule};
}
export async function json<T=any>(response:Response,expected=200): Promise<T> {
  const body=await response.json();
  if (response.status!==expected) throw new Error(`HTTP ${response.status} (attendu ${expected}) · ${JSON.stringify(body)}`);
  return body;
}
