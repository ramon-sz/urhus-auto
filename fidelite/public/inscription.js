const $ = s => document.querySelector(s), f = $('form'), err = $('.erreur');
fetch('/api/regles').then(r => r.json()).then(r => {
  document.querySelectorAll('[data-but]').forEach(e => { e.textContent = r.but; });
  $('[data-cadeau]').textContent = r.cadeau.toLowerCase();
}).catch(() => {});
f.addEventListener('submit', async e => {
  e.preventDefault(); err.hidden = true;
  const b = $('.bouton'); b.disabled = true;
  try {
    const r = await fetch('/api/inscription', { method: 'POST', body: JSON.stringify({ prenom: f.prenom.value, telephone: f.telephone.value, rappel: f.rappel.checked, site: f.site.value }) });
    const o = await r.json();
    if (r.ok) { location.href = o.lien; return; }
    err.textContent = o.erreur;
  } catch { err.textContent = 'Pas de connexion. Réessayez.'; }
  err.hidden = false; b.disabled = false;
});
