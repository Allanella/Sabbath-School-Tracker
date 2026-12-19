import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const alreadyReloaded = sessionStorage.getItem('chunk-reload');
  if (!alreadyReloaded) {
    sessionStorage.setItem('chunk-reload', '1');
    const url = new URL(window.location.href);
    url.searchParams.set('_reload', Date.now().toString());
    window.location.replace(url.toString());
  }
});

window.addEventListener('load', () => {
  window.setTimeout(() => {
    sessionStorage.removeItem('chunk-reload');
  }, 8000);
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Temporarily disable service worker
// if ('serviceWorker' in navigator) {
//   window.addEventListener('load', () => {
//     navigator.serviceWorker.register('/sw.js')
//   });
// }