// La carte Apple Wallet : un fichier .pkpass, signé avec le certificat du compte Apple.
import { createHash } from 'node:crypto';
import forge from 'node-forge';
import { zipSync } from 'fflate';
import { REGLES } from './regles.mjs';
import { IMAGES } from './images.mjs';

const plein = c => Math.min(c.points, REGLES.but);

export function contenu(c, a, base) {
  const pret = c.points >= REGLES.but;
  return {
    formatVersion: 1,
    passTypeIdentifier: a.type,
    teamIdentifier: a.equipe,
    serialNumber: c.id,
    authenticationToken: c.jetonWallet,
    webServiceURL: `${base}/api/wallet`,
    organizationName: 'URHUS AUTO',
    description: 'Carte de fidélité URHUS AUTO',
    backgroundColor: 'rgb(0,0,0)',
    foregroundColor: 'rgb(255,255,255)',
    labelColor: 'rgb(255,72,80)',
    sharingProhibited: true,
    storeCard: {
      headerFields: [{ key: 'points', label: 'POINTS', value: `${c.points}/${REGLES.but}`, changeMessage: 'Vos points : %@' }],
      secondaryFields: [
        { key: 'nom', label: 'CLIENT', value: c.prenom },
        { key: 'cadeau', label: pret ? 'À UTILISER' : `À ${REGLES.but} POINTS`, value: REGLES.cadeau, textAlignment: 'PKTextAlignmentRight' },
      ],
      backFields: [
        { key: 'message', label: 'Message', value: c.message || 'Bienvenue chez URHUS AUTO.', changeMessage: '%@' },
        { key: 'regle', label: 'Comment ça marche', value: `Un lavage, un point. À ${REGLES.but} points : ${REGLES.cadeau.toLowerCase()}. Montrez ce code à chaque passage.` },
        { key: 'reserver', label: 'Réserver', value: REGLES.site },
        { key: 'tel', label: 'WhatsApp et téléphone', value: '+33 6 35 54 02 20' },
        { key: 'donnees', label: 'Vos données', value: 'Pour arrêter les rappels ou supprimer votre carte, écrivez-nous sur WhatsApp.' },
      ],
    },
    barcodes: [{ format: 'PKBarcodeFormatQR', message: `${base}/admin#${c.id}`, messageEncoding: 'iso-8859-1', altText: c.id.slice(0, 6).toUpperCase() }],
  };
}

function signer(manifeste, a) {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifeste.toString('binary'));
  const cert = forge.pki.certificateFromPem(a.cert);
  p7.addCertificate(cert);
  p7.addCertificate(forge.pki.certificateFromPem(a.wwdr));
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(a.cle), certificate: cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

export function pkpass(c, a, base) {
  const f = { 'pass.json': Buffer.from(JSON.stringify(contenu(c, a, base))) };
  for (const n of ['icon', 'logo']) for (const s of ['', '@2x', '@3x']) f[`${n}${s}.png`] = Buffer.from(IMAGES[`${n}${s}`], 'base64');
  for (const s of ['', '@2x', '@3x']) f[`strip${s}.png`] = Buffer.from(IMAGES[`strip-${plein(c)}${s}`], 'base64');
  const m = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(f).map(([n, b]) => [n, createHash('sha1').update(b).digest('hex')]))));
  f['manifest.json'] = m;
  f.signature = signer(m, a);
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(f).map(([n, b]) => [n, new Uint8Array(b)])), { level: 6 }));
}
