# Atelier de Mode — consignes de développement

Outil personnel de création de vêtements, de l'idée à la fiche technique. Une seule utilisatrice, débutante. Lire `docs/VISION.md` et `docs/MODULES.md` avant tout travail sur un module.

## Commandes

```bash
npm run dev     # interface (5173) + serveur (3000)
npm test        # Vitest
npm run lint
npm run build   # tsc + vite build + serveur
npm run e2e     # parcours complet dans Chrome (après build), base jetable
```

## Règles

1. **Une seule source de données.** Une information vit à un seul endroit (voir `docs/DONNEES.md`). Les coûts, les prix et la fiche technique sont toujours calculés à partir de la nomenclature et des mesures, jamais ressaisis ni stockés en double.
2. **Les calculs sont des fonctions pures dans `src/core/`**, sans React ni accès aux données, et chacun est couvert par des tests Vitest. Les exemples chiffrés de `docs/COUTS.md` sont repris tels quels dans les tests.
3. **Un type de vêtement est un paquet de données** dans `garment-packs/`, pas du code. Aucun `if (type === 'tshirt')` dans les modules.
4. **Aucun texte en dur dans l'interface.** Tout passe par `src/core/i18n` (français et anglais). La fiche technique s'exporte dans une langue indépendante de celle de l'interface.
5. **L'argent est stocké en centièmes entiers avec sa devise** ; les longueurs en millimètres entiers. La conversion vers les unités d'affichage se fait à l'affichage.
6. **L'accès aux données passe par `src/core/data`** ; pour modifier un champ d'un enregistrement existant, utiliser `patchRecord`, pas `saveRecord` avec une copie chargée plus tôt.  (interface `DataStore` : HTTP vers le serveur, mémoire pour les tests). Aucun module n'appelle `fetch` directement. Les entités sont définies une seule fois, en Zod, dans `shared/`.
7. **L'IA propose, l'utilisatrice valide.** Aucune fonction d'IA n'écrit dans les données sans confirmation. Les clés d'API restent côté serveur. Le texte envoyé au modèle ne contient ni prix, ni fournisseurs, ni coordonnées (`server/ai-context.ts`).
8. **Pédagogie.** Tout terme technique affiché a une entrée dans `docs/GLOSSAIRE.md` et une infobulle.
9. **Interface en français**, vocabulaire du glossaire. Le code (identifiants, commentaires) est en anglais.

## Structure

```
shared/          schémas Zod des entités (interface + serveur)
server/          serveur Hono : connexion, API de données, fichiers, IA
src/core/        calculs, données, i18n — sans React
src/modules/     un dossier par module (ideas, sketch, materials, …)
src/ui/          composants partagés
garment-packs/   un dossier par type de vêtement
spikes/          essais techniques jetables, hors build
docs/            spécifications
data/            base SQLite et fichiers (hors git)
```

## Déploiement

Serveur de la famille : Node + SQLite, sans Docker (voir `DEPLOYMENT.md`). La branche `master` porte encore l'ancienne application pour enfants, déployée automatiquement par Vercel : travailler sur `refonte` et ne pas fusionner dans `master` sans accord explicite.
