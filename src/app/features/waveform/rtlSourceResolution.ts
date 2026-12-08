import type { RtlLogicCell, RtlSourceLocation } from '@core/domain/models';
import type { RtlSchematicPort } from '@core/ports';

/** Where a signal's own value actually comes from in the RTL — the cell
 * driving it (its net on an output pin), falling back to a cell that reads
 * it (an input pin) if nothing drives it inside this module (e.g. a
 * primary input/port). Only ever searches the ONE module's own cells passed
 * in — a signal's net exists only in the elaboration of the module it's
 * actually declared in, never in an ancestor's (see `resolveScopeCells`). */
export function findRtlSourceForSignal(cells: readonly RtlLogicCell[], name: string) {
  const driver = cells.find((cell) =>
    cell.pins.some((pin) => pin.net === name && pin.direction === 'output'),
  );
  if (driver?.source) return driver.source;
  const load = cells.find((cell) => cell.pins.some((pin) => pin.net === name && pin.direction === 'input'));
  return load?.source ?? null;
}

export interface RtlOccurrence {
  readonly cellId: string;
  readonly source: RtlSourceLocation;
  readonly statement: string | null;
}

export interface RtlOccurrences {
  readonly drivers: readonly RtlOccurrence[];
  readonly loads: readonly RtlOccurrence[];
}

/** Every place this module's own cells drive (an output pin) or read (an
 * input pin) the named net — the full picture `findRtlSourceForSignal`
 * deliberately doesn't give, since it only ever needs one jump target.
 * Skips a matching cell with no `source` (nothing to navigate to, e.g. a
 * synthetic cell Yosys generated rather than one traceable to a written
 * line) rather than showing a dead entry. One cell can appear in both
 * lists — a `$mux`-style cell reads several nets to decide `net`'s next
 * value and also happens to read `net` itself on another pin, for
 * instance — since a cell's own set of pins is what determines the two
 * lists independently, not a mutually-exclusive classification of the cell
 * as a whole. */
export function findRtlOccurrences(cells: readonly RtlLogicCell[], name: string): RtlOccurrences {
  const drivers: RtlOccurrence[] = [];
  const loads: RtlOccurrence[] = [];
  for (const cell of cells) {
    if (!cell.source) continue;
    const occurrence: RtlOccurrence = { cellId: cell.id, source: cell.source, statement: cell.statement };
    if (cell.pins.some((pin) => pin.net === name && pin.direction === 'output')) drivers.push(occurrence);
    if (cell.pins.some((pin) => pin.net === name && pin.direction === 'input')) loads.push(occurrence);
  }
  return { drivers, loads };
}

/**
 * Which SystemVerilog module's own body a given 1-based line falls inside —
 * a lightweight line-by-line scan for `module <name>`/`endmodule`, not a
 * real parser, but good enough for the ordinary one-or-few-modules-per-file
 * convention every RTL file here follows. Used by the Explorer's own
 * right-click "Go to RTL" (see `ProjectFilesScreen`'s `handleGoToRtl`) to
 * work out which module to elaborate for a signal typed directly into the
 * source, the same way a waveform signal's own `scope` does for
 * `resolveScopeCells` above — except here there's no VCD hierarchy to walk,
 * since the *file* already pins down the exact module. `null` outside any
 * module (a leading `` `include``/comment block) or past the end of a
 * malformed file with no matching `endmodule`.
 */
export function moduleNameAtLine(text: string, line: number): string | null {
  const lines = text.split('\n');
  let current: string | null = null;
  const limit = Math.min(line, lines.length);
  for (let i = 0; i < limit; i++) {
    const moduleMatch = /^\s*module\s+([A-Za-z_]\w*)/.exec(lines[i]);
    if (moduleMatch) current = moduleMatch[1];
    else if (/^\s*endmodule\b/.test(lines[i])) current = null;
  }
  return current;
}

