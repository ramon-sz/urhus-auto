import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { creer, telephone } from '../src/app.mjs';
import { memoire } from '../src/store.mjs';
import { fauxApple } from './faux-apple.mjs';

const CODE = 'mot-de-passe-é', JOUR = 864e5, B = 'https://carte.test';
async function monde({ apple = true } = {}) {
  const db = memoire(), A = fauxApple(), e = await A.envois(), h = { t: Date.UTC(2027, 0, 1, 9) };
  const app = () => creer({ db, env: { ADMIN_CODE: CODE, BASE_URL: B }, maintenant: () => h.t, push: { hote: e.hote, ca: A.ca }, telecharger: A.telecharger });
  const appel = async (m, p, corps, auth, plus = {}) => { const r = await (await app()).fetch(new Request(B + '/api/' + p, { method: m, body: corps === undefined ? undefined : corps instanceof Uint8Array ? corps : JSON.stringify(corps), headers: { ...(auth ? { authorization: auth } : {}), ...plus } })); const b = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(b); } catch { /* fichier */ } return { s: r.status, j, b, h: r.headers }; };
  const G = 'Bearer ' + encodeURIComponent(CODE), gerant = (m, p, c) => appel(m, 'gerant/' + p, c, G);
  if (apple) { const csr = (await gerant('GET', 'apple/demande')).b.toString(); const r = await gerant('POST', 'apple', new Uint8Array(A.delivrer(csr))); assert.equal(r.s, 200, JSON.stringify(r.j)); }
  const inscrire = async (prenom = 'Karim', tel = '06 12 34 56 78', rappel = true) => { const r = await appel('POST', 'inscription', { prenom, telephone: tel, rappel }); assert.equal(r.s, 201); const [id, t] = r.j.lien.split('#')[1].split('.'); return { id, t }; };
  const pass = async c => { const r = await appel('GET', `carte/${c.id}/wallet?t=${c.t}`); assert.equal(r.s, 200); const z = unzipSync(new Uint8Array(r.b)); return { z, p: JSON.parse(Buffer.from(z['pass.json'])), r }; };
  const suivre = async (c, tel = 'iphone1', jeton = 'ab'.repeat(32)) => { const { p } = await pass(c); const r = await appel('POST', `wallet/v1/devices/${tel}/registrations/${p.passTypeIdentifier}/${c.id}`, { pushToken: jeton }, 'ApplePass ' + p.authenticationToken); return { r, p }; };
  return { db, A, e, h, app, appel, gerant, inscrire, pass, suivre, fin: () => e.fermer() };
}
const point = (m, c, plus = {}) => m.gerant('POST', 'carte/' + c.id, { action: 'point', ...plus });

test('numéros de téléphone', () => {
  for (const [a, b] of [['06 12 34 56 78', '33612345678'], ['+33 (0)6 12 34 56 78', '33612345678'], ['0033612345678', '33612345678'], ['+34 612 345 678', '34612345678'], ['0612', null], ['', null]]) assert.equal(telephone(a), b, a);
});

test('inscription, doublon et accès', async () => {
  const m = await monde({ apple: false }), c = await m.inscrire();
  assert.equal((await m.appel('POST', 'inscription', { prenom: 'X', telephone: '+33612345678' })).s, 409);
  assert.equal((await m.appel('POST', 'inscription', { prenom: '', telephone: '0612345679' })).s, 400);
  const v = await m.appel('GET', `carte/${c.id}?t=${c.t}`);
  assert.equal(v.j.points, 0); assert.match(v.j.qr, /<svg/); assert.equal(v.j.wallet, false); assert.equal(v.j.tel, undefined);
  assert.equal((await m.appel('GET', `carte/${c.id}?t=faux`)).s, 404);
  assert.equal((await m.appel('GET', `carte/${c.id}/wallet?t=${c.t}`)).s, 503);
  assert.equal((await m.appel('GET', 'gerant/cartes', undefined, 'Bearer faux')).s, 401);
  for (let i = 0; i < 9; i++) await m.appel('GET', 'gerant/cartes', undefined, 'Bearer faux');
  assert.equal((await m.gerant('GET', 'cartes')).s, 429);
  m.fin();
});

test('points, annulation et cadeau', async () => {
  const m = await monde({ apple: false }), c = await m.inscrire();
  assert.equal((await point(m, c)).j.points, 1);
  assert.equal((await point(m, c)).s, 409);
  assert.equal((await point(m, c, { confirme: true })).j.points, 2);
  assert.equal((await m.gerant('POST', 'carte/' + c.id, { action: 'annuler' })).j.points, 1);
  assert.equal((await m.gerant('POST', 'carte/' + c.id, { action: 'cadeau' })).s, 400);
  for (let i = 0; i < 5; i++) { m.h.t += 20 * JOUR; await point(m, c); }
  const r = await m.gerant('POST', 'carte/' + c.id, { action: 'cadeau' });
  assert.equal(r.j.points, 1); assert.equal(r.j.cadeaux, 1);
  const r2 = await Promise.all([1, 2, 3].map(() => point(m, c, { confirme: true })));
  assert.ok(r2.every(x => x.s === 200)); assert.equal((await m.gerant('GET', 'carte/' + c.id)).j.points, 4);
  m.fin();
});

