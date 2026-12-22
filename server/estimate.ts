import type { Resource, Service, Ticket } from './model';
import { inProgress, queueWaiting } from './model';

export type Range = [number, number];
export function median(values: number[]) {
  const ordered = [...values].sort((a,b) => a-b);
  const center = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[center] : (ordered[center - 1] + ordered[center]) / 2;
}
function range(minutes: number, ready = false): Range {
  return [Math.max(ready ? 1 : 0, Math.floor(minutes * .8)), Math.ceil(minutes * 1.25)];
}
export function estimate(input: {
  resources: Resource[]; services: Service[]; tickets: Ticket[]; historical: Record<string, number[]>;
  service: Service; resourceId?: string; ticket?: Ticket; paused: boolean; reserved: Record<string, number>; now: Date;
}) {
  const { resources, services, tickets, historical, service, resourceId, ticket, paused, reserved, now } = input;
  const duration = (id: string) => historical[id]?.length ? median(historical[id]) : services.find(item => item.id === id)?.minutes ?? service.minutes;
  const allowed = resources.filter(item => !resourceId || item.id === resourceId);
  const before = tickets.filter(item => item.id !== ticket?.id && !((ticket?.priority && !item.priority) && !inProgress.includes(item.status))
    && (!ticket || inProgress.includes(item.status) || item.priority && !ticket.priority ||
      new Date(item.queued_at ?? item.created_at).getTime() < new Date(ticket.queued_at ?? ticket.created_at).getTime() || (new Date(item.queued_at ?? item.created_at).getTime() === new Date(ticket.queued_at ?? ticket.created_at).getTime() && item.id < ticket.id)));
  const workload = allowed.map(resource => {
    const active = before.filter(item => item.resource_id === resource.id && inProgress.includes(item.status));
    const waiting = before.filter(item => item.resource_id === resource.id && queueWaiting.includes(item.status) && item.status !== 'late');
    const load = waiting.reduce((total, item) => total + duration(item.service_id), reserved[resource.id] ?? 0)
      + active.reduce((total, item) => total + Math.max(1, duration(item.service_id) - (now.getTime() - new Date(item.started_at ?? now).getTime()) / 60000), 0);
    return { resourceId: resource.id, ahead: active.length + waiting.length, load };
  }).sort((a,b) => a.load - b.load || a.ahead - b.ahead);
  const best = workload[0];
  const active = ticket && inProgress.includes(ticket.status);
  const start = active ? 0 : best?.load ?? 0;
  const remaining = active && ticket.started_at ? Math.max(1, duration(service.id) - (now.getTime() - new Date(ticket.started_at).getTime()) / 60000) : duration(service.id);
  return { resourceId: best?.resourceId, ahead: active ? 0 : best?.ahead ?? 0, start: paused ? null : range(start), ready: paused ? null : range(start + remaining, true) };
}
