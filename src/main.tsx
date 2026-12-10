/// <reference types="vite-plugin-pwa/client" />
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initializePwaInstall } from './utils/pwaInstall';

const PRELOAD_RELOAD_KEY = 'sts-vite-preload-reload-at';
const PRELOAD_RETRY_WINDOW_MS = 60_000;

const clearStaleAppCache = async () => {
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
    await Promise.all(registrations.map(registration => registration.unregister().catch(() => false)));
  }

  if ('caches' in window) {
    const cacheNames = await caches.keys().catch(() => []);
    const appCaches = cacheNames.filter(name => name.includes('workbox'));
    await Promise.all(appCaches.map(name => caches.delete(name).catch(() => false)));
  }
};

window.addEventListener('vite:preloadError', event => {
  let lastReloadAt = 0;
  try {
    lastReloadAt = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || 0);
  } catch {
    // Storage can be unavailable in private browsing; this page still gets one retry.
  }

  if (Date.now() - lastReloadAt < PRELOAD_RETRY_WINDOW_MS) return;

  try {
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    // Continue with the reload when storage is unavailable.
  }

  event.preventDefault();
  void clearStaleAppCache().finally(() => window.location.reload());
});

initializePwaInstall();
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
