# Données

## Principe

Une information vit à un seul endroit. Les coûts, les prix, le tableau de gradation et la fiche technique sont calculés à la demande, jamais stockés — à l'exception des versions de fiche technique, qui sont des photographies figées.

## Conventions

- Identifiants : UUID générés par l'interface.
- Argent : entier en centièmes + code de devise (`{ amount: 900, currency: "CAD" }`).
- Longueurs : entier en dixièmes de millimètre. L'affichage convertit en centimètres ou en pouces.
- Pourcentages et coefficients : nombres décimaux (`0.05`, `2.2`).
- Chaque enregistrement porte `id`, `createdAt`, `updatedAt`.

## Entités

```
Marque (brand)
 ├── Couleur (color)
 ├── Fournisseur (supplier)
 ├── Matière (material) ──► Fournisseur
 └── Collection (collection)
      ├── Tableau d'idées (board) ── Éléments (boardItem)
      └── Modèle (style)
           ├── Croquis (sketch)            vue, SVG, annotations
           ├── Coloris (colorway)          zone → couleur ou motif
           ├── Ligne de nomenclature (bomItem) ──► Matière
           ├── Point de mesure (measurement)   valeur de base, tolérances, règle de gradation
           ├── Scénario de coûts (costScenario)
           ├── Version de fiche (techpackVersion)   photographie + PDF
           └── Échantillon (sample)
```

| Entité | Champs principaux |
|---|---|
| `brand` | nom, devise, système d'unités, langue, taux de taxes, contact |
| `collection` | marque, nom, saison, année, statut |
| `style` | collection, code, nom, type de vêtement (paquet), taille de base, gamme de tailles, statut, description, notes de qualité |
| `color` | marque, nom, valeur hexadécimale, référence libre |
| `supplier` | marque, nom, pays, contact, devise, délai, notes |
| `material` | marque, famille (tissu, fourniture, étiquette, emballage), nom, composition, grammage, laize, unité, prix, minimum, fournisseur, photo |
| `sketch` | modèle, vue (face, dos, détail), SVG, annotations |
| `colorway` | modèle, nom, attribution par zone, placements |
| `bomItem` | modèle, matière, emplacement, consommation, taux de perte, coloris éventuel |
| `measurement` | modèle, code, libellé, méthode, valeur de base, tolérance +/−, écarts de gradation |
| `costScenario` | modèle, nom, quantité, façon, développement, transport, taux de douane, taux de change, coefficients |
| `techpackVersion` | modèle, numéro, langue, note, photographie des données, fichier PDF |
| `sample` | modèle, étape, date, statut, commentaires, photos |
| `board`, `boardItem` | collection ou modèle ; type (image, note, lien, couleur), position, contenu |

Les schémas exacts sont dans `shared/` (Zod) et font foi.

## Stockage

SQLite, une table générique :

```sql
records(collection TEXT, id TEXT, data JSON, created_at TEXT, updated_at TEXT,
        PRIMARY KEY (collection, id))
```

Chaque enregistrement est validé par son schéma avant écriture. Les fichiers (images, PDF) sont sur disque dans `data/files/` et référencés par leur chemin.

## Paquets de types de vêtement

Un type de vêtement est un dossier de données dans `garment-packs/`. Ajouter un type n'exige aucun code.

```
garment-packs/<type>/
  pack.json        identifiant, famille, tailles proposées, libellés FR/EN
  flats/           gabarits SVG face et dos ; chaque zone colorable est un tracé dont l'id commence par zone-
  components/      pièces interchangeables (cols, manches, poches, fermetures)
  pom.json         points de mesure par défaut : code, libellés, valeur de base, tolérances
  grading.json     écarts par taille pour chaque point de mesure
  bom.json         nomenclature type : emplacements et familles de matière attendus
  operations.json  opérations de confection types, pour estimer la façon
  pattern.json     modèle FreeSewing correspondant et options
```

À la création d'un modèle, le paquet préremplit croquis, points de mesure et nomenclature ; tout reste modifiable ensuite.
