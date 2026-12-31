const $ = s => document.querySelector(s), [id, t] = (new URLSearchParams(location.search).get('c') || '').split('.'), api = `/api/carte/${id}`, q = `?t=${encodeURIComponent(t || '')}`;
const GOUTTE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5s7 7.6 7 12.2a7 7 0 0 1-14 0C5 10.1 12 2.5 12 2.5z"/></svg>';
const CADEAU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 11h16v9.5H4zM3 7h18v4H3zM12 7v13.5M12 7c-5 0-5-4.5-2.5-4.5S12 7 12 7s0-4.5 2.5-4.5S17 7 12 7z"/></svg>';
const erreur = m => { $('.erreur').textContent = m; $('.erreur').hidden = false; scrollTo(0, 0); };
const poster = (chemin, corps) => fetch(api + chemin + q, { method: 'POST', body: JSON.stringify(corps) }).then(r => { if (!r.ok) throw new Error('refus'); return r.json(); });
let cle = '';

async function charger() {
  try {
    const r = await fetch(api + q), c = await r.json();
    if (!r.ok) return erreur('Cette carte est introuvable. Écrivez-nous sur WhatsApp pour recevoir votre lien.');
    const n = Math.min(c.points, c.but), reste = c.but - n;
    cle = c.cle;
    $('.points').textContent = `${c.points}/${c.but}`;
    $('.tampons').style.setProperty('--n', Math.min(c.but, 5));
    $('.tampons').innerHTML = Array.from({ length: c.but }, (_, i) => `<li${i < n ? ' class="oui"' : ''}>${i === c.but - 1 ? CADEAU : GOUTTE}</li>`).join('');
    $('.nom').textContent = c.prenom; $('.quand').textContent = reste ? `À ${c.but} points` : 'À utiliser'; $('.cadeau').textContent = c.cadeau;
    $('.qr').innerHTML = c.qr;
    $('.etat').textContent = reste ? `Encore ${reste} lavage${reste > 1 ? 's' : ''} avant votre cadeau.` : 'Votre cadeau est prêt. Montrez cette carte à votre prochain lavage.';
    $('#rappel').checked = c.rappel; $('#contenu').hidden = false; $('.erreur').hidden = true;
    return true;
  } catch { erreur('Pas de connexion. Rechargez la page.'); }
}

/* ---- notifications ---- */
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const icone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const octets = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function abonner(nouveau) {
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const s = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(cle) });
  await poster('/notif', { abonnement: s, nouveau });
}
function etat() {
  const p = possible ? Notification.permission : '';
  $('#etapes').hidden = !(iphone && !icone);
  $('#activer').hidden = p !== 'default' || !$('#etapes').hidden;
  $('#garder').textContent = !$('#etapes').hidden ? '' : p === 'default' ? 'Pour recevoir vos points et votre rappel du mois, activez les notifications.' : p === 'granted' ? 'Notifications activées : vos points et votre rappel du mois arrivent ici.'
    : p === 'denied' ? "Les notifications sont bloquées. Autorisez-les dans les réglages de votre téléphone." : "Gardez cette page dans vos favoris : c'est votre carte.";
}
$('#activer').onclick = async e => {
  const b = e.target; b.disabled = true;
  try { if (await Notification.requestPermission() === 'granted') { await abonner(true); $('#rappel').checked = true; } }
  catch { erreur("Les notifications n'ont pas pu être activées. Réessayez."); }
  b.disabled = false; etat();
};
let invite; addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; $('#installer').hidden = false; });
$('#installer').onclick = async () => { invite.prompt(); await invite.userChoice; $('#installer').hidden = true; };

$('#rappel').addEventListener('change', async e => {
  const x = e.target; x.disabled = true;
  try { await poster('/rappel', { valeur: x.checked }); }
  catch { x.checked = !x.checked; erreur("Votre choix n'a pas été enregistré. Réessayez."); }
  x.disabled = false;
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });
charger().then(ok => { etat(); if (ok && possible && Notification.permission === 'granted') abonner(false).catch(() => {}); });
