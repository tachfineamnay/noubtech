import { createRoot } from 'react-dom/client';
import { lazy,Suspense } from 'react';
import FieldApp from './field/FieldApp';

const root=createRoot(document.getElementById('root')!);
if (import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE==='1' && location.pathname==='/demo') {
  const Demo=lazy(async()=>{
    await import('./index.css');
    return import('./App');
  });
  root.render(<Suspense fallback={<p>Chargement…</p>}><Demo /></Suspense>);
} else {
  root.render(<FieldApp />);
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>void navigator.serviceWorker.register('/sw.js').catch(()=>{}));
}
