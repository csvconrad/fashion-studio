# Feuille de route

Chaque phase livre quelque chose d'utilisable. Le détail des modules est dans `docs/MODULES.md`.

| Phase | Contenu | Résultat | État |
|---|---|---|---|
| 0. Remise à zéro | Archivage de l'ancienne application, documentation, squelette, trois essais techniques | Socle et choix techniques validés | Fait |
| 1. Socle | Connexion, Marque / Collection / Modèle, navigation par étapes, données, français et anglais, devise et unités, mise en page portable et téléphone | Créer et organiser ses modèles | Fait |
| 2. Idées | Tableau d'idées, palettes, capture au téléphone | Rassembler ses inspirations | Fait |
| 3. Croquis et coloris | Éditeur vectoriel, trois premiers paquets de vêtements, zones, coloris, annotations | Premier croquis technique exportable | Fait, voir « Reste à faire » |
| 4. Matières et mesures | Bibliothèques, nomenclature, points de mesure, gradation | Nomenclature chiffrée et tableau de mesures gradé | Fait |
| 5. Coûts et prix | Moteur de calcul, scénarios | Prix de vente justifié | Fait |
| 6. Fiche technique | PDF français / anglais, versions, contrôle de complétude | Dossier envoyable à un atelier | Fait |
| 7. IA | Rendus, assistante, aide aux coûts | | À faire |
| 8. Patrons | FreeSewing, export PDF | | À faire |
| 9. Suivi | Échantillons, catalogue, paquets de vêtements restants | | À faire |

## Reste à faire sur les phases livrées

Prévu dans `docs/MODULES.md` et pas encore construit :

- **Pièces interchangeables** (cols, manches, poches, fermetures). Les gabarits se modifient au tracé, mais on ne peut pas encore échanger une pièce contre une autre.
- **Motifs personnalisés.** Trois motifs sont intégrés (rayures, pois, carreaux) ; on ne peut pas importer son propre motif en répétition.
- **Accrochage.** Le tracé s'accroche aux points existants et à la ligne centrale ; pas de grille ni de repères.
- **Rotation libre** des formes dans l'éditeur.
- **Vignettes de croquis** sur les cartes de modèles d'une collection.
- **Aperçu des liens** dans le tableau d'idées (seul le nom du site s'affiche).
- **Points de mesure repérés sur le croquis** : le tableau de mesures existe, pas encore le schéma qui situe chaque point.
- **Journal des changements entre versions** de la fiche technique : chaque version est un PDF figé, sans comparaison automatique avec la précédente.
- **Visuels WebP et GIF** des placements : le PDF n'affiche que les visuels PNG et JPEG.
- **Réordonner** les lignes de nomenclature et les points de mesure.
- **Gestion des couleurs dans la bibliothèque** : les couleurs se gèrent depuis l'étape Coloris.

## Paquets de vêtements

Avec gabarits face et dos : t-shirt, sweat à capuche, robe.
Sans gabarit pour l'instant (page blanche), prévus en phase 9 : jogging, jupe, chemisier, pantalon, veste, manteau.

## Points ouverts

- Nom définitif de l'application.
- Pression du stylet à vérifier avec la vraie tablette graphique (l'essai a simulé un stylet).
- Fournisseur de génération d'images et budget mensuel d'IA (phase 7).
- Références Pantone : la bibliothèque officielle est sous licence ; les codes sont saisis à la main.
- L'ancienne application pour enfants reste déployée depuis `master` tant que `refonte` n'y est pas fusionnée.
