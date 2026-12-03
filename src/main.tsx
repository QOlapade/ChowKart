import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App as CapApp } from '@capacitor/app';
import App from './App.tsx';
import { isNativeMobileShell } from './lib/apiBase';
import './index.css';

const nativeShell = isNativeMobileShell();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && !nativeShell) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Offline cache is ready for Market Mode and saved plans
    },
  });
}

if (nativeShell) {
  void CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack && window.location.pathname !== '/') {
      window.history.back();
    } else {
      void CapApp.exitApp();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
