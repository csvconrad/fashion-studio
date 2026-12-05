// End-to-end journey against the built app, on a throwaway database.
// Usage: npm run build && npm run e2e   (uses the Chrome installed on this machine)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 3917;
const BASE = `http://localhost:${PORT}`;
const PASSWORD = 'e2e-password';
const shots = process.env.E2E_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const dataDir = mkdtempSync(join(tmpdir(), 'atelier-e2e-'));
const server = spawn('node', ['dist-server/index.js'], {
  // The assistant is replaced by a canned one: the journey never calls an AI service.
  env: { ...process.env, ATELIER_FAKE_AI: '1', APP_PASSWORD: PASSWORD, SESSION_SECRET: 'e2e-secret', PORT: String(PORT), DATA_DIR: dataDir },
  stdio: 'inherit',
});

async function waitForServer() {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(`${BASE}/api/session`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
}

// Intl uses non-breaking spaces; compare with ordinary ones.
const plainText = (text) => text.replace(/[\u00a0\u202f]/g, ' ').trim();

const steps = [];
const step = (name) => {
  steps.push(name);
  console.log(`  ✓ ${name}`);
};

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const problems = [];
  page.on('console', (message) => {
    // Failed requests are reported with their URL by the response handler below.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('response', (response) => response.status() >= 400 && problems.push(`${response.status()} ${response.url()}`));
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('dialog', (dialog) => dialog.accept());
  const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });

  // Login
  await page.goto(BASE);
  await page.getByLabel('Mot de passe').fill('wrong');
  await page.getByRole('button', { name: 'Entrer' }).click();
  await page.getByText('Mot de passe incorrect.').waitFor();
  await shot('01-login');
  problems.length = 0; // the 401 above is expected
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrer' }).click();
  step('login rejects a wrong password, accepts the right one');

  // Brand setup
  await page.getByRole('heading', { name: 'Bienvenue dans votre atelier' }).waitFor();
  await page.getByLabel('Nom de la marque').fill('Maison Aurore');
  await page.getByText('1 234,50 $').waitFor();
  await page.getByText('61,0 cm').waitFor();
  await shot('02-setup');
  await page.getByRole('button', { name: 'Créer ma marque' }).click();
  await page.getByRole('heading', { name: 'Aucune collection pour l’instant' }).waitFor();
  step('first run creates the brand');

  // Collection
  await page.getByRole('button', { name: 'Nouvelle collection' }).click();
  await page.getByLabel('Nom de la collection').fill('Première neige');
  await page.getByLabel('Année').fill('2027');
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await page.getByRole('heading', { name: 'Première neige' }).waitFor();
  await page.getByRole('heading', { name: 'Aucun modèle dans cette collection' }).waitFor();
  step('creates a collection');

  // Style
  await page.getByRole('button', { name: 'Nouveau modèle' }).click();
  await page.getByLabel('Nom du modèle').fill('Sweat Aurore');
  assert.equal(await page.getByLabel('Code').inputValue(), 'FW27-001');
  await page.getByLabel('Type de vêtement').selectOption('hoodie');
  await page.getByLabel('Gamme de tailles').fill('S, S');
  await page.getByText('Indiquez au moins une taille, sans doublon.').waitFor();
  await page.getByLabel('Gamme de tailles').fill('S, M, L, XL');
  await page.getByRole('button', { name: 'Définition : Taille de base' }).click();
  await page.getByRole('tooltip').getByText('Taille sur laquelle le modèle est mis au point.').waitFor();
  const tip = await page.getByRole('tooltip').boundingBox();
  const dialogBox = await page.getByRole('dialog').boundingBox();
  assert.ok(tip.x >= dialogBox.x && tip.x + tip.width <= dialogBox.x + dialogBox.width, 'tooltip is clipped by the dialog');
  await shot('03-new-style');
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await page.waitForURL(/\/styles\/[0-9a-f-]+\/overview$/);
  await page.getByRole('heading', { name: 'Sweat Aurore' }).waitFor();
  step('creates a style with a suggested code, size validation and a glossary tooltip');

  // Overview edit + steps
  await page.getByLabel('Avancement').selectOption('design');
  await page.getByLabel('Description').fill('Molleton épais, coupe ample.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('status').getByText('Enregistré').waitFor();
  await shot('04-style-overview');
  await page.getByRole('link', { name: /Coûts et prix/ }).click();
  await page.getByText('Un scénario fixe vos hypothèses').waitFor();
  await page.getByRole('link', { name: /Suivi/ }).click();
  await page.getByText('Aucun échantillon pour l’instant.').waitFor();
  await page.reload();
  await page.getByRole('link', { name: /Résumé/ }).click();
  assert.equal(await page.getByLabel('Description').inputValue(), 'Molleton épais, coupe ample.');
  assert.equal(await page.getByLabel('Avancement').inputValue(), 'design');
  assert.equal(await page.getByLabel('Taille de base', { exact: true }).inputValue(), 'M');
  step('edits the style, navigates steps, and data survives a reload');

  const cookieHeader = async () => (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const records = async (path) => (await fetch(`${BASE}/api/data/${path}`, { headers: { cookie: await cookieHeader() } })).json();
  const styleId = page.url().split('/styles/')[1].split('/')[0];

  // ── Ideas board ──
  await page.getByRole('link', { name: /Idées/ }).click();
  await page.getByText('Glissez des images ici').waitFor();
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Note', { exact: true }).fill('Molleton gratté, esprit années 90');
  // A link to a private address is added as it is: the server refuses to fetch a preview from its own network.
  await page.getByRole('button', { name: 'Lien', exact: true }).click();
  await page.getByLabel('Adresse du lien').fill(`${BASE}/styles`);
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await page.locator('[data-kind=link]').getByText('localhost').first().waitFor();
  await page.getByRole('button', { name: 'Couleur', exact: true }).click();
  await page.locator('[data-kind=color]').waitFor();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = '#dc2626';
    context.fillRect(0, 0, 96, 64);
    context.fillStyle = '#1d4ed8';
    context.fillRect(96, 0, 32, 64);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'inspiration.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const picture = page.locator('[data-kind=image]');
  await picture.waitFor();
  await page.getByRole('button', { name: 'Extraire la palette' }).click();
  // Scaling the image may add in-between shades, so only the two real colours are checked.
  await page.waitForFunction(() => document.querySelectorAll('[data-kind=color]').length >= 3);
  await page.getByRole('button', { name: 'Extraire la palette' }).and(page.locator(':enabled')).waitFor();
  const boardItems = await records(`boardItem?ownerId=${styleId}`);
  const paletteColors = boardItems.filter((i) => i.kind === 'color').map((i) => i.content);
  for (const expected of ['#c2410c', '#dc2626', '#1d4ed8']) assert.ok(paletteColors.includes(expected), `${expected} missing from ${paletteColors}`);
  step('ideas board takes a note, a colour and an image, and extracts the image palette');

  const blue = boardItems.find((i) => i.content === '#1d4ed8');
  await page.locator('[data-kind=color]').filter({ hasText: '#1d4ed8' }).click();
  await page.getByLabel('Légende').fill('Bleu roi');
  await page.getByRole('button', { name: 'Ajouter à mes couleurs' }).click();
  await page.getByRole('button', { name: 'Dans mes couleurs' }).waitFor();
  assert.equal(blue.x, (await records(`boardItem/${blue.id}`)).x);

  const note = page.locator('[data-kind=note]');
  const noteBox = await note.boundingBox();
  // A note is grabbed by its top strip: its text area keeps the pointer for typing.
  await page.mouse.move(noteBox.x + 40, noteBox.y + 8);
  await page.mouse.down();
  await page.mouse.move(noteBox.x + 340, noteBox.y + 128, { steps: 6 });
  await page.mouse.up();
  await shot('04b-ideas');
  await page.reload();
  await page.locator('[data-kind=note]').waitFor();
  const movedNote = (await records(`boardItem?ownerId=${styleId}`)).find((i) => i.kind === 'note');
  const firstNote = boardItems.find((i) => i.kind === 'note');
  assert.deepEqual([movedNote.x - firstNote.x, movedNote.y - firstNote.y, movedNote.content], [300, 120, 'Molleton gratté, esprit années 90']);
  step('board items move, keep their position after a reload, and colours go to the library');

  // ── Sketch editor ──
  await page.getByRole('link', { name: /Croquis/ }).click();
  const canvas = page.getByTestId('sketch-canvas');
  await canvas.waitFor();
  await page.getByRole('tab', { name: 'Dos' }).waitFor();
  await page.waitForTimeout(400); // template import and first fit
  const cbox = await canvas.boundingBox();
  const zoom = Math.min(cbox.width / 800, cbox.height / 900) * 0.94;
  // Artboard coordinates → screen coordinates, for the default fitted view.
  const at = (x, y) => [cbox.x + cbox.width / 2 + (x - 400) * zoom, cbox.y + cbox.height / 2 + (y - 450) * zoom];
  const dragOn = async (from, to) => {
    await page.mouse.move(...at(...from));
    await page.mouse.down();
    await page.mouse.move(...at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2), { steps: 4 });
    await page.mouse.move(...at(...to), { steps: 4 });
    await page.mouse.up();
  };
  const toolButton = (name) => page.getByRole('toolbar').getByRole('button', { name });
  const saved = () => page.getByRole('status').getByText('Enregistré', { exact: true }).waitFor();
  const frontSketch = async () => (await records(`sketch?styleId=${styleId}`)).find((s) => s.view === 'front');
  // Last shape of the technical drawing, from the stored document: its anchor points and whether it is closed.
  const lastShape = async () => {
    const [, shape] = JSON.parse((await frontSketch()).doc).garment.children.at(-1);
    const points = shape.segments.map((segment) => (Array.isArray(segment[0]) ? segment[0] : segment).map(Math.round));
    return { points, closed: Boolean(shape.closed) };
  };
  const near = (actual, expected) => actual.every((value, index) => Math.abs(value - expected[index]) <= 2);

  await page.mouse.click(...at(400, 400));
  assert.equal(await page.getByLabel('Zone de couleur').isChecked(), true, 'the hoodie body should be a colour zone');
  assert.equal(await page.getByLabel('Épaisseur du trait').inputValue(), '2');
  step('sketch opens on the garment template with its colour zones');

  // A yoke panel across the chest becomes a new zone.
  await toolButton('Rectangle').click();
  await dragOn([300, 300], [500, 360]);
  assert.equal(await toolButton('Sélection').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('Zone de couleur').isChecked(), false);
  await page.getByLabel('Zone de couleur').check();
  await page.getByLabel('Nom de la zone').fill('Empiècement');
  await page.getByLabel('Nom de la zone').press('Enter');
  await saved();
  assert.deepEqual((await frontSketch()).zones.find((z) => z.label === 'Empiècement'), { id: 'zone-nouvelle-zone', label: 'Empiècement' });
  step('a drawn shape becomes a named colour zone and is saved');

  // Pen, undo, redo.
  const pathCount = async () => ((await frontSketch()).svg.match(/<path/g) ?? []).length;
  const before = await pathCount();
  await toolButton('Plume').click();
  await page.mouse.click(...at(560, 120));
  await page.mouse.click(...at(640, 160));
  await page.mouse.click(...at(600, 220));
  await page.keyboard.press('Enter');
  await saved();
  assert.equal(await pathCount(), before + 1);
  await page.getByRole('button', { name: 'Annuler' }).click();
  await saved();
  assert.equal(await pathCount(), before);
  await page.getByRole('button', { name: 'Rétablir' }).click();
  await saved();
  assert.equal(await pathCount(), before + 1);
  step('pen draws a path; undo and redo are saved too');

  // Node editing: drag the last pen point.
  await toolButton('Points').click();
  await page.mouse.click(...at(600, 220));
  await dragOn([600, 220], [600, 280]);
  await saved();
  const edited = await lastShape();
  assert.ok(near(edited.points[2], [600, 280]) && near(edited.points[0], [560, 120]), JSON.stringify(edited));
  step('node editing moves a point');

  // Symmetry: a half shape ending on the centre line is closed into one piece.
  await toolButton('Plume').click();
  await page.mouse.click(...at(330, 700));
  await page.mouse.click(...at(330, 760));
  await page.mouse.click(...at(402, 760)); // snaps to the centre line
  await page.keyboard.press('Enter');
  await toolButton('Sélection').click();
  await page.mouse.click(...at(330, 730));
  await page.getByRole('button', { name: 'Symétrie' }).click();
  await saved();
  const mirrored = await lastShape();
  assert.equal(mirrored.closed, true);
  assert.equal(mirrored.points.length, 5);
  for (const corner of [[330, 700], [330, 760], [470, 760], [470, 700]]) {
    assert.ok(mirrored.points.some((point) => near(point, corner)), `${corner} missing from ${JSON.stringify(mirrored.points)}`);
  }
  assert.ok(mirrored.points.some((point) => point[0] === 400), 'the half shape should have snapped to the centre line');
  step('symmetry closes a half shape across the centre line');

  // Arrange, resize, layers and detail views.
  const shapeCount = async () => JSON.parse((await frontSketch()).doc).garment.children.length;
  const count = await shapeCount();
  await page.getByRole('button', { name: 'Dupliquer' }).click();
  await saved();
  assert.equal(await shapeCount(), count + 1);
  await page.getByRole('button', { name: 'Retourner' }).click();
  await page.keyboard.press('Shift+ArrowDown');
  await page.getByRole('button', { name: 'Derrière' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await saved();
  assert.equal(await shapeCount(), count);

  await page.mouse.click(...at(400, 330)); // the yoke rectangle, 300–500 × 300–360
  await dragOn([500, 360], [540, 390]);
  await saved();
  const yoke = JSON.parse((await frontSketch()).doc).garment.children.map(([, shape]) => shape).find((shape) => shape.name === 'zone-nouvelle-zone');
  const xs = yoke.segments.map((segment) => Math.round((Array.isArray(segment[0]) ? segment[0] : segment)[0]));
  const ys = yoke.segments.map((segment) => Math.round((Array.isArray(segment[0]) ? segment[0] : segment)[1]));
  assert.ok(near([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [300, 540, 300, 390]), `${xs} / ${ys}`);

  await page.getByLabel('Esquisse').uncheck();
  await saved();
  assert.match((await frontSketch()).svg, /<g\b[^>]*id="sketch"[^>]*visibility="hidden"|<g\b[^>]*visibility="hidden"[^>]*id="sketch"/);
  await page.getByLabel('Esquisse').check();
  await page.getByRole('button', { name: 'Agrandir' }).click();
  await page.getByText('71 %').waitFor();
  await page.getByRole('button', { name: 'Ajuster' }).click();
  await page.getByText('57 %').waitFor();

  await page.getByRole('button', { name: 'Ajouter une vue de détail' }).click();
  await page.getByRole('tab', { name: 'Détail 1' }).waitFor();
  await page.waitForTimeout(300);
  await toolButton('Ellipse').click();
  await dragOn([300, 300], [500, 500]);
  await saved();
  assert.equal((await records(`sketch?styleId=${styleId}`)).length, 3);
  await page.getByRole('button', { name: 'Supprimer cette vue' }).click();
  await page.getByRole('tab', { name: 'Détail 1' }).waitFor({ state: 'detached' });
  assert.equal((await records(`sketch?styleId=${styleId}`)).length, 2);
  await page.waitForTimeout(400);
  step('duplicate, flip, delete, resize, layer visibility, zoom and detail views work');

  // Rotation, grid and interchangeable pieces.
  const yokePoints = async () => {
    const shape = JSON.parse((await frontSketch()).doc).garment.children.map(([, item]) => item).find((item) => item.name === 'zone-nouvelle-zone');
    return shape.segments.map((segment) => (Array.isArray(segment[0]) ? segment[0] : segment).map(Math.round));
  };
  const straight = await yokePoints();
  await page.mouse.click(...at(420, 345));
  const [handleX, handleY] = at(420, 300);
  await page.mouse.move(handleX, handleY - 26);
  await page.mouse.down();
  await page.mouse.move(handleX + 40, handleY - 26, { steps: 5 });
  await page.mouse.move(handleX + 80, handleY, { steps: 5 });
  await page.mouse.up();
  await saved();
  const turned = await yokePoints();
  assert.ok(new Set(turned.map((point) => point[1])).size > 2, `the yoke should be tilted: ${JSON.stringify(turned)}`);
  await page.getByRole('button', { name: 'Annuler' }).click();
  await saved();
  assert.deepEqual(await yokePoints(), straight);

  await page.getByRole('button', { name: 'Grille' }).click();
  await toolButton('Rectangle').click();
  await dragOn([603, 703], [657, 748]);
  await saved();
  const snapped = await lastShape();
  assert.ok(snapped.points.every((point) => point[0] % 10 === 0 && point[1] % 10 === 0), `corners should sit on the grid: ${JSON.stringify(snapped.points)}`);
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await page.getByRole('button', { name: 'Grille' }).click();

  // Guides: add one, move it, draw against it, then drag it off the artboard.
  const guides = async () => JSON.parse((await frontSketch()).doc).guides;
  await page.getByRole('button', { name: 'Repère vertical' }).click();
  await saved();
  assert.deepEqual(await guides(), { x: [260], y: [] });
  await dragOn([260, 30], [150, 30]);
  await saved();
  assert.ok(near((await guides()).x, [150]), JSON.stringify(await guides()));
  const guideX = (await guides()).x[0];
  await toolButton('Ligne').click();
  await dragOn([guideX + 3, 20], [guideX - 4, 60]);
  await saved();
  assert.deepEqual((await lastShape()).points.map((point) => point[0]), [guideX, guideX], 'both ends of the line should sit on the guide');
  assert.ok(!(await frontSketch()).svg.includes('#f97316'), 'guides are never exported');
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await dragOn([guideX, 80], [-40, 80]);
  await saved();
  assert.deepEqual(await guides(), { x: [], y: [] });

  const zoneIds = async () => (await frontSketch()).zones.map((zone) => zone.id);
  await page.getByRole('button', { name: 'Sans poche' }).click();
  await saved();
  assert.ok(!(await zoneIds()).includes('zone-pocket'));
  assert.ok(!(await frontSketch()).svg.includes('part-pocket-stitch'));
  await page.getByRole('button', { name: 'Poche kangourou' }).click();
  await saved();
  assert.ok((await zoneIds()).includes('zone-pocket'));
  const order = JSON.parse((await frontSketch()).doc).garment.children.map(([, item]) => item.name ?? '');
  assert.ok(order.indexOf('zone-pocket') > order.indexOf('zone-body'), 'the pocket must be drawn over the body');
  await page.mouse.click(...at(20, 20));
  step('shapes rotate, the grid and guides snap new shapes, and garment pieces can be swapped');

  // Annotation and freehand.
  await toolButton('Annotation').click();
  await dragOn([400, 640], [620, 720]);
  await page.getByLabel('Texte de l’annotation').fill('Bord-côte 2×2, hauteur 5 cm');
  await page.getByLabel('Texte de l’annotation').press('Enter');
  await toolButton('Main levée').click();
  await dragOn([120, 120], [220, 200]);
  await saved();
  const front = await frontSketch();
  assert.match(front.svg, /Bord-côte 2×2, hauteur 5 cm/);
  assert.ok(front.doc.length > 100 && !/<image/.test(front.svg));
  await shot('04c-sketch');
  step('annotations and freehand strokes are part of the sketch');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'SVG' }).click()]);
  assert.equal(download.suggestedFilename(), 'FW27-001-front.svg');
  await page.reload();
  await page.getByTestId('sketch-canvas').waitFor();
  await page.waitForTimeout(600);
  await page.mouse.click(...at(400, 330));
  assert.equal(await page.getByLabel('Nom de la zone').inputValue(), 'Empiècement');
  assert.equal((await frontSketch()).doc, front.doc, 'opening a sketch must not change it');
  step('sketch exports SVG and reopens exactly as saved');

  // ── Colorways ──
  await page.getByRole('link', { name: /Coloris/ }).click();
  await page.getByRole('button', { name: 'Nouveau coloris' }).click();
  await page.getByLabel('Teinte', { exact: true }).fill('#e11d48');
  await page.getByLabel('Nom de la couleur', { exact: true }).fill('Rouge cerise');
  await page.getByLabel('Référence (code Pantone, fournisseur…)', { exact: true }).fill('18-1764 TCX');
  await page.getByRole('button', { name: 'Ajouter la couleur' }).click();
  await page.getByLabel('Référence de Rouge cerise').waitFor();
  assert.equal(await page.getByLabel('Référence de Rouge cerise').inputValue(), '18-1764 TCX');
  for (const zone of ['Corps', 'Capuche', 'Poche kangourou', 'Empiècement']) await page.getByRole('button', { name: new RegExp(`^${zone}`) }).waitFor();
  await page.getByRole('button', { name: /^Corps/ }).click();
  await page.getByRole('radiogroup', { name: 'Couleur de la zone Corps' }).getByRole('radio', { name: 'Rouge cerise' }).click();
  const previewSvg = async () => decodeURIComponent(await page.getByRole('img', { name: 'Face' }).getAttribute('src'));
  assert.match(await previewSvg(), /id="zone-body"[^>]*fill="#e11d48"/);
  assert.doesNotMatch(await previewSvg(), /Bord-côte/, 'annotations do not belong in a colorway preview');
  await page.getByLabel('Motif').selectOption('stripes');
  await page.getByRole('radiogroup', { name: 'Seconde couleur de la zone Corps' }).getByRole('radio', { name: 'Bleu roi' }).click();
  assert.match(await previewSvg(), /<pattern id="cw-zone-body"[\s\S]*#1d4ed8[\s\S]*id="zone-body"[^>]*fill="url\(#cw-zone-body\)"/);
  // An imported motif on the hood.
  await page.getByRole('button', { name: /^Capuche/ }).click();
  await page.getByRole('radiogroup', { name: 'Couleur de la zone Capuche' }).getByRole('radio', { name: 'Rouge cerise' }).click();
  await page.getByLabel('Motif').selectOption('motif');
  await page.locator('input[type=file][accept="image/png,image/jpeg,image/webp"]').first().setInputFiles({ name: 'fleurs.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.getByRole('radio', { name: 'fleurs' }).waitFor();
  await page.waitForFunction(() => decodeURIComponent(document.querySelector('img[alt=Face]').src).includes('<pattern id="cw-zone-hood"'));
  assert.match(await previewSvg(), /<pattern id="cw-zone-hood"[^>]*>.*?<image href="data:image\/png;base64,/s);
  assert.ok(await page.getByRole('img', { name: 'Face' }).evaluate((img) => img.naturalWidth > 0), 'the preview with a motif should still render');
  await page.getByRole('button', { name: /^Corps/ }).click();
  step('a colorway colours a zone, plain, with a built-in pattern or with an imported motif');

  await page.getByRole('button', { name: 'Ajouter un placement' }).click();
  await page.getByLabel('Largeur réelle').fill('25');
  await page.getByLabel('Largeur réelle').blur();
  assert.equal(await page.getByLabel('Largeur réelle').inputValue(), '25,0 cm');
  const placementBox = await page.getByTitle('Placement 1').boundingBox();
  await page.mouse.move(placementBox.x + placementBox.width / 2, placementBox.y + placementBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(placementBox.x + placementBox.width / 2, placementBox.y + placementBox.height / 2 + 60, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const [colorway] = await records(`colorway?styleId=${styleId}`);
  assert.equal(colorway.zones['zone-body'].pattern, 'stripes');
  assert.equal(colorway.placements[0].width, 2500);
  assert.ok(colorway.placements[0].y > 0.45 && colorway.placements[0].x === 0.5, JSON.stringify(colorway.placements[0]));
  await shot('04d-colorways');
  await page.getByRole('button', { name: 'Dupliquer' }).click();
  await page.getByRole('tab', { name: 'Coloris 1 (copie)' }).waitFor();
  assert.equal((await records(`colorway?styleId=${styleId}`)).length, 2);
  step('placements are positioned by dragging, sized in real units, and colorways duplicate');
  await page.getByRole('link', { name: /Résumé/ }).click();

  // ── Library ──
  await page.getByRole('link', { name: 'Bibliothèque' }).first().click();
  await page.getByRole('tab', { name: 'Fournisseurs' }).click();
  await page.getByRole('button', { name: 'Nouveau fournisseur' }).first().click();
  await page.getByLabel('Nom', { exact: true }).fill('Tissus Laurentides');
  await page.getByLabel('Pays').fill('Canada');
  await page.getByLabel('Délai (jours)', { exact: true }).fill('14');
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await page.getByText('Canada · CAD · délai 14 jours').waitFor();
  await page.getByRole('tab', { name: 'Matières' }).click();
  await page.getByRole('button', { name: 'Nouvelle matière' }).first().click();
  await page.getByLabel('Nom', { exact: true }).fill('Molleton gratté 320');
  await page.getByLabel('Composition', { exact: true }).fill('80 % coton, 20 % polyester');
  await page.getByLabel('Grammage (g/m²)', { exact: true }).fill('320');
  await page.getByLabel('Laize', { exact: true }).fill('180');
  await page.getByLabel('Prix', { exact: true }).fill('14,5');
  await page.getByLabel('Fournisseur', { exact: true }).selectOption({ label: 'Tissus Laurentides' });
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await page.getByText('80 % coton, 20 % polyester · 320 g/m² · 180,0 cm · Tissus Laurentides').waitFor();
  await page.getByText('14,50 $').waitFor();
  const [material] = await records('material');
  assert.deepEqual([material.weightGsm, material.width, material.price, material.unit], [320, 18000, { amount: 1450, currency: 'CAD' }, 'm']);
  await page.getByRole('tab', { name: 'Couleurs' }).click();
  await page.getByLabel('Référence de Bleu roi').fill('19-4150 TCX');
  await page.getByLabel('Référence de Bleu roi').blur();
  await page.getByLabel('Nom de Rouge cerise').waitFor();
  await page.waitForFunction(() => document.querySelector('[aria-label="Référence de Bleu roi"]')?.value === '19-4150 TCX');
  assert.equal((await records('color')).find((color) => color.name === 'Bleu roi').reference, '19-4150 TCX');
  await page.getByRole('tab', { name: 'Matières' }).click();
  await shot('04e-library');
  step('library records a supplier and a fabric with its price');

  // ── Bill of materials ──
  await page.goto(`${BASE}/styles/${styleId}/materials`);
  await page.getByRole('button', { name: 'Partir de la nomenclature type' }).click();
  const bomLines = page.getByTestId('bom-line');
  await page.getByText('11 lignes attendent leur matière.').waitFor();
  const firstLine = bomLines.first();
  assert.equal(await firstLine.getByLabel('Emplacement').inputValue(), 'Corps, manches et capuche');
  await firstLine.getByLabel('Matière').selectOption({ label: 'Molleton gratté 320' });
  await page.getByText('10 lignes attendent leur matière.').waitFor();
  // 2 m × 1.05 × 14.50 $ = 30.45 $
  assert.equal(plainText(await firstLine.getByTestId('line-cost').innerText()), '30,45 $');
  await firstLine.getByLabel('Consommation (m)').fill('1,8');
  await firstLine.getByLabel('Consommation (m)').blur();
  await page.waitForFunction(() => document.querySelector('[data-testid=line-cost]').textContent.includes('27,41'));
  await firstLine.getByLabel('Perte (%)').fill('8');
  await firstLine.getByLabel('Perte (%)').blur();
  // 1.8 m × 1.08 × 14.50 $ = 28.188 $
  await page.waitForFunction(() => document.querySelector('[data-testid=line-cost]').textContent.includes('28,19'));
  await page.getByRole('button', { name: 'Descendre Corps, manches et capuche' }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid=bom-line] input')?.value === 'Doublure de capuche');
  await page.getByRole('button', { name: 'Monter Corps, manches et capuche' }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid=bom-line] input')?.value === 'Corps, manches et capuche');
  await bomLines.last().getByRole('button', { name: /Supprimer la ligne/ }).click();
  await page.getByText('9 lignes attendent leur matière.').waitFor();
  await shot('04f-bom');
  await page.reload();
  await page.getByText('9 lignes attendent leur matière.').waitFor();
  const storedLine = (await records(`bomItem?styleId=${styleId}`)).find((line) => line.materialId);
  assert.deepEqual([storedLine.consumption, storedLine.waste, storedLine.kind], [1.8, 0.08, 'fabric']);
  step('bill of materials starts from the garment template and costs each line');

  // ── Measurements ──
  await page.getByRole('link', { name: /Mesures/ }).click();
  await page.getByRole('button', { name: 'Partir des mesures types' }).click();
  await page.getByTestId('pom-row').nth(6).waitFor();
  const value = (code, size) => page.getByLabel(`Point ${code}, taille ${size}`);
  // Hoodie chest: 58 cm at M, 3 cm per size, over S–XL.
  assert.deepEqual(await Promise.all(['S', 'M', 'L', 'XL'].map((size) => value('A', size).inputValue())), ['55,0 cm', '58,0 cm', '61,0 cm', '64,0 cm']);
  assert.equal(await page.getByLabel('Écart par taille du point A').inputValue(), '3,0 cm');
  await page.getByLabel('Écart par taille du point A').fill('2,5');
  await page.getByLabel('Écart par taille du point A').blur();
  await page.waitForFunction(() => document.querySelector('[aria-label="Point A, taille XL"]').value === '63,0 cm');
  await value('A', 'M').fill('60');
  await value('A', 'M').blur();
  await page.waitForFunction(() => document.querySelector('[aria-label="Point A, taille S"]').value === '57,5 cm');
  await value('A', 'XL').fill('66');
  await value('A', 'XL').blur();
  await page.waitForFunction(() => document.querySelector('[aria-label="Écart par taille du point A"]').value === '');
  await value('A', 'XL').fill('abc');
  await value('A', 'XL').blur();
  assert.equal(await value('A', 'XL').inputValue(), '66,0 cm');
  // Locate the chest measurement on the sketch.
  const diagram = page.getByTestId('pom-diagram');
  await diagram.scrollIntoViewIfNeeded();
  const dbox = await diagram.boundingBox();
  await page.mouse.move(dbox.x + dbox.width * 0.36, dbox.y + dbox.height * 0.36);
  await page.mouse.down();
  await page.mouse.move(dbox.x + dbox.width * 0.5, dbox.y + dbox.height * 0.36, { steps: 4 });
  await page.mouse.move(dbox.x + dbox.width * 0.64, dbox.y + dbox.height * 0.36, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction(() => decodeURIComponent(document.querySelector('[data-testid=pom-diagram] img').src).includes('M288 324L512 324'));
  assert.match(decodeURIComponent(await diagram.locator('img').getAttribute('src')), />A<\/text>/);
  await page.getByRole('button', { name: 'Ajouter un point de mesure' }).click();
  await page.getByText('Gradation incomplète : il manque des tailles pour H.').waitFor();
  await shot('04g-measurements');
  await page.reload();
  await page.getByTestId('pom-row').nth(7).waitFor();
  const chest = (await records(`measurement?styleId=${styleId}`)).find((point) => point.code === 'A');
  assert.deepEqual([chest.base, chest.grades, chest.tolPlus], [6000, { S: -250, L: 250, XL: 600 }, 100]);
  assert.deepEqual([chest.guide.view, Math.round(chest.guide.x1 * 100), Math.round(chest.guide.x2 * 100), Math.round(chest.guide.y1 * 100)], ['front', 36, 64, 36]);
  // The other typical points arrive already located on the template.
  const hem = (await records(`measurement?styleId=${styleId}`)).find((point) => point.code === 'B');
  assert.deepEqual(hem.guide, { view: 'front', x1: 0.3625, y1: 0.7222, x2: 0.6375, y2: 0.7222 });
  step('measurement chart grades sizes from a step, accepts manual corrections and rejects invalid input');

  // ── Costing ──
  await page.getByRole('link', { name: /Coûts et prix/ }).click();
  await page.getByText('9 lignes de nomenclature attendent leur matière et ne sont pas comptées.').waitFor();
  await page.getByRole('button', { name: '+ Nouveau scénario' }).click();
  const local = page.getByTestId('scenario').first();
  const amount = async (scenario, id) => plainText(await scenario.getByTestId(id).innerText());
  const commit = async (field, text) => {
    await field.fill(text);
    await field.blur();
  };
  // Fabric only: 1.8 m × 1.08 × 14.50 $ = 28.188 $.
  await commit(local.getByLabel('Façon (par pièce)', { exact: true }), '12');
  await commit(local.getByLabel('Développement (total)', { exact: true }), '600');
  await page.waitForFunction(() => document.querySelector('[data-testid=cost-of-goods]').textContent.includes('46,19'));
  // 28.188 + 12 + 600/100 = 46.188 → wholesale × 2 = 92.376, retail × 2 = 184.752, with 14.975 % tax = 212.4186…
  assert.deepEqual(
    await Promise.all(['cost-of-goods', 'landed-cost', 'wholesale-price', 'retail-price', 'retail-with-tax', 'order-cost'].map((id) => amount(local, id))),
    ['46,19 $', '46,19 $', '92,38 $', '184,75 $', '212,42 $', '4 618,80 $'],
  );
  await local.getByText('marge 50 %').waitFor();

  // Second scenario: 500 pieces abroad, factory paid in USD.
  await local.getByRole('button', { name: 'Dupliquer' }).click();
  const abroad = page.getByTestId('scenario').nth(1);
  await abroad.waitFor();
  await commit(abroad.getByLabel('Nom du scénario'), 'Portugal 500');
  await commit(abroad.getByLabel('Quantité commandée'), '500');
  await commit(abroad.getByLabel('Façon (par pièce)', { exact: true }), '5');
  await abroad.getByLabel('Façon (par pièce) — CAD').selectOption('USD');
  await page.getByText('Indiquez le taux de change pour : USD.').waitFor();
  await commit(abroad.getByLabel('1 USD en CAD'), '1,4');
  await commit(abroad.getByLabel('Transport (par pièce)', { exact: true }), '1,5');
  await commit(abroad.getByLabel('Douane (%)'), '18');
  await commit(abroad.getByLabel(/Prix public fixé à la main/), '149');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=retail-price]')[1].textContent.includes('149,00'));
  // Goods: 28.188 + 5 × 1.4 + 600/500 = 36.388; duty 18 % of 35.188 = 6.33384; landed 36.388 + 1.5 + 6.33384 = 44.22184.
  assert.deepEqual(
    await Promise.all(['cost-of-goods', 'landed-cost', 'wholesale-price', 'retail-price', 'order-cost'].map((id) => amount(abroad, id))),
    ['36,39 $', '44,22 $', '88,44 $', '149,00 $', '22 110,92 $'],
  );
  assert.equal(await amount(local, 'landed-cost'), '46,19 $', 'the first scenario must not change');
  await shot('04h-costing');
  await page.reload();
  await page.getByTestId('scenario').nth(1).waitFor();
  assert.equal(await amount(page.getByTestId('scenario').nth(1), 'landed-cost'), '44,22 $');
  step('costing compares a local and an imported scenario, with exchange rate, duty and a hand-set retail price');

  // ── Tech pack ──
  await page.getByRole('link', { name: /Fiche technique/ }).click();
  await page.getByText('9 ligne(s) de nomenclature sans matière.').waitFor();
  await page.getByText('Zones sans couleur dans : Coloris 1, Coloris 1 (copie).').waitFor();
  await page.getByText('Gradation incomplète pour : H.').waitFor();
  assert.equal(await page.getByText('À corriger avant d’émettre').count(), 0);
  const pdfOf = async (path) => {
    const response = await fetch(`${BASE}${path}`, { headers: { cookie: await cookieHeader() } });
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    return Buffer.from(await response.arrayBuffer());
  };
  const previewHref = await page.getByRole('link', { name: 'Aperçu PDF' }).getAttribute('href');
  const previewPdf = await pdfOf(previewHref);
  assert.equal(previewPdf.subarray(0, 5).toString(), '%PDF-');
  if (shots) writeFileSync(join(shots, 'techpack-fr.pdf'), previewPdf);
  await page.getByLabel('Note de version').fill('Premier envoi à l’atelier');
  await page.getByRole('button', { name: 'Émettre la version 1' }).click();
  await page.getByRole('link', { name: 'Version 1' }).waitFor();
  await page.getByLabel('Langue de la fiche').selectOption('en');
  await page.getByRole('button', { name: 'Émettre la version 2' }).click();
  await page.getByRole('link', { name: 'Version 2' }).waitFor();
  await page.getByText('Aucun changement depuis la version 2.').waitFor();
  // A change made after issuing shows up as pending, then in the next version's change log.
  await page.goto(`${BASE}/styles/${styleId}/overview`);
  await page.getByLabel('Exigences de qualité').fill('Lavage à 30 °C sans boulochage.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('status').getByText('Enregistré').waitFor();
  await page.goto(`${BASE}/styles/${styleId}/techpack`);
  await page.getByTestId('pending-changes').getByText('Résumé — modifié : Exigences de qualité').waitFor();
  await page.getByRole('button', { name: 'Émettre la version 3' }).click();
  await page.getByRole('link', { name: 'Version 3' }).waitFor();
  await page.getByTestId('version').first().getByText('Changements depuis la version 2 (1)').click();
  await page.getByTestId('version').first().getByText('Résumé — modifié : Exigences de qualité').waitFor();
  await page.getByRole('button', { name: 'Supprimer la version 3' }).click();
  await page.getByRole('link', { name: 'Version 3' }).waitFor({ state: 'detached' });
  const issuedVersions = await records(`techpackVersion?styleId=${styleId}`);
  assert.deepEqual(issuedVersions.map((v) => [v.number, v.locale, v.note]), [[1, 'fr', 'Premier envoi à l’atelier'], [2, 'en', '']]);
  await page.getByLabel('Langue de la fiche').selectOption('en');
  const englishPdf = await pdfOf(issuedVersions[1].fileUrl);
  if (shots) writeFileSync(join(shots, 'techpack-en.pdf'), englishPdf);
  await shot('04i-techpack');
  await page.getByRole('button', { name: 'Supprimer la version 1' }).click();
  await page.getByRole('link', { name: 'Version 1' }).waitFor({ state: 'detached' });
  assert.equal((await fetch(`${BASE}${issuedVersions[0].fileUrl}`, { headers: { cookie: await cookieHeader() } })).status, 404);
  step('tech pack lists what is missing, previews, issues numbered versions in either language and deletes them with their file');

  // ── Assistant (canned model) ──
  await page.getByRole('button', { name: 'Assistante' }).click();
  const panel = page.getByRole('complementary', { name: 'Assistante' });
  await panel.getByRole('button', { name: 'Quelle est la prochaine étape pour ce modèle ?' }).click();
  await panel.locator('[data-role=assistant]').getByText('Réponse d’essai à : Quelle est la prochaine étape pour ce modèle ?').waitFor();
  await panel.getByLabel('Votre question').fill('Et le grammage ?');
  await panel.getByLabel('Votre question').press('Enter');
  await panel.locator('[data-role=assistant]').getByText('Réponse d’essai à : Et le grammage ?').waitFor();
  assert.equal(await panel.locator('[data-role]').count(), 4);
  await panel.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('link', { name: '4 Matières' }).click();
  await page.getByRole('button', { name: 'Assistante' }).click();
  assert.equal(await panel.locator('[data-role]').count(), 4, 'the conversation should survive closing the panel and changing step');
  await panel.getByRole('button', { name: 'Fermer' }).click();

  await page.getByRole('button', { name: 'Estimer les consommations (IA)' }).click();
  const estimate = page.getByTestId('estimate');
  await estimate.getByText('Temps de confection estimé : 30 minutes par pièce.').waitFor();
  assert.equal((await records(`bomItem?styleId=${styleId}`)).find((line) => line.materialId).consumption, 1.8, 'an estimate must not change anything by itself');
  await estimate.getByRole('button', { name: 'Appliquer', exact: true }).first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid=line-cost]').textContent.includes('23,49'));
  assert.equal((await records(`bomItem?styleId=${styleId}`)).find((line) => line.materialId).consumption, 1.5);
  await estimate.getByRole('button', { name: 'Fermer' }).click();
  await estimate.waitFor({ state: 'detached' });
  // Back to the measured value, so that later steps see the same costs.
  await bomLines.first().getByLabel('Consommation (m)').fill('1,8');
  await bomLines.first().getByLabel('Consommation (m)').blur();
  await page.waitForFunction(() => document.querySelector('[data-testid=line-cost]').textContent.includes('28,19'));
  // Proposals: a line, a point of measure and quality requirements, each added only on request.
  const lineCount = (await records(`bomItem?styleId=${styleId}`)).length;
  await page.getByRole('button', { name: 'Proposer des lignes (IA)' }).click();
  await page.getByTestId('proposals').getByText('Renfort d’encolure').waitFor();
  assert.equal((await records(`bomItem?styleId=${styleId}`)).length, lineCount);
  await page.getByTestId('proposals').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByTestId('proposals').waitFor({ state: 'detached' });
  const proposed = (await records(`bomItem?styleId=${styleId}`)).find((line) => line.placement === 'Renfort d’encolure');
  assert.deepEqual([proposed.kind, proposed.consumption, proposed.materialId], ['trim', 0.4, null]);
  await page.getByRole('button', { name: 'Supprimer la ligne Renfort d’encolure' }).click();
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=bom-line]').length === n, lineCount);

  await page.getByRole('link', { name: /Mesures/ }).click();
  await page.getByRole('button', { name: 'Proposer des points (IA)' }).click();
  await page.getByTestId('proposals').getByText('26,0 cm ± 1,0 cm').waitFor();
  await page.getByTestId('proposals').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByLabel('Nom du point I').waitFor();
  const hoodWidth = (await records(`measurement?styleId=${styleId}`)).find((point) => point.label === 'Largeur de capuche');
  assert.deepEqual([hoodWidth.code, hoodWidth.base, hoodWidth.grades], ['I', 2600, { S: -50, L: 50, XL: 100 }]);
  await page.getByRole('button', { name: 'Supprimer le point I' }).click();

  await page.getByRole('link', { name: /Résumé/ }).click();
  await page.getByRole('button', { name: 'Rédiger les exigences de qualité (IA)' }).click();
  await page.getByText('Proposition de l’assistante : relisez-la, puis enregistrez.').waitFor();
  assert.equal(await page.getByLabel('Exigences de qualité').inputValue(), 'Exigences d’essai : lavage à 30 °C.');
  assert.equal((await records(`style/${styleId}`)).qualityNotes, 'Lavage à 30 °C sans boulochage.', 'a draft must not be saved by itself');
  await page.reload();
  await page.getByRole('heading', { name: 'Sweat Aurore' }).waitFor();
  step('assistant answers in a side panel and keeps the conversation; estimates and proposals change nothing until applied');

  // ── Generated images ──
  await page.getByRole('link', { name: /Coloris/ }).click();
  await page.getByRole('tab', { name: 'Coloris 1', exact: true }).click();
  const itemsBefore = (await records(`boardItem?ownerId=${styleId}`)).length;
  await page.getByLabel('Précisions (facultatif)').fill('aspect délavé');
  await page.getByLabel('Variantes').selectOption('2');
  await page.getByRole('button', { name: 'Générer le rendu' }).click();
  await page.getByRole('img', { name: 'Rendu généré 2' }).waitFor();
  assert.ok(await page.getByRole('img', { name: 'Rendu généré 1' }).evaluate((img) => img.naturalWidth > 0), 'the generated render should display');
  assert.equal((await records(`boardItem?ownerId=${styleId}`)).length, itemsBefore, 'a render must not be saved by itself');
  await page.getByRole('button', { name: 'Ajouter au tableau d’idées' }).first().click();
  await page.getByText('Ajouté au tableau d’idées').waitFor();
  const boardAfter = await records(`boardItem?ownerId=${styleId}`);
  assert.equal(boardAfter.length, itemsBefore + 1);
  const keptRender = boardAfter.find((item) => item.label === 'Rendu IA — Coloris 1');
  assert.equal(keptRender.kind, 'image');
  assert.equal((await page.request.get(`${BASE}${keptRender.content}`)).status(), 200);
  assert.ok(boardAfter.every((item) => item === keptRender || item.y + item.h <= keptRender.y), 'a kept render goes below what is on the board');
  // A generated motif joins the brand's motifs, and the zone, only when kept.
  await page.getByRole('button', { name: /^Capuche/ }).click();
  const motifsBefore = (await records('motif')).length;
  await page.getByRole('button', { name: 'Générer un motif' }).click();
  await page.getByLabel('Décrivez le motif à générer').fill('petites fleurs blanches');
  await page.getByRole('button', { name: 'Générer un motif' }).last().click();
  await page.getByRole('img', { name: 'Motif généré, répété' }).waitFor();
  assert.equal((await records('motif')).length, motifsBefore);
  await page.getByRole('button', { name: 'Garder ce motif' }).click();
  await page.getByRole('radio', { name: 'petites fleurs blanches' }).waitFor();
  assert.equal((await records('motif')).length, motifsBefore + 1);
  assert.equal(await page.getByRole('radio', { name: 'petites fleurs blanches' }).getAttribute('aria-checked'), 'true');
  // Back to the imported motif and the board as it was, so that later steps see the same style.
  await page.getByRole('button', { name: 'Supprimer le motif petites fleurs blanches' }).click();
  await page.getByRole('radio', { name: 'fleurs', exact: true }).click();
  await page.getByRole('button', { name: /^Capuche/ }).click();
  await page.waitForTimeout(600);
  await fetch(`${BASE}/api/data/boardItem/${keptRender.id}`, { method: 'DELETE', headers: { cookie: await cookieHeader() } });
  assert.equal((await page.request.get(`${BASE}${keptRender.content}`)).status(), 404, 'the file of a deleted render is removed');
  assert.deepEqual(problems, []);
  step('renders and motifs are generated on request and kept only when chosen');

  // ── Pattern ──
  await page.getByRole('link', { name: /Patron/ }).click();
  await page.getByText('Il part du modèle libre « Hugo » de FreeSewing').waitFor();
  await page.getByRole('button', { name: 'Nouvelles mensurations' }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Mannequin 38');
  await page.getByLabel('Partir d’une taille standard').selectOption('38');
  assert.equal(await page.getByLabel('Tour de poitrine', { exact: true }).inputValue(), '103,4 cm');
  assert.equal(await page.getByLabel('Pente d’épaule (degrés)').inputValue(), '13');
  await page.getByLabel('Tour de poitrine', { exact: true }).fill('');
  await page.getByLabel('Tour de poitrine', { exact: true }).blur();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: 'Générer le patron' }).click();
  await page.getByText('Il manque des mensurations nécessaires à ce patron.').waitFor();
  assert.deepEqual(problems.map((problem) => problem.slice(0, 3)), ['422']);
  problems.length = 0; // the refusal above is expected
  await page.getByRole('button', { name: 'Modifier' }).click();
  await page.getByLabel('Tour de poitrine', { exact: true }).fill('103,4');
  await page.getByLabel('Tour de poitrine', { exact: true }).blur();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: 'Générer le patron' }).click();
  const preview = page.getByRole('img', { name: 'Aperçu du patron' });
  await preview.waitFor();
  const sheetBefore = await page.getByRole('heading', { name: /^Patron : / }).innerText();
  assert.match(sheetBefore, /^Patron : \d+,\d cm × \d+,\d cm$/);
  assert.match(decodeURIComponent(await preview.getAttribute('src')), /Couper/);
  assert.ok(await preview.evaluate((img) => img.naturalWidth > 0), 'the pattern preview should render');
  await page.getByLabel(/Aisance de poitrine/).fill('20');
  await page.getByRole('button', { name: 'Générer le patron' }).click();
  await page.waitForFunction((before) => document.querySelector('h2.mr-auto')?.textContent !== before, sheetBefore);
  const [patternFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger le SVG' }).click()]);
  assert.equal(patternFile.suggestedFilename(), 'FW27-001-patron.svg');
  // The tiled print document, rendered by Chrome, has one PDF page per sheet at the paper size.
  const sheetsLabel = await page.getByLabel('Papier').locator('option:checked').innerText();
  const sheetCount = Number(/(\d+) feuilles/.exec(sheetsLabel)[1]);
  await page.getByRole('button', { name: 'Imprimer ou enregistrer en PDF' }).click();
  await page.waitForFunction(() => document.querySelector('iframe[title]')?.srcdoc.includes('<section>'));
  const printHtml = await page.locator('iframe[title]').getAttribute('srcdoc');
  const printPage = await browser.newPage();
  await printPage.setContent(printHtml);
  await printPage.locator('img').first().evaluate((img) => img.decode());
  const tiledPdf = (await printPage.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  await printPage.close();
  assert.equal((tiledPdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length, sheetCount);
  // A4 is 595 × 842 points.
  const mediaBox = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(tiledPdf);
  assert.deepEqual([Math.round(Number(mediaBox?.[1])), Math.round(Number(mediaBox?.[2]))], [595, 842]);
  await shot('04j-pattern');
  assert.equal((await records('bodyMeasurement'))[0].values.chest, 10340);
  step('pattern is drafted from saved body measurements, reports missing ones, follows the ease setting and downloads');

  // ── Tracking ──
  await page.getByRole('link', { name: /Suivi/ }).click();
  await page.getByRole('button', { name: 'Nouvel échantillon' }).click();
  const sample = page.getByTestId('sample').first();
  await sample.getByRole('heading', { name: 'Prototype' }).waitFor();
  assert.equal(await sample.getByLabel('Taille').inputValue(), 'M');
  await sample.getByLabel('État').selectOption('received');
  await sample.getByLabel('Atelier').selectOption({ label: 'Tissus Laurentides' });
  await sample.getByLabel('Reçu le').fill('2026-12-05');
  await sample.getByLabel('Commentaires d’essayage').fill('Manches trop longues, capuche parfaite.');
  await sample.getByLabel('Commentaires d’essayage').blur();
  await sample.getByLabel('Nouvelle correction').fill('Raccourcir les manches de 2 cm');
  await sample.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await sample.getByLabel('Nouvelle correction').fill('Élargir le bord-côte du bas');
  await sample.getByLabel('Nouvelle correction').press('Enter');
  await sample.getByText('2 corrections à reporter').waitFor();
  await sample.getByLabel('Raccourcir les manches de 2 cm', { exact: true }).check();
  await sample.getByText('1 correction à reporter').waitFor();
  await sample.locator('input[type=file]').setInputFiles({ name: 'proto.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await sample.locator('a img').waitFor();
  await shot('04k-tracking');
  await page.reload();
  await page.getByTestId('sample').first().locator('span', { hasText: 'Reçu, à vérifier' }).waitFor();
  const [storedSample] = await records(`sample?styleId=${styleId}`);
  assert.deepEqual(
    [storedSample.status, storedSample.receivedOn, storedSample.comments, storedSample.corrections.map((c) => [c.text, c.done]), storedSample.photos.length],
    ['received', '2026-12-05', 'Manches trop longues, capuche parfaite.', [['Raccourcir les manches de 2 cm', true], ['Élargir le bord-côte du bas', false]], 1],
  );
  step('tracking records a sample with its status, fitting comments, corrections and photos');

  // ── Line sheet ──
  await page.getByRole('link', { name: 'Première neige' }).click();
  // The style card shows the front sketch.
  assert.match(decodeURIComponent(await page.getByRole('link', { name: /Sweat Aurore/ }).locator('img').getAttribute('src')), /zone-body/);
  await page.getByRole('link', { name: 'Catalogue' }).click();
  const card = page.getByTestId('linesheet-item');
  await card.getByRole('heading', { name: 'Sweat Aurore' }).waitFor();
  await card.getByText('Coloris 1 (copie)').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid=linesheet-retail]')?.textContent.includes('184,75'));
  assert.equal(plainText(await card.getByTestId('linesheet-wholesale').innerText()), '92,38 $');
  assert.match(decodeURIComponent(await card.getByRole('img', { name: 'Sweat Aurore' }).getAttribute('src')), /url\(#cw-zone-body\)/);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.getByRole('link', { name: 'Bibliothèque' }).first().isVisible(), false, 'navigation must not be printed');
  assert.equal(await page.getByRole('button', { name: 'Imprimer ou enregistrer en PDF' }).isVisible(), false);
  assert.equal(await card.isVisible(), true);
  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('Afficher les prix de gros').uncheck();
  assert.equal(await card.getByTestId('linesheet-wholesale').count(), 0);
  await shot('04l-linesheet');
  // Choosing another reference scenario changes the catalogue price.
  await page.goto(`${BASE}/styles/${styleId}/costing`);
  await page.getByTestId('scenario').nth(1).getByLabel('Scénario de référence').check();
  await page.waitForFunction(() => document.querySelectorAll('[name=reference-scenario]')[0].checked === false);
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('[data-testid=linesheet-retail]')?.textContent.includes('149,00'));
  step('line sheet shows each style with its colorways and the prices of its reference scenario, and prints without the navigation');
  await page.goto(`${BASE}/styles/${styleId}/overview`);
  await page.getByRole('heading', { name: 'Sweat Aurore' }).waitFor();
  await page.getByRole('link', { name: /Résumé/ }).click();

  // Collection listing
  await page.getByRole('link', { name: 'Collections', exact: true }).first().click();
  await page.getByText('1 modèle', { exact: true }).waitFor();
  await shot('05-collections');
  step('collection card counts its styles');

  // Glossary
  await page.getByRole('link', { name: 'Glossaire' }).first().click();
  await page.getByLabel('Chercher un terme').fill('echantillon');
  await page.getByText('Proto sample').waitFor();
  assert.equal(await page.locator('dl > div').count(), 1);
  step('glossary search ignores accents');

  // Settings: language, currency, units
  await page.getByRole('link', { name: 'Réglages' }).first().click();
  await page.getByLabel('Langue de l’interface').selectOption('en');
  await page.getByLabel('Devise').selectOption('USD');
  await page.getByLabel('Unités de mesure').selectOption('imperial');
  await page.getByText('US$1,234.50').waitFor();
  await page.getByText('24 in').waitFor();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  await page.getByRole('link', { name: 'Glossary' }).first().waitFor();
  await shot('06-settings-en');
  await page.reload();
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  assert.equal(await page.getByLabel('Currency').inputValue(), 'USD');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  step('switches language, currency and units, and keeps them after a reload');

  // Phone layout
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
  await page.getByRole('link', { name: 'Collections', exact: true }).last().click();
  await page.getByRole('link', { name: /Première neige/ }).click();
  await page.getByRole('link', { name: /Sweat Aurore/ }).click();
  await page.getByRole('heading', { name: 'Sweat Aurore' }).waitFor();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok((await overflow()) <= 0, `page scrolls horizontally by ${await overflow()}px on a phone`);
  await page.getByRole('link', { name: /Ideas/ }).click();
  await page.getByText('Take a photo').waitFor();
  await page.locator('[data-kind=image]').waitFor();
  await page.getByRole('link', { name: /Sketch/ }).click();
  await page.getByText('Drawing is done on the computer').waitFor();
  await page.getByRole('img', { name: 'Front' }).waitFor();
  await page.getByRole('link', { name: /Colorways/ }).click();
  await page.getByRole('img', { name: 'Front' }).waitFor();
  assert.ok((await overflow()) <= 0, `colorways scroll horizontally by ${await overflow()}px on a phone`);
  await page.getByRole('link', { name: /Overview/ }).click();
  await shot('07-phone-style');
  await page.setViewportSize({ width: 1280, height: 800 });
  step('phone layout navigates without horizontal scrolling');

  // Delete a style from its page
  await page.getByRole('link', { name: 'Première neige' }).click();
  await page.getByRole('button', { name: 'New style' }).click();
  await page.getByLabel('Style name').fill('Temporary');
  assert.equal(await page.getByLabel('Code').inputValue(), 'FW27-002');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('heading', { name: 'Temporary' }).waitFor();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('heading', { name: 'Première neige' }).waitFor();
  await page.getByText('Temporary').waitFor({ state: 'detached' });
  step('deletes a style and returns to its collection');

  // Cascade delete
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('heading', { name: 'No collections yet' }).waitFor();
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const leftover = await (await fetch(`${BASE}/api/data/style`, { headers: { cookie } })).json();
  assert.deepEqual(leftover, []);
  step('deleting a collection deletes its styles');

  // Logout
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Password').waitFor();
  assert.equal((await fetch(`${BASE}/api/data/brand`)).status, 401);
  step('signs out');

  assert.deepEqual(problems, [], 'browser console errors');
  console.log(`\n${steps.length} steps passed`);
} finally {
  await browser?.close();
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
}
