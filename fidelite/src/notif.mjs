// Notifications gratuites (Web Push). Sur iPhone, la carte doit d'abord être ajoutée à l'écran d'accueil.
import { createHash } from 'node:crypto';
import { generateVAPIDKeys, sendNotification } from 'web-push';

// Seuls les services d'envoi des navigateurs sont acceptés : le serveur n'écrit jamais à une autre adresse.
const SERVICES = /^(web\.push\.apple\.com|[\w-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/;
export function abonnement(s) {
  try {
    const u = new URL(s.endpoint), { p256dh, auth } = s.keys;
    if (u.protocol !== 'https:' || u.port || u.username || !SERVICES.test(u.hostname) || s.endpoint.length > 1000) return null;
    if (Buffer.from(p256dh, 'base64url').length !== 65 || Buffer.from(auth, 'base64url').length !== 16) return null;
    return { endpoint: u.href, keys: { p256dh, auth } };
  } catch { return null; }
}
export const cleDe = (id, s) => `notif/${id}/${createHash('sha256').update(s.endpoint).digest('hex').slice(0, 24)}`;

// Les clés d'envoi sont créées une seule fois, puis gardées sur le serveur.
export async function cles(db) {
  const k = await db.lire('notif-cles');
  if (k) return k.valeur;
  await db.ecrire('notif-cles', generateVAPIDKeys(), { neuf: true });
  return (await db.lire('notif-cles')).valeur;
}

export async function envoyer(s, message, k) {
  try {
    await sendNotification(s, JSON.stringify(message), { vapidDetails: { subject: 'https://urhusauto.fr', publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 3 * 86400, timeout: 8000 });
    return 'ok';
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) return 'perdu';
    console.error('notification', e.statusCode || e.message, String(e.body || '').slice(0, 200)); return 'echec';
  }
}
