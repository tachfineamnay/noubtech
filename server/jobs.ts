import type { Config } from './config';
import { bypassRls,one,withTenant,type Database } from './db';
import type { Shop,Ticket } from './model';
import { dispatchOne,enqueue,httpSms,recoverSending } from './sms';
import { appendTicketEvent,enqueueOutbox,transition } from './tickets';
import { reviewMaintenance } from './reviews';
import { dispatchIntentOnce, processOutboxOnce, recoverStaleIntents } from './notifications';

const dueTickets = `FROM shops s JOIN tickets t ON t.shop_id=s.id
  LEFT JOIN reservations r ON r.shop_id=s.id AND r.ticket_id=t.id`;
const due = `(
  t.status='ready' AND t.ready_at<=now()-s.pickup_minutes*interval '1 minute'
  OR t.status IN ('ready','unclaimed') AND t.ready_at<=now()-s.reminder_minutes*interval '1 minute'
    AND (
      t.consent AND t.phone_cipher IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.shop_id=t.shop_id AND n.ticket_id=t.id AND n.event='pickup_reminder')
      OR NOT EXISTS(SELECT 1 FROM ticket_outbox o WHERE o.shop_id=t.shop_id AND o.ticket_id=t.id AND o.idempotency_key='ticket:'||t.id::text||':stagnation:ready')
    )
  OR t.mode='wajed' AND t.status IN ('deposited','waiting','active','soon')
    AND t.created_at<=now()-greatest(s.reminder_minutes,60)*interval '1 minute'
    AND NOT EXISTS(SELECT 1 FROM ticket_outbox o WHERE o.shop_id=t.shop_id AND o.ticket_id=t.id AND o.idempotency_key='ticket:'||t.id::text||':stagnation:custody')
  OR t.status='reserved' AND (
    r.starts_at<=now()-s.no_show_minutes*interval '1 minute'
    OR s.booking_reminder_minutes>0 AND t.consent AND t.phone_cipher IS NOT NULL AND r.starts_at>now()
      AND r.starts_at<=now()+s.booking_reminder_minutes*interval '1 minute'
      AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.shop_id=t.shop_id AND n.ticket_id=t.id AND n.event='booking_reminder')
  )
)`;
export async function maintenance(db: Database, config: Config) {
  const {rows} = await db.query<{id:string}>(`SELECT DISTINCT s.id ${dueTickets} WHERE ${due}`);
  for (const {id} of rows) {
    await withTenant(db,id,async tx => {
      const shop = await one<Shop>(tx,'SELECT * FROM shops WHERE id=$1 FOR UPDATE',[id]);
      if (!shop) return;
      const {rows:tickets} = await tx.query<Ticket & {starts_at:Date|null}>(`
        SELECT t.*,r.starts_at ${dueTickets} WHERE s.id=$1 AND ${due}`,[id]);
      const now = Date.now();
      for (const ticket of tickets) {
        if (ticket.status === 'ready' || ticket.status === 'unclaimed') {
          if (now >= new Date(ticket.ready_at!).getTime()+shop.reminder_minutes*60000) {
            await enqueue(tx,config,shop,ticket,'pickup_reminder');
            await appendTicketEvent(tx,{
              shopId:shop.id,ticketId:ticket.id,version:ticket.version,eventType:'ticket.stagnation_reminder',
              fromStatus:ticket.status,toStatus:ticket.status,fromPresence:ticket.presence,toPresence:ticket.presence,
              meta:{stage:'ready'},
            });
            await enqueueOutbox(tx,{
              shopId:shop.id,ticketId:ticket.id,eventType:'ticket.stagnation_reminder',
              idempotencyKey:`ticket:${ticket.id}:stagnation:ready`,
              payload:{stage:'ready',status:ticket.status},
            });
          }
          if (ticket.status === 'ready' && now >= new Date(ticket.ready_at!).getTime()+shop.pickup_minutes*60000)
            await transition(tx,config,shop,ticket,'unclaimed',null);
        } else if (ticket.mode === 'wajed' && ['deposited','waiting','active','soon'].includes(ticket.status)) {
          await appendTicketEvent(tx,{
            shopId:shop.id,ticketId:ticket.id,version:ticket.version,eventType:'ticket.stagnation_reminder',
            fromStatus:ticket.status,toStatus:ticket.status,fromPresence:ticket.presence,toPresence:ticket.presence,
            meta:{stage:'custody'},
          });
          await enqueueOutbox(tx,{
            shopId:shop.id,ticketId:ticket.id,eventType:'ticket.stagnation_reminder',
            idempotencyKey:`ticket:${ticket.id}:stagnation:custody`,
            payload:{stage:'custody',status:ticket.status},
          });
        } else if (now >= new Date(ticket.starts_at!).getTime()+shop.no_show_minutes*60000) {
          await transition(tx,config,shop,ticket,'no_show',null);
        } else if (shop.booking_reminder_minutes > 0 && now < new Date(ticket.starts_at!).getTime()) {
          await enqueue(tx,config,shop,ticket,'booking_reminder');
        }
      }
    });
  }
  await reviewMaintenance(db,config);
  await recoverSending(db);
  await recoverStaleIntents(db);
  await db.query('DELETE FROM ticket_requests WHERE expires_at<now()');
  await db.query('DELETE FROM rate_windows WHERE resets_at<now()');
  await db.query('DELETE FROM sessions WHERE expires_at<now()');
  await db.query('DELETE FROM otp_challenges WHERE expires_at<now()');
  await db.query('DELETE FROM invitations WHERE expires_at<now()');
}
/** `onCycle` n'est appelé qu'après un cycle complet sans erreur. */
export function startJobs(database: Database, config: Config, onCycle = () => {}) {
  const db = bypassRls(database);
  const send = httpSms(config);
  let busy = false;
  let last = 0;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      if (Date.now()-last>30_000) { await maintenance(db,config); last=Date.now(); }
      for (let i=0;i<10;i++) if (!await processOutboxOnce(db,config)) break;
      for (let i=0;i<10;i++) if (!await dispatchIntentOnce(db,config)) break;
      for (let i=0;i<10;i++) if (!await dispatchOne(db,config,send)) break;
      onCycle();
    } catch(error) {
      console.error('Traitement de fond',error instanceof Error ? error.name : 'Erreur');
    } finally { busy=false; }
  },1800);
  return () => clearInterval(timer);
}
