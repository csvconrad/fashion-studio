// Spike: one tech pack page with a vector sketch and a table, in French and in English.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const pdfmake = createRequire(import.meta.url)('pdfmake');

const fontDir = fileURLToPath(new URL('../node_modules/pdfmake/fonts/Roboto/', import.meta.url));
pdfmake.setFonts({
  Roboto: {
    normal: fontDir + 'Roboto-Regular.ttf',
    bold: fontDir + 'Roboto-Medium.ttf',
    italics: fontDir + 'Roboto-Italic.ttf',
    bolditalics: fontDir + 'Roboto-MediumItalic.ttf',
  },
});

const sketch = readFileSync(new URL('./tshirt.svg', import.meta.url), 'utf8');

const text = {
  fr: {
    title: 'Fiche technique', style: 'Modèle', season: 'Automne-hiver 2027', version: 'Version 1', sketch: 'Croquis technique — face',
    bom: 'Nomenclature', cols: ['Emplacement', 'Matière', 'Composition', 'Grammage', 'Consommation'],
    rows: [
      ['Corps et manches', 'Jersey simple', '100 % coton biologique', '180 g/m²', '1,20 m'],
      ['Encolure', 'Bord-côte 1×1', '95 % coton, 5 % élasthanne', '220 g/m²', '0,10 m'],
      ['Étiquette', 'Étiquette tissée', 'Polyester', '—', '1 pièce'],
    ],
    page: 'Page',
  },
  en: {
    title: 'Tech pack', style: 'Style', season: 'Fall-winter 2027', version: 'Version 1', sketch: 'Flat sketch — front',
    bom: 'Bill of materials', cols: ['Placement', 'Material', 'Fiber content', 'Weight', 'Consumption'],
    rows: [
      ['Body and sleeves', 'Single jersey', '100% organic cotton', '180 gsm', '1.20 m'],
      ['Neckline', '1×1 rib', '95% cotton, 5% elastane', '220 gsm', '0.10 m'],
      ['Label', 'Woven label', 'Polyester', '—', '1 piece'],
    ],
    page: 'Page',
  },
};

for (const locale of ['fr', 'en']) {
  const t = text[locale];
  const doc = {
    pageSize: 'LETTER',
    pageMargins: [40, 70, 40, 50],
    info: { title: `${t.title} FW27-001` },
    header: {
      margin: [40, 24, 40, 0],
      columns: [
        { text: 'MAISON AURORE', bold: true, fontSize: 9, characterSpacing: 1.5 },
        { text: `${t.style} FW27-001 · T-shirt Aurore · ${t.season} · ${t.version}`, alignment: 'right', fontSize: 9 },
      ],
    },
    footer: (page, pages) => ({ text: `${t.page} ${page} / ${pages}`, alignment: 'center', fontSize: 8, color: '#78716c' }),
    content: [
      { text: t.title, fontSize: 22, margin: [0, 0, 0, 14] },
      { text: t.sketch, bold: true, margin: [0, 0, 0, 6] },
      { svg: sketch, width: 260, alignment: 'center', margin: [0, 0, 0, 18] },
      { text: t.bom, bold: true, margin: [0, 0, 0, 6] },
      {
        table: {
          headerRows: 1,
          widths: ['auto', 'auto', '*', 'auto', 'auto'],
          body: [t.cols.map((c) => ({ text: c, bold: true, fillColor: '#f5f5f4' })), ...t.rows],
        },
        layout: 'lightHorizontalLines',
        fontSize: 9,
      },
    ],
  };
  const out = fileURLToPath(new URL(`../out/techpack-${locale}.pdf`, import.meta.url));
  await pdfmake.createPdf(doc).write(out);
  console.log('wrote', out);
}
