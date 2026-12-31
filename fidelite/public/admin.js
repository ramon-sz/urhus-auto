const $ = s => document.querySelector(s), CLE = 'urhus-gerant';
let code = localStorage.getItem(CLE) || '', cartes = [], vue = 'tous';
const h = (n, p = {}, ...e) => { const x = Object.assign(document.createElement(n), p); x.append(...e.filter(v => v != null)); return x; };
const erreur = m => { $('.erreur').textContent = m || ''; $('.erreur').hidden = !m; if (m) scrollTo(0, 0); };
let minuteur; const note = m => { $('.note').textContent = m; $('.note').hidden = false; clearTimeout(minuteur); minuteur = setTimeout(() => { $('.note').hidden = true; }, 3000); };
const montrer = id => ['entree', 'clients', 'fiche'].forEach(x => { $('#' + x).hidden = x !== id; });
const jour = d => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

async function api(chemin, o = {}) {
  let r;
  try { r = await fetch('/api/gerant/' + chemin, { ...o, headers: { authorization: 'Bearer ' + encodeURIComponent(code) } }); } catch { throw Object.assign(new Error('Pas de connexion. Réessayez.'), {}); }
  if (r.ok) return chemin === 'apple/demande' ? r.blob() : r.json();
  const b = await r.json().catch(() => ({}));
  if (r.status === 401) { code = ''; localStorage.removeItem(CLE); montrer('entree'); }
  throw Object.assign(new Error(b.erreur || 'Petit problème. Réessayez.'), { confirmer: b.confirmer });
}

async function ouvrir() {
  erreur();
  if (!code) return montrer('entree');
  const id = location.hash.slice(1);
  try {
    if (id) return fiche(await api('carte/' + id));
    cartes = await api('cartes'); liste(); montrer('clients');
    const a = await api('apple'), j = a.fin && Math.round((a.fin - Date.now()) / 864e5);
    $('#apple-etat').textContent = !a.type ? 'à installer' : j < 0 ? 'certificat expiré, à renouveler' : j < 45 ? `à renouveler avant le ${jour(a.fin)}` : 'installé';
  } catch (e) { erreur(e.message); }
}

function liste() {
  const q = $('#cherche').value.trim().toLowerCase(), num = q.replace(/\D/g, '').replace(/^0/, '');
  // Avec Wallet le rappel part tout seul ; ici, seulement les autres.
  const aRelancer = cartes.filter(c => c.du && !c.wallet);
  $('[data-vue=du]').textContent = `À relancer (${aRelancer.length})`;
  const l = (vue === 'du' ? aRelancer : cartes).filter(c => !q || c.prenom.toLowerCase().includes(q) || (num && c.tel.includes(num)));
  $('.liste').replaceChildren(...l.map(c => {
    const b = h('button', { type: 'button', className: c.points >= c.but ? 'pret' : '' }, h('span', {}, c.prenom, h('small', { textContent: c.points >= c.but ? 'Cadeau à offrir' : c.dernierLavage ? `Dernier lavage le ${jour(c.dernierLavage)}` : 'Pas encore de lavage' })), h('b', { textContent: `${c.points}/${c.but}` }));
    b.onclick = () => { location.hash = c.id; };
    return h('li', {}, b);
  }));
  if (!l.length) $('.liste').append(h('li', { className: 'vide-liste', textContent: q ? 'Aucun client trouvé.' : vue === 'du' ? "Personne à relancer aujourd'hui." : 'Aucun client pour le moment. Partagez le lien de votre carte de fidélité.' }));
}

