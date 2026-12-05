// FreeSewing ships plain JavaScript. Only what the pattern generator uses is declared.
type FreeSewingPattern = {
  use(plugin: unknown, data?: unknown): FreeSewingPattern;
  draft(): FreeSewingPattern;
  render(): string;
  getLogs(): { pattern?: { error?: unknown[] }; sets?: { error?: unknown[] }[] };
};
type FreeSewingOption = number | boolean | string | { pct?: number; min?: number; max?: number; menu?: string };
type FreeSewingDesign = {
  new (settings: { measurements: Record<string, number>; sa: number; options?: Record<string, number> }): FreeSewingPattern;
  patternConfig: { measurements: string[]; optionalMeasurements?: string[]; options: Record<string, FreeSewingOption> };
};

declare module '@freesewing/teagan' { export const Teagan: FreeSewingDesign; }
declare module '@freesewing/hugo' { export const Hugo: FreeSewingDesign; }
declare module '@freesewing/simon' { export const Simon: FreeSewingDesign; }
declare module '@freesewing/charlie' { export const Charlie: FreeSewingDesign; }
declare module '@freesewing/penelope' { export const Penelope: FreeSewingDesign; }
declare module '@freesewing/carlita' { export const Carlita: FreeSewingDesign; }
declare module '@freesewing/paco' { export const Paco: FreeSewingDesign; }
declare module '@freesewing/jaeger' { export const Jaeger: FreeSewingDesign; }
declare module '@freesewing/sasha' { export const Sasha: FreeSewingDesign; }
declare module '@freesewing/plugin-theme' { export const pluginTheme: unknown; }
declare module '@freesewing/plugin-i18n' { export const pluginI18n: unknown; }
declare module '@freesewing/plugin-annotations' { export const i18n: { en: Record<string, string> }; }
declare module '@freesewing/models' {
  /** Standard body measurements by size, e.g. `cisFemaleAdult38`, in millimetres. */
  export const sizes: unknown;
}
