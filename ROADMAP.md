# Feuille de route

Chaque phase livre quelque chose d'utilisable. Le détail des modules est dans `docs/MODULES.md`.

Les neuf phases prévues sont construites. Ce qui manque encore par rapport à la spécification est listé sous « Reste à faire ».

| Phase | Contenu | Résultat | État |
|---|---|---|---|
| 0. Remise à zéro | Archivage de l'ancienne application, documentation, squelette, trois essais techniques | Socle et choix techniques validés | Fait |
| 1. Socle | Connexion, Marque / Collection / Modèle, navigation par étapes, données, français et anglais, devise et unités, mise en page portable et téléphone | Créer et organiser ses modèles | Fait |
| 2. Idées | Tableau d'idées, palettes, capture au téléphone | Rassembler ses inspirations | Fait |
| 3. Croquis et coloris | Éditeur vectoriel, trois premiers paquets de vêtements, zones, coloris, annotations | Premier croquis technique exportable | Fait, voir « Reste à faire » |
| 4. Matières et mesures | Bibliothèques, nomenclature, points de mesure, gradation | Nomenclature chiffrée et tableau de mesures gradé | Fait |
| 5. Coûts et prix | Moteur de calcul, scénarios | Prix de vente justifié | Fait |
| 6. Fiche technique | PDF français / anglais, versions, contrôle de complétude | Dossier envoyable à un atelier | Fait |
| 7. IA | Rendus, assistante, aide aux coûts | Assistante et estimations de consommation | Partiel, voir « Reste à faire » |
| 8. Patrons | FreeSewing, export SVG, impression grandeur nature | Patron de base à ses mesures pour huit types de vêtement | Fait, voir « Reste à faire » |
| 9. Suivi | Échantillons, catalogue, gabarits des six types de vêtement restants | Suivre ses prototypes et présenter sa collection | Fait |

## Reste à faire sur les phases livrées

Prévu dans `docs/MODULES.md` et pas encore construit :

- **Pièces interchangeables** (cols, manches, poches, fermetures). Les gabarits se modifient au tracé, mais on ne peut pas encore échanger une pièce contre une autre.
- **Motifs personnalisés.** Trois motifs sont intégrés (rayures, pois, carreaux) ; on ne peut pas importer son propre motif en répétition.
- **Accrochage.** Le tracé s'accroche aux points existants et à la ligne centrale ; pas de grille ni de repères.
- **Rotation libre** des formes dans l'éditeur.
- **Vignettes de croquis** sur les cartes de modèles d'une collection.
- **Aperçu des liens** dans le tableau d'idées (seul le nom du site s'affiche).
- **Points de mesure repérés sur le croquis** : le tableau de mesures existe, pas encore le schéma qui situe chaque point.
- **Patron de robe** : aucun modèle FreeSewing ne correspond ; les huit autres types ont le leur.
- **Impression du patron en pages assemblées** (A4 ou Lettre) : le patron sort sur une seule grande feuille, à enregistrer en PDF pour un imprimeur grand format.
- **Fenêtre d'impression du patron** : non vérifiée par le parcours automatisé, qui ne peut pas piloter la boîte d'impression du navigateur. Le téléchargement SVG, lui, est vérifié.
- **Libellés propres à chaque patron** (« ligne de poitrine », etc.) : les consignes de coupe courantes sont en français ; les autres repères restent en anglais.
- **Génération d'images** (croquis → rendu réaliste, variantes, motifs) : non construite. Claude ne génère pas d'images ; il faut choisir un fournisseur d'images et un budget.
- **Essai de l'assistante avec le vrai service** : le code qui appelle l'API Claude n'a été vérifié qu'à la compilation et avec un faux modèle, faute de clé d'API sur la machine de développement. À essayer dès qu'une clé est configurée.
- **Propositions structurées de l'assistante** (nomenclature, points de mesure, notes de construction à accepter d'un clic) : seule l'estimation des consommations l'est ; le reste passe par la conversation.
- **Journal des changements entre versions** de la fiche technique : chaque version est un PDF figé, sans comparaison automatique avec la précédente.
- **Visuels WebP et GIF** des placements : le PDF n'affiche que les visuels PNG et JPEG.
- **Catalogue** : les prix viennent du premier scénario de coûts de chaque modèle, sans choix du scénario ni mise en page personnalisable.
- **Réordonner** les lignes de nomenclature et les points de mesure.
- **Gestion des couleurs dans la bibliothèque** : les couleurs se gèrent depuis l'étape Coloris.

## Paquets de vêtements

Les neuf types ont un gabarit face et dos, des points de mesure types et une nomenclature type : t-shirt, sweat à capuche, jogging, robe, jupe, chemisier, pantalon, veste, manteau. Les gabarits sont des points de départ volontairement simples, à redessiner dans l'éditeur.

Pour ajouter un type : créer un dossier dans `garment-packs/` (voir `docs/DONNEES.md`).

## Points ouverts

- Nom définitif de l'application.
- Pression du stylet à vérifier avec la vraie tablette graphique (l'essai a simulé un stylet).
- Fournisseur de génération d'images et budget mensuel d'IA.
- Références Pantone : la bibliothèque officielle est sous licence ; les codes sont saisis à la main.
- L'ancienne application pour enfants reste déployée depuis `master` tant que `refonte` n'y est pas fusionnée.
