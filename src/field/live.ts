import { useCallback,useEffect,useRef,useState } from 'react';
import { api,ApiError } from './api';

export type LiveStatus = 'connecting' | 'live' | 'polling';

export function useLive<T>(path:string | null, events?:string) {
  const [data,setData] = useState<T>();
  const [error,setError] = useState('');
  const [errorStatus,setErrorStatus] = useState<number>(0);
  const [loading,setLoading] = useState(Boolean(path));
  const [lastUpdated,setLastUpdated] = useState<number | null>(null);
  const [liveStatus,setLiveStatus] = useState<LiveStatus>(events ? 'connecting' : 'polling');
  const version = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const current = ++version.current;
    try {
      const result = await api<T>(path);
      if (current === version.current) {
        setData(result);
        setError('');
        setErrorStatus(0);
        setLastUpdated(Date.now());
        setLoading(false);
      }
    } catch (cause) {
      if (current !== version.current) return;
      const issue = cause as ApiError;
      if ([401,403,404,410].includes(issue.status)) setData(undefined);
      setError(issue.message);
      setErrorStatus(issue.status ?? 0);
      setLoading(false);
    }
  },[path]);
  useEffect(() => {
    if (!path) {
      setData(undefined);
      setLoading(false);
      return;
    }
    setLoading(true);
    void load();
    return () => { version.current++; };
  },[path,load]);
  useEffect(() => {
    if (!path || !events) {
      setLiveStatus('polling');
      return;
    }
    let disposed = false;
    let source: EventSource | undefined;
    let reconnectTimer: number | undefined;
    let pollTimer: number | undefined;
    let attempt = 0;

    const startPolling = (intervalMs: number) => {
      if (pollTimer !== undefined) clearInterval(pollTimer);
      pollTimer = window.setInterval(() => { if (!disposed) void load(); }, intervalMs);
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== undefined) return;
      setLiveStatus('polling');
      startPolling(5_000);
      const delay = Math.min(30_000, 2_000 * Math.pow(2, attempt));
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed) return;
      source?.close();
      setLiveStatus(attempt === 0 ? 'connecting' : 'polling');
      const next = new EventSource('/api'+events);
      source = next;
      next.addEventListener('open', () => {
        if (disposed) return;
        attempt = 0;
        setLiveStatus('live');
        startPolling(30_000);
      });
      next.addEventListener('change', () => { if (!disposed) void load(); });
      next.addEventListener('unavailable', () => {
        next.close();
        if (!disposed) {
          void load();
          scheduleReconnect();
        }
      });
      next.addEventListener('error', () => {
        next.close();
        if (!disposed) scheduleReconnect();
      });
    };

    const handleOnline = () => {
      if (disposed) return;
      void load();
      attempt = 0;
      if (reconnectTimer !== undefined) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }
      connect();
    };

    const handleVisibility = () => {
      if (!disposed && document.visibilityState === 'visible') {
        void load();
        if (!source || source.readyState === EventSource.CLOSED) handleOnline();
      }
    };

    connect();
    startPolling(30_000);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      disposed = true;
      source?.close();
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      if (pollTimer !== undefined) clearInterval(pollTimer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  },[events,load]);
  return {data,error,errorStatus,loading,lastUpdated,load,liveStatus};
}
export function useMutation() {
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const active = useRef(false);
  const clearError = useCallback(() => setError(''), []);
  async function run<T>(task:()=>Promise<T>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try { return await task(); }
    catch (cause) { setError((cause as Error).message); }
    finally { active.current=false;setBusy(false); }
  }
  return {error,busy,run,clearError};
}
