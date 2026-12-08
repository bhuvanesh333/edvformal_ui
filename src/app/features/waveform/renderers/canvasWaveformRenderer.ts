import type { SignalRadix, WaveformBookmark, WaveformTrack } from '@core/domain/models/waveform';
import { formatWaveformBusValue, hasUnknownBits } from '@core/services/waveform';
import { ceilToStep, formatSimulationTime, niceTimeStep } from '@core/services/waveform';
import { indexAt as indexAtStamps } from '@core/services/vcd';
import {
  BUS_CHAMFER,
  WAVE_HIGH_Y,
  WAVE_LOW_Y,
  WAVE_MID_Y,
  WAVE_ROW_HEIGHT,
  WAVE_RULER_HEIGHT,
  rowTop,
  timeToX,
  type WaveformPalette,
} from './waveformLayout';
import { transitionTimes } from './WebGlWaveformRenderer';

export interface WaveformFrame {
  readonly tracks: readonly WaveformTrack[];
  /** Decimated changes per track key. */
  readonly changesByKey: Readonly<Record<string, ReadonlyArray<readonly [string, string]>>>;
  readonly viewStart: bigint;
  readonly viewEnd: bigint;
  readonly width: number;
  readonly height: number;
  readonly scrollTop: number;
  readonly timescale: string;
  readonly palette: WaveformPalette;
  readonly radixFor: (track: WaveformTrack) => SignalRadix;
  readonly groupColorFor: (signalId: number) => string | null;
  readonly cursorTime: bigint | null;
  readonly hoverTime: bigint | null;
  readonly markers: readonly { index: number; a: bigint; b: bigint | null }[];
  readonly bookmarks: readonly WaveformBookmark[];
  readonly selection: { readonly fromX: number; readonly toX: number } | null;
}

/**
 * Canvas 2D waveform renderer.
 *
 * Serves two roles: the compatibility path when WebGL2 is unavailable, and the
 * overlay for the GPU path — the ruler, cursors, marker spans, bookmarks and
 * bus value labels are drawn here in both modes, because text and dashed lines
 * are far cheaper in 2D than as GPU geometry and they change every frame while
 * the trace geometry does not.
 */

/** Indices whose row geometry intersects the drawable viewport. */
export function visibleWaveRows(
  frame: Pick<WaveformFrame, 'tracks' | 'scrollTop' | 'height'>,
): readonly [number, number] {
  const start = Math.max(0, Math.floor(frame.scrollTop / WAVE_ROW_HEIGHT));
  const end = Math.min(
    frame.tracks.length,
    Math.ceil((frame.scrollTop + frame.height - WAVE_RULER_HEIGHT) / WAVE_ROW_HEIGHT),
  );
  return [Math.min(start, end), Math.max(0, end)];
}

export function paintWaveform(
  context: CanvasRenderingContext2D,
  frame: WaveformFrame,
  options: { readonly drawTraces: boolean },
): void {
  // No opaque base fill here — the canvas is cleared to transparent before
  // this runs (see `WaveformCanvas`), so the waveform screen's watermark
  // shows through wherever nothing else draws over it.

  drawGroupBands(context, frame);
  drawTimeGrid(context, frame);

  const [firstRow, lastRow] = visibleWaveRows(frame);
  if (options.drawTraces) {
    for (let row = firstRow; row < lastRow; row++) {
      const track = frame.tracks[row]!;
      drawTrack(context, frame, track, row);
    }
  } else {
    // GPU mode: the traces are already on screen, but bus labels are text.
    for (let row = firstRow; row < lastRow; row++) {
      const track = frame.tracks[row]!;
      if (track.bit === null && track.signal.width > 1) {
        drawBusLabels(context, frame, track, row);
      }
    }
  }

  drawSelection(context, frame);
  drawBookmarks(context, frame);
  drawMarkers(context, frame);
  drawHoverCursor(context, frame);
  drawCursor(context, frame);
  drawRuler(context, frame);
}

