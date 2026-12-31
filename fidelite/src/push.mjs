// Prévient les iPhone que la carte a changé. Le téléphone la recharge, puis affiche le message.
import http2 from 'node:http2';

export async function prevenir(jetons, a, { hote = 'https://api.push.apple.com', ca } = {}) {
  if (!jetons.length) return { envoyes: 0, perdus: [] };
  const client = http2.connect(hote, { cert: a.cert, key: a.cle, ca });
  const perdus = []; let envoyes = 0;
  const erreur = new Promise((_, non) => client.once('error', non));
  const un = jeton => new Promise((oui, non) => {
    const r = client.request({ ':method': 'POST', ':path': `/3/device/${jeton}`, 'apns-topic': a.type });
    let etat = 0, corps = '';
    r.setEncoding('utf8');
    r.setTimeout(10000, () => { r.close(); non(new Error('Apple ne répond pas')); });
    r.on('response', h => { etat = h[':status']; });
    r.on('data', d => { corps += d; });
    r.on('error', non);
    r.on('end', () => {
      if (etat === 200) envoyes++;
      else if (etat === 410 || /BadDeviceToken|Unregistered/.test(corps)) perdus.push(jeton);
      else console.error('APNs', etat, corps);
      oui();
    });
    r.end('{}');
  });
  try { await Promise.race([Promise.all(jetons.map(un)), erreur]); } finally { client.close(); }
  return { envoyes, perdus };
}
