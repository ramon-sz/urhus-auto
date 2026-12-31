// Un faux Apple pour les essais : autorité de certification et serveur d'envoi.
import forge from 'node-forge';
import http2 from 'node:http2';
import { generateKeyPairSync } from 'node:crypto';
const { pki, asn1, md } = forge;
const cles = () => { const k = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }); return { priv: pki.privateKeyFromPem(k.privateKey), pub: pki.publicKeyFromPem(k.publicKey), pem: k.privateKey }; };
const der = c => Buffer.from(asn1.toDer(pki.certificateToAsn1(c)).getBytes(), 'binary');
const NOM = [{ name: 'commonName', value: 'Apple Worldwide Developer Relations Certification Authority' }, { shortName: 'OU', value: 'G4' }, { name: 'organizationName', value: 'Apple Inc.' }];
function cert(sujet, pub, signataire, extra = []) {
  const c = pki.createCertificate(); c.publicKey = pub; c.serialNumber = '0' + Math.floor(Math.random() * 1e9);
  c.validity.notBefore = new Date(Date.now() - 864e5); c.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  c.setSubject(sujet); c.setIssuer(NOM); c.setExtensions(extra); c.sign(signataire, md.sha256.create()); return c;
}
export function fauxApple() {
  const ca = cles(), racine = cert(NOM, ca.pub, ca.priv, [{ name: 'basicConstraints', cA: true }]);
  return {
    telecharger: async () => new Response(der(racine)), ca: pki.certificateToPem(racine),
    delivrer: (csr, type = 'pass.fr.urhusauto.fidelite') => der(cert([{ type: '0.9.2342.19200300.100.1.1', value: type }, { name: 'commonName', value: 'Pass Type ID: ' + type }, { shortName: 'OU', value: 'ABCDE12345' }], pki.certificationRequestFromPem(csr).publicKey, ca.priv)),
    async envois() {
      const k = cles(), s = cert([{ name: 'commonName', value: 'localhost' }], k.pub, ca.priv, [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }] }]);
      const recus = [], perdus = new Set();
      const srv = http2.createSecureServer({ key: k.pem, cert: pki.certificateToPem(s), ca: pki.certificateToPem(racine), requestCert: true, rejectUnauthorized: true });
      srv.on('stream', (st, h) => { const j = h[':path'].split('/').pop(); recus.push({ jeton: j, sujet: h['apns-topic'] }); st.respond({ ':status': perdus.has(j) ? 410 : 200 }); st.end(perdus.has(j) ? '{"reason":"Unregistered"}' : ''); });
      await new Promise(r => srv.listen(0, r));
      return { recus, perdus, hote: `https://localhost:${srv.address().port}`, fermer: () => srv.close() };
    },
  };
}
