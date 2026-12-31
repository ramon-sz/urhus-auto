import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { generateRequestDetails } from 'web-push';
import { creer, telephone } from '../src/app.mjs';
import { abonnement } from '../src/notif.mjs';
import { memoire } from '../src/store.mjs';

const CODE = 'mot-de-passe-é', JOUR = 864e5, B = 'https://carte.test';
const tel = (n = 1, hote = 'web.push.apple.com') => { const e = createECDH('prime256v1'); e.generateKeys(); return { endpoint: `https://${hote}/tel-${n}`, keys: { p256dh: e.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } }; };
async function monde() {
  const db = memoire(), h = { t: Date.UTC(2027, 0, 1, 9) }, recus = [], reponse = {};
  const pousser = async (s, m, k) => {
    generateRequestDetails(s, JSON.stringify(m), { vapidDetails: { subject: 'https://urhusauto.fr', ...k } });     // chiffrement réel, sans envoi
    const r = reponse[s.endpoint] || 'ok'; if (r === 'ok') recus.push({ ...m, a: s.endpoint }); return r;
  };
  const app = () => creer({ db, env: { ADMIN_CODE: CODE, BASE_URL: B }, maintenant: () => h.t, pousser });
  const appel = async (m, p, corps, auth) => { const r = await (await app()).fetch(new Request(B + '/api/' + p, { method: m, body: corps && JSON.stringify(corps), headers: auth ? { authorization: auth } : {} })); return { s: r.status, j: await r.json(), h: r.headers }; };
  const gerant = (m, p, c) => appel(m, 'gerant/' + p, c, 'Bearer ' + encodeURIComponent(CODE));
  const inscrire = async (prenom = 'Karim', t = '06 12 34 56 78', rappel = true) => { const r = await appel('POST', 'inscription', { prenom, telephone: t, rappel }); assert.equal(r.s, 201); const [id, jeton] = r.j.lien.split('?c=')[1].split('.'); return { id, t: jeton }; };
  const activer = (c, s, nouveau = true) => appel('POST', `carte/${c.id}/notif?t=${c.t}`, { abonnement: s, nouveau });
  const point = (c, plus = {}) => gerant('POST', 'carte/' + c.id, { action: 'point', ...plus });
  return { db, h, recus, reponse, app, appel, gerant, inscrire, activer, point };
}

test('numéros de téléphone', () => {
  for (const [a, b] of [['06 12 34 56 78', '33612345678'], ['+33 (0)6 12 34 56 78', '33612345678'], ['0033612345678', '33612345678'], ['+34 612 345 678', '34612345678'], ['0612', null], ['', null]]) assert.equal(telephone(a), b, a);
});

test('inscription, doublon et accès', async () => {
  const m = await monde(), c = await m.inscrire();
  assert.equal((await m.appel('POST', 'inscription', { prenom: 'X', telephone: '+33612345678' })).s, 409);
  assert.equal((await m.appel('POST', 'inscription', { prenom: '', telephone: '0612345679' })).s, 400);
  const v = await m.appel('GET', `carte/${c.id}?t=${c.t}`);
  assert.equal(v.j.points, 0); assert.match(v.j.qr, /<svg/); assert.equal(v.j.tel, undefined); assert.ok(v.j.cle);
  assert.equal((await m.appel('GET', `carte/${c.id}?t=${c.t}`)).j.cle, v.j.cle);
  for (const p of ['', '/manifeste']) assert.equal((await m.appel('GET', `carte/${c.id}${p}?t=faux`)).s, 404);
  assert.equal((await m.appel('POST', `carte/${c.id}/notif?t=faux`, { abonnement: tel() })).s, 404);
  const f = await m.appel('GET', `carte/${c.id}/manifeste?t=${c.t}`);
  assert.equal(f.j.start_url, `/carte?c=${c.id}.${c.t}`); assert.equal(f.j.display, 'standalone');
  assert.equal((await m.appel('GET', 'gerant/cartes', undefined, 'Bearer faux')).s, 401);
  for (let i = 0; i < 9; i++) await m.appel('GET', 'gerant/cartes', undefined, 'Bearer faux');
  assert.equal((await m.gerant('GET', 'cartes')).s, 429);
});

test('points, annulation et cadeau', async () => {
  const m = await monde(), c = await m.inscrire();
  assert.equal((await m.point(c)).j.points, 1);
  assert.equal((await m.point(c)).s, 409);
  assert.equal((await m.point(c, { confirme: true })).j.points, 2);
  assert.equal((await m.gerant('POST', 'carte/' + c.id, { action: 'annuler' })).j.points, 1);
  assert.equal((await m.gerant('POST', 'carte/' + c.id, { action: 'cadeau' })).s, 400);
  for (let i = 0; i < 5; i++) { m.h.t += 20 * JOUR; await m.point(c); }
  const r = await m.gerant('POST', 'carte/' + c.id, { action: 'cadeau' });
  assert.equal(r.j.points, 1); assert.equal(r.j.cadeaux, 1);
  const r2 = await Promise.all([1, 2, 3].map(() => m.point(c, { confirme: true })));
  assert.ok(r2.every(x => x.s === 200)); assert.equal((await m.gerant('GET', 'carte/' + c.id)).j.points, 4);
});

