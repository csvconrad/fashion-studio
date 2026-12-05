import type { Locale } from '../../../shared/schema.ts';

type Entry = Record<Locale, { term: string; definition: string }>;

// Mirrors docs/GLOSSAIRE.md.
export const glossary = {
  ease: {
    fr: { term: 'Aisance', definition: 'Écart entre la mesure du corps et celle du vêtement, qui donne le confort et l’allure.' },
    en: { term: 'Ease', definition: 'The difference between the body measurement and the garment measurement, which gives comfort and shape.' },
  },
  woven: {
    fr: { term: 'Chaîne et trame', definition: 'Tissu tissé, peu extensible (popeline, denim, toile).' },
    en: { term: 'Woven', definition: 'Fabric made on a loom, with little stretch (poplin, denim, canvas).' },
  },
  multiplier: {
    fr: { term: 'Coefficient', definition: 'Nombre par lequel on multiplie un coût pour obtenir un prix.' },
    en: { term: 'Multiplier', definition: 'The number a cost is multiplied by to get a price.' },
  },
  colorway: {
    fr: { term: 'Coloris', definition: 'Une déclinaison de couleurs d’un même modèle.' },
    en: { term: 'Colorway', definition: 'One colour version of a style.' },
  },
  fiberContent: {
    fr: { term: 'Composition', definition: 'Fibres d’un tissu et leurs proportions (95 % coton, 5 % élasthanne).' },
    en: { term: 'Fiber content', definition: 'The fibres in a fabric and their proportions (95% cotton, 5% elastane).' },
  },
  consumption: {
    fr: { term: 'Consommation', definition: 'Quantité de matière nécessaire pour une pièce.' },
    en: { term: 'Consumption', definition: 'The amount of material needed for one garment.' },
  },
  costOfGoods: {
    fr: { term: 'Coût de revient', definition: 'Ce que coûte la fabrication d’une pièce : matières, façon, développement.' },
    en: { term: 'Cost of goods', definition: 'What one garment costs to make: materials, labour, development.' },
  },
  landedCost: {
    fr: { term: 'Coût rendu', definition: 'Coût de revient plus transport, douane et frais jusqu’à la livraison.' },
    en: { term: 'Landed cost', definition: 'Cost of goods plus freight, duties and fees until delivery.' },
  },
  flatSketch: {
    fr: { term: 'Croquis technique', definition: 'Dessin à plat du vêtement, au trait, face et dos, sans corps.' },
    en: { term: 'Flat sketch', definition: 'A line drawing of the garment laid flat, front and back, without a body.' },
  },
  leadTime: {
    fr: { term: 'Délai', definition: 'Temps entre la commande et la livraison.' },
    en: { term: 'Lead time', definition: 'The time between placing an order and receiving it.' },
  },
  cmt: {
    fr: { term: 'Façon', definition: 'Prix de la confection facturé par l’atelier, hors matières.' },
    en: { term: 'CMT (cut, make, trim)', definition: 'The price the factory charges for making the garment, excluding materials.' },
  },
  techPack: {
    fr: { term: 'Fiche technique', definition: 'Dossier complet envoyé à l’atelier pour fabriquer le modèle.' },
    en: { term: 'Tech pack', definition: 'The complete file sent to the factory to make the style.' },
  },
  trims: {
    fr: { term: 'Fournitures', definition: 'Tout ce qui n’est pas le tissu : fil, boutons, fermetures, élastiques.' },
    en: { term: 'Trims', definition: 'Everything that is not fabric: thread, buttons, zippers, elastics.' },
  },
  grading: {
    fr: { term: 'Gradation', definition: 'Déclinaison des mesures de la taille de base vers les autres tailles.' },
    en: { term: 'Grading', definition: 'Scaling the measurements of the base size to the other sizes.' },
  },
  fabricWeight: {
    fr: { term: 'Grammage', definition: 'Poids du tissu en grammes par mètre carré.' },
    en: { term: 'Fabric weight (GSM)', definition: 'The weight of the fabric in grams per square metre.' },
  },
  fabricWidth: {
    fr: { term: 'Laize', definition: 'Largeur utile du tissu sur le rouleau.' },
    en: { term: 'Fabric width', definition: 'The usable width of the fabric on the roll.' },
  },
  knit: {
    fr: { term: 'Maille', definition: 'Tissu tricoté, extensible (jersey, molleton, bord-côte).' },
    en: { term: 'Knit', definition: 'Knitted, stretchy fabric (jersey, fleece, rib).' },
  },
  markup: {
    fr: { term: 'Majoration', definition: 'Écart entre prix et coût, rapporté au coût.' },
    en: { term: 'Markup', definition: 'The gap between price and cost, as a share of the cost.' },
  },
  margin: {
    fr: { term: 'Marge', definition: 'Écart entre prix et coût, rapporté au prix.' },
    en: { term: 'Margin', definition: 'The gap between price and cost, as a share of the price.' },
  },
  moq: {
    fr: { term: 'Minimum de commande', definition: 'Plus petite quantité qu’un fournisseur ou un atelier accepte.' },
    en: { term: 'MOQ (minimum order quantity)', definition: 'The smallest quantity a supplier or factory accepts.' },
  },
  style: {
    fr: { term: 'Modèle', definition: 'Un vêtement de la collection, avec son code.' },
    en: { term: 'Style', definition: 'One garment of the collection, with its code.' },
  },
  bom: {
    fr: { term: 'Nomenclature', definition: 'Liste de toutes les matières et fournitures d’un modèle, avec quantités.' },
    en: { term: 'BOM (bill of materials)', definition: 'The list of every material and trim in a style, with quantities.' },
  },
  pattern: {
    fr: { term: 'Patron', definition: 'Tracé à plat des pièces à couper dans le tissu.' },
    en: { term: 'Pattern', definition: 'The flat outlines of the pieces to cut from the fabric.' },
  },
  pom: {
    fr: { term: 'Point de mesure', definition: 'Endroit précis où l’on mesure le vêtement fini (largeur de poitrine, longueur de manche).' },
    en: { term: 'POM (point of measure)', definition: 'A precise place where the finished garment is measured (chest width, sleeve length).' },
  },
  wholesalePrice: {
    fr: { term: 'Prix de gros', definition: 'Prix de vente aux boutiques.' },
    en: { term: 'Wholesale price', definition: 'The price charged to shops.' },
  },
  retailPrice: {
    fr: { term: 'Prix public', definition: 'Prix payé par la cliente, avant taxes.' },
    en: { term: 'Retail price', definition: 'The price paid by the customer, before tax.' },
  },
  protoSample: {
    fr: { term: 'Prototype', definition: 'Premier échantillon cousu pour valider la forme.' },
    en: { term: 'Proto sample', definition: 'The first sewn sample, made to check the shape.' },
  },
  baseSize: {
    fr: { term: 'Taille de base', definition: 'Taille sur laquelle le modèle est mis au point.' },
    en: { term: 'Base size', definition: 'The size in which the style is developed.' },
  },
  wastage: {
    fr: { term: 'Taux de perte', definition: 'Part de matière perdue à la coupe.' },
    en: { term: 'Wastage', definition: 'The share of material lost when cutting.' },
  },
  render: {
    fr: { term: 'Rendu', definition: 'Image réaliste d’un vêtement produite à partir du croquis, pour se projeter avant le prototype.' },
    en: { term: 'Render', definition: 'A realistic picture of a garment made from the sketch, to see the result before the prototype.' },
  },
  tolerance: {
    fr: { term: 'Tolérance', definition: 'Écart accepté entre la mesure demandée et la mesure obtenue.' },
    en: { term: 'Tolerance', definition: 'The accepted gap between the requested and the actual measurement.' },
  },
  seamAllowance: {
    fr: { term: 'Valeur de couture', definition: 'Largeur de tissu entre la couture et le bord de la pièce.' },
    en: { term: 'Seam allowance', definition: 'The width of fabric between the seam and the edge of the piece.' },
  },
} satisfies Record<string, Entry>;

export type GlossaryId = keyof typeof glossary;

export function glossaryEntries(locale: Locale) {
  const collator = new Intl.Collator(locale);
  return (Object.keys(glossary) as GlossaryId[])
    .map((id) => ({ id, ...glossary[id][locale], other: glossary[id][locale === 'fr' ? 'en' : 'fr'].term }))
    .sort((a, b) => collator.compare(a.term, b.term));
}