test('certificat Apple : refus et installation', async () => {
  const m = await monde({ apple: false });
  assert.equal((await m.gerant('POST', 'apple', new Uint8Array([1, 2, 3]))).s, 400);
  const csr = (await m.gerant('GET', 'apple/demande')).b.toString();
  assert.equal((await m.gerant('GET', 'apple/demande')).b.length, csr.length);
  assert.match((await m.gerant('POST', 'apple', new Uint8Array(m.A.delivrer(csr, 'com.autre')))).j.erreur, /Pass Type ID/);
  assert.match((await m.gerant('POST', 'apple', new Uint8Array(fauxApple().delivrer(csr)))).j.erreur, /délivré par Apple/);
  assert.equal((await m.gerant('POST', 'apple', new Uint8Array(m.A.delivrer(csr)))).s, 200);
  assert.equal((await m.gerant('GET', 'apple')).j.type, 'pass.fr.urhusauto.fidelite');
  assert.equal((await m.gerant('GET', 'apple')).j.cle, undefined);
  m.fin();
});

test('carte Wallet : fichier, suivi et mise à jour', async () => {
  const m = await monde(), c = await m.inscrire(), { z, p, r } = await m.pass(c);
  assert.equal(r.h.get('content-type'), 'application/vnd.apple.pkpass');
  const man = JSON.parse(Buffer.from(z['manifest.json']));
  for (const [n, s] of Object.entries(man)) assert.equal(createHash('sha1').update(z[n]).digest('hex'), s);
  assert.deepEqual(Object.keys(z).sort(), [...Object.keys(man), 'manifest.json', 'signature'].sort());
  const chemin = `wallet/v1/devices/iphone1/registrations/${p.passTypeIdentifier}`, auth = 'ApplePass ' + p.authenticationToken;
  assert.equal((await m.appel('POST', `${chemin}/${c.id}`, { pushToken: 'ab'.repeat(32) }, 'ApplePass faux')).s, 401);
  assert.equal((await m.suivre(c)).r.s, 201); assert.equal((await m.suivre(c)).r.s, 200);
  const l = await m.appel('GET', chemin); assert.deepEqual(l.j.serialNumbers, [c.id]);
  assert.equal((await m.appel('GET', `${chemin}?passesUpdatedSince=${l.j.lastUpdated}`)).s, 204);
  const avant = (await m.appel('GET', `wallet/v1/passes/${p.passTypeIdentifier}/${c.id}`, undefined, auth)).h.get('last-modified');
  assert.equal((await m.appel('GET', `wallet/v1/passes/${p.passTypeIdentifier}/${c.id}`, undefined, auth, { 'if-modified-since': avant })).s, 304);
  m.h.t += JOUR; await point(m, c);
  assert.deepEqual(m.e.recus, [{ jeton: 'ab'.repeat(32), sujet: p.passTypeIdentifier }]);
  assert.deepEqual((await m.appel('GET', `${chemin}?passesUpdatedSince=${l.j.lastUpdated}`)).j.serialNumbers, [c.id]);
  const n = await m.appel('GET', `wallet/v1/passes/${p.passTypeIdentifier}/${c.id}`, undefined, auth, { 'if-modified-since': avant });
  assert.equal(JSON.parse(Buffer.from(unzipSync(new Uint8Array(n.b))['pass.json'])).storeCard.headerFields[0].value, '1/5');
  m.e.perdus.add('ab'.repeat(32)); m.h.t += JOUR; assert.equal((await point(m, c)).s, 200);
  assert.deepEqual(await m.db.liste(`appareil/${c.id}/`), []);
  await m.suivre(c); assert.equal((await m.gerant('DELETE', 'carte/' + c.id)).s, 200);
  for (const k of ['carte/', 'tel/', 'appareil/', 'suivi/']) assert.deepEqual((await m.db.liste(k)).filter(x => x.includes(c.id) || k === 'tel/'), []);
  m.fin();
});

test('rappel : une fois par mois, et chaque texte est nouveau', async () => {
  const m = await monde(), oui = await m.inscrire(), non = await m.inscrire('Léa', '0612345679', false), sans = await m.inscrire('Tom', '0612345670', true);
  await m.suivre(oui); await m.suivre(non, 'iphone2', 'cd'.repeat(32));
  const envois = [], textes = [];
  for (let j = 0; j < 95; j++) {
    const r = await (await m.app()).rappels();
    if (r.envoyes) { envois.push(j); textes.push((await m.pass(oui)).p.storeCard.backFields[0].value); }
    m.h.t += JOUR;
  }
  assert.deepEqual(envois, [30, 60, 90]);
  assert.ok(textes.every((t, i) => t !== textes[i - 1]), textes.join('\n'));
  assert.ok(m.e.recus.every(x => x.jeton === 'ab'.repeat(32)));
  const l = (await m.gerant('GET', 'cartes')).j;
  assert.equal(l.find(x => x.id === sans.id).du, true); assert.equal(l.find(x => x.id === non.id).du, false);
  assert.equal((await m.gerant('POST', 'carte/' + sans.id, { action: 'relance' })).j.du, false);
  await point(m, oui); m.h.t += 29 * JOUR; assert.equal((await (await m.app()).rappels()).envoyes, 0);
  m.h.t += JOUR; assert.equal((await (await m.app()).rappels()).envoyes, 1);
  m.fin();
});

test("rappel : si Apple ne répond pas, on réessaie le lendemain", async () => {
  const m = await monde(), c = await m.inscrire(); await m.suivre(c);
  m.h.t += 30 * JOUR; const bon = m.e.hote; m.e.hote = 'https://localhost:1';
  const casse = await creer({ db: m.db, env: { ADMIN_CODE: CODE, BASE_URL: B }, maintenant: () => m.h.t, push: { hote: m.e.hote } });
  assert.equal((await casse.rappels()).envoyes, 0);
  m.e.hote = bon; m.h.t += JOUR; assert.equal((await (await m.app()).rappels()).envoyes, 1);
  m.fin();
});