export interface ScopeResolution {
  readonly cells: readonly RtlLogicCell[];
  readonly module: string;
}

/** A VCD's own outermost `$scope` block names the design's actual top
 * module (e.g. `cv32e40x_controller_wrapper`) — `VcdParser` includes it as
 * the first dot-segment of every signal's `scope`, even one declared
 * directly inside it (see `VcdParser.ts`'s scope-stack handling; a bare `''`
 * scope means "before any `$scope` at all", a yosys-smtbmc-only case, not
 * "top-level"). That name is the RTL elaboration's own root, never an
 * instance cell inside itself, so it's stripped here before the walk below
 * ever starts — left in, the very first lookup fails with exactly
 * `Couldn't find instance "<topModule>" inside <topModule>'s RTL source`. */
function stripTopModulePrefix(scope: string, topModule: string): string {
  if (scope === topModule) return '';
  const prefix = `${topModule}.`;
  return scope.startsWith(prefix) ? scope.slice(prefix.length) : scope;
}

/**
 * A waveform signal's `scope` is a dot-joined chain of instance names — the
 * VCD's own top module first (see `stripTopModulePrefix`), then zero or more
 * nested instances below it (e.g. `u_controller.controller_fsm_i`). The
 * top-level RTL elaboration's own `cells` only ever lists nets belonging to
 * the TOP module — a signal one or more instances deep is invisible there,
 * which is exactly why "Go to RTL" used to fail on anything but a
 * directly-top-level signal ("Couldn't find X in Y's RTL source" even
 * though X plainly exists).
 *
 * Walks the (already-stripped) scope one instance at a time instead: at
 * each level, find the instance cell matching that segment's name, fetch
 * *that* instance's own elaboration (same `--keep-hierarchy` Yosys run the
 * server already did — this is a lookup into already-computed data, not a
 * fresh elaboration per level), and continue from there. `RtlSchematicPort.
 * logic`'s `parentModule` must be the *previous* level's own module name —
 * passing the constant top module for every level (an easy mistake to make,
 * since the URL/query only ever names the top module) would 404 past the
 * first nested level.
 *
 * A segment can legitimately have no matching instance cell: a `bind`
 * statement attaches a checker module (an SVA module bound onto RTL it
 * shouldn't have to know about) under its own named scope in the simulator's
 * VCD, but `rtl_logic.py` deliberately excludes any file containing a
 * `bind` (see its `_is_verification_harness_file`) — that scope was never
 * elaborated and never will be a real instance cell here. Crucially, `bind`
 * gives the checker direct access to the *bound-onto* module's own internal
 * signals without redeclaring them, so the net the operator actually wants
 * still lives in whichever module was most recently and successfully
 * resolved — stopping the descent there and searching from there is the
 * correct behavior, not a failure. Only truly running out of matching
 * segments partway through a *real* (non-bind) hierarchy would misfire this
 * way, and even then the result is "search one level higher than asked,"
 * not "signal not found."
 */
export async function resolveScopeCells(
  rtlSchematic: RtlSchematicPort,
  projectId: string,
  topModule: string,
  topCells: readonly RtlLogicCell[],
  scope: string,
): Promise<ScopeResolution> {
  const segments = stripTopModulePrefix(scope, topModule).split('.').filter(Boolean);
  let cells = topCells;
  let currentModule = topModule;

  for (let depth = 0; depth < segments.length; depth++) {
    const segment = segments[depth];
    const instanceCell = cells.find((cell) => cell.symbol === 'instance' && cell.name === segment);
    if (!instanceCell) break;
    const result = await rtlSchematic.logic({
      projectId,
      module: topModule,
      instanceCellId: instanceCell.id,
      // Omitted at depth 0, where the cell already lives directly in
      // `topModule` — matches how `RtlSchematicViewPage`'s own `expandCell`
      // threads this same field. Tracked by depth, not by comparing module
      // names, since a recursively-instantiated module could legitimately
      // share `topModule`'s own name two levels down.
      ...(depth > 0 ? { parentModule: currentModule } : {}),
    });
    if (!result.ok) break;
    cells = result.value.cells;
    currentModule = result.value.module;
  }

  return { cells, module: currentModule };
}

