import * as models from '@freesewing/models';
console.log('models exports:', Object.keys(models).slice(0, 12));
const designs = { teagan: 'Teagan', hugo: 'Hugo', simon: 'Simon', charlie: 'Charlie', penelope: 'Penelope', carlton: 'Carlton', paco: 'Paco', jaeger: 'Jaeger', sandy: 'Sandy' };
for (const [pkg, name] of Object.entries(designs)) {
  try {
    const mod = await import(`@freesewing/${pkg}`);
    const Design = mod[name];
    const config = Design.patternConfig ?? new Design().getConfig?.();
    const needed = config?.measurements ?? [];
    const set = models.cisFemaleAdult?.['38'] ?? models.womenswear38 ?? Object.values(models).find((v) => v && typeof v === 'object' && v.chest);
    const pattern = new Design({ measurements: set, sa: 10 });
    pattern.draft();
    const logs = pattern.getLogs();
    const errors = [...(logs.pattern?.error ?? []), ...(logs.sets ?? []).flatMap((s) => s.error ?? [])];
    const svg = pattern.render();
    const size = /width="([\d.]+)mm"[^>]*height="([\d.]+)mm"/.exec(svg);
    const options = Object.entries(config?.options ?? {}).filter(([, o]) => o && typeof o === 'object' && o.menu && 'pct' in o);
    console.log(pkg.padEnd(9), 'needs', needed.length, 'measurements;', 'errors', errors.length, errors[0] ? String(errors[0]).slice(0, 80) : '', '| sheet', size?.[1], 'x', size?.[2], '| pct options', options.length, '| i18n', Object.keys(mod.i18n ?? {}).join(','));
  } catch (error) {
    console.log(pkg.padEnd(9), 'FAILED', String(error).slice(0, 160));
  }
}
