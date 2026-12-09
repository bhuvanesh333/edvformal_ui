import type { CanvasPalette } from '@shared/utils/themedCanvas';
import { roundedRect, type ScaledCanvas } from '@shared/utils/canvas';

const BOX_WIDTH = 80;
const BOX_HEIGHT = 40;
const XOR_RADIUS = 20;

/**
 * Paint the equivalence miter.
 *
 * Both designs are driven by identical inputs; their outputs feed an inequality
 * check that the prover asserts can never fire. Drawing it makes the proof
 * obligation legible: a counterexample is exactly an input that lights the `≠`.
 */
export function paintMiter(
  canvas: ScaledCanvas,
  palette: CanvasPalette,
  labels: { readonly reference: string; readonly implementation: string; readonly output: string },
): void {
  const { ctx, width, height } = canvas;
  const centerX = width / 2;

  ctx.font = '10px monospace';
  ctx.textBaseline = 'alphabetic';

  // Shared input stimulus
  ctx.strokeStyle = palette.textFaint;
  ctx.lineWidth = 1;
  ['a[31:0]', 'b[31:0]', 'op[2:0]'].forEach((name, index) => {
    const y = height * 0.18 + index * (height * 0.18);

    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(centerX - 44, y);
    ctx.stroke();

    ctx.fillStyle = palette.textFaint;
    ctx.textAlign = 'left';
    ctx.fillText(name, 4, y - 3);
  });

  drawBox(ctx, palette, centerX - 44 - BOX_WIDTH, height * 0.15, labels.reference);
  drawBox(ctx, palette, centerX - 44 - BOX_WIDTH, height * 0.55, labels.implementation);

  const xorX = centerX + 20;
  const xorY = height * 0.5;

  // Output lines into the comparator
  ctx.strokeStyle = palette.lineStrong;
  ctx.lineWidth = 1;

  ctx.beginPath();
  ctx.moveTo(centerX - 44, height * 0.35);
  ctx.lineTo(xorX - 24, height * 0.35);
  ctx.lineTo(xorX - 24, xorY - 10);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(centerX - 44, height * 0.75);
  ctx.lineTo(xorX - 24, height * 0.75);
  ctx.lineTo(xorX - 24, xorY + 10);
  ctx.stroke();

  // Inequality comparator
  ctx.strokeStyle = palette.error;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(xorX, xorY, XOR_RADIUS, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = palette.error;
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('≠', xorX, xorY);

  // Asserted output
  ctx.strokeStyle = palette.error;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(xorX + XOR_RADIUS + 2, xorY);
  ctx.lineTo(width - 14, xorY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = palette.error;
  ctx.fillText('assert', Math.max(20, width - 52), xorY - 5);

  // Compared output name on both branches
  ctx.fillStyle = palette.success;
  ctx.font = '9px monospace';
  ctx.fillText(labels.output, centerX - 40, height * 0.33);
  ctx.fillText(labels.output, centerX - 40, height * 0.72);

  ctx.fillStyle = palette.textFaint;
  ctx.fillText('miter: assert(ref.out === impl.out)', 6, height - 6);
}

function drawBox(
  ctx: CanvasRenderingContext2D,
  palette: CanvasPalette,
  x: number,
  y: number,
  label: string,
): void {
  ctx.fillStyle = palette.surface;
  ctx.strokeStyle = palette.info;
  ctx.lineWidth = 1.6;

  roundedRect(ctx, x, y, BOX_WIDTH, BOX_HEIGHT, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.text;
  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + BOX_WIDTH / 2, y + BOX_HEIGHT / 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
