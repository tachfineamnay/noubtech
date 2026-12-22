import test from 'node:test';
import assert from 'node:assert/strict';
import { estimate,median } from './estimate';
import { resourceScope,rights,type Member,type Ticket } from './model';

test('les estimations combinent historique médian, poste parallèle, temps écoulé et réservation',()=>{
  const now=new Date('2026-12-22T12:00:00Z');
  const service={id:'wash',name:'Lavage',minutes:35};
  const ticket=(id:string,resource_id:string,status:Ticket['status'],started_at:Date|null=null)=>({
    id,resource_id,status,service_id:'wash',started_at,created_at:new Date('2026-12-22T11:00:00Z'),
  } as Ticket);
  const input={now,service,services:[service],resources:[{id:'a',name:'A'},{id:'b',name:'B'}],
    tickets:[ticket('one','a','active',new Date('2026-12-22T11:50:00Z')),ticket('two','a','waiting'),ticket('three','b','late')],
    historical:{wash:[16,20,60]},reserved:{b:8},paused:false};
  assert.equal(median([5,1,3,7]),4);
  assert.deepEqual(estimate(input),{resourceId:'b',ahead:0,start:[6,10],ready:[22,35]});
  assert.deepEqual(estimate({...input,resourceId:'a'}),{resourceId:'a',ahead:2,start:[24,38],ready:[40,63]});
  assert.equal(estimate({...input,paused:true}).start,null);
  assert.deepEqual(estimate({...input,tickets:[],historical:{},reserved:{}}).ready,[28,44]);
});
test('permissions limitées pour la lecture seule et affectation réservée à l’employé',()=>{
  const employee:Member={role:'employee',permissions:{numbers:true},resource_id:'r1'};
  assert.equal(resourceScope(employee),'r1');
  assert.equal(rights(employee).numbers,true);
  assert.equal(rights(employee).team,false);
  assert.equal(resourceScope({...employee,role:'secretary'}),null);
  assert.equal(rights({...employee,role:'secretary',permissions:{numbers:false}}).numbers,false);
  assert(Object.values(rights({...employee,role:'viewer'})).every(value=>!value));
});
