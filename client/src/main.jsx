import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import FamilyDashboard from './components/FamilyDashboard.jsx';
import { I18nProvider } from './i18n/index.jsx';
import './index.css';
import { applyTextScale } from './lib/prefs.js';

applyTextScale(); // before the first paint, so the text never jumps
// Budget phones get solid cards instead of frosted glass (blur is the costliest effect we use).
if ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory && navigator.deviceMemory <= 4)) {
  document.documentElement.classList.add('lite');
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider>
      {window.location.pathname.startsWith('/family') ? <FamilyDashboard /> : <App />}
    </I18nProvider>
  </React.StrictMode>,
);

// Installable app (PWA): cache the app shell so Kavach opens instantly. Production builds only,
// so development always runs the latest code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
// Home-screen shortcut "Call 1930" (manifest.webmanifest) opens the dialler straight away.
if (new URLSearchParams(window.location.search).get('call') === '1930') {
  window.history.replaceState(null, '', '/');
  window.location.href = 'tel:1930';
}
