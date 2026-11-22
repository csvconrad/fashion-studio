# Vision

## L'utilisatrice

Une créatrice débutante et motivée qui lance sa marque de vêtements. Elle a des idées et le goût du dessin, pas de formation en mode. Elle fera fabriquer par des ateliers, au Québec ou à l'étranger.

Elle travaille sur un ordinateur portable avec une tablette graphique pour dessiner, et sur son téléphone pour capturer des idées (photos, tissus vus en magasin) et consulter ses dossiers.

L'outil est personnel : un seul compte, pas d'équipes, pas de facturation.

## Ce que l'outil doit lui permettre

1. Rassembler ses idées et en dégager une direction.
2. Dessiner des croquis techniques propres sans maîtriser Illustrator.
3. Choisir tissus et fournitures, et savoir ce qu'ils coûtent.
4. Comprendre son coût de revient et fixer un prix de vente justifié.
5. Sortir une fiche technique qu'un atelier accepte, en français ou en anglais.
6. Obtenir un patron de base pour coudre ses prototypes.
7. Apprendre le métier en l'utilisant.

## Le créneau

Étude de marché menée en novembre 2026. Aucun outil ne couvre le parcours complet pour une créatrice seule.

| Constat | Détail |
|---|---|
| Fragmentation | Le parcours demande un moodboard (Milanote), un logiciel de dessin (Illustrator), un outil de fiche technique (Techpacker), des références couleur (Pantone Connect) et un tableur de coûts. Les mêmes données sont ressaisies à chaque étape. |
| Les outils de fiche technique ne dessinent pas | Techpacker importe des images et les annote. Il faut déjà savoir dessiner ailleurs. |
| Les coûts sont absents ou chers | Techpacker ne propose aucun module de coûts. Delogue en propose un, à partir de 145 € par utilisateur et par mois. |
| Pensés pour des équipes | Prix par siège, frais de mise en route, fonctions de base réservées aux paliers supérieurs. |
| L'IA produit des images, pas des spécifications | Les rendus ne sont ni mesurables ni vectoriels. |
| Aucune pédagogie | Le vocabulaire (points de mesure, tolérances, façon, minimum de commande) est supposé connu. |

Prix relevés sur les sites officiels : Techpacker 35 / 95 / 125 $ par utilisateur et par mois (techpacker.com/pricing) ; Delogue 145 à 279 € par utilisateur et par mois (delogue.com/pricing) ; CLO 3D 50 $ par mois (clo3d.com/en/plans) ; Tailornova 29 / 49 / 79 $ par mois (tailornova.com/price) ; The New Black 15 à 195 $ par mois (thenewblack.ai/pricing).

## Les grands modules du marché et notre choix

| Module | Références | Dans l'outil |
|---|---|---|
| Moodboard | Milanote, Pinterest | Oui |
| Croquis techniques à plat | Illustrator, Repsketch, Tailornova | Oui, cœur de l'outil |
| Coloris et motifs | Illustrator, Pantone Connect | Oui |
| Nomenclature | Techpacker, Delogue, Backbone | Oui |
| Mesures et gradation | Techpacker, Delogue | Oui |
| Coûts et prix | Delogue, tableurs | Oui, cœur de l'outil |
| Fiche technique PDF | Techpacker, CLO-SET | Oui, cœur de l'outil |
| Bibliothèque matières et fournisseurs | Backbone, SwatchOn | Oui |
| Suivi des échantillons | Techpacker, Delogue | Oui, version légère |
| Catalogue de collection | Zedonk, Techpacker | Oui, version légère |
| IA | The New Black, Resleeve | Oui : rendus, assistante, aide aux coûts |
| Patronage | Seamly2D, Tailornova, FreeSewing | Oui, patrons de base via FreeSewing |
| 3D avec simulation de tissu | CLO, Browzwear, Style3D | Non : des années de développement, et l'atelier n'en a pas besoin |
| Gradation industrielle et placement | Gerber, Lectra, Optitex | Non : c'est le travail de l'atelier |
| Flux d'approbation, intégrations de gestion | Paliers supérieurs des outils d'entreprise | Non |

## Principes de conception

- **Guidée.** Le parcours est une suite d'étapes visibles ; l'outil indique ce qui manque avant d'exporter.
- **Une seule saisie.** Voir `docs/DONNEES.md`.
- **Expliquée.** Chaque terme technique a une infobulle et une entrée de glossaire.
- **Honnête sur les chiffres.** Les coûts estimés par l'IA sont marqués comme estimations ; les taux de douane et de taxes sont à vérifier par l'utilisatrice.
- **Extensible.** Un nouveau type de vêtement s'ajoute par un paquet de données.
