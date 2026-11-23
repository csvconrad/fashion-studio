import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as models from '@freesewing/models';
import { pluginTheme } from '@freesewing/plugin-theme';
const designs = { teagan: 'Teagan', hugo: 'Hugo', simon: 'Simon', charlie: 'Charlie', penelope: 'Penelope', carlita: 'Carlita', paco: 'Paco', jaeger: 'Jaeger' };
const all = new Set(); const shared = {};
for (const [pkg, name] of Object.entries(designs)) {
  const Design = (await import(`@freesewing/${pkg}`))[name];
  const config = Design.patternConfig;
  for (const m of [...config.measurements, ...(config.optionalMeasurements ?? [])]) all.add(m);
  for (const [key, o] of Object.entries(config.options)) if (o && typeof o === 'object' && 'pct' in o && o.menu) (shared[key] ??= []).push(pkg);
  const p = new Design({ measurements: models.cisFemaleAdult38, sa: 10 }); p.draft();
  const errors = (p.getLogs().sets ?? []).flatMap((s) => s.error ?? []);
  if (pkg === 'carlita') console.log('carlita errors', errors.length);
}
console.log('measurements:', [...all].sort().join(', '));
console.log('options in 3+ designs:', Object.entries(shared).filter(([, v]) => v.length >= 3).map(([k, v]) => `${k}(${v.length})`).join(', '));
console.log('model sample:', JSON.stringify(models.cisFemaleAdult38).slice(0, 300));

const { Teagan } = await import('@freesewing/teagan');
const themed = new Teagan({ measurements: models.cisFemaleAdult38, sa: 10 }).use(pluginTheme); themed.draft();
const svg = themed.render();
writeFileSync(new URL('../out/teagan-themed.svg', import.meta.url), svg);
console.log('themed svg:', svg.length, 'bytes; <style>:', /<style/.test(svg), '; class=:', (svg.match(/class="/g) ?? []).length, '; <text>:', (svg.match(/<text/g) ?? []).length, '; <use>:', (svg.match(/<use/g) ?? []).length);
const plain = new Teagan({ measurements: models.cisFemaleAdult38, sa: 10 }); plain.draft();
const raw = plain.render();
console.log('plain svg: <style>:', /<style/.test(raw), '; stroke attrs:', (raw.match(/stroke=/g) ?? []).length, '; head:', raw.slice(0, 400).replace(/\n/g, ' '));
