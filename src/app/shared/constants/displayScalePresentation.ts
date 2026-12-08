/**
 * Manual override for `--edv-ui-zoom`.
 *
 * The automatic scaling in `global.css` is keyed on CSS viewport width, which
 * is the only signal a browser exposes — it cannot see a monitor's physical
 * diagonal. A 43" and a 75" display running the same 3840×2160 panel report
 * an *identical* viewport width, so they get the identical automatic zoom.
 * That is a reasonable default (bigger screens are typically also viewed from
 * further away, which roughly cancels out), but it cannot be exactly right for
 * every desk, so this lets the operator say what they are actually using and
 * pick the scale that reads best from where they sit.
 */
export type DisplayScaleId = 'auto' | 'standard' | '43' | '50' | '55' | '65' | '75';

export interface DisplayScalePresentation {
  readonly label: string;
  readonly description: string;
  /** `null` leaves the automatic viewport-based value in place. */
  readonly zoom: number | null;
}

export const DISPLAY_SCALE_PRESENTATION: Readonly<Record<DisplayScaleId, DisplayScalePresentation>> = {
  auto: {
    label: 'Auto (recommended)',
    description: 'Scales up automatically on displays wider than 2560px.',
    zoom: null,
  },
  standard: {
    label: 'Desk monitor (≤32")',
    description: 'No extra scaling.',
    zoom: 1,
  },
  '43': {
    label: '40–45" display',
    description: 'Matches the automatic scale used above 3840px wide.',
    zoom: 1.6,
  },
  '50': {
    label: '48–52" display',
    zoom: 1.8,
    description: 'A little larger than a 43" panel at the same resolution.',
  },
  '55': {
    label: '55" display',
    zoom: 2,
    description: 'A common living-room-style TV used as a monitor.',
  },
  '65': {
    label: '65" display',
    zoom: 2.3,
    description: 'Sized for a shared or standing desk viewed from further back.',
  },
  '75': {
    label: '75"+ display',
    zoom: 2.6,
    description: 'For a display viewed from across the room.',
  },
};

export const DISPLAY_SCALE_OPTIONS: readonly DisplayScaleId[] = [
  'auto',
  'standard',
  '43',
  '50',
  '55',
  '65',
  '75',
];

const isDisplayScaleId = (value: unknown): value is DisplayScaleId =>
  typeof value === 'string' && value in DISPLAY_SCALE_PRESENTATION;

/** Reads a stored preference, falling back to automatic scaling. */
export const toDisplayScaleId = (value: unknown): DisplayScaleId =>
  isDisplayScaleId(value) ? value : 'auto';
