import { ProofStatus } from '@core/domain/enums';
import type { ProofStructureGraph } from '@core/domain/models';
import type { CanvasPalette } from '@shared/utils/themedCanvas';
import { roundedRect, type ScaledCanvas } from '@shared/utils/canvas';

const NODE_WIDTH = 84;
const NODE_HEIGHT = 32;

const statusColor = (status: ProofStatus, palette: CanvasPalette): string => {
  switch (status) {
    case ProofStatus.Proven:
      return palette.success;
    case ProofStatus.Falsified:
      return palette.error;
    case ProofStatus.Bounded:
      return palette.warning;
    case ProofStatus.Running:
      return palette.info;
    default:
      return palette.textFaint;
  }
};

/**
 * Paint the assume-guarantee decomposition tree.
 *
 * Node colour is the proof status and border weight marks guarantees, so the
 * operator can see at a glance which branch of the decomposition is holding the
 * top-level goal back.
 */
export function paintProofStructure(
  canvas: ScaledCanvas,
  graph: ProofStructureGraph,
  palette: CanvasPalette,
): void {
  const { ctx, width, height } = canvas;
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));

  ctx.strokeStyle = palette.lineStrong;
  ctx.lineWidth = 1.4;

  for (const edge of graph.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;

    ctx.beginPath();
    ctx.moveTo(from.x * width, from.y * height + NODE_HEIGHT / 2);
    ctx.lineTo(to.x * width, to.y * height - NODE_HEIGHT / 2);
    ctx.stroke();
  }

  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const node of graph.nodes) {
    const x = node.x * width;
    const y = node.y * height;
    const color = statusColor(node.status, palette);

    ctx.fillStyle = palette.surface;
    ctx.strokeStyle = color;
    ctx.lineWidth = node.role === 'guarantee' ? 2 : 1.5;

    roundedRect(ctx, x - NODE_WIDTH / 2, y - NODE_HEIGHT / 2, NODE_WIDTH, NODE_HEIGHT, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.text;
    ctx.fillText(node.label, x, y);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
