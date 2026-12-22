import type { Resource, Service, Ticket } from './model';
import { inProgress, queueWaiting } from './model';

export type Range = [number, number];
export type EstimateReason = 'paused' | 'stale' | 'unavailable';
export type EstimateResult = {
  resourceId?: string;
  ahead: number;
  presentAhead: number;
  remoteAhead: number;
  start: Range | null;
  ready: Range | null;
  reliable: boolean;
  reason?: EstimateReason;
};

export function median(values: number[]) {
  const ordered = [...values].sort((a,b) => a-b);
  const center = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[center] : (ordered[center - 1] + ordered[center]) / 2;
}

export function resourceCanServe(resource: Resource, serviceId: string): boolean {
  if (resource.available === false) return false;
  if (!resource.skills || !resource.skills.length) return true;
  return resource.skills.includes(serviceId);
}

function range(minutes: number, ready: boolean, wide: boolean): Range {
  const lowFactor = wide ? 0.75 : 0.8;
  const highFactor = wide ? 1.4 : 1.25;
  return [Math.max(ready ? 1 : 0, Math.floor(minutes * lowFactor)), Math.ceil(minutes * highFactor)];
}

export function estimate(input: {
  resources: Resource[]; services: Service[]; tickets: Ticket[]; historical: Record<string, number[]>;
  service: Service; resourceId?: string; ticket?: Ticket; paused: boolean; reserved: Record<string, number>; now: Date;
  lastPassage?: Date | null;
}): EstimateResult {
  const { resources, services, tickets, historical, service, resourceId, ticket, paused, reserved, now, lastPassage } = input;
  const duration = (id: string) => historical[id]?.length ? median(historical[id]) : services.find(item => item.id === id)?.minutes ?? service.minutes;
  const samples = historical[service.id]?.length ?? 0;
  const wide = samples > 0 && samples < 3;

  const allowed = resources.filter(item =>
    resourceId ? item.id === resourceId : resourceCanServe(item, service.id),
  );
  if (!allowed.length) {
    return { resourceId: undefined, ahead: 0, presentAhead: 0, remoteAhead: 0, start: null, ready: null, reliable: false, reason: 'unavailable' };
  }

  const before = tickets.filter(item => item.id !== ticket?.id && !((ticket?.priority && !item.priority) && !inProgress.includes(item.status))
    && (!ticket || inProgress.includes(item.status) || item.priority && !ticket.priority ||
      new Date(item.queued_at ?? item.created_at).getTime() < new Date(ticket.queued_at ?? ticket.created_at).getTime() || (new Date(item.queued_at ?? item.created_at).getTime() === new Date(ticket.queued_at ?? ticket.created_at).getTime() && item.id < ticket.id)));

  const workload = allowed.map(resource => {
    const active = before.filter(item => item.resource_id === resource.id && inProgress.includes(item.status));
    const waiting = before.filter(item => item.resource_id === resource.id && queueWaiting.includes(item.status) && item.status !== 'late');
    const presentAhead = active.length + waiting.filter(item => item.status === 'present' || item.status === 'deposited' || item.status === 'waiting').length;
    const remoteAhead = waiting.filter(item => item.status === 'route').length;
    const load = waiting.reduce((total, item) => total + duration(item.service_id), reserved[resource.id] ?? 0)
      + active.reduce((total, item) => total + Math.max(1, duration(item.service_id) - (now.getTime() - new Date(item.started_at ?? now).getTime()) / 60000), 0);
    return { resourceId: resource.id, ahead: active.length + waiting.length, presentAhead, remoteAhead, load };
  }).sort((a,b) => a.load - b.load || a.ahead - b.ahead);

  const best = workload[0];
  const active = ticket && inProgress.includes(ticket.status);
  const baseAhead = active ? 0 : best?.ahead ?? 0;
  const presentAhead = active ? 0 : best?.presentAhead ?? 0;
  const remoteAhead = active ? 0 : best?.remoteAhead ?? 0;

  if (paused) {
    return { resourceId: best?.resourceId, ahead: baseAhead, presentAhead, remoteAhead, start: null, ready: null, reliable: false, reason: 'paused' };
  }

  // Détection honnête de file bloquée / non confirmée :
  // si un passage ou un ticket actif dure bien au-delà de la durée attendue, l'estimation est déclarée inconnue.
  const staleThresholdMinutes = Math.max(45, duration(service.id) * 2.5);
  const stalledActive = tickets.some(item =>
    allowed.some(r => r.id === item.resource_id) &&
    inProgress.includes(item.status) &&
    item.started_at &&
    (now.getTime() - new Date(item.started_at).getTime()) / 60000 > staleThresholdMinutes,
  );
  const staleQueue = Boolean(
    lastPassage &&
    baseAhead > 0 &&
    !tickets.some(item => allowed.some(r => r.id === item.resource_id) && inProgress.includes(item.status)) &&
    (now.getTime() - new Date(lastPassage).getTime()) / 60000 > staleThresholdMinutes,
  );
  if (stalledActive || staleQueue) {
    return { resourceId: best?.resourceId, ahead: baseAhead, presentAhead, remoteAhead, start: null, ready: null, reliable: false, reason: 'stale' };
  }

  const start = active ? 0 : best?.load ?? 0;
  const remaining = active && ticket.started_at ? Math.max(1, duration(service.id) - (now.getTime() - new Date(ticket.started_at).getTime()) / 60000) : duration(service.id);
  return {
    resourceId: best?.resourceId,
    ahead: baseAhead,
    presentAhead,
    remoteAhead,
    start: range(start, false, wide),
    ready: range(start + remaining, true, wide),
    reliable: true,
  };
}
