(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---- en-tête et menu ---- */
const haut = $('.haut'), menu = $('.menu'), nav = $('#nav');
const plein = () => haut.classList.toggle('plein', scrollY > 60);
addEventListener('scroll', plein, { passive: true }); plein();
const ouvrir = o => { nav.classList.toggle('ouvert', o); menu.setAttribute('aria-expanded', o); document.documentElement.style.overflow = o ? 'hidden' : ''; };
menu.addEventListener('click', () => ouvrir(!nav.classList.contains('ouvert')));
nav.addEventListener('click', e => { if (e.target.closest('a')) ouvrir(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('ouvert')) { ouvrir(false); menu.focus(); } });

/* ---- vidéos : chargées à l'approche, en pause hors de l'écran ---- */
const jouer = v => {
  if (!v.src) v.src = v.dataset.mobile && matchMedia('(min-width: 761px) and (max-aspect-ratio: 4/5)').matches ? v.dataset.mobile : v.dataset.src;
  v.muted = true;
  const p = v.play();
  if (p) p.then(() => bouton(v, false)).catch(() => { if (v.paused && v.dataset.vu) bouton(v, true); });
};
const bouton = (v, montrer) => {            // si l'appareil bloque la lecture automatique
  let b = v.parentElement.querySelector('.lire');
  if (!montrer) { b?.remove(); return; }
  if (b) return;
  b = document.createElement('button'); b.type = 'button'; b.className = 'lire'; b.setAttribute('aria-label', 'Lire la vidéo');
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M6 3.5v17l14-8.5z"/></svg>';
  b.addEventListener('click', () => $$('video[data-src]').forEach(jouer));
  v.after(b);
};
const oeil = new IntersectionObserver(es => es.forEach(({ target: v, isIntersecting: i }) => {
  v.dataset.vu = i ? '1' : '';
  if (!i) return v.pause();
  if (calme) bouton(v, true); else jouer(v);
}), { rootMargin: '0px 0px -60px' });
$$('video[data-src]').forEach(v => oeil.observe(v));
/* vidéo d'accueil : chargée dès l'ouverture, prête à partir quand elle arrive à l'écran */
if (!calme) $$('video[data-direct]').forEach(v => { v.preload = 'auto'; jouer(v); });

/* ---- avant / après ---- */
$$('.ba').forEach(ba => {
  const p = $('.poignee', ba); let actif = null, x = 50;
  const poser = n => { x = Math.max(4, Math.min(96, n)); ba.style.setProperty('--x', x + '%'); p.setAttribute('aria-valuenow', Math.round(x)); };
  const suivre = e => { const r = ba.getBoundingClientRect(); poser((e.clientX - r.left) / r.width * 100); };
  ba.addEventListener('pointerdown', e => {
    if (e.target.closest('.lire')) return;
    if (e.pointerType !== 'mouse' && !e.target.closest('.poignee')) return;   // au doigt : la poignée, pour laisser défiler
    actif = e.pointerId; ba.setPointerCapture(actif); suivre(e);
  });
  ba.addEventListener('pointermove', e => { if (e.pointerId === actif) suivre(e); });
  ['pointerup', 'pointercancel'].forEach(t => ba.addEventListener(t, () => { actif = null; }));
  p.addEventListener('keydown', e => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (d) { e.preventDefault(); poser(x + d); } });
  // une fois affiché, le curseur fait une démonstration, sauf si la personne s'en sert
  let stop = false; const arreter = () => { stop = true; };
  ba.addEventListener('pointerdown', arreter, { once: true }); p.addEventListener('keydown', arreter, { once: true });
  ba.jouer = () => {
    if (calme || stop) return;
    const t0 = performance.now(), pas = [[0, 50], [1000, 20], [2300, 80], [3100, 50]];
    const doux = t => (1 - Math.cos(Math.PI * t)) / 2;
    const tour = now => {
      if (stop) return;
      const t = now - t0;
      let i = 0; while (i < pas.length - 2 && t > pas[i + 1][0]) i++;
      const [ta, xa] = pas[i], [tb, xb] = pas[i + 1];
      if (t >= tb) { poser(50); return; }
      poser(xa + (xb - xa) * doux((t - ta) / (tb - ta)));
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  };
});

/* ---- apparition au défilement ---- */
if (!calme && 'IntersectionObserver' in window) {
  const grands = $$('.gros'), cartes = $$('.carte'), avant = $$('.ba');
  cartes.forEach((el, i) => el.style.setProperty('--d', i * .16 + 's'));
  avant.forEach((el, i) => el.style.setProperty('--d', i * .14 + 's'));
  const cibles = [...grands, ...cartes, ...avant, ...$$('.appel .btn')];
  cibles.forEach(el => el.classList.add('pret'));
  const voir = new IntersectionObserver(es => es.forEach(({ target: el, isIntersecting: i }) => {
    if (!i) return;
    el.classList.add('vu'); voir.unobserve(el);
    if (el.jouer) setTimeout(el.jouer, 900);
  }), { rootMargin: '0px 0px -14% 0px' });
  cibles.forEach(el => voir.observe(el));
}

/* ---- réservation : formule, véhicule, date, puis WhatsApp ---- */
const dlg = $('#resa');
if (dlg) {
  const f = $('form', dlg), jours = $('.jours', dlg), titre = $('.mois span', dlg), [avant, apres] = $$('.mois button', dlg), lien = $('.wa', dlg);
  const PRIX = { express: 110, prestige: 130 }, NOM = { express: 'Express', prestige: 'Prestige' };
  const P = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map(p => [p.type, +p.value]));
  const auj = new Date(P.year, P.month - 1, P.day), fin = new Date(P.year, P.month + 2, 0);
  const libre = d => d.getDay() !== 0 && d <= fin && (d > auj || (+d === +auj && P.hour < 17));
  const premier = new Date(auj); while (!libre(premier)) premier.setDate(premier.getDate() + 1);
  const dit = (d, o) => d.toLocaleDateString('fr-FR', o);
  let vue = new Date(premier.getFullYear(), premier.getMonth(), 1), date = null;
  // fin de mois : on ouvre directement sur le mois suivant
  if (new Date(premier.getFullYear(), premier.getMonth() + 1, 0).getDate() - premier.getDate() < 4) vue.setMonth(vue.getMonth() + 1);

  const calendrier = () => {
    const y = vue.getFullYear(), m = vue.getMonth(), vide = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
    titre.textContent = dit(vue, { month: 'long', year: 'numeric' });
    let h = [['L', 'lundi'], ['M', 'mardi'], ['M', 'mercredi'], ['J', 'jeudi'], ['V', 'vendredi'], ['S', 'samedi'], ['D', 'dimanche']].map(([a, b]) => `<abbr title="${b}">${a}</abbr>`).join('') + '<span></span>'.repeat(vide);
    for (let j = 1; j <= n; j++) {
      const d = new Date(y, m, j);
      h += libre(d) ? `<button type="button" data-j="${j}" aria-pressed="${+d === +date}" aria-label="${dit(d, { weekday: 'long', day: 'numeric', month: 'long' })}">${j}</button>` : `<i>${j}</i>`;
    }
    jours.innerHTML = h;
    avant.disabled = y === premier.getFullYear() && m === premier.getMonth();
    apres.disabled = new Date(y, m + 1, 1) > fin;
  };
  const total = () => {
    const k = f.formule.value, veh = $('[name=vehicule]:checked', f), opts = $$('.coche input:checked', f);
    const ext = +f.prestation.value, t = PRIX[k] + ext + +veh.value + opts.reduce((s, o) => s + +o.value, 0);
    $('.total span', f).textContent = t + ' €';
    const lignes = [`Formule ${NOM[k]}`, `Prestation : ${ext ? 'intérieur + extérieur' : 'intérieur'}`, `Véhicule : ${veh.nextSibling.textContent}`, ...opts.map(o => o.nextSibling.textContent)];
    if (date) lignes.push(`Date : ${dit(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`);
    lien.href = 'https://wa.me/33635540220?text=' + encodeURIComponent(`Bonjour URHUS AUTO, je souhaite réserver un nettoyage :\n${lignes.map(l => '• ' + l).join('\n')}\n\nÀ partir de ${t} €. Quel horaire est disponible ?`);
    $('span', lien).textContent = date ? `Réserver le ${dit(date, { day: 'numeric', month: 'long' })}` : 'Réserver sur WhatsApp';
  };
  const montrer = k => { if (k) f.formule.value = k; total(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  const fermer = () => { dlg.close(); if (location.hash === '#reserver') history.replaceState(null, '', location.pathname + location.search); };

  jours.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; date = new Date(vue.getFullYear(), vue.getMonth(), +b.dataset.j); calendrier(); total(); $(`[data-j="${b.dataset.j}"]`, jours).focus({ preventScroll: true }); });
  [avant, apres].forEach(b => b.addEventListener('click', () => { vue = new Date(vue.getFullYear(), vue.getMonth() + +b.dataset.m, 1); calendrier(); }));
  // intérieur, ou intérieur + extérieur : le choix de la page et celui de la réservation restent d'accord
  const presta = $$('[name=presta]');
  const prestation = v => {
    presta.forEach(r => { r.checked = r.value === v; }); f.prestation.value = v;
    $$('[data-prix]').forEach(s => { s.textContent = +s.dataset.prix + +v + ' €'; });
    $$('.carte p').forEach(p => { const [int, ext] = $$('span', p); if (ext) { int.hidden = +v > 0; ext.hidden = !+v; } });
  };
  presta.forEach(r => r.addEventListener('change', () => { prestation(r.value); total(); }));
  f.addEventListener('change', e => { if (e.target.name === 'prestation') prestation(e.target.value); total(); });
  $('.fermer', dlg).addEventListener('click', fermer);
  dlg.addEventListener('click', e => { if (e.target === dlg) fermer(); });
  $$('[data-formule]').forEach(b => b.addEventListener('click', () => montrer(b.dataset.formule)));
  $$('[data-resa]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); montrer(); }));
  prestation(($('[name=presta]:checked') || f.prestation).value); calendrier(); total();
  if (location.hash === '#reserver') montrer();
}

/* ---- formulaire de contact ---- */
const c = $('#contact');
if (c) {
  c.addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('button', c), etat = $('.etat', c);
    b.disabled = true; b.textContent = 'Envoi en cours';
    try {
      const r = await fetch(c.action, { method: 'POST', body: new FormData(c), headers: { Accept: 'application/json' } });
      if (!r.ok) throw 0;
      etat.textContent = 'Demande envoyée. Nous vous rappelons rapidement.'; c.reset();
    } catch { etat.textContent = "L'envoi n'a pas fonctionné. Écrivez-nous sur WhatsApp ou appelez le 06 35 54 02 20."; }
    b.disabled = false; b.textContent = 'Envoyer ma demande';
  });
}
})();
