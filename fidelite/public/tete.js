// Chargé avant la page : l'icône ajoutée à l'écran d'accueil doit ouvrir la carte de ce client, pas une page vide.
if (location.hash.includes('.')) history.replaceState(null, '', '/carte?c=' + location.hash.slice(1));
{
  const [id, t] = (new URLSearchParams(location.search).get('c') || '').split('.');
  if (id && t) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: `/api/carte/${encodeURIComponent(id)}/manifeste?t=${encodeURIComponent(t)}` }));
}