/** Tinted band behind every row belonging to a group. */
function drawGroupBands(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  const [firstRow, lastRow] = visibleWaveRows(frame);
  for (let row = firstRow; row < lastRow; row++) {
    const track = frame.tracks[row]!;
    const color = frame.groupColorFor(track.signal.id);
    if (!color) continue;

    const top = rowTop(row) - frame.scrollTop;
    if (top + WAVE_ROW_HEIGHT < WAVE_RULER_HEIGHT || top > frame.height) continue;

    context.fillStyle = withAlpha(color, 0.08);
    context.fillRect(0, top, frame.width, WAVE_ROW_HEIGHT);

    // A 2px rail on the left edge identifies the group without tinting the
    // whole row so heavily that the trace becomes hard to read.
    context.fillStyle = withAlpha(color, 0.55);
    context.fillRect(0, top, 2, WAVE_ROW_HEIGHT);
  }
}

function drawTimeGrid(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  const { viewStart, viewEnd, width, height, palette } = frame;
  const step = niceTimeStep(viewEnd - viewStart, Math.max(2, Math.floor(width / 110)));

  context.strokeStyle = palette.grid;
  context.lineWidth = 1;
  context.beginPath();

  for (let time = ceilToStep(viewStart, step); time <= viewEnd; time += step) {
    const x = Math.round(timeToX(time, viewStart, viewEnd, width)) + 0.5;
    context.moveTo(x, WAVE_RULER_HEIGHT);
    context.lineTo(x, height);
  }
  context.stroke();
}

function drawRuler(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  const { viewStart, viewEnd, width, palette, timescale } = frame;

  context.fillStyle = palette.rulerBackground;
  context.fillRect(0, 0, width, WAVE_RULER_HEIGHT);

  context.strokeStyle = palette.grid;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(0, WAVE_RULER_HEIGHT - 0.5);
  context.lineTo(width, WAVE_RULER_HEIGHT - 0.5);
  context.stroke();

  const step = niceTimeStep(viewEnd - viewStart, Math.max(2, Math.floor(width / 110)));

  context.font = '10px ui-monospace, monospace';
  context.textBaseline = 'middle';
  context.textAlign = 'left';

  for (let time = ceilToStep(viewStart, step); time <= viewEnd; time += step) {
    const x = Math.round(timeToX(time, viewStart, viewEnd, width)) + 0.5;

    context.strokeStyle = palette.muted;
    context.beginPath();
    context.moveTo(x, WAVE_RULER_HEIGHT - 8);
    context.lineTo(x, WAVE_RULER_HEIGHT);
    context.stroke();

    context.fillStyle = palette.secondary;
    context.fillText(formatSimulationTime(time, timescale), x + 4, WAVE_RULER_HEIGHT / 2);
  }
}

function drawTrack(
  context: CanvasRenderingContext2D,
  frame: WaveformFrame,
  track: WaveformTrack,
  row: number,
): void {
  const changes = frame.changesByKey[track.key] ?? [];
  const top = rowTop(row) - frame.scrollTop;
  if (top + WAVE_ROW_HEIGHT < WAVE_RULER_HEIGHT || top > frame.height) return;
  if (changes.length === 0) return;

  const isScalar = track.bit !== null || track.signal.width === 1;
  if (isScalar) drawScalarTrack(context, frame, changes, top);
  else drawBusTrack(context, frame, track, changes, top);

  // Row separator.
  context.strokeStyle = frame.palette.grid;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(0, top + WAVE_ROW_HEIGHT - 0.5);
  context.lineTo(frame.width, top + WAVE_ROW_HEIGHT - 0.5);
  context.stroke();
}

