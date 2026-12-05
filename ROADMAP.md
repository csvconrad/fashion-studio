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
| 7. IA | Rendus, assistante, aide aux coûts | Assistante, estimations, rendus réalistes et motifs générés | Fait, voir « Reste à faire » |
| 8. Patrons | FreeSewing, export SVG, impression grandeur nature | Patron de base à ses mesures pour les neuf types de vêtement | Fait, voir « Reste à faire » |
| 9. Suivi | Échantillons, catalogue, gabarits des six types de vêtement restants | Suivre ses prototypes et présenter sa collection | Fait |

## Reste à faire sur les phases livrées

Ce qui manque encore par rapport à `docs/MODULES.md`, ou n'a pas pu être vérifié :

- **Aperçu des liens sur un vrai site** : la récupération du titre et de l'image est testée avec des pages simulées, pas contre un site réel.
- **Boîte d'impression du navigateur** : les pages à imprimer (patron, catalogue) sont vérifiées, pas le dialogue d'impression lui-même, qu'un test ne peut pas piloter.
- **Essai de l'IA dans l'interface** : les appels à l'API OpenAI (assistante, estimations, propositions, rendus, motifs) ont été vérifiés avec le vrai service depuis le serveur, pas encore en cliquant dans l'interface en ligne.

La pression du stylet attend la tablette graphique.

## Paquets de vêtements

Les neuf types ont un gabarit face et dos, des pièces interchangeables, des points de mesure types déjà placés sur le croquis et une nomenclature type : t-shirt, sweat à capuche, jogging, robe, jupe, chemisier, pantalon, veste, manteau. Les gabarits sont des points de départ volontairement simples, à redessiner dans l'éditeur.

Pour ajouter un type : créer un dossier dans `garment-packs/` (voir `docs/DONNEES.md`).

## Points ouverts

- Nom définitif de l'application.
- Pression du stylet à vérifier avec la vraie tablette graphique (l'essai a simulé un stylet).
- Budget mensuel d'IA : plafond de dépense à fixer dans la console OpenAI.
- Références Pantone : la bibliothèque officielle est sous licence ; les codes sont saisis à la main.
- L'application est en ligne sur fashion.conradgoulet.com depuis la branche `refonte`. L'ancienne application pour enfants reste déployée par Vercel depuis `master` : à garder ou à débrancher.
