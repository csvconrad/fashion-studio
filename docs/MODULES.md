# Modules

L'application s'organise en **Marque → Collection → Modèle**. Un modèle est un vêtement (par exemple « Sweat Aurore »). Ouvrir un modèle affiche ses étapes, dans l'ordre du parcours ; chaque étape indique si elle est vide, en cours ou complète.

Les bibliothèques (couleurs, matières, fournisseurs) appartiennent à la marque et sont réutilisées par tous les modèles.

## 1. Idées

- Tableau libre par collection ou par modèle : images, notes, liens, échantillons de couleur.
- Import par glisser-déposer, collage, ou photo prise au téléphone.
- Extraction d'une palette à partir d'une image ; ajout des couleurs à la bibliothèque.

## 2. Croquis

- Point de départ : un gabarit du paquet de vêtement (face et dos), ou une page blanche.
- Pièces interchangeables : cols, manches, poches, fermetures, longueurs.
- Outils vectoriels : plume (courbes de Bézier), édition de nœuds, formes, symétrie gauche/droite, accrochage, calques, annulation.
- Tracé à main levée sensible à la pression pour l'esquisse ; calque d'esquisse séparé du trait technique.
- Vues : face, dos, détails agrandis.
- Annotations de construction : flèches et étiquettes pour les points, coutures et finitions.
- Export SVG et PNG.

## 3. Coloris et motifs

- Chaque croquis est découpé en zones nommées (corps, manches, bord-côte…).
- Un coloris attribue une couleur ou un motif à chaque zone ; plusieurs coloris par modèle.
- Couleurs issues de la bibliothèque, avec référence saisie librement (code Pantone, code fournisseur).
- Motifs en répétition, avec échelle.
- Placement d'imprimé ou de broderie : position, dimensions, technique.

## 4. Matières

- Bibliothèque de matières : tissus, fournitures, étiquettes, emballage. Champs : composition, grammage, laize, unité, prix, devise, minimum de commande, fournisseur, photo.
- Fournisseurs : pays, contact, devise, délai.
- Nomenclature du modèle : lignes matière + emplacement + consommation + taux de perte, éventuellement par coloris.
- Nomenclature type proposée par le paquet de vêtement.

## 5. Mesures

- Tableau de points de mesure : code, description, méthode, valeur à la taille de base, tolérances.
- Gamme de tailles et taille de base du modèle.
- Gradation par règles : écart par taille pour chaque point ; tableau complet calculé.
- Affichage en centimètres ou en pouces.
- Points de mesure types proposés par le paquet de vêtement, repérés sur le croquis.

## 6. Coûts et prix

- Coût de revient calculé depuis la nomenclature, plus façon, étiquetage et emballage, frais de développement amortis.
- Coût rendu : transport, douane, taux de change.
- Prix de gros et prix public par coefficient ou par marge visée ; taxes de vente affichées.
- Scénarios côte à côte : quantités, fournisseurs, marges.
- Formules détaillées dans `docs/COUTS.md`.

## 7. Fiche technique

- Document PDF vectoriel assemblé depuis les étapes précédentes ; contenu dans `docs/FICHE-TECHNIQUE.md`.
- Langue au choix à l'export : français ou anglais.
- Contrôle de complétude : liste de ce qui manque avant l'envoi.
- Versions numérotées et figées ; journal des changements entre versions.

## 8. Patrons

- Patron de base généré depuis un jeu de mesures, via la bibliothèque libre FreeSewing.
- Options du modèle (aisance, longueurs) réglables ; aperçu des pièces.
- Export PDF à imprimer.
- Le patron dérive d'une base paramétrique, pas du croquis : il sert à prototyper, l'atelier fait le patron de production.

## 9. Suivi

- Échantillons par modèle : étape (prototype, essayage, pré-production), date, photos, commentaires, corrections à reporter dans la fiche.
- Catalogue de collection : une page par modèle avec visuel, coloris, tailles, prix de gros et prix public.

## 10. IA

Transversale ; chaque résultat est une proposition à accepter ou refuser.

- **Images** : croquis → rendu réaliste ; variantes ; génération de motifs.
- **Assistante** : explique un terme, rédige les notes de construction, propose une nomenclature et des points de mesure, relit la fiche technique.
- **Coûts** : estime la consommation de tissu et le temps de confection, suggère un prix ; toujours marqué comme estimation.