function drawScalarTrack(
  context: CanvasRenderingContext2D,
  frame: WaveformFrame,
  changes: ReadonlyArray<readonly [string, string]>,
  top: number,
): void {
  const { viewStart, viewEnd, width, palette } = frame;
  const stamps = transitionTimes(changes);

  const yFor = (value: string) =>
    Math.round(top + (value === '1' ? WAVE_HIGH_Y : value === '0' ? WAVE_LOW_Y : WAVE_MID_Y));

  // A non-integer width (this used to be 1.6) can never land crisply on the
  // pixel grid — every edge anti-aliases over two rows/columns no matter how
  // the coordinates are rounded, which is what read as a blurry, indistinct
  // transition rather than a sharp corner. 2 is a whole device pixel at
  // every common `devicePixelRatio`, and pairing it with rounded coordinates
  // (below) is what actually makes the edges crisp.
  context.lineWidth = 2;
  context.strokeStyle = palette.signal;
  context.beginPath();

  let started = false;
  for (let index = 0; index < changes.length; index += 1) {
    const startX = Math.round(timeToX(stamps[index], viewStart, viewEnd, width));
    const endTime = index + 1 < changes.length ? stamps[index + 1] : viewEnd;
    const endX = Math.round(timeToX(endTime, viewStart, viewEnd, width));
    const y = yFor(changes[index][1]);

    if (!started) {
      context.moveTo(startX, y);
      started = true;
    } else {
      // Vertical edge into this level, then the level itself.
      context.lineTo(startX, y);
    }
    context.lineTo(endX, y);
  }
  context.stroke();

  // Unknown stretches are hatched in the danger colour so an `x` is obvious
  // even at a zoom level where the segment is a few pixels wide.
  context.fillStyle = withAlpha(palette.danger, 0.22);
  for (let index = 0; index < changes.length; index += 1) {
    if (!hasUnknownBits(changes[index][1])) continue;

    const startX = Math.round(timeToX(stamps[index], viewStart, viewEnd, width));
    const endTime = index + 1 < changes.length ? stamps[index + 1] : viewEnd;
    const endX = Math.round(timeToX(endTime, viewStart, viewEnd, width));
    context.fillRect(startX, top + WAVE_HIGH_Y, Math.max(1, endX - startX), WAVE_LOW_Y - WAVE_HIGH_Y);
  }
}

function drawBusTrack(
  context: CanvasRenderingContext2D,
  frame: WaveformFrame,
  track: WaveformTrack,
  changes: ReadonlyArray<readonly [string, string]>,
  top: number,
): void {
  const { viewStart, viewEnd, width, palette } = frame;
  const stamps = transitionTimes(changes);

  const high = Math.round(top + WAVE_HIGH_Y);
  const low = Math.round(top + WAVE_LOW_Y);
  const middle = Math.round(top + WAVE_MID_Y);

  for (let index = 0; index < changes.length; index += 1) {
    const value = changes[index][1];
    const startX = Math.round(timeToX(stamps[index], viewStart, viewEnd, width));
    const endTime = index + 1 < changes.length ? stamps[index + 1] : viewEnd;
    const endX = Math.round(timeToX(endTime, viewStart, viewEnd, width));
    if (endX < 0 || startX > width) continue;

    const unknown = hasUnknownBits(value);
    const stroke = unknown ? palette.danger : palette.signal;

    // Chamfer only where the value actually changes, so a long run reads as
    // one segment rather than a chain of hexagons.
    const leadIn = index === 0 || changes[index - 1][1] !== value ? BUS_CHAMFER : 0;
    const leadOut = index + 1 < changes.length ? BUS_CHAMFER : 0;

    context.beginPath();
    context.moveTo(startX, middle);
    context.lineTo(startX + leadIn, high);
    context.lineTo(endX - leadOut, high);
    context.lineTo(endX, middle);
    context.lineTo(endX - leadOut, low);
    context.lineTo(startX + leadIn, low);
    context.closePath();

    context.fillStyle = withAlpha(stroke, unknown ? 0.18 : 0.12);
    context.fill();
    context.strokeStyle = stroke;
    // Matches `drawScalarTrack`'s reasoning: a whole pixel width is what
    // lets the flat top/bottom edges render crisply, even though the
    // chamfered sides stay anti-aliased (they're diagonal by design).
    context.lineWidth = 2;
    context.stroke();
  }

  drawBusLabels(
    context,
    frame,
    track,
    Math.round((top + frame.scrollTop - WAVE_RULER_HEIGHT) / WAVE_ROW_HEIGHT),
  );
}