/** Safety backstop against a pathological hierarchy (or a bug in this
 * function) looping forever — set far above any real design's own instance
 * count, so it never trips in ordinary use. */
const MAX_INSTANCE_SEARCH_CALLS = 500;

/**
 * Finds any instance of `targetModule` anywhere under `topModule`'s own
 * hierarchy and returns that instance's own elaborated cells.
 *
 * Exists because a module can't always be elaborated as its own `-top`: one
 * with a mandatory parameter (no usable default) only resolves once a real
 * top has actually instantiated it with concrete values, so calling
 * `rtlSchematic.logic({ module: targetModule })` directly 404s with
 * "module not found" even though the module plainly exists — confirmed
 * against `cv32e40x_controller_fsm` (a real-world example: it takes several
 * such parameters). Walking down from a real, fully-parameterized top
 * sidesteps this entirely, the same reason `resolveScopeCells` above never
 * elaborates a bare module name directly either — the difference is that
 * caller already has a *specific* instance path (a waveform signal's own
 * `scope`); this one is a plain, editor-side "which module is this signal
 * declared in" lookup with no such path, so it searches for *any* matching
 * instance instead of walking one specific, already-known one.
 *
 * Breadth-first, one hierarchy level at a time: an instance cell's own
 * `detail` field is already its module type (no fetch needed to check it —
 * see `rtl_logic.py`'s `_module_type_of`), so a level only costs a real
 * `rtlSchematic.logic` call for each instance it needs to descend *into*,
 * whether that's because its type is the target or because it isn't and the
 * search needs to keep looking inside it. Each module type is only
 * expanded once even if instantiated many times (`visited`), since sibling
 * instances of the same type have structurally identical cells to search.
 */
export async function findModuleInstance(
  rtlSchematic: RtlSchematicPort,
  projectId: string,
  topModule: string,
  topCells: readonly RtlLogicCell[],
  targetModule: string,
): Promise<ScopeResolution | null> {
  if (topModule === targetModule) return { cells: topCells, module: topModule };

  interface Level {
    readonly cells: readonly RtlLogicCell[];
    readonly module: string;
    /** Whether `module` is `topModule` itself — tracked explicitly rather
     * than compared by name, for the same reason `resolveScopeCells` does:
     * a recursively-instantiated module could legitimately share
     * `topModule`'s own name two levels down. */
    readonly isTop: boolean;
  }

  let frontier: readonly Level[] = [{ cells: topCells, module: topModule, isTop: true }];
  const visited = new Set<string>([topModule]);
  let calls = 0;

  while (frontier.length > 0 && calls < MAX_INSTANCE_SEARCH_CALLS) {
    const next: Level[] = [];
    for (const level of frontier) {
      for (const instanceCell of level.cells) {
        if (instanceCell.symbol !== 'instance') continue;
        const childType = instanceCell.detail;
        const isTarget = childType === targetModule;
        if (!isTarget) {
          if (visited.has(childType)) continue;
          visited.add(childType);
        }

        calls++;
        const result = await rtlSchematic.logic({
          projectId,
          module: topModule,
          instanceCellId: instanceCell.id,
          ...(level.isTop ? {} : { parentModule: level.module }),
        });
        if (!result.ok) continue;
        if (isTarget) return { cells: result.value.cells, module: result.value.module };
        next.push({ cells: result.value.cells, module: result.value.module, isTop: false });
        if (calls >= MAX_INSTANCE_SEARCH_CALLS) break;
      }
      if (calls >= MAX_INSTANCE_SEARCH_CALLS) break;
    }
    frontier = next;
  }

  return null;
}
