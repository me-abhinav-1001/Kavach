import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { I18nProvider } from './i18n/index.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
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
