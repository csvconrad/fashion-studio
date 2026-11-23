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
 ├── Motif importé (motif)
 ├── Fournisseur (supplier)
 ├── Matière (material) ──► Fournisseur
 ├── Mensurations (bodyMeasurement)
 └── Collection (collection)
      ├── Élément de tableau d'idées (boardItem)
      └── Modèle (style)
           ├── Élément de tableau d'idées (boardItem)
           ├── Croquis (sketch)            une vue : face, dos ou détail
           ├── Coloris (colorway)          zone → couleur ou motif ; placements
           ├── Ligne de nomenclature (bomItem) ──► Matière
           ├── Point de mesure (measurement)
           ├── Scénario de coûts (costScenario)
           ├── Version de fiche technique (techpackVersion)
           └── Échantillon (sample)
```


| Entité | Champs principaux |
|---|---|
| `brand` | nom, devise, système d'unités, langue, taux de taxes, contact |
| `collection` | marque, nom, saison, année, statut |
| `style` | collection, code, nom, type de vêtement (paquet), taille de base, gamme de tailles, statut, description, notes de qualité |
| `color` | marque, nom, valeur hexadécimale, référence libre (code Pantone, fournisseur) |
| `motif` | marque, nom, fichier image (PNG ou JPEG), largeur et hauteur en pixels |
| `boardItem` | propriétaire (`ownerId` : une collection ou un modèle), type (image, note, lien, couleur), contenu, légende, position, taille, ordre d'empilement |
| `sketch` | modèle, vue, nom, `doc`, `svg`, `zones`, ordre |
| `colorway` | modèle, nom, attribution par zone (couleur, motif, seconde couleur, échelle), placements, ordre |
| `supplier` | marque, nom, pays, contact, devise, délai en jours, notes |
| `material` | marque, famille (tissu, fourniture, étiquette, emballage), nom, référence fournisseur, composition, grammage, laize, unité d'achat, prix, minimum, fournisseur, photo, notes |
| `bomItem` | modèle, matière (ou vide), famille attendue, emplacement, consommation, taux de perte, coloris (ou tous), note, ordre |
| `bodyMeasurement` | marque, nom, valeurs par nom de mesure FreeSewing (longueurs en dixièmes de millimètre, pente d'épaule en degrés) |
| `measurement` | modèle, code, libellé, méthode, valeur à la taille de base, tolérances, écarts par taille, ordre |
| `sample` | modèle, étape, état, dates de demande et de réception, taille, coloris, atelier, commentaires, corrections à reporter (texte, fait ou non), photos |
| `costScenario` | modèle, nom, quantité, coloris, façon, développement, transport, autres frais, taux de douane, taux de change, coefficients, prix public fixé à la main, ordre |

Les schémas exacts sont dans `shared/schema.ts` (Zod) et font foi.

### Nomenclature et mesures

Une ligne de nomenclature peut attendre sa matière : elle garde alors la famille attendue (« tissu à choisir »). Supprimer une matière supprime les lignes qui l'utilisent ; supprimer un fournisseur laisse ses matières en place.

Un point de mesure stocke sa valeur à la taille de base et, pour chaque autre taille, l'écart par rapport à cette valeur. Changer la valeur de base décale donc toutes les tailles. Une taille sans écart est « non gradée ». Les calculs sont dans `src/core/grading.ts`.

### Fiche technique

La fiche n'est pas stockée : le serveur l'assemble à la demande à partir des données du modèle (`server/techpack.ts`) et la rend en PDF. `GET /api/techpack/<modèle>/preview` renvoie la fiche telle qu'elle est maintenant ; `POST /api/techpack/<modèle>` émet une version, c'est-à-dire un PDF numéroté enregistré dans `data/files/` et un enregistrement `techpackVersion` (numéro, langue, note, fichier). Les modifications ultérieures du modèle ne changent pas les versions émises.

Le contrôle de complétude (`src/core/techpack.ts`) est le même dans l'interface et sur le serveur, qui refuse d'émettre une version tant qu'il reste un point bloquant.

### Patrons

Le patron n'est pas stocké : `POST /api/pattern/<modèle>` le trace à la demande (`server/patterns.ts`) à partir d'un jeu de mensurations enregistré, d'une valeur de couture et d'options d'aisance, et renvoie un SVG à l'échelle réelle (1 unité = 1 mm). Chaque paquet de vêtement correspond à un modèle FreeSewing : t-shirt → Teagan, sweat à capuche → Hugo, chemisier → Simon, pantalon → Charlie, jogging → Paco, jupe → Penelope, veste → Jaeger, manteau → Carlita. La robe n'en a pas.

Les mensurations sont des mesures du corps, distinctes des points de mesure du vêtement fini.

### Coûts

Un scénario ne stocke que des hypothèses. Le coût de revient, le coût rendu, les prix et les marges sont recalculés à chaque affichage par `computeCost` (`src/core/costing.ts`) à partir de la nomenclature et des prix de la bibliothèque : changer le prix d'un tissu met à jour tous les scénarios qui l'utilisent. Les lignes de nomenclature sans matière ne sont pas comptées, et l'écran le signale.

### Croquis

`doc` est le document éditable (JSON de Paper.js, trois calques : dessin technique, esquisse, annotations) et la source de vérité. `svg` et `zones` en sont dérivés à chaque enregistrement, pour afficher le croquis hors de l'éditeur (coloris, fiche technique). Un croquis jamais modifié a un `doc` vide et porte le gabarit du paquet dans `svg`.

Une zone de couleur est une forme fermée dont l'identifiant commence par `zone-`. Le même identifiant sur la face et sur le dos désigne la même pièce du vêtement : `zone-sleeve-right` est la manche droite de la personne qui porte le vêtement, donc à gauche sur la vue de face et à droite sur la vue de dos.

### Pièces interchangeables

Dans un gabarit, les éléments qu'une pièce peut remplacer portent un identifiant : `zone-…` pour une zone de couleur, `part-…` pour un détail (surpiqûre d'ourlet de manche). Une pièce (`components/<id>.json`) liste les noms qu'elle retire et les éléments qu'elle ajoute. Toutes les pièces d'une même catégorie doivent retirer tout ce que l'une d'elles ajoute, pour pouvoir se remplacer dans les deux sens ; un test le vérifie.

### Coloris

Un coloris ne stocke que des références : l'identifiant de la couleur de la bibliothèque pour chaque zone. Le rendu est calculé par `applyColorway` (`src/core/colorway.ts`) à partir du `svg` du croquis. Une couleur supprimée de la bibliothèque laisse la zone sans couleur.

Un placement (imprimé, broderie) porte sa position et sa taille sur le croquis en fractions de la planche, et ses dimensions réelles en dixièmes de millimètre.

## Modifier un enregistrement

L'interface modifie un champ avec `patchRecord(collection, id, changement)` (`src/core/data`), jamais en renvoyant l'enregistrement tel qu'il a été chargé. Le changement s'applique à la version la plus récente de l'enregistrement, après les modifications encore en cours d'enregistrement, et s'affiche tout de suite. Deux modifications rapprochées (cocher une case puis taper un commentaire) ne s'écrasent donc pas.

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
  components/      pièces interchangeables, une par fichier JSON : catégorie, libellés, noms des éléments
                   qu'elle remplace, éléments SVG à ajouter par vue
  pom.json         points de mesure types : code, libellés, méthode, valeur de base, tolérance,
                   écart par taille (valeurs indicatives)
  bom.json         nomenclature type : emplacements, familles de matière attendues,
                   consommations indicatives
  operations.json  (à venir) opérations de confection types, pour estimer la façon
```

À la création d'un modèle, le paquet préremplit croquis, points de mesure et nomenclature ; tout reste modifiable ensuite.
