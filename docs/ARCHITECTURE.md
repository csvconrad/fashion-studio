# Architecture

## Vue d'ensemble

Une application web et un petit serveur, hébergés sur le serveur de la famille, sans Docker ni service en ligne obligatoire.

```
Navigateur (portable, téléphone)
        │  HTTPS (proxy inverse)
        ▼
Serveur Node ── sert l'application (fichiers statiques)
        ├── API de données ──► SQLite (un fichier)
        ├── fichiers ────────► dossier sur disque (images, PDF)
        └── IA (clés gardées côté serveur) ──► services externes
```

Sauvegarder l'outil revient à copier le dossier `data/`.

## Pile

| Couche | Choix | Raison |
|---|---|---|
| Interface | React 19, TypeScript, Vite, Tailwind 4, Zustand, React Router | Base connue, rapide à développer |
| Serveur | Node 22, Hono | Léger, un seul processus (systemd ou pm2) |
| Données | SQLite (`better-sqlite3`) | Un fichier, aucune administration, suffisant pour une utilisatrice |
| Validation | Zod, schémas partagés entre interface et serveur | Une seule définition des données |
| Connexion | Mot de passe unique, session par témoin signé | Outil personnel |
| Éditeur vectoriel | Paper.js + `perfect-freehand` | Validé par essai, voir « Essais techniques » |
| PDF | pdfmake, côté serveur | Validé par essai |
| Patrons | FreeSewing, côté serveur | Validé par essai |
| Tests | Vitest ; Playwright pour le parcours complet | |

## Structure du dépôt

```
shared/          schémas Zod et types des entités (interface + serveur)
server/          serveur Hono : connexion, API de données, fichiers, IA
src/core/        calculs purs, accès aux données, i18n
src/modules/     un dossier par module
src/ui/          composants partagés
garment-packs/   paquets de types de vêtement
spikes/          essais techniques jetables
docs/            spécifications
data/            base SQLite et fichiers (hors git)
```

## Accès aux données

L'interface ne connaît qu'une interface `DataStore` (`src/core/data`) : lister, lire, enregistrer, supprimer des enregistrements d'une collection. Deux implantations : HTTP vers le serveur, et mémoire pour les tests.

Côté serveur, chaque entité est un document JSON validé par son schéma Zod et rangé dans SQLite (voir `docs/DONNEES.md`). Les suppressions en cascade (une collection emporte ses modèles) sont gérées par le serveur à partir de la table des relations déclarée dans `shared/`.

## Calculs

