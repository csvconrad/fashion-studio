# Coûts et prix

Formules utilisées par le module Coûts. Elles sont implantées dans `src/core/costing` ; les exemples de ce document sont repris dans les tests.

## Chaîne de calcul

```
Matières ─┐
Fournitures ─┤
Façon ─┼─► Coût de revient ─► Coût rendu ─► Prix de gros ─► Prix public ─► Prix taxes incluses
Étiquetage, emballage ─┤        (+ transport, douane)   (× coefficient)  (× coefficient)   (+ taxes de vente)
Développement amorti ─┘
```

## 1. Coût d'une ligne de nomenclature

```
coût ligne = consommation × (1 + taux de perte) × prix unitaire × taux de change
```

- La consommation est exprimée dans l'unité d'achat de la matière (mètre, pièce…).
- Le taux de perte couvre les chutes de coupe ; 5 à 10 % est courant pour un tissu.
- Le taux de change convertit la devise du fournisseur vers la devise de la marque.

## 2. Coût de revient (par pièce)

```
coût de revient = Σ lignes de nomenclature
                + façon
                + frais de développement ÷ quantité
```

- **Façon** : prix de confection facturé par l'atelier pour une pièce. Faire préciser par l'atelier ce qu'elle inclut (coupe, fil, repassage).
- **Frais de développement** : patron, gradation, échantillons. Ils sont payés une fois et répartis sur la quantité commandée.
- L'étiquetage et l'emballage sont des lignes de nomenclature.

## 3. Coût rendu (par pièce)

```
droits de douane = (coût de revient − développement amorti) × taux de douane
coût rendu = coût de revient + transport par pièce + droits de douane + autres frais par pièce
```

Pour une fabrication locale, transport et douane valent zéro et le coût rendu égale le coût de revient.

Le calcul des droits est une approximation : la valeur en douane réelle et le taux dépendent du produit, du pays d'origine et des accords commerciaux. À faire confirmer par un courtier en douane.

## 4. Prix

```
prix de gros = coût rendu × coefficient de gros
prix public = prix de gros × coefficient de détail
prix taxes incluses = prix public × (1 + taux de taxes)
```

- Coefficients usuels : 2 à 2,5 chacun. Un coefficient de 2 correspond à une marge de 50 %.
- Vente directe uniquement : le prix public peut se calculer directement depuis le coût rendu.
- Québec : TPS 5 % + TVQ 9,975 % = 14,975 %.

```
marge = (prix − coût) ÷ prix
majoration = (prix − coût) ÷ coût
coefficient pour une marge visée = 1 ÷ (1 − marge)
```

## 5. Arrondis

Les calculs intermédiaires se font sans arrondi. Seuls les montants affichés sont arrondis au centième. Un prix public peut être ajusté à la main (par exemple 99 $) ; la marge réelle est alors recalculée.

## Exemple 1 : t-shirt fabriqué localement, 100 pièces

| Poste | Calcul | Montant |
|---|---|---|
| Jersey | 1,2 m × 1,05 × 9,00 $ | 11,34 $ |
| Fil, étiquettes, sac | | 2,70 $ |
| Façon | | 8,00 $ |
| Développement | 300 $ ÷ 100 | 3,00 $ |
| **Coût de revient** | | **25,04 $** |
| **Coût rendu** | local | **25,04 $** |
| Prix de gros | × 2 | 50,08 $ |
| Prix public | × 2 | 100,16 $ |
| Prix taxes incluses | × 1,14975 | 115,16 $ |

Marge de gros : (50,08 − 25,04) ÷ 50,08 = 50 %.

## Exemple 2 : même t-shirt, 500 pièces à l'étranger

Tissu à 4,00 USD le mètre, change 1 USD = 1,40 CAD, façon 3,50 $, transport 1,20 $ par pièce, douane 18 %.

| Poste | Calcul | Montant |
|---|---|---|
| Jersey | 1,2 m × 1,05 × 4,00 × 1,40 | 7,056 $ |
| Fil, étiquettes, sac | | 2,70 $ |
| Façon | | 3,50 $ |
| Développement | 300 $ ÷ 500 | 0,60 $ |
| **Coût de revient** | | **13,856 $** |
| Droits de douane | (13,856 − 0,60) × 18 % | 2,386 $ |
| Transport | | 1,20 $ |
| **Coût rendu** | | **17,44 $** |
| Prix de gros | × 2 | 34,88 $ |
| Prix public | × 2 | 69,77 $ |

## Scénarios

Un scénario fixe : quantité, façon, frais de développement, transport, douane, taux de change, coefficients. Le module compare plusieurs scénarios pour un même modèle ; la nomenclature est commune.