/** Value text inside each bus segment, clipped to the segment. */
function drawBusLabels(
  context: CanvasRenderingContext2D,
  frame: WaveformFrame,
  track: WaveformTrack,
  row: number,
): void {
  const changes = frame.changesByKey[track.key] ?? [];
  if (changes.length === 0) return;

  const { viewStart, viewEnd, width, palette } = frame;
  const stamps = transitionTimes(changes);
  const top = rowTop(row) - frame.scrollTop;
  const radix = frame.radixFor(track);

  context.font = '10px ui-monospace, monospace';
  context.textBaseline = 'middle';
  context.textAlign = 'center';

  for (let index = 0; index < changes.length; index += 1) {
    const startX = Math.max(0, timeToX(stamps[index], viewStart, viewEnd, width));
    const endTime = index + 1 < changes.length ? stamps[index + 1] : viewEnd;
    const endX = Math.min(width, timeToX(endTime, viewStart, viewEnd, width));

    const available = endX - startX - BUS_CHAMFER * 2;
    if (available <= 8) continue;

    const label = formatWaveformBusValue(changes[index][1], radix);
    const fitted = fitCanvasText(context, label, available);
    if (!fitted) continue;

    context.fillStyle = hasUnknownBits(changes[index][1]) ? palette.danger : palette.foreground;
    context.fillText(fitted, (startX + endX) / 2, top + WAVE_MID_Y);
  }
  context.textAlign = 'left';
}

function drawSelection(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  if (!frame.selection) return;

  const from = Math.min(frame.selection.fromX, frame.selection.toX);
  const to = Math.max(frame.selection.fromX, frame.selection.toX);

  context.fillStyle = withAlpha(frame.palette.accent, 0.18);
  context.fillRect(from, WAVE_RULER_HEIGHT, to - from, frame.height - WAVE_RULER_HEIGHT);

  context.strokeStyle = frame.palette.accent;
  context.lineWidth = 1;
  context.strokeRect(
    from + 0.5,
    WAVE_RULER_HEIGHT + 0.5,
    to - from - 1,
    frame.height - WAVE_RULER_HEIGHT - 1,
  );
}

function drawCursor(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  if (frame.cursorTime === null) return;
  const x = Math.round(timeToX(frame.cursorTime, frame.viewStart, frame.viewEnd, frame.width)) + 0.5;
  if (x < 0 || x > frame.width) return;

  context.strokeStyle = frame.palette.accent;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(x, 0);
  context.lineTo(x, frame.height);
  context.stroke();

  // Time flag on the ruler.
  const label = formatSimulationTime(frame.cursorTime, frame.timescale);
  context.font = '10px ui-monospace, monospace';
  const textWidth = context.measureText(label).width;
  const flagX = Math.min(frame.width - textWidth - 10, Math.max(0, x + 4));

  context.fillStyle = frame.palette.accent;
  context.fillRect(flagX, 2, textWidth + 8, 14);
  context.fillStyle = frame.palette.onAccent;
  context.textBaseline = 'middle';
  context.fillText(label, flagX + 4, 9);
}

function drawHoverCursor(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  if (frame.hoverTime === null) return;
  const x = Math.round(timeToX(frame.hoverTime, frame.viewStart, frame.viewEnd, frame.width)) + 0.5;
  if (x < 0 || x > frame.width) return;

  context.strokeStyle = withAlpha(frame.palette.foreground, 0.35);
  context.lineWidth = 1;
  context.setLineDash([2, 3]);
  context.beginPath();
  context.moveTo(x, WAVE_RULER_HEIGHT);
  context.lineTo(x, frame.height);
  context.stroke();
  context.setLineDash([]);
}

