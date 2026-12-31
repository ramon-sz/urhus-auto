// Le programme de fidélité : inscription, carte, points, notifications et rappels.
import { randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { REGLES } from './regles.mjs';
import { modifier } from './store.mjs';
import { abonnement, cleDe, cles, envoyer } from './notif.mjs';

const JOUR = 864e5;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const empreinte = s => createHash('sha256').update(String(s)).digest();
const egal = (a, b) => timingSafeEqual(empreinte(a), empreinte(b));
const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
const code = n => Array.from({ length: n }, () => alphabet[randomInt(alphabet.length)]).join('');
const ID = /^[a-z0-9]{12}$/;

export function telephone(t) {
  let n = String(t || '').replace(/[^\d+]/g, '');
  if (n.startsWith('+')) n = n.slice(1); else if (n.startsWith('00')) n = n.slice(2); else if (/^0\d{9}$/.test(n)) n = '33' + n.slice(1);
  n = n.replace(/^330(?=\d{9}$)/, '33');
  return /^[1-9]\d{8,14}$/.test(n) ? n : null;
}

const publique = c => ({ id: c.id, prenom: c.prenom, points: c.points, cadeaux: c.cadeaux, rappel: c.rappel, but: REGLES.but, cadeau: REGLES.cadeau });
const echeance = c => Math.max(c.cree, c.dernierLavage || 0, c.dernierRappel || 0) + REGLES.joursRappel * JOUR;
const du = (c, now) => c.rappel && now >= echeance(c);
const mois = now => new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'Europe/Paris' }).format(now);
// Deux rappels dans le même mois ont deux textes différents.
const texteRappel = (c, now) => {
  const m = mois(now), de = /^[ao]/.test(m) ? "d'" : 'de ', n = REGLES.but - c.points, reste = `${n} point${n > 1 ? 's' : ''}`;
  const t = n <= 0
    ? [`Votre cadeau vous attend : ${REGLES.cadeau.toLowerCase()}. Réservez votre lavage ${de}${m}.`, `Pensez à votre cadeau : ${REGLES.cadeau.toLowerCase()} à votre prochain lavage.`]
    : [`C'est le moment du lavage ${de}${m}. Encore ${reste} avant votre cadeau.`, `Votre voiture a besoin d'un lavage ? C'est le bon moment. Encore ${reste} avant votre cadeau.`];
  return t[0] === c.dernierTexte ? t[1] : t[0];
};

