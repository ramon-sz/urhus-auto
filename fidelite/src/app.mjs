// Le programme de fidélité : inscription, carte, points, Apple Wallet et rappels.
import { randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { REGLES } from './regles.mjs';
import { modifier } from './store.mjs';
import { pkpass } from './pass.mjs';
import { lireApple, demande, installer, Refus } from './apple.mjs';
import { prevenir } from './push.mjs';

const JOUR = 864e5;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const vide = status => new Response(null, { status });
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
// L'iPhone n'affiche rien si le texte n'a pas changé : deux rappels dans le même mois ont donc deux textes.
const texteRappel = (c, now) => {
  const m = mois(now), de = /^[ao]/.test(m) ? "d'" : 'de ', n = REGLES.but - c.points, reste = `${n} point${n > 1 ? 's' : ''}`;
  const t = n <= 0
    ? [`Votre cadeau vous attend : ${REGLES.cadeau.toLowerCase()}. Réservez votre lavage ${de}${m}.`, `Pensez à votre cadeau : ${REGLES.cadeau.toLowerCase()} à votre prochain lavage.`]
    : [`C'est le moment du lavage ${de}${m}. Encore ${reste} avant votre cadeau.`, `Un mois déjà : votre voiture a besoin d'un lavage. Encore ${reste} avant votre cadeau.`];
  return t[0] === c.message ? t[1] : t[0];
};

export async function creer({ db, env, maintenant = () => Date.now(), push = {}, telecharger = fetch }) {
  const a = await lireApple(db);
  const base = (env.BASE_URL || REGLES.adresse).replace(/\/$/, '');
  const lireCarte = async id => (ID.test(id) ? (await db.lire('carte/' + id))?.valeur : null) || null;
  const appareils = async id => Promise.all((await db.liste(`appareil/${id}/`)).map(async k => ({ k, jeton: (await db.lire(k))?.valeur.jeton })));

  // Le changement est déjà enregistré : si Apple ne répond pas, il apparaîtra plus tard sur le téléphone.
  async function diffuser(id) {
    if (!a) return 0;
    try {
      const l = (await appareils(id)).filter(x => x.jeton);
      const r = await prevenir(l.map(x => x.jeton), a, push);
      for (const x of l) if (r.perdus.includes(x.jeton)) await db.effacer(x.k);
      return r.envoyes;
    } catch (e) { console.error('envoi Wallet', e.message); return 0; }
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
    const c = { id: code(12), jeton: randomBytes(18).toString('base64url'), jetonWallet: randomBytes(24).toString('hex'), prenom, tel, points: 0, cadeaux: 0, lavages: 0, rappel: b.rappel === true, accord: b.rappel === true ? now : null, cree: now, maj: now, dernierLavage: null, dernierRappel: null, message: '' };
    if (!await db.ecrire('tel/' + tel, { id: c.id }, { neuf: true })) return json({ erreur: 'Ce numéro a déjà une carte. Écrivez-nous sur WhatsApp pour recevoir son lien.', existe: true }, 409);
    await db.ecrire('carte/' + c.id, c);
    return json({ lien: `/carte#${c.id}.${c.jeton}` }, 201);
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
        if (c.points === REGLES.but) c.message = `Cadeau débloqué : ${REGLES.cadeau.toLowerCase()} à votre prochain lavage.`;
      } else if (b.action === 'annuler') {
        if (!c.avant) { refus = { erreur: 'Rien à annuler.' }; return; }
        c.points = c.avant.points; c.dernierLavage = c.avant.dernierLavage; c.lavages--; c.avant = null;
      } else if (b.action === 'cadeau') {
        if (c.points < REGLES.but) { refus = { erreur: 'Pas encore assez de points.' }; return; }
        c.points -= REGLES.but; c.cadeaux++; c.avant = null;
      } else if (b.action === 'relance') {
        c.dernierRappel = now;
      } else if (b.action === 'rappel') {
        c.rappel = b.valeur === true; c.accord = c.rappel ? now : null;
      } else { refus = { erreur: 'Action inconnue.' }; return; }
      c.maj = now; return c;
    });
    if (!c) return json({ erreur: 'Carte introuvable.' }, 404);
    if (refus) return json(refus, refus.confirmer ? 409 : 400);
    if (['point', 'annuler', 'cadeau'].includes(b.action)) await diffuser(id);
    return json(fiche(c, now));
  }

  const fiche = (c, now, wallet) => ({ ...publique(c), tel: c.tel, lavages: c.lavages, dernierLavage: c.dernierLavage, annulable: !!c.avant, wallet, lien: `${base}/carte#${c.id}.${c.jeton}`, du: du(c, now), texte: texteRappel(c, now) });

  async function toutes() {
    const l = await Promise.all((await db.liste('carte/')).map(async k => (await db.lire(k))?.valeur));
    return l.filter(Boolean);
  }

  async function supprimer(id) {
    const c = await lireCarte(id);
    if (!c) return json({ erreur: 'Carte introuvable.' }, 404);
    for (const x of await appareils(id)) { await db.effacer(x.k); await db.effacer(`suivi/${x.k.split('/')[2]}/${id}`); }
    await db.effacer('tel/' + c.tel); await db.effacer('carte/' + id);
    return json({ ok: true });
  }

  // Ce que les iPhone demandent : suivre une carte, savoir si elle a changé, la recharger.
  async function wallet(req, p, url) {
    if (p[0] === 'log') { console.log('Wallet', (await req.text()).slice(0, 1000)); return vide(200); }
    if (!a) return vide(503);
    const autorise = async id => {
      const c = await lireCarte(id);
      return c && egal((req.headers.get('authorization') || '').replace(/^ApplePass /, ''), c.jetonWallet) ? c : null;
    };
    if (p[0] === 'passes' && p.length === 3 && req.method === 'GET') {
      const c = p[1] === a.type && await autorise(p[2]);
      if (!c) return vide(401);
      const depuis = Date.parse(req.headers.get('if-modified-since') || '');
      if (depuis && Math.floor(c.maj / 1000) * 1000 <= depuis) return vide(304);
      return fichier(c);
    }
    if (p[0] === 'devices' && p[2] === 'registrations' && p[3] === a.type && /^[\w-]{1,100}$/.test(p[1])) {
      if (p.length === 4 && req.method === 'GET') {
        const depuis = +(url.searchParams.get('passesUpdatedSince') || 0);
        const ids = (await db.liste(`suivi/${p[1]}/`)).map(k => k.split('/')[2]);
        const cs = (await Promise.all(ids.map(lireCarte))).filter(c => c && c.maj > depuis);
        return cs.length ? json({ serialNumbers: cs.map(c => c.id), lastUpdated: String(Math.max(...cs.map(c => c.maj))) }) : vide(204);
      }
      if (p.length === 5) {
        const c = await autorise(p[4]);
        if (!c) return vide(401);
        const k = `appareil/${c.id}/${p[1]}`, s = `suivi/${p[1]}/${c.id}`;
        if (req.method === 'DELETE') { await db.effacer(k); await db.effacer(s); return vide(200); }
        if (req.method === 'POST') {
          const jeton = (await req.json().catch(() => ({}))).pushToken;
          if (!/^[\da-f]{32,200}$/i.test(jeton || '')) return vide(400);
          const connu = await db.lire(k);
          await db.ecrire(k, { jeton }); await db.ecrire(s, {});
          return vide(connu ? 200 : 201);
        }
      }
    }
    return vide(404);
  }

  const fichier = c => new Response(pkpass(c, a, base), { headers: { 'content-type': 'application/vnd.apple.pkpass', 'content-disposition': 'attachment; filename="urhus-auto.pkpass"', 'last-modified': new Date(c.maj).toUTCString(), 'cache-control': 'no-store' } });

  async function repondre(req) {
    const url = new URL(req.url), p = url.pathname.replace(/^\/api\//, '').split('/').map(decodeURIComponent), m = req.method;
    if (p[0] === 'wallet' && p[1] === 'v1') return wallet(req, p.slice(2), url);
    if (p[0] === 'regles') return json({ but: REGLES.but, cadeau: REGLES.cadeau, wallet: !!a });
    if (p[0] === 'inscription' && m === 'POST') return inscrire(req);
    if (p[0] === 'carte' && p[1]) {
      const c = await paire(p[1], url.searchParams.get('t'));
      if (!c) return json({ erreur: 'Carte introuvable.' }, 404);
      if (p[2] === 'wallet') return a ? fichier(c) : json({ erreur: 'Apple Wallet arrive bientôt.' }, 503);
      if (p[2] === 'rappel' && m === 'POST') {
        const valeur = (await req.json().catch(() => ({}))).valeur === true;
        return json(publique(await modifier(db, 'carte/' + c.id, x => ({ ...x, rappel: valeur, accord: valeur ? maintenant() : null }))));
      }
      return json({ ...publique(c), wallet: !!a, qr: await QRCode.toString(`${base}/admin#${c.id}`, { type: 'svg', margin: 0 }) });
    }
    if (p[0] === 'gerant') {
      const non = await gerant(req);
      if (non) return non;
      const now = maintenant();
      if (p[1] === 'apple') {
        if (p[2] === 'demande') return new Response(await demande(db), { headers: { 'content-type': 'application/pkcs10', 'cache-control': 'no-store' } });
        if (m === 'POST') {
          try { return json(await installer(db, await req.arrayBuffer(), { telecharger, maintenant: now })); }
          catch (e) { if (e instanceof Refus) return json({ erreur: e.message }, 400); throw e; }
        }
        return json(a ? { type: a.type, fin: a.fin } : {});
      }
      if (p[1] === 'cartes') {
        const l = await toutes(), avec = new Set((await db.liste('appareil/')).map(k => k.split('/')[1]));
        return json(l.sort((x, y) => y.maj - x.maj).map(c => fiche(c, now, avec.has(c.id))));
      }
      if (p[1] === 'carte' && p[2]) {
        if (m === 'POST') return agir(p[2], await req.json().catch(() => ({})));
        if (m === 'DELETE') return supprimer(p[2]);
        const c = await lireCarte(p[2]);
        return c ? json(fiche(c, now, (await appareils(c.id)).length > 0)) : json({ erreur: 'Carte introuvable.' }, 404);
      }
    }
    return json({ erreur: 'Page introuvable.' }, 404);
  }

  // Une fois par jour : le rappel part aux cartes Wallet dont le dernier contact date de 30 jours.
  async function rappels() {
    const now = maintenant(); let envoyes = 0, aRelancer = 0;
    for (const c of await toutes()) {
      if (!du(c, now)) continue;
      if (!a || !(await appareils(c.id)).length) { aRelancer++; continue; }     // à écrire sur WhatsApp, depuis la page du gérant
      const avant = c.message, dr = c.dernierRappel;
      await modifier(db, 'carte/' + c.id, x => (du(x, now) ? { ...x, message: texteRappel(x, now), dernierRappel: now, maj: now } : undefined));
      if (await diffuser(c.id)) envoyes++;
      else await modifier(db, 'carte/' + c.id, x => ({ ...x, message: avant, dernierRappel: dr }));        // on réessaie demain
    }
    for (const k of await db.liste('frein/')) await db.effacer(k);
    return { envoyes, aRelancer };
  }

  return {
    rappels,
    async fetch(req) { try { return await repondre(req); } catch (e) { console.error(e); return json({ erreur: 'Petit problème de notre côté. Réessayez.' }, 500); } },
  };
}
