// Spike: draft a FreeSewing t-shirt from body measurements (millimetres), in Node.
import { writeFileSync } from 'node:fs';
import { Teagan } from '@freesewing/teagan';
import { pluginTheme } from '@freesewing/plugin-theme';

// Roughly a women's size M.
const measurements = {
  biceps: 290, chest: 920, hpsToBust: 265, hpsToWaistBack: 400, neck: 350,
  shoulderSlope: 13, shoulderToShoulder: 390, waistToArmpit: 190, waistToHips: 125,
  shoulderToWrist: 590, wrist: 160, hips: 960, waist: 740, highBust: 860,
};

function draft(extra = {}) {
  const pattern = new Teagan({ measurements: { ...measurements, ...extra }, sa: 10, paperless: false }).use(pluginTheme);
  pattern.draft();
  const logs = pattern.getLogs?.() ?? {};
  return { pattern, svg: pattern.render(), logs };
}

const base = draft();
writeFileSync(new URL('../out/teagan.svg', import.meta.url), base.svg);
const errors = (base.logs.pattern?.error ?? []).concat(...(base.logs.sets ?? []).map((s) => s.error ?? []));
console.log('svg bytes:', base.svg.length, '| errors:', errors.length, errors.slice(0, 3));
console.log('parts:', Object.keys(base.pattern.parts?.[0] ?? {}));
const size = /<svg[^>]*width="([\d.]+)mm"[^>]*height="([\d.]+)mm"/.exec(base.svg);
console.log('sheet (mm):', size?.[1], 'x', size?.[2]);

// A larger chest must produce a wider pattern.
const larger = draft({ chest: 1040, hips: 1080, waist: 860, highBust: 980 });
const width = (svg) => Number(/width="([\d.]+)mm"/.exec(svg)?.[1]);
console.log('width M:', width(base.svg), '| width larger:', width(larger.svg));
