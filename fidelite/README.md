# Carte de fidélité URHUS AUTO

- `/` : le client crée sa carte. `/carte` : sa carte, avec le bouton Apple Wallet. `/admin` : le gérant ajoute les points.
- Les règles (nombre de points, cadeau, délai du rappel) sont dans `src/regles.mjs`.
- Rappel : 30 jours après le dernier lavage ou le dernier rappel, seulement si le client l'a accepté. Il part tout seul vers Apple Wallet. Pour les autres clients, `/admin` > « À relancer » ouvre WhatsApp avec le message prêt.

## Mise en ligne

1. Netlify : importer ce dépôt, « Base directory » = `fidelite`, variable `ADMIN_CODE` (10 caractères au moins).
2. Ouvrir `/admin`, puis « Apple Wallet », et suivre les trois étapes. Il faut un compte Apple Developer payant.
3. Le certificat Apple dure un an. `/admin` prévient 45 jours avant la fin.

Garder la même adresse ensuite : les cartes déjà installées s'en servent pour se mettre à jour.

## Essais

`npm test` lance les tests. `npm run essai` ouvre une version locale sur http://localhost:8150 (code `essai-urhus`, faux Apple).
