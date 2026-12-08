/**
 * Minimal shape of a Yosys `write_json` netlist — only the fields
 * `netlistsvg` actually reads. Net "bits" are shared integer ids: two ports
 * or cell connections carrying the same bit id are the same wire.
 */
export interface YosysPort {
  readonly direction: 'input' | 'output';
  readonly bits: readonly (number | string)[];
}

export interface YosysCell {
  readonly type: string;
  readonly port_directions: Readonly<Record<string, 'input' | 'output'>>;
  readonly connections: Readonly<Record<string, readonly (number | string)[]>>;
  readonly hide_name?: 0 | 1;
}

export interface YosysNetname {
  readonly bits: readonly (number | string)[];
  readonly hide_name?: 0 | 1;
}

export interface YosysModule {
  readonly ports: Readonly<Record<string, YosysPort>>;
  readonly cells: Readonly<Record<string, YosysCell>>;
  /** Every named wire in the module, keyed by its HDL name — includes
   * internal signals, not just ports. Used to recover a real signal name
   * for cells the rendering skin has no icon for (see `friendlyCellLabels`). */
  readonly netnames?: Readonly<Record<string, YosysNetname>>;
}

export interface YosysNetlist {
  readonly modules: Readonly<Record<string, YosysModule>>;
}

/** A property's netlist, plus which of its ports are the signals the
 * property's own SVA text references — the backend's cone-of-influence seed,
 * echoed back so the UI can highlight them distinctly from the rest of the
 * cone. Empty when nothing could be resolved to a real port (e.g. the
 * property only references a named `property`/`sequence` declaration). */
export interface PropertyNetlist extends YosysNetlist {
  readonly seedSignals: readonly string[];
  /** True if `modules` is a real yosys-selected cone of influence around
   * `seedSignals` (safe to highlight every wire in it as "connected to this
   * property"); false if it's the unscoped whole module (nothing to seed a
   * cone with, or the seeded selection came back empty) — highlighting
   * "everything" there would just highlight the whole diagram regardless of
   * relevance, so the UI should not. */
  readonly scoped: boolean;
  /** The property's own SVA text, whatever the backend actually resolved
   * and used to seed the cone — undefined when nothing could be resolved. */
  readonly definition?: string;
}
