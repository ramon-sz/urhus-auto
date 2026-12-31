self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { /* message vide */ }
  e.waitUntil(self.registration.showNotification(m.titre || 'URHUS AUTO', { body: m.texte || 'Ouvrez votre carte de fidélité.', icon: '/icone-192.png', lang: 'fr', data: m.lien || '/' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => { const c = l.find(x => x.url.includes('/carte')); return c ? c.focus() : self.clients.openWindow(e.notification.data); }));
});
