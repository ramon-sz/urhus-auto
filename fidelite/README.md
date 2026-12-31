# Carte de fidélité URHUS AUTO

- `/` : le client crée sa carte. `/carte` : sa carte. `/admin` : le gérant ajoute les points.
- Ajouter un point : scanner le code du client avec l'appareil photo, ou le chercher dans `/admin`.
- Les règles (nombre de points, cadeau, délai du rappel) sont dans `src/regles.mjs`.
- Rappel : 30 jours après le dernier lavage ou le dernier rappel, seulement si le client l'a accepté. Il part tout seul aux clients qui ont activé les notifications. Pour les autres, `/admin` > « À relancer » ouvre WhatsApp avec le message prêt.
- Sur iPhone (iOS 16.4 ou plus), les notifications demandent d'ajouter la carte à l'écran d'accueil. Aucun compte Apple payant n'est nécessaire.

## Mise en ligne

Netlify publie la branche `claude/fidelite`, « Base directory » = `fidelite`, variable `ADMIN_CODE` (10 caractères au moins). Garder la même adresse : les cartes installées s'en servent.

## Essais

`npm test` lance les tests. `npm run essai` ouvre une version locale sur http://localhost:8150 (code `essai-urhus`).