export async function creer({ db, env, maintenant = () => Date.now(), pousser = envoyer }) {
  const base = (env.BASE_URL || REGLES.adresse).replace(/\/$/, '');
  const lireCarte = async id => (ID.test(id) ? (await db.lire('carte/' + id))?.valeur : null) || null;
  const lien = c => `/carte?c=${c.id}.${c.jeton}`;

  // Renvoie le nombre de téléphones prévenus. Un échec ne bloque jamais l'ajout d'un point.
  async function notifier(c, titre, texte) {
    try {
      const l = await db.liste(`notif/${c.id}/`);
      if (!l.length) return 0;
      const k = await cles(db);
      const r = await Promise.all(l.map(async n => {
        const e = await db.lire(n), x = e && await pousser(e.valeur, { titre, texte, lien: lien(c) }, k);
        if (x === 'perdu') await db.effacer(n);
        return x === 'ok';
      }));
      return r.filter(Boolean).length;
    } catch (e) { console.error('notification', e.message); return 0; }
  }

  // Au plus `max` essais par adresse et par quart d'heure.
  async function frein(req, nom, max) {
    const ip = req.headers.get('x-nf-client-connection-ip') || 'local';
    const k = `frein/${nom}/${createHash('sha256').update(ip).digest('hex').slice(0, 20)}`, now = maintenant();
    const e = (await db.lire(k))?.valeur, n = e && now - e.debut < 9e5 ? e : { debut: now, n: 0 };
    return { bloque: n.n >= max, compter: () => db.ecrire(k, { ...n, n: n.n + 1 }) };
  }

  async function gerant(req) {
    if (!env.ADMIN_CODE || env.ADMIN_CODE.length < 10) return json({ erreur: 'Code du gérant à configurer (10 caractères au moins).' }, 503);
    const f = await frein(req, 'gerant', 10);
    if (f.bloque) return json({ erreur: "Trop d'essais. Réessayez dans 15 minutes." }, 429);
    let essai = (req.headers.get('authorization') || '').replace(/^Bearer /, ''); try { essai = decodeURIComponent(essai); } catch { /* code mal formé */ }
    if (egal(essai, env.ADMIN_CODE)) return null;
    await f.compter();
    return json({ erreur: 'Code incorrect.' }, 401);
  }

  async function inscrire(req) {
    const b = await req.json().catch(() => ({}));
    if (b.site) return json({ erreur: 'Inscription refusée.' }, 400);          // champ piège pour les robots
    const prenom = String(b.prenom || '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 30), tel = telephone(b.telephone);
    if (!prenom) return json({ erreur: 'Indiquez votre prénom.' }, 400);
    if (!tel) return json({ erreur: 'Vérifiez votre numéro de téléphone.' }, 400);
    const f = await frein(req, 'inscription', 8);
    if (f.bloque) return json({ erreur: 'Réessayez dans 15 minutes.' }, 429);
    await f.compter();
    const now = maintenant();
    const c = { id: code(12), jeton: randomBytes(18).toString('base64url'), prenom, tel, points: 0, cadeaux: 0, lavages: 0, rappel: b.rappel === true, accord: b.rappel === true ? now : null, cree: now, maj: now, dernierLavage: null, dernierRappel: null };
    if (!await db.ecrire('tel/' + tel, { id: c.id }, { neuf: true })) return json({ erreur: 'Ce numéro a déjà une carte. Écrivez-nous sur WhatsApp pour recevoir son lien.', existe: true }, 409);
    await db.ecrire('carte/' + c.id, c);
    return json({ lien: lien(c) }, 201);
  }

  const paire = async (id, t) => { const c = await lireCarte(id); return c && t && egal(t, c.jeton) ? c : null; };

  async function agir(id, b) {
    const now = maintenant(); let refus = null;
    const c = await modifier(db, 'carte/' + id, c => {
      refus = null;
      if (b.action === 'point') {
        if (!b.confirme && c.dernierLavage && now - c.dernierLavage < JOUR / 2) { refus = { erreur: "Un point a déjà été ajouté aujourd'hui.", confirmer: true }; return; }
        c.avant = { points: c.points, dernierLavage: c.dernierLavage };
        c.points++; c.lavages++; c.dernierLavage = now;
      } else if (b.action === 'annuler') {
        if (!c.avant) { refus = { erreur: 'Rien à annuler.' }; return; }
        c.points = c.avant.points; c.dernierLavage = c.avant.dernierLavage; c.lavages--; c.avant = null;
      } else if (b.action === 'cadeau') {
        if (c.points < REGLES.but) { refus = { erreur: 'Pas encore assez de points.' }; return; }
        c.points -= REGLES.but; c.cadeaux++; c.avant = null;
      } else if (b.action === 'rappel') {
        c.rappel = b.valeur === true; c.accord = c.rappel ? now : null;
      } else { refus = { erreur: 'Action inconnue.' }; return; }
      c.maj = now; return c;
    });
    if (!c) return json({ erreur: 'Carte introuvable.' }, 404);
    if (refus) return json(refus, refus.confirmer ? 409 : 400);
    if (b.action === 'point') {
      const n = REGLES.but - c.points;
      await notifier(c, n > 0 ? `${c.points} point${c.points > 1 ? 's' : ''} sur ${REGLES.but}` : 'Votre cadeau est prêt', n > 0 ? `Merci pour votre visite. Encore ${n} lavage${n > 1 ? 's' : ''} avant votre cadeau.` : `${REGLES.cadeau} à votre prochain lavage.`);
    }
    return json(fiche(c, now, await aNotif(id)));
  }

  const aNotif = async id => (await db.liste(`notif/${id}/`)).length > 0;
  const fiche = (c, now, notif) => ({ ...publique(c), tel: c.tel, lavages: c.lavages, dernierLavage: c.dernierLavage, annulable: !!c.avant, notif, lien: base + lien(c), du: du(c, now), prochain: c.rappel ? echeance(c) : null });

  async function toutes() {
    const l = await Promise.all((await db.liste('carte/')).map(async k => (await db.lire(k))?.valeur));
    return l.filter(Boolean);
  }

  async function supprimer(id) {
    const c = await lireCarte(id);
    if (!c) return json({ erreur: 'Carte introuvable.' }, 404);
    for (const k of await db.liste(`notif/${id}/`)) await db.effacer(k);
    await db.effacer('tel/' + c.tel); await db.effacer('carte/' + id);
    return json({ ok: true });
  }

  // L'icône de l'écran d'accueil ouvre directement la carte de ce client.
  const manifeste = c => new Response(JSON.stringify({
    id: '/carte/' + c.id, name: 'Carte URHUS AUTO', short_name: 'URHUS', lang: 'fr', start_url: lien(c), scope: '/', display: 'standalone', background_color: '#000000', theme_color: '#000000',
    icons: [192, 512].map(n => ({ src: `/icone-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' })).concat({ src: '/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
  }), { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-store' } });

  async function abonner(c, b) {
    const s = abonnement(b.abonnement);
    if (!s) return json({ erreur: 'Ce navigateur ne permet pas les notifications.' }, 400);
    const k = cleDe(c.id, s), l = await db.liste(`notif/${c.id}/`);
    if (!l.includes(k) && l.length >= 5) await db.effacer(l[0]);
    await db.ecrire(k, s);
    if (b.nouveau !== true) return json({ ok: true });
    await modifier(db, 'carte/' + c.id, x => ({ ...x, rappel: true, accord: maintenant() }));
    return json({ ok: true, essai: await notifier(c, 'Notifications activées', 'Vous recevrez ici vos points et vos rappels.') > 0 });
  }

  async function repondre(req) {
    const url = new URL(req.url), p = url.pathname.replace(/^\/api\//, '').split('/').map(decodeURIComponent), m = req.method;
    if (p[0] === 'regles') return json({ but: REGLES.but, cadeau: REGLES.cadeau });
    if (p[0] === 'inscription' && m === 'POST') return inscrire(req);
    if (p[0] === 'carte' && p[1]) {
      const c = await paire(p[1], url.searchParams.get('t'));
      if (!c) return json({ erreur: 'Carte introuvable.' }, 404);
      if (p[2] === 'manifeste') return manifeste(c);
      if (p[2] === 'notif' && m === 'POST') return abonner(c, await req.json().catch(() => ({})));
      if (p[2] === 'rappel' && m === 'POST') {
        const valeur = (await req.json().catch(() => ({}))).valeur === true;
        return json(publique(await modifier(db, 'carte/' + c.id, x => ({ ...x, rappel: valeur, accord: valeur ? maintenant() : null }))));
      }
      return json({ ...publique(c), cle: (await cles(db)).publicKey, qr: await QRCode.toString(`${base}/admin#${c.id}`, { type: 'svg', margin: 0 }) });
    }
    if (p[0] === 'gerant') {
      const non = await gerant(req);
      if (non) return non;
      const now = maintenant();
      if (p[1] === 'rappels') return json((await db.lire('rappels-etat'))?.valeur || {});
      if (p[1] === 'cartes') {
        const l = await toutes(), avec = new Set((await db.liste('notif/')).map(k => k.split('/')[1]));
        return json(l.sort((x, y) => y.maj - x.maj).map(c => fiche(c, now, avec.has(c.id))));
      }
      if (p[1] === 'carte' && p[2]) {
        if (m === 'POST') return agir(p[2], await req.json().catch(() => ({})));
        if (m === 'DELETE') return supprimer(p[2]);
        const c = await lireCarte(p[2]);
        return c ? json(fiche(c, now, await aNotif(c.id))) : json({ erreur: 'Carte introuvable.' }, 404);
      }
    }
    return json({ erreur: 'Page introuvable.' }, 404);
  }

  // Une fois par jour : rappel aux clients dont le dernier lavage ou rappel date de 4 semaines.
  async function rappels() {
    const now = maintenant(); let envoyes = 0, sansNotif = 0;
    for (const c of await toutes()) {
      if (!du(c, now)) continue;
      const texte = texteRappel(c, now);
      if (await notifier(c, 'URHUS AUTO', texte)) { envoyes++; await modifier(db, 'carte/' + c.id, x => ({ ...x, dernierTexte: texte, dernierRappel: now })); }
      else sansNotif++;       // notifications pas activées, ou panne : on réessaie demain
    }
    for (const k of await db.liste('frein/')) await db.effacer(k);
    await db.ecrire('rappels-etat', { date: now, envoyes });
    return { envoyes, sansNotif };
  }

  return {
    rappels,
    async fetch(req) { try { return await repondre(req); } catch (e) { console.error(e); return json({ erreur: 'Petit problème de notre côté. Réessayez.' }, 500); } },
  };
}
