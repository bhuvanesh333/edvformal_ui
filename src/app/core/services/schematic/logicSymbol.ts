import type { RtlLogic, RtlModule } from '../../domain/models/schematic';
import { buildSymbol, type SymbolLayout } from './symbolLayout';

/**
 * The black-box symbol for one `RtlLogic`'s own module — what the RTL logic
 * view shows *before* the operator expands it, matching Edva_ui's own
 * default: a collapsed block first, not the fully-exploded gate diagram.
 *
 * `buildSymbol` takes an `RtlModule` (the connectivity/Slang model, which
 * has richer ports); the logic view only ever has `RtlLogic`'s simpler
 * `RtlLogicPort` (`bits: number`, not a resolved bit-id array). `buildSymbol`
 * only ever reads a port's `bits.length` and `module.instances.length`, so a
 * module shaped just enough to satisfy those is sufficient — this never
 * needs to be a *real* `RtlModule` beyond that.
 */
export function buildLogicSymbol(logic: RtlLogic): SymbolLayout {
  const asModule: RtlModule = {
    name: logic.module,
    source: null,
    ports: logic.ports.map((port) => ({
      name: port.name,
      direction: port.direction,
      bits: Array.from({ length: port.bits }, (_, i) => String(i)),
    })),
    instances: [],
    nets: [],
  };
  return buildSymbol(asModule);
}
