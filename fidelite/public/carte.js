const $ = s => document.querySelector(s), [id, t] = location.hash.slice(1).split('.'), api = `/api/carte/${id}`, q = `?t=${encodeURIComponent(t || '')}`;
const GOUTTE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5s7 7.600 7 12.200a7 7 0 0 1-14 0C5 10.100 12 2.500 12 2.500z"/></svg>';
const CADEAU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><path d="M4 11h16v9.500H4zM3 7h18v4H3zM12 7v13.500M12 7c-5 0-5-4.500-2.500-4.500S12 7 12 7s0-4.500 2.500-4.500S17 7 12 7z"/></svg>';
const erreur = m => { $('.erreur').textContent = m; $('.erreur').hidden = false; };
async function charger() {
  try {
    const r = await fetch(api + q), c = await r.json();
    if (!r.ok) return erreur('Cette carte est introuvable. Écrivez-nous sur WhatsApp pour recevoir votre lien.');
    const n = Math.min(c.points, c.but), reste = c.but - n;
    $('.points').textContent = `${c.points}/${c.but}`;
    $('.tampons').style.setProperty('--n', Math.min(c.but, 5));
    $('.tampons').innerHTML = Array.from({ length: c.but }, (_, i) => `<li${i < n ? ' class="oui"' : ''}>${i === c.but - 1 ? CADEAU : GOUTTE}</li>`).join('');
    $('.nom').textContent = c.prenom; $('.quand').textContent = reste ? `À ${c.but} points` : 'À utiliser'; $('.cadeau').textContent = c.cadeau;
    $('.qr').innerHTML = c.qr;
    $('.etat').textContent = reste ? `Encore ${reste} lavage${reste > 1 ? 's' : ''} avant votre cadeau.` : 'Votre cadeau est prêt. Montrez cette carte à votre prochain lavage.';
    $('.wallet').href = `${api}/wallet${q}`; $('.wallet').hidden = !c.wallet || !/iPhone|iPad|Macintosh/.test(navigator.userAgent);
    $('.garder').textContent = $('.wallet').hidden ? "Gardez cette page dans vos favoris : c'est votre carte." : 'Dans Wallet, votre carte se met à jour toute seule après chaque lavage.';
    $('#rappel').checked = c.rappel; $('#contenu').hidden = false; $('.erreur').hidden = true;
  } catch { erreur('Pas de connexion. Rechargez la page.'); }
}
$('#rappel').addEventListener('change', async e => {
  const x = e.target; x.disabled = true;
  try { if (!(await fetch(`${api}/rappel${q}`, { method: 'POST', body: JSON.stringify({ valeur: x.checked }) })).ok) throw 0; }
  catch { x.checked = !x.checked; erreur("Votre choix n'a pas été enregistré. Réessayez."); }
  x.disabled = false;
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });
charger();
