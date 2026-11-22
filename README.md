# Atelier de Mode

Outil de création de vêtements de bout en bout pour une créatrice indépendante : de l'idée au dossier envoyé à l'atelier de confection.

```
Idées → Croquis → Coloris → Matières → Mesures → Coûts et prix → Fiche technique → Patron
```

Chaque donnée est saisie une seule fois. Changer un tissu dans la nomenclature met à jour le coût de revient, le prix de vente et la fiche technique.

## À qui s'adresse l'outil

Une créatrice débutante qui lance sa marque et fait fabriquer ses vêtements par des ateliers, au Québec ou à l'étranger. L'outil explique le vocabulaire du métier au fil de l'eau et sort des documents qu'un atelier accepte tels quels.

## Démarrage

```bash
npm install
cp .env.example .env   # mot de passe et secret de session
npm run dev            # interface + serveur, sur http://localhost:5173
npm test               # tests (calculs, conversions, données)
npm run lint
npm run build
npm run e2e              # parcours complet dans Chrome, après npm run build
```

L'application tourne sur votre propre serveur : un processus Node, une base SQLite, un dossier de fichiers. Voir [DEPLOYMENT.md](DEPLOYMENT.md).

## Documentation

| Fichier | Contenu |
|---|---|
| [docs/VISION.md](docs/VISION.md) | Utilisatrice, créneau, étude de marché |
| [docs/MODULES.md](docs/MODULES.md) | Ce que fait chaque module |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Pile technique, structure, décisions |
| [docs/DONNEES.md](docs/DONNEES.md) | Modèle de données, paquets de vêtements |
| [docs/COUTS.md](docs/COUTS.md) | Formules de coûts et de prix, exemples chiffrés |
| [docs/FICHE-TECHNIQUE.md](docs/FICHE-TECHNIQUE.md) | Contenu de la fiche technique, page par page |
| [docs/GLOSSAIRE.md](docs/GLOSSAIRE.md) | Vocabulaire français / anglais |
| [ROADMAP.md](ROADMAP.md) | Phases et avancement |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Mise en ligne |

## Historique

Ce dépôt contenait auparavant un éditeur de dessin pour enfants. Il est conservé sous l'étiquette git `archive/atelier-enfants`.