test('adresses de notification acceptées', () => {
  for (const h of ['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com', 'wns2-par02p.notify.windows.com']) assert.ok(abonnement(tel(1, h)), h);
  for (const h of ['localhost', '169.254.169.254', 'evil.com', 'web.push.apple.com.evil.com', 'xfcm.googleapis.com', 'fcm.googleapis.com:8080', 'a@evil.com']) assert.equal(abonnement(tel(1, h)), null, h);
  for (const s of [null, {}, { endpoint: 'http://web.push.apple.com/x' }, { ...tel(), keys: { p256dh: 'a', auth: 'b' } }]) assert.equal(abonnement(s), null);
});

test('notifications : activation, points, cadeau et téléphone perdu', async () => {
  const m = await monde(), c = await m.inscrire('Léa', '0612345679', false), s = tel();
  assert.equal((await m.activer(c, { endpoint: 'https://evil.com' })).s, 400);
  assert.equal((await m.activer(c, s)).j.essai, true); assert.equal((await m.activer(c, s, false)).s, 200);
  assert.equal(m.recus.length, 1);
  const f = (await m.gerant('GET', 'carte/' + c.id)).j; assert.equal(f.notif, true); assert.equal(f.rappel, true);
  for (let i = 0; i < 5; i++) { m.h.t += JOUR; assert.equal((await m.point(c)).j.notif, true); }
  assert.deepEqual(m.recus.slice(1).map(x => x.titre), ['1 point sur 5', '2 points sur 5', '3 points sur 5', '4 points sur 5', 'Votre cadeau est prêt']);
  assert.equal(m.recus[4].texte, 'Merci pour votre visite. Encore 1 lavage avant votre cadeau.'); assert.equal(m.recus[1].lien, `/carte?c=${c.id}.${c.t}`);
  m.reponse[s.endpoint] = 'perdu'; m.h.t += JOUR;
  const r = await m.point(c); assert.equal(r.s, 200); assert.equal(r.j.notif, false);
  for (let i = 0; i < 8; i++) await m.activer(c, tel(i + 2), false);
  assert.equal((await m.db.liste('notif/')).length, 5);
  assert.equal((await m.gerant('DELETE', 'carte/' + c.id)).s, 200);
  for (const k of ['carte/', 'tel/', 'notif/']) assert.deepEqual(await m.db.liste(k), []);
});

test('rappel : toutes les 2 semaines, et chaque texte est nouveau', async () => {
  const m = await monde(), oui = await m.inscrire(), non = await m.inscrire('Léa', '0612345679'), sans = await m.inscrire('Tom', '0612345670');
  await m.activer(oui, tel(1)); await m.activer(non, tel(2));
  await m.appel('POST', `carte/${non.id}/rappel?t=${non.t}`, { valeur: false }); m.recus.length = 0;
  const jours = [];
  for (let j = 0; j < 95; j++) { if ((await (await m.app()).rappels()).envoyes) jours.push(j); m.h.t += JOUR; }
  assert.deepEqual(jours, [14, 28, 42, 56, 70, 84]); assert.equal(m.recus.length, 6);
  assert.ok(m.recus.every((x, i) => x.a.endsWith('tel-1') && x.texte !== m.recus[i - 1]?.texte), JSON.stringify(m.recus));
  assert.equal((await m.gerant('GET', 'rappels')).j.date, m.h.t - JOUR);
  const l = (await m.gerant('GET', 'cartes')).j, de = c => l.find(x => x.id === c.id);
  assert.equal(de(sans).du, true); assert.equal(de(sans).notif, false); assert.equal(de(non).du, false);
  assert.equal((await m.point(oui)).j.prochain, m.h.t + 14 * JOUR); m.h.t += 13 * JOUR; assert.equal((await (await m.app()).rappels()).envoyes, 0);
  m.h.t += JOUR; assert.equal((await (await m.app()).rappels()).envoyes, 1);
});

test("rappel : en cas de panne, on réessaie le lendemain", async () => {
  const m = await monde(), c = await m.inscrire(), s = tel(); await m.activer(c, s);
  m.h.t += 14 * JOUR; m.reponse[s.endpoint] = 'echec';
  assert.deepEqual(await (await m.app()).rappels(), { envoyes: 0, sansNotif: 1 });
  m.reponse[s.endpoint] = 'ok'; m.h.t += JOUR; assert.equal((await (await m.app()).rappels()).envoyes, 1);
});
