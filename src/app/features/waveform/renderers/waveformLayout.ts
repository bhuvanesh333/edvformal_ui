/** Geometry shared by both renderers, so their output lines up exactly. */
export const WAVE_ROW_HEIGHT = 30;
export const WAVE_RULER_HEIGHT = 34;

/** Vertical offsets within a row, from the row's top edge. */
export const WAVE_HIGH_Y = 7;
export const WAVE_LOW_Y = 23;
export const WAVE_MID_Y = 15;

/** Horizontal run-in on a bus segment's leading and trailing chamfer. */
export const BUS_CHAMFER = 5;

export const rowTop = (row: number): number => WAVE_RULER_HEIGHT + row * WAVE_ROW_HEIGHT;

/** Pixel x for a simulation time within the current viewport. */
export function timeToX(time: bigint, viewStart: bigint, viewEnd: bigint, width: number): number {
  const span = viewEnd > viewStart ? viewEnd - viewStart : 1n;
  // Scale in bigint first, then convert: `Number(time)` on a femtosecond
  // timestamp would already have lost precision before the division.
  const scaled = ((time - viewStart) * BigInt(Math.round(width * 1000))) / span;
  return Number(scaled) / 1000;
}

/** Inverse of `timeToX`, used by every pointer interaction. */
export function xToTime(x: number, viewStart: bigint, viewEnd: bigint, width: number): bigint {
  const span = viewEnd > viewStart ? viewEnd - viewStart : 1n;
  const ratio = BigInt(Math.round(Math.max(0, Math.min(width, x)) * 1000));
  return viewStart + (ratio * span) / BigInt(Math.max(1, Math.round(width * 1000)));
}

export interface WaveformPalette {
  readonly background: string;
  readonly rulerBackground: string;
  readonly foreground: string;
  readonly secondary: string;
  readonly muted: string;
  readonly grid: string;
  readonly accent: string;
  readonly positive: string;
  readonly signal: string;
  readonly danger: string;
  readonly surface: string;
  readonly onAccent: string;
}
