import type { DiagramLayout } from '../../domain/models/schematic';

/** Clearance kept between the module's own cells and its drawn boundary. */
const MODULE_BOX_PAD = 32;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The current module's own outer boundary — one rectangle containing every
 * cell, with primary input/output ports drawn as pin stubs piercing its
 * edge rather than floating inside it.
 *
 * Deliberately sized from the *cells* alone, padded out, rather than from
 * where ELK actually placed the ports: `layerConstraint: 'LAST'` requests
 * every non-input port in the graph's last layer, but ELK's layered
 * algorithm doesn't treat that as pinning them all to one shared column —
 * an output fed from shallow logic can still end up placed well to the
 * left of one fed from deep logic. A boundary built from *that* column
 * would clip straight through whichever cells sit past the shallowest
 * output, rather than containing them. Padding out from the cells always
 * contains every one of them; most ports (placed at the true layout
 * extremes almost all of the time) still read as piercing it from outside.
 */
export function computeModuleBoundary(layout: DiagramLayout): Box | null {
  const cells = layout.nodes.filter((node) => node.kind !== 'port');
  if (cells.length === 0) return null;

  const left = Math.min(...cells.map((node) => node.x)) - MODULE_BOX_PAD;
  const right = Math.max(...cells.map((node) => node.x + node.width)) + MODULE_BOX_PAD;
  const top = Math.min(...cells.map((node) => node.y)) - MODULE_BOX_PAD;
  const bottom = Math.max(...cells.map((node) => node.y + node.height)) + MODULE_BOX_PAD;

  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}