function fiche(c) {
  const agir = async (corps, ok) => {
    erreur();
    try { fiche(await api('carte/' + c.id, { method: 'POST', body: JSON.stringify(corps) })); if (ok) note(ok); }
    catch (e) { if (e.confirmer) { if (confirm(e.message + ' En ajouter un autre ?')) return agir({ ...corps, confirme: true }, ok); } else erreur(e.message); }
  };
  const bouton = (t, cl, f) => { const b = h('button', { type: 'button', className: cl, textContent: t }); b.onclick = async () => { b.disabled = true; await f(); b.disabled = false; }; return b; };
  const wa = (t, cl, texte, f) => { const a = h('a', { className: cl, textContent: t, href: `https://wa.me/${c.tel}?text=${encodeURIComponent(texte)}`, target: '_blank', rel: 'noopener' }); if (f) a.onclick = () => { setTimeout(f, 300); }; return a; };
  const pret = c.points >= c.but;
  $('#fiche').replaceChildren(...[
    bouton('Tous les clients', 'lien', async () => { location.hash = ''; }),
    h('h2', { textContent: c.prenom, style: 'margin-top:12px' }),
    h('p', { className: 'points' }, String(c.points), h('span', { textContent: `/${c.but}` })),
    h('p', { className: 'infos', textContent: [`${c.lavages} lavage${c.lavages > 1 ? 's' : ''}`, c.dernierLavage && `le dernier le ${jour(c.dernierLavage)}`, c.wallet ? 'carte dans Apple Wallet' : null].filter(Boolean).join(', ') }),
    h('div', { className: 'duo' },
      bouton('Ajouter 1 point', 'bouton', () => agir({ action: 'point' }, 'Point ajouté')),
      pret ? bouton('Cadeau offert', 'bouton blanc', () => confirm(`${c.cadeau} : retirer ${c.but} points ?`) ? agir({ action: 'cadeau' }, 'Cadeau enregistré') : null)
        : c.rappel ? wa('Rappeler sur WhatsApp', 'bouton vide', `Bonjour ${c.prenom}, c'est URHUS AUTO. ${c.texte} Pour réserver : https://urhusauto.fr/formules.html`, () => agir({ action: 'relance' })) : null),
    pret && c.rappel ? h('div', { style: 'margin-top:12px' }, wa('Rappeler sur WhatsApp', 'bouton vide', `Bonjour ${c.prenom}, c'est URHUS AUTO. ${c.texte} Pour réserver : https://urhusauto.fr/formules.html`, () => agir({ action: 'relance' }))) : null,
    c.rappel ? null : h('p', { className: 'petit', textContent: "Ce client n'a pas demandé de rappel." }),
    h('div', { className: 'rangee' },
      c.annulable ? bouton('Annuler le dernier point', 'lien', () => agir({ action: 'annuler' }, 'Point retiré')) : null,
      wa('Envoyer le lien de sa carte', 'lien', `Bonjour ${c.prenom}, voici votre carte de fidélité URHUS AUTO : ${c.lien}`),
      c.rappel ? bouton('Arrêter les rappels', 'lien', () => agir({ action: 'rappel', valeur: false }, 'Rappels arrêtés')) : null,
      bouton('Supprimer ce client', 'lien', async () => { if (!confirm(`Supprimer ${c.prenom} et ses points ? C'est définitif.`)) return; try { await api('carte/' + c.id, { method: 'DELETE' }); location.hash = ''; note('Client supprimé'); } catch (e) { erreur(e.message); } }))].filter(Boolean));
  montrer('fiche');
}

$('#entree').onsubmit = e => { e.preventDefault(); code = e.target.code.value.trim(); localStorage.setItem(CLE, code); e.target.reset(); ouvrir(); };
$('#cherche').oninput = liste;
document.querySelectorAll('[data-vue]').forEach(b => { b.onclick = () => { vue = b.dataset.vue; document.querySelectorAll('[data-vue]').forEach(x => x.setAttribute('aria-pressed', x === b)); liste(); }; });
$('#csr').onclick = async () => { try { const a = h('a', { href: URL.createObjectURL(await api('apple/demande')), download: 'urhus.certSigningRequest' }); a.click(); } catch (e) { erreur(e.message); } };
$('#cer').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; erreur(); try { await api('apple', { method: 'POST', body: f }); note('Apple Wallet est installé'); ouvrir(); } catch (x) { erreur(x.message); } };
addEventListener('hashchange', ouvrir);
ouvrir();
