import { env } from './env';

/** Static application metadata and tunables. Single source for display strings. */
export const APP_CONFIG = {
  name: 'edvFormal',
  /** Rendered as `edv` + bold `Formal` in the brand mark. */
  brandPrefix: 'edv',
  brandSuffix: 'Formal',
  tagline: 'Formal Verification Platform',
  version: env.appVersion,
  buildDate: '2026.06.16',
  license: 'Edveon Technologies',

  /** Default toolbar proof parameters. */
  defaults: {
    engine: 'Portfolio',
    depth: 40,
    timeLimitSeconds: 300,
  },

  ui: {
    /** Dense table row height, matching the verification-engineer density target. */
    tableRowHeight: 28,
    railWidth: 56,
    toastDurationSeconds: 2.2,
    /** Waveform pixels-per-cycle bounds. */
    waveZoom: { min: 14, max: 80, default: 34, step: 8 },
  },
} as const;

export const brandLabel = `${APP_CONFIG.brandPrefix}${APP_CONFIG.brandSuffix}`;
