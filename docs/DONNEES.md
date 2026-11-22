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
 └── Collection (collection)
      ├── Élément de tableau d'idées (boardItem)
      └── Modèle (style)
           ├── Élément de tableau d'idées (boardItem)
           ├── Croquis (sketch)            une vue : face, dos ou détail
           └── Coloris (colorway)          zone → couleur ou motif ; placements
```

À venir avec les phases suivantes : fournisseur, matière, ligne de nomenclature, point de mesure, scénario de coûts, version de fiche technique, échantillon.

| Entité | Champs principaux |
|---|---|
| `brand` | nom, devise, système d'unités, langue, taux de taxes, contact |
| `collection` | marque, nom, saison, année, statut |
| `style` | collection, code, nom, type de vêtement (paquet), taille de base, gamme de tailles, statut, description, notes de qualité |
| `color` | marque, nom, valeur hexadécimale, référence libre (code Pantone, fournisseur) |
| `boardItem` | propriétaire (`ownerId` : une collection ou un modèle), type (image, note, lien, couleur), contenu, légende, position, taille, ordre d'empilement |
| `sketch` | modèle, vue, nom, `doc`, `svg`, `zones`, ordre |
| `colorway` | modèle, nom, attribution par zone (couleur, motif, seconde couleur, échelle), placements, ordre |

Les schémas exacts sont dans `shared/schema.ts` (Zod) et font foi.

### Croquis

`doc` est le document éditable (JSON de Paper.js, trois calques : dessin technique, esquisse, annotations) et la source de vérité. `svg` et `zones` en sont dérivés à chaque enregistrement, pour afficher le croquis hors de l'éditeur (coloris, fiche technique). Un croquis jamais modifié a un `doc` vide et porte le gabarit du paquet dans `svg`.

Une zone de couleur est une forme fermée dont l'identifiant commence par `zone-`. Le même identifiant sur la face et sur le dos désigne la même pièce du vêtement : `zone-sleeve-right` est la manche droite de la personne qui porte le vêtement, donc à gauche sur la vue de face et à droite sur la vue de dos.

### Coloris

Un coloris ne stocke que des références : l'identifiant de la couleur de la bibliothèque pour chaque zone. Le rendu est calculé par `applyColorway` (`src/core/colorway.ts`) à partir du `svg` du croquis. Une couleur supprimée de la bibliothèque laisse la zone sans couleur.

Un placement (imprimé, broderie) porte sa position et sa taille sur le croquis en fractions de la planche, et ses dimensions réelles en dixièmes de millimètre.

## Stockage

SQLite, une table générique :

```sql
records(collection TEXT, id TEXT, data JSON, created_at TEXT, updated_at TEXT,
        PRIMARY KEY (collection, id))
```

Chaque enregistrement est validé par son schéma avant écriture.

Les images sont sur disque dans `data/files/`, envoyées par `POST /api/files` et référencées par leur chemin (`/api/files/<nom>`). Quand le dernier enregistrement qui référence une image est supprimé ou modifié, le serveur supprime le fichier. Une image envoyée puis jamais référencée reste sur disque.

## Paquets de types de vêtement

Un type de vêtement est un dossier de données dans `garment-packs/`. Ajouter un type n'exige aucun code.

```
garment-packs/<type>/
  pack.json        identifiant, famille, tailles proposées, libellés FR/EN, libellés des zones
  flats/           front.svg et back.svg, planche de 800 × 900 centrée sur x = 400 ;
                   chaque zone colorable est un tracé dont l'id commence par zone-
  components/      pièces interchangeables (cols, manches, poches, fermetures) — à venir
  pom.json         (à venir) points de mesure par défaut : code, libellés, valeur de base, tolérances
  grading.json     (à venir) écarts par taille pour chaque point de mesure
  bom.json         (à venir) nomenclature type : emplacements et familles de matière attendus
  operations.json  (à venir) opérations de confection types, pour estimer la façon
  pattern.json     (à venir) modèle FreeSewing correspondant et options
```

À la création d'un modèle, le paquet préremplit croquis, points de mesure et nomenclature ; tout reste modifiable ensuite.
