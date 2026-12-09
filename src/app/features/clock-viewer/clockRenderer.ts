import type { ClockDefinition } from '@core/domain/models';
import type { CanvasPalette } from '@shared/utils/themedCanvas';
import type { ScaledCanvas } from '@shared/utils/canvas';
const LABEL_WIDTH = 80;
const ROW_HEIGHT = 34;
const HALF_PERIOD = 18;

/** Draw one square wave per clock; undefined clocks are dashed. */
export function paintClocks(
  canvas: ScaledCanvas,
  clocks: readonly ClockDefinition[],
  palette: CanvasPalette,
): void {
  const { ctx, width } = canvas;
  const colors = [palette.info, palette.accent, palette.warning];

  ctx.font = '11px monospace';
  ctx.textBaseline = 'middle';

  clocks.forEach((clock, index) => {
    const y = 24 + index * ROW_HEIGHT;

    ctx.fillStyle = palette.textDim;
    ctx.fillText(clock.name, 8, y);

    ctx.strokeStyle = colors[index % colors.length];
    ctx.lineWidth = 1.6;
    if (!clock.isDefined) ctx.setLineDash([3, 2]);

    const half = HALF_PERIOD * (clock.factor ?? 1);
    ctx.beginPath();

    for (let x = LABEL_WIDTH; x < width - 10; x += half * 2) {
      ctx.moveTo(x, y + 9);
      ctx.lineTo(x, y - 9);
      ctx.lineTo(x + half, y - 9);
      ctx.lineTo(x + half, y + 9);
      ctx.lineTo(x + half * 2, y + 9);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  });

  ctx.textBaseline = 'alphabetic';
}