Tous les calculs métier (coûts, prix, gradation, conversions d'unités et de devises) sont des fonctions pures dans `src/core/`, testées avec les exemples de `docs/COUTS.md`. L'interface et le générateur de fiche technique appellent les mêmes fonctions.

## Éditeur de croquis

`src/modules/sketch/engine.ts` contient tout le dessin : un projet Paper.js à trois calques, les outils, la sélection et l'historique d'annulation. Il ne connaît pas React ; `SketchStep.tsx` l'affiche et enregistre le document 1,2 seconde après la dernière modification, puis à la fermeture.

- Planche fixe de 800 × 900 unités ; la ligne centrale (x = 400) sert d'axe à la symétrie.
- La main levée lit les événements `pointer` natifs pour la pression du stylet et confie le tracé à `perfect-freehand`.
- Le code de l'éditeur est chargé à la première ouverture de l'étape Croquis, pas au démarrage.
- Sur téléphone, l'étape affiche le croquis enregistré sans l'éditeur.

Les coloris n'utilisent pas Paper.js : `applyColorway` travaille sur le texte du SVG exporté, ce qui permettra de l'appeler tel quel côté serveur pour la fiche technique. Les aperçus passent par `<img>`, qui n'exécute aucun script contenu dans un SVG.

## Fiche technique

Le serveur importe du code de `src/core` (traductions, coloris, gradation, unités) : ces fichiers ne dépendent ni de React ni du navigateur, pour que l'interface et le PDF calculent exactement la même chose. Les libellés des paquets de vêtements sont lus sur disque dans `garment-packs/` (ou `PACKS_DIR`).

pdfmake ne peut lire que ses polices et le dossier `data/files/`, et ne télécharge rien.

## Internationalisation

Dictionnaires français et anglais dans `src/core/i18n`. `t(clé)` suit la langue de l'interface ; `translate(langue, clé)` sert à la fiche technique, dont la langue est choisie à l'export.

## IA

Trois fonctions, toutes côté serveur (`server/ai.ts`), avec la clé gardée dans `.env` :

- **Assistante** : conversation à propos du modèle ouvert, diffusée au fil de l'écriture. Le serveur joint à chaque question une description en texte du modèle (`server/ai-context.ts`).
- **Estimations** : consommation par ligne de nomenclature et temps de confection, renvoyées dans un format imposé (`shared/ai.ts`). Le serveur n'écrit rien : l'interface affiche les propositions et n'enregistre que celles que l'utilisatrice applique.

- **Images** : rendu réaliste d'un coloris à partir de son croquis coloré (une à trois variantes) et motif en répétition à partir d'une description. Le serveur renvoie les images sans rien stocker ; un rendu gardé devient une image du tableau d'idées du modèle, un motif gardé rejoint les motifs de la marque.

Service : API OpenAI (`OPENAI_API_KEY`). Texte : `gpt-6.2-sol` ; images : `gpt-image-2.6-sunburst` en qualité moyenne ; les deux se changent par `OPENAI_MODEL` et `OPENAI_IMAGE_MODEL`. Les conversations ne sont pas conservées chez OpenAI (`store: false`). Sans clé, `createAi()` renvoie `null` et l'interface masque ou désactive ces fonctions.

`ATELIER_FAKE_AI=1` remplace le service par un faux modèle sans accès réseau ; il sert uniquement au parcours de test automatisé.

## Essais techniques

Trois essais dans `spikes/` ont validé les choix les plus risqués (novembre 2026). Chacun se relance avec la commande indiquée, depuis `spikes/` après `npm install`.

| Essai | Critère | Résultat |
|---|---|---|
| Éditeur vectoriel — `node editor/verify.mjs` | Tracer, modifier les nœuds et colorer un t-shirt ; exporter un SVG propre | Réussi avec Paper.js 0.17 |
| PDF vectoriel — `node pdf/techpack.mjs` | Une page avec croquis vectoriel et tableau, en français et en anglais | Réussi avec pdfmake 0.3 |
| Patron — `node pattern/draft.mjs` | Générer un patron de t-shirt à partir de mesures | Réussi avec FreeSewing 4.10 |

### Éditeur vectoriel

Vérifié dans Chrome par script : import du gabarit avec ses zones, plume (angles et points de courbe), déplacement d'un nœud, symétrie d'une demi-forme, couleur d'une zone, annulation, opérations booléennes, export SVG puis réimport.

- **Les zones sont repérées par l'attribut `id` (`zone-corps`), pas par `data-zone`** : Paper.js conserve les `id` à l'import et à l'export, et perd les attributs `data-*`.
- La pression du stylet passe par les événements `pointer` natifs du navigateur et `perfect-freehand` ; Paper.js ne la transmet pas. L'essai a simulé un stylet (trait de 6 px à faible pression, 19 px à forte pression). **À revérifier avec la vraie tablette graphique.**
- L'annulation par photographie complète du projet (`exportJSON`) fonctionne ; à remplacer par des opérations ciblées si les croquis deviennent lourds.
- Fabric.js n'a pas été prototypé : Paper.js remplit tous les critères, et Fabric n'offre ni édition de nœuds de Bézier ni opérations booléennes en standard.

### PDF

Généré dans Node, donc côté serveur. Le croquis reste vectoriel (aucune image matricielle dans le fichier), les accents et les symboles (², ×, —) sortent correctement avec la police Roboto fournie. pdfmake demande de déclarer des règles d'accès aux fichiers et aux URL (`setLocalAccessPolicy`, `setUrlAccessPolicy`) : à faire dans l'implantation.

### Patron

Le t-shirt Teagan se génère sans erreur à partir de 14 mesures du corps en millimètres, et le patron s'élargit quand les mesures augmentent. Le code s'exécute dans Node et se compile aussi pour le navigateur (environ 400 Ko).

- `@freesewing/config` et `@freesewing/plugin-transform` doivent être installés explicitement : le cœur les importe sans les déclarer.
- Phase 8 : huit modèles sont branchés et se tracent sans avertissement à une taille standard (test `server/patterns.test.ts`). FreeSewing étant du JavaScript sans types, `server/freesewing.d.ts` déclare ce que le générateur utilise. D'autres paquets `@freesewing/*` doivent être installés explicitement, car le cœur les importe sans les déclarer.
