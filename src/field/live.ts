import { useCallback,useEffect,useRef,useState } from 'react';
import { api,ApiError } from './api';

export function useLive<T>(path:string, events?:string) {
  const [data,setData] = useState<T>();
  const [error,setError] = useState('');
  const version = useRef(0);
  const load = useCallback(async () => {
    const current = ++version.current;
    try {
      const result = await api<T>(path);
      if (current === version.current) { setData(result);setError(''); }
    } catch (cause) {
      if (current !== version.current) return;
      const issue = cause as ApiError;
      if ([401,403,404].includes(issue.status)) setData(undefined);
      setError(issue.message);
    }
  },[path]);
  useEffect(() => {
    void load();
    return () => { version.current++; };
  },[load]);
  useEffect(() => {
    if (!events) return;
    const source = new EventSource('/api'+events);
    source.addEventListener('change',load);
    source.addEventListener('unavailable',() => { source.close();void load(); });
    const refresh = setInterval(load,30_000);
    window.addEventListener('online',load);
    return () => { source.close();clearInterval(refresh);window.removeEventListener('online',load); };
  },[events,load]);
  return {data,error,load};
}
export function useMutation() {
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const active = useRef(false);
  async function run<T>(task:()=>Promise<T>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try { return await task(); }
    catch (cause) { setError((cause as Error).message); }
    finally { active.current=false;setBusy(false); }
  }
  return {error,busy,run};
}
