// Carely controls its own public content. Keep patient and staff sessions on separate origins.
export const clinicWebsite = (import.meta.env.DEV && import.meta.env.VITE_CARELY_URL) || 'https://clinic-8aa.pages.dev/';
export const localWorkspace = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
export const publicPages = new Set([
  '/', '/index.html', '/services', '/doctors', '/about', '/rates', '/patients-rights', '/book',
]);
export const clinicDisplayName = (name: string) =>
  name === 'Demo Clinic & Diagnostics' ? 'Carely Health Clinic' : name;
