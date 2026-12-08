import type {
  Annotation,
  AnnotationExport,
  ArrowAnnotation,
  FreehandAnnotation,
} from '@core/domain/models/annotation';
import { ARROW_HEAD_SCALE } from '@core/domain/models/annotation';
import { normalizeBox } from '@core/services/annotation';

/**
 * Flattens a capture plus its annotations into one standalone PNG.
 *
 * The description is rendered *into* the image rather than kept as metadata, so
 * a snapshot pasted into a review comment or a bug report carries its own
 * explanation. `contentImageHeight` records where the waveform ends, which is
 * what lets a re-annotation replace the description panel instead of stacking a
 * second one underneath.
 */

const DESCRIPTION_PADDING_X = 16;
const DESCRIPTION_PADDING_Y = 12;
const DESCRIPTION_LABEL_HEIGHT = 14;
const DESCRIPTION_GAP = 6;
const DESCRIPTION_LINE_HEIGHT = 20;

const LABEL_FONT = '600 11px Inter, "Segoe UI", sans-serif';
const BODY_FONT = '400 15px Inter, "Segoe UI", sans-serif';

/** Colours for the description panel, so an export matches the active theme. */
export interface AnnotationPanelPalette {
  readonly background: string;
  readonly border: string;
  readonly label: string;
  readonly text: string;
}

const FALLBACK_PANEL_PALETTE: AnnotationPanelPalette = {
  background: '#111827',
  border: '#334155',
  label: '#67e8f9',
  text: '#e5e7eb',
};

export interface AnnotationRenderRequest {
  readonly imageDataUrl: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  /** Height of the waveform portion; defaults to the full image. */
  readonly contentImageHeight?: number | null;
  readonly annotations: readonly Annotation[];
  readonly description: string;
  readonly panelPalette?: AnnotationPanelPalette;
}

export async function renderAnnotatedImage(request: AnnotationRenderRequest): Promise<AnnotationExport> {
  const canvas = document.createElement('canvas');
  canvas.width = request.imageWidth;

  const contentHeight = Math.max(
    1,
    Math.min(request.contentImageHeight ?? request.imageHeight, request.imageHeight),
  );
  canvas.height = contentHeight;

  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create a 2D context for the export.');

  const description = request.description.trim();
  context.font = BODY_FONT;
  const lines = description
    ? wrapCanvasText(context, description, Math.max(1, canvas.width - DESCRIPTION_PADDING_X * 2))
    : [];

  const descriptionHeight = lines.length
    ? DESCRIPTION_PADDING_Y * 2 +
      DESCRIPTION_LABEL_HEIGHT +
      DESCRIPTION_GAP +
      lines.length * DESCRIPTION_LINE_HEIGHT
    : 0;

  // Resizing clears the canvas, so this must happen before anything is drawn.
  canvas.height = contentHeight + descriptionHeight;

  const source = await loadImage(request.imageDataUrl);
  context.drawImage(source, 0, 0, canvas.width, contentHeight, 0, 0, canvas.width, contentHeight);

  if (lines.length) {
    drawDescriptionPanel(
      context,
      contentHeight,
      canvas.width,
      lines,
      request.panelPalette ?? FALLBACK_PANEL_PALETTE,
    );
  }

  for (const item of request.annotations) drawAnnotation(context, item);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    description,
    imageWidth: canvas.width,
    imageHeight: canvas.height,
    contentImageHeight: contentHeight,
  };
}

function drawAnnotation(context: CanvasRenderingContext2D, item: Annotation): void {
  context.save();
  context.strokeStyle = item.color;
  context.fillStyle = item.color;
  context.lineWidth = item.strokeWidth;
  context.lineJoin = 'round';
  context.lineCap = 'round';

  // Checked explicitly rather than with a trailing else: `rect` and `ellipse`
  // share one interface, so a chain of === tests cannot narrow to `text`.
  if (item.kind === 'text') {
    context.font = `600 ${item.fontSize}px Inter, "Segoe UI", sans-serif`;
    context.textBaseline = 'alphabetic';
    item.text.split('\n').forEach((line, index) => {
      context.fillText(line, item.x, item.y + index * item.fontSize * 1.25);
    });
  } else if (item.kind === 'arrow') {
    drawArrow(context, item);
  } else if (item.kind === 'freehand') {
    drawFreehand(context, item);
  } else {
    const box = normalizeBox(item);
    if (item.kind === 'rect') {
      context.strokeRect(box.x, box.y, box.width, box.height);
    } else {
      context.beginPath();
      context.ellipse(
        box.x + box.width / 2,
        box.y + box.height / 2,
        box.width / 2,
        box.height / 2,
        0,
        0,
        Math.PI * 2,
      );
      context.stroke();
    }
  }

  context.restore();
}

function drawDescriptionPanel(
  context: CanvasRenderingContext2D,
  top: number,
  width: number,
  lines: readonly string[],
  palette: AnnotationPanelPalette,
): void {
  const height =
    DESCRIPTION_PADDING_Y * 2 +
    DESCRIPTION_LABEL_HEIGHT +
    DESCRIPTION_GAP +
    lines.length * DESCRIPTION_LINE_HEIGHT;

  context.fillStyle = palette.background;
  context.fillRect(0, top, width, height);

  context.fillStyle = palette.border;
  context.fillRect(0, top, width, 1);

  context.fillStyle = palette.label;
  context.font = LABEL_FONT;
  context.textBaseline = 'alphabetic';
  context.fillText('DESCRIPTION', DESCRIPTION_PADDING_X, top + DESCRIPTION_PADDING_Y + 11);

  context.fillStyle = palette.text;
  context.font = BODY_FONT;
  const firstBaseline = top + DESCRIPTION_PADDING_Y + DESCRIPTION_LABEL_HEIGHT + DESCRIPTION_GAP + 15;

  lines.forEach((line, index) => {
    context.fillText(line, DESCRIPTION_PADDING_X, firstBaseline + index * DESCRIPTION_LINE_HEIGHT);
  });
}

/** Word wrap that honours the author's own newlines and blank lines. */
export function wrapCanvasText(context: CanvasRenderingContext2D, value: string, maxWidth: number): string[] {
  const lines: string[] = [];

  for (const paragraph of value.replace(/\r\n/g, '\n').split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }

    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (!line || context.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      lines.push(line);
      line = word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

function drawArrow(context: CanvasRenderingContext2D, item: ArrowAnnotation): void {
  const angle = Math.atan2(item.y2 - item.y1, item.x2 - item.x1);
  const size = item.strokeWidth * ARROW_HEAD_SCALE;

  context.beginPath();
  context.moveTo(item.x1, item.y1);
  context.lineTo(item.x2, item.y2);
  context.stroke();

  const left = angle + Math.PI - Math.PI / 7;
  const right = angle + Math.PI + Math.PI / 7;

  context.beginPath();
  context.moveTo(item.x2, item.y2);
  context.lineTo(item.x2 + Math.cos(left) * size, item.y2 + Math.sin(left) * size);
  context.lineTo(item.x2 + Math.cos(right) * size, item.y2 + Math.sin(right) * size);
  context.closePath();
  context.fill();
}

function drawFreehand(context: CanvasRenderingContext2D, item: FreehandAnnotation): void {
  const first = item.points[0];
  if (!first) return;

  context.beginPath();
  context.moveTo(first.x, first.y);
  for (const point of item.points.slice(1)) context.lineTo(point.x, point.y);
  context.stroke();
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The captured image could not be decoded.'));
    image.src = source;
  });
}
