// Le certificat Apple, installé depuis la page du gérant. La clé privée est créée ici et ne sort jamais du serveur.
import { generateKeyPairSync } from 'node:crypto';
import forge from 'node-forge';

const UID = '0.9.2342.19200300.100.1.1';
const { pki, asn1, util } = forge;
export class Refus extends Error {}

export const lireApple = async db => (await db.lire('apple/actif'))?.valeur || null;

// Étape 1 : le fichier à déposer chez Apple. La même clé sert tant que le certificat n'est pas revenu.
export async function demande(db) {
  if (!await db.lire('apple/attente')) {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    await db.ecrire('apple/attente', { cle: privateKey }, { neuf: true });
  }
  const cle = pki.privateKeyFromPem((await db.lire('apple/attente')).valeur.cle);
  const r = pki.createCertificationRequest();
  r.publicKey = pki.setRsaPublicKey(cle.n, cle.e);
  r.setSubject([{ name: 'commonName', value: 'URHUS AUTO Fidelite' }, { name: 'countryName', value: 'FR' }]);
  r.sign(cle, forge.md.sha256.create());
  return pki.certificationRequestToPem(r);
}

const lireDer = b => pki.certificateFromAsn1(asn1.fromDer(util.createBuffer(Buffer.from(b).toString('binary'))));

// Étape 2 : le fichier .cer rendu par Apple.
export async function installer(db, octets, { telecharger = fetch, maintenant = Date.now() } = {}) {
  const attente = (await db.lire('apple/attente'))?.valeur;
  if (!attente) throw new Refus("Téléchargez d'abord le fichier de demande (étape 1).");
  let c;
  try { c = lireDer(octets); } catch { throw new Refus("Ce fichier n'est pas un certificat Apple (.cer)."); }
  const cle = pki.privateKeyFromPem(attente.cle);
  if (!c.publicKey.n.equals(cle.n)) throw new Refus("Ce certificat ne correspond pas au fichier de demande de l'étape 1.");
  const type = c.subject.attributes.find(x => x.type === UID)?.value, equipe = c.subject.getField('OU')?.value;
  if (!/^pass\./.test(type || '') || !equipe) throw new Refus('Ce certificat n\'est pas de type « Pass Type ID ».');
  if (+c.validity.notAfter < maintenant) throw new Refus('Ce certificat a expiré.');
  const actuel = await lireApple(db);
  if (actuel && actuel.type !== type) throw new Refus(`Choisissez le même identifiant qu'avant : ${actuel.type}. Sinon les cartes déjà installées ne seront plus mises à jour.`);
  const g = c.issuer.getField('OU')?.value;
  if (!/^G\d$/.test(g || '')) throw new Refus("Ce certificat n'a pas été délivré par Apple.");
  const r = await telecharger(`https://www.apple.com/certificateauthority/AppleWWDRCA${g}.cer`);
  if (!r.ok) throw new Refus('Apple ne répond pas. Réessayez dans quelques minutes.');
  const w = lireDer(await r.arrayBuffer());
  let bon = false; try { bon = w.verify(c); } catch { /* signature étrangère */ }
  if (!bon) throw new Refus("Ce certificat n'a pas été délivré par Apple.");
  await db.ecrire('apple/actif', { type, equipe, cle: attente.cle, cert: pki.certificateToPem(c), wwdr: pki.certificateToPem(w), fin: +c.validity.notAfter });
  await db.effacer('apple/attente');
  return { type, fin: +c.validity.notAfter };
}