function drawBookmarks(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  for (const bookmark of frame.bookmarks) {
    const time = BigInt(bookmark.time);
    if (time < frame.viewStart || time > frame.viewEnd) continue;

    const x = Math.round(timeToX(time, frame.viewStart, frame.viewEnd, frame.width)) + 0.5;

    context.strokeStyle = bookmark.color;
    context.lineWidth = 1;
    context.setLineDash([4, 2]);
    context.beginPath();
    context.moveTo(x, WAVE_RULER_HEIGHT);
    context.lineTo(x, frame.height);
    context.stroke();
    context.setLineDash([]);

    // Pennant so a bookmark is distinguishable from a marker at a glance.
    context.fillStyle = bookmark.color;
    context.beginPath();
    context.moveTo(x, WAVE_RULER_HEIGHT);
    context.lineTo(x + 9, WAVE_RULER_HEIGHT + 4);
    context.lineTo(x, WAVE_RULER_HEIGHT + 8);
    context.closePath();
    context.fill();
  }
}

function drawMarkers(context: CanvasRenderingContext2D, frame: WaveformFrame): void {
  const { palette } = frame;

  for (const pair of frame.markers) {
    const aX = timeToX(pair.a, frame.viewStart, frame.viewEnd, frame.width);

    // Shaded span between a completed pair, so the measured interval reads as
    // a region rather than two unrelated lines.
    if (pair.b !== null) {
      const bX = timeToX(pair.b, frame.viewStart, frame.viewEnd, frame.width);
      const from = Math.min(aX, bX);
      const to = Math.max(aX, bX);

      context.fillStyle = withAlpha(palette.positive, 0.1);
      context.fillRect(from, WAVE_RULER_HEIGHT, to - from, frame.height - WAVE_RULER_HEIGHT);
      drawMarkerLine(context, frame, bX, `B${pair.index}`);
    }

    drawMarkerLine(context, frame, aX, `A${pair.index}`);
  }
}

function drawMarkerLine(
  context: CanvasRenderingContext2D,
  frame: WaveformFrame,
  x: number,
  label: string,
): void {
  if (x < -20 || x > frame.width + 20) return;
  const snapped = Math.round(x) + 0.5;

  context.strokeStyle = frame.palette.positive;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(snapped, WAVE_RULER_HEIGHT - 10);
  context.lineTo(snapped, frame.height);
  context.stroke();

  context.font = '9px ui-monospace, monospace';
  const width = context.measureText(label).width + 8;

  context.fillStyle = frame.palette.positive;
  context.fillRect(snapped - width / 2, WAVE_RULER_HEIGHT - 20, width, 12);
  context.fillStyle = frame.palette.background;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, snapped, WAVE_RULER_HEIGHT - 14);
  context.textAlign = 'left';
}

/** Value of a track at a time, for the cursor readout column. */
export function valueAtTime(changes: ReadonlyArray<readonly [string, string]>, time: bigint): string {
  if (changes.length === 0) return 'x';
  const stamps = transitionTimes(changes);
  if (time < stamps[0]) return 'x';
  return changes[indexAtStamps(toBigInt64(stamps), time)][1];
}

function toBigInt64(stamps: readonly bigint[]): BigInt64Array {
  const array = new BigInt64Array(stamps.length);
  for (let index = 0; index < stamps.length; index += 1) array[index] = stamps[index];
  return array;
}

function fitCanvasText(context: CanvasRenderingContext2D, value: string, availableWidth: number): string {
  if (availableWidth <= 0) return '';
  if (context.measureText(value).width <= availableWidth) return value;

  const ellipsis = '…';
  let end = value.length;
  while (end > 1 && context.measureText(value.slice(0, end) + ellipsis).width > availableWidth) {
    end -= 1;
  }
  return end > 1 ? value.slice(0, end) + ellipsis : '';
}

/** Applies alpha to a hex or rgb() colour without a colour library. */
function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const value = Number.parseInt(hex[1], 16);
    return `rgba(${(value >> 16) & 0xff},${(value >> 8) & 0xff},${value & 0xff},${alpha})`;
  }

  const rgb = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
  if (rgb) {
    const [r, g, b] = rgb[1].split(',').map((part) => part.trim());
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return color;
}
