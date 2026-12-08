/**
 * Size a canvas for the device pixel ratio and return a pre-scaled context.
 *
 * Every canvas view (waveform, schematic, proof structure, miter, engine graph)
 * needs the same HiDPI dance; doing it once here keeps the drawing code focused
 * on geometry.
 */
export interface ScaledCanvas {
  readonly ctx: CanvasRenderingContext2D;
  /** Logical CSS pixel width. */
  readonly width: number;
  /** Logical CSS pixel height. */
  readonly height: number;
}

export function prepareCanvas(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  cssHeight: number,
): ScaledCanvas | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || cssWidth <= 0 || cssHeight <= 0) return null;

  const ratio = window.devicePixelRatio || 1;

  canvas.width = Math.round(cssWidth * ratio);
  canvas.height = Math.round(cssHeight * ratio);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  return { ctx, width: cssWidth, height: cssHeight };
}

/** Rounded rectangle that works without `roundRect` support. */
export function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Small filled triangle used as an edge arrowhead. */
export function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, size = 5): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * 1.4, y - size * 0.7);
  ctx.lineTo(x - size * 1.4, y + size * 0.7);
  ctx.closePath();
  ctx.fill();
}
