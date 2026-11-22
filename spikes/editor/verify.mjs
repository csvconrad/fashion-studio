// Drives the editor spike in Chrome and checks each success criterion.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const file = join(root, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(3918);

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // Failed requests are reported with their URL; the browser's own favicon probe is not part of the spike.
  page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && errors.push(`${r.status()} ${r.url()}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
  await page.goto('http://localhost:3918/editor/index.html');
  await page.waitForFunction(() => window.spike?.ready);
  const box = await page.locator('canvas').boundingBox();
  const at = (x, y) => [box.x + x, box.y + y];
  const tool = (name) => page.locator(`[data-tool=${name}]`).click();

  // 1. Template zones survive the import with their names.
  const zoneNames = await page.evaluate(() => spike.zones().map((z) => z.name).sort());
  assert.deepEqual(zoneNames, ['zone-body', 'zone-neckband', 'zone-sleeve-left', 'zone-sleeve-right']);
  console.log('  ✓ template imported with 4 named zones');

  // 2. Pen: corner, smooth point (click-drag), corner, Enter.
  await tool('pen');
  await page.mouse.click(...at(600, 150));
  await page.mouse.move(...at(700, 200));
  await page.mouse.down();
  await page.mouse.move(...at(740, 230), { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(...at(700, 350));
  await page.keyboard.press('Enter');
  const drawn = await page.evaluate(() => {
    const path = spike.paper.project.getItem({ name: 'drawn' });
    return { segments: path.segments.length, curved: path.segments[1].handleOut.length > 10, closed: path.closed };
  });
  assert.deepEqual(drawn, { segments: 3, curved: true, closed: false });
  console.log('  ✓ pen draws corners and a smooth Bézier point');

  // 3. Node editing: drag the last anchor by (30, 20).
  await tool('edit');
  const before = await page.evaluate(() => { const p = spike.paper.project.getItem({ name: 'drawn' }).lastSegment.point; return [p.x, p.y]; });
  await page.mouse.click(...at(700, 350));
  await page.mouse.move(...at(700, 350));
  await page.mouse.down();
  await page.mouse.move(...at(730, 370), { steps: 5 });
  await page.mouse.up();
  const after = await page.evaluate(() => { const p = spike.paper.project.getItem({ name: 'drawn' }).lastSegment.point; return [p.x, p.y]; });
  assert.deepEqual([Math.round(after[0] - before[0]), Math.round(after[1] - before[1])], [30, 20]);
  console.log('  ✓ node editing moves an anchor');

  // 4. Symmetry: mirror the selected half and close it.
  await page.locator('#mirror').click();
  const mirrored = await page.evaluate(() => {
    const path = spike.paper.project.getItem({ name: 'drawn' });
    return { closed: path.closed, segments: path.segments.length, axisOffset: Math.abs(path.bounds.right - 730) };
  });
  assert.equal(mirrored.closed, true);
  assert.equal(mirrored.segments, 5);
  console.log('  ✓ symmetry mirrors a half shape into a closed path');

  // 5. Fill a zone, then undo.
  const bodyPoint = await page.evaluate(() => { const c = spike.paper.project.getItem({ name: 'zone-body' }).bounds.center; return [c.x, c.y]; });
  await tool('fill');
  await page.mouse.click(...at(...bodyPoint));
  const fillOf = () => page.evaluate(() => spike.paper.project.getItem({ name: 'zone-body' }).fillColor.toCSS(true));
  assert.equal(await fillOf(), '#e11d48');
  await page.locator('#undo').click();
  assert.equal(await fillOf(), '#f5f5f4');
  await tool('fill');
  await page.mouse.click(...at(...bodyPoint));
  console.log('  ✓ zone colouring and undo');

  // 6. Pressure: the same stroke is thicker with more pressure.
  await tool('freehand');
  const strokeHeight = (y, pressure) => page.evaluate(([y, pressure, left, top]) => {
    const canvas = document.querySelector('canvas');
    const fire = (type, x) => canvas.dispatchEvent(new PointerEvent(type, { clientX: left + x, clientY: top + y, pressure, pointerType: 'pen', bubbles: true }));
    fire('pointerdown', 600);
    for (let x = 610; x <= 800; x += 10) fire('pointermove', x);
    fire('pointerup', 800);
    const strokes = spike.paper.project.getItems({ name: 'freehand' });
    return strokes[strokes.length - 1].bounds.height;
  }, [y, pressure, box.x, box.y]);
  const light = await strokeHeight(450, 0.15);
  const heavy = await strokeHeight(520, 0.9);
  assert.ok(heavy > light * 1.5, `pressure has no effect: ${light} vs ${heavy}`);
  console.log(`  ✓ pen pressure changes stroke width (${light.toFixed(1)} → ${heavy.toFixed(1)} px)`);

  // 7. Boolean operations.
  const united = await page.evaluate(() => {
    const { Path } = spike.paper;
    const a = new Path.Rectangle({ point: [0, 0], size: [100, 100], insert: false });
    const b = new Path.Rectangle({ point: [50, 0], size: [100, 100], insert: false });
    return [Math.round(a.unite(b, { insert: false }).area), Math.round(a.subtract(b, { insert: false }).area)];
  });
  assert.deepEqual(united, [15000, 5000]);
  console.log('  ✓ boolean union and subtraction');

  // 8. Export: clean vector SVG that keeps zone ids and colours, and re-imports.
  const svg = await page.evaluate(() => spike.exportSVG());
  writeFileSync(new URL('../out/croquis.svg', import.meta.url), svg);
  assert.ok(!/<image/.test(svg), 'export contains raster images');
  for (const id of zoneNames) assert.ok(svg.includes(`id="${id}"`), `export lost ${id}`);
  assert.match(svg, /id="zone-body"[^>]*fill="#e11d48"/);
  const reimported = await page.evaluate((svg) => {
    const scratch = new spike.paper.Project(document.createElement('canvas'));
    scratch.importSVG(svg);
    return scratch.getItems({ class: spike.paper.Path, name: /^zone-/ }).length;
  }, svg);
  assert.equal(reimported, 4);
  console.log(`  ✓ exports ${svg.length} bytes of vector SVG with zone ids; re-import finds the zones`);
  console.log('    data-zone attributes kept by Paper.js:', /data-zone=/.test(svg));

  await page.screenshot({ path: fileURLToPath(new URL('../out/editor.png', import.meta.url)) });
  assert.deepEqual(errors, []);
  console.log('editor spike: all criteria met');
} finally {
  await browser.close();
  server.close();
}
