// Rangement des données. En ligne : Netlify Blobs. Pour les essais : la mémoire.
import { randomUUID } from 'node:crypto';

export function memoire() {
  const m = new Map();
  const copie = v => JSON.parse(JSON.stringify(v));
  return {
    async lire(k) { const e = m.get(k); return e ? { valeur: copie(e.valeur), etag: e.etag } : null; },
    async ecrire(k, valeur, { etag, neuf } = {}) {
      const e = m.get(k);
      if (neuf && e) return false;
      if (etag && e?.etag !== etag) return false;
      m.set(k, { valeur: copie(valeur), etag: randomUUID() });
      return true;
    },
    async effacer(k) { m.delete(k); },
    async liste(prefixe) { return [...m.keys()].filter(k => k.startsWith(prefixe)); },
  };
}

export function blobs(store) {
  return {
    async lire(k) {
      const e = await store.getWithMetadata(k, { type: 'json' });
      return e ? { valeur: e.data, etag: e.etag } : null;
    },
    async ecrire(k, valeur, { etag, neuf } = {}) {
      const o = neuf ? { onlyIfNew: true } : etag ? { onlyIfMatch: etag } : {};
      const r = await store.setJSON(k, valeur, o);
      return r?.modified !== false;
    },
    async effacer(k) { await store.delete(k); },
    async liste(prefixe) { return (await store.list({ prefix: prefixe })).blobs.map(b => b.key); },
  };
}

// Modifie une fiche sans écraser un changement fait au même moment.
export async function modifier(db, k, f) {
  for (let i = 0; i < 6; i++) {
    const e = await db.lire(k);
    if (!e) return null;
    const v = f(e.valeur);
    if (v === undefined) return e.valeur;
    if (await db.ecrire(k, v, { etag: e.etag })) return v;
    await new Promise(r => setTimeout(r, 40 * (i + 1)));
  }
  throw new Error('fiche occupée');
}
