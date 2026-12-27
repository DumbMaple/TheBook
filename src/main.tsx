import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    if (sessionStorage.getItem('tb_sw_reloaded')) return;
    refreshing = true;
    sessionStorage.setItem('tb_sw_reloaded', '1');
    window.location.reload();
  });

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        void registration.update();
      }
    },
  });
}

// Recover once if a stale PWA cache ever renders JS without the stylesheet loaded
if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    const canvasBg = getComputedStyle(document.documentElement)
      .getPropertyValue('--bg-canvas')
      .trim();
    if (!canvasBg && !sessionStorage.getItem('tb_css_retry')) {
      sessionStorage.setItem('tb_css_retry', '1');
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .finally(() => window.location.reload());
      } else {
        window.location.reload();
      }
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
