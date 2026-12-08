import type { SignalRadix, WaveformTrack } from '@core/domain/models/waveform';
import { busBaseName, formatSignalValue } from '@core/services/waveform';
import { WAVE_ROW_HEIGHT, WAVE_RULER_HEIGHT, type WaveformPalette } from '../renderers';

export interface WaveformCaptureRequest {
  readonly tracks: readonly WaveformTrack[];
  readonly scrollTop?: number;
  readonly cursorValues: Readonly<Record<string, string>>;
  readonly radixFor: (track: WaveformTrack) => SignalRadix;
  /** The trace layer and the chrome overlay, in draw order. */
  readonly layers: readonly (HTMLCanvasElement | null)[];
  readonly palette: WaveformPalette;
  readonly nameColumnWidth: number;
  readonly sourceName: string;
  readonly timescaleLabel: string;
}

export interface WaveformCapture {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}

const HEADER_HEIGHT = 26;
const NAME_PAD = 10;

/**
 * Composites the visible waveform into a single PNG.
 *
 * The signal-name column is *redrawn* onto the capture rather than rasterised
 * from the DOM: reading pixels back out of a live DOM subtree needs a
 * screenshot API the browser does not offer to page scripts, and a foreignObject
 * round trip taints the canvas so `toDataURL` throws. Drawing the labels here
 * costs a little duplication and makes the export deterministic.
 */
export function captureWaveformImage(request: WaveformCaptureRequest): WaveformCapture | null {
  // `cursorValues` and `radixFor` are read by `drawNameColumn` from `request`.
  const { tracks, layers, palette, nameColumnWidth, sourceName, timescaleLabel } = request;

  const source = layers.find((layer): layer is HTMLCanvasElement => layer !== null);
  if (!source || source.width === 0) return null;

  const ratio = window.devicePixelRatio || 1;
  const canvasCssWidth = source.width / ratio;
  const canvasCssHeight = source.height / ratio;

  const width = Math.round(nameColumnWidth + canvasCssWidth);
  const height = Math.round(
    HEADER_HEIGHT + Math.max(canvasCssHeight, WAVE_RULER_HEIGHT + tracks.length * WAVE_ROW_HEIGHT),
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) return null;

  context.fillStyle = palette.background;
  context.fillRect(0, 0, width, height);

  // Header: which dump, and at what timescale.
  context.fillStyle = palette.rulerBackground;
  context.fillRect(0, 0, width, HEADER_HEIGHT);
  context.fillStyle = palette.foreground;
  context.font = '600 12px Inter, "Segoe UI", sans-serif';
  context.textBaseline = 'middle';
  context.fillText(sourceName, NAME_PAD, HEADER_HEIGHT / 2);

  context.fillStyle = palette.secondary;
  context.font = '400 11px ui-monospace, monospace';
  context.textAlign = 'right';
  context.fillText(timescaleLabel, width - NAME_PAD, HEADER_HEIGHT / 2);
  context.textAlign = 'left';

  drawNameColumn(context, request, height);

  // The trace layer, then the chrome overlay, both below the header.
  for (const layer of layers) {
    if (!layer || layer.width === 0) continue;
    context.drawImage(
      layer,
      0,
      0,
      layer.width,
      layer.height,
      nameColumnWidth,
      HEADER_HEIGHT,
      canvasCssWidth,
      canvasCssHeight,
    );
  }

  context.strokeStyle = palette.grid;
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(nameColumnWidth + 0.5, HEADER_HEIGHT);
  context.lineTo(nameColumnWidth + 0.5, height);
  context.stroke();

  return { dataUrl: canvas.toDataURL('image/png'), width, height };
}

function drawNameColumn(
  context: CanvasRenderingContext2D,
  request: WaveformCaptureRequest,
  height: number,
): void {
  const { tracks, cursorValues, radixFor, palette, nameColumnWidth } = request;

  context.fillStyle = palette.rulerBackground;
  context.fillRect(0, HEADER_HEIGHT, nameColumnWidth, WAVE_RULER_HEIGHT);

  context.textBaseline = 'middle';
  context.save();
  context.beginPath();
  context.rect(
    0,
    HEADER_HEIGHT + WAVE_RULER_HEIGHT,
    nameColumnWidth,
    Math.max(0, height - HEADER_HEIGHT - WAVE_RULER_HEIGHT),
  );
  context.clip();

  tracks.forEach((track, row) => {
    const top = HEADER_HEIGHT + WAVE_RULER_HEIGHT + row * WAVE_ROW_HEIGHT - (request.scrollTop ?? 0);
    if (top + WAVE_ROW_HEIGHT < HEADER_HEIGHT + WAVE_RULER_HEIGHT || top > height) return;

    const label = track.bit === null ? track.signal.name : `${busBaseName(track.signal.name)}[${track.bit}]`;

    context.fillStyle = track.bit === null ? palette.foreground : palette.secondary;
    context.font = '400 11.5px ui-monospace, monospace';
    context.fillText(
      fit(context, label, nameColumnWidth - NAME_PAD * 2 - 60),
      NAME_PAD,
      top + WAVE_ROW_HEIGHT / 2,
    );

    const raw = cursorValues[String(track.signal.id)];
    if (raw !== undefined) {
      const value =
        track.vectorIndex === null
          ? formatSignalValue(raw, radixFor(track))
          : (raw.padStart(track.signal.width, '0')[track.vectorIndex] ?? 'x');

      context.fillStyle = palette.secondary;
      context.textAlign = 'right';
      context.fillText(fit(context, value, 58), nameColumnWidth - NAME_PAD, top + WAVE_ROW_HEIGHT / 2);
      context.textAlign = 'left';
    }

    context.strokeStyle = palette.grid;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, top + WAVE_ROW_HEIGHT - 0.5);
    context.lineTo(nameColumnWidth, top + WAVE_ROW_HEIGHT - 0.5);
    context.stroke();
  });
  context.restore();
}

function fit(context: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (context.measureText(value).width <= maxWidth) return value;

  let end = value.length;
  while (end > 1 && context.measureText(`${value.slice(0, end)}…`).width > maxWidth) end -= 1;
  return end > 1 ? `${value.slice(0, end)}…` : '';
}

/** Where the waveform ends, so a re-annotation replaces the caption panel. */
export const captureContentHeight = (capture: WaveformCapture): number => capture.height;
