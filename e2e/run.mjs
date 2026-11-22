// End-to-end journey against the built app, on a throwaway database.
// Usage: npm run build && npm run e2e   (uses the Chrome installed on this machine)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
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
  env: { ...process.env, APP_PASSWORD: PASSWORD, SESSION_SECRET: 'e2e-secret', PORT: String(PORT), DATA_DIR: dataDir },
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
  await page.getByText('Cette étape arrive à la phase 5 de la feuille de route.').waitFor();
  await page.reload();
  await page.getByRole('link', { name: /Résumé/ }).click();
  assert.equal(await page.getByLabel('Description').inputValue(), 'Molleton épais, coupe ample.');
  assert.equal(await page.getByLabel('Avancement').inputValue(), 'design');
  assert.equal(await page.getByLabel('Taille de base', { exact: true }).inputValue(), 'M');
  step('edits the style, navigates steps, and data survives a reload');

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
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `page scrolls horizontally by ${overflow}px on a phone`);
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
