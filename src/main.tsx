import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-devanagari';
import './clinic.css';
import App from './Clinic';
import { clinicWebsite, publicPages } from './site';

const path = location.pathname.replace(/\/+$/, '') || '/';
if (publicPages.has(path)) {
  location.replace(new URL(path === '/index.html' ? '/' : path, clinicWebsite).href);
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
