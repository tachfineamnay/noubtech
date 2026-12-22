import type { Config } from './config';
import type { NotificationChannel } from './ledger';

export type ProviderSendInput = {
  channel: NotificationChannel;
  to: string;
  message: string;
  idempotencyKey: string;
};

export type ProviderResult =
  | { status: 'sent'; providerName: string; providerId: string; simulated?: boolean }
  | { status: 'failed'; providerName: string; retryable: boolean; error: string; simulated?: boolean }
  | { status: 'blocked'; providerName: string; error: string };

export type ProviderAdapter = {
  name: string;
  available: boolean;
  simulated?: boolean;
  send: (input: ProviderSendInput) => Promise<ProviderResult>;
};

export type ProviderAdapters = Partial<Record<NotificationChannel, ProviderAdapter>>;

export type ProviderState = {
  web: 'free';
  push: 'configured' | 'blocked';
  whatsapp: 'configured' | 'blocked';
  sms: 'configured' | 'blocked';
};

export function providerStatus(config: Config): ProviderState {
  return {
    web: 'free',
    push: config.PUSH_HTTP_URL && config.PUSH_HTTP_TOKEN ? 'configured' : 'blocked',
    whatsapp: config.WA_HTTP_URL && config.WA_HTTP_TOKEN ? 'configured' : 'blocked',
    sms: config.SMS_HTTP_URL && config.SMS_HTTP_TOKEN ? 'configured' : 'blocked',
  };
}

function makeHttpAdapter(
  name: string,
  url: string | undefined,
  token: string | undefined,
): ProviderAdapter {
  if (!url || !token) {
    return {
      name,
      available: false,
      send: async () => ({
        status: 'blocked',
        providerName: name,
        error: `BLOCKED: fournisseur ${name} non configuré.`,
      }),
    };
  }
  return {
    name,
    available: true,
    send: async input => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify(input),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (response.status >= 500 || response.status === 429) {
        return {
          status: 'failed',
          providerName: name,
          retryable: true,
          error: `Erreur temporaire ${response.status} (${name}).`,
        };
      }
      const result = (await response.json()) as { accepted?: unknown; id?: unknown; error?: unknown };
      if (result.accepted === false) {
        return {
          status: 'failed',
          providerName: name,
          retryable: false,
          error: typeof result.error === 'string' ? result.error.slice(0, 160) : `Refus ${name}.`,
        };
      }
      if (!response.ok || result.accepted !== true || typeof result.id !== 'string' || !result.id || result.id.length > 200) {
        throw new Error(`Réponse ${name} indéterminée.`);
      }
      return { status: 'sent', providerName: name, providerId: result.id };
    },
  };
}

export function buildAdapters(config: Config): ProviderAdapters {
  return {
    web: {
      name: 'web',
      available: true,
      send: async input => ({
        status: 'sent',
        providerName: 'web',
        providerId: `web:${input.idempotencyKey}`,
      }),
    },
    push: makeHttpAdapter('push', config.PUSH_HTTP_URL, config.PUSH_HTTP_TOKEN),
    whatsapp: makeHttpAdapter('whatsapp', config.WA_HTTP_URL, config.WA_HTTP_TOKEN),
    sms: makeHttpAdapter('sms', config.SMS_HTTP_URL, config.SMS_HTTP_TOKEN),
  };
}

/** Adaptateur de simulation explicite (tests / recette uniquement, jamais silencieux). */
export function simulatedAdapter(
  channel: NotificationChannel,
  behavior: (input: ProviderSendInput) => Promise<ProviderResult> | ProviderResult,
): ProviderAdapter {
  return {
    name: `sim:${channel}`,
    available: true,
    simulated: true,
    send: async input => {
      const result = await behavior(input);
      if (result.status === 'blocked') return result;
      return { ...result, simulated: true };
    },
  };
}

export function channelUnitCost(config: Config, channel: NotificationChannel): { credits: number; cents: number } {
  if (channel === 'web' || channel === 'push') return { credits: 0, cents: 0 };
  if (channel === 'whatsapp') return { credits: 1, cents: config.WA_UNIT_COST_CENTS };
  return { credits: 1, cents: config.SMS_UNIT_COST_CENTS };
}
