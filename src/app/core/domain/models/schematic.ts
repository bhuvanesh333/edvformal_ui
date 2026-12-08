/**
 * RTL schematic data contract and diagram model.
 *
 * The engine types mirror `Edva_ui`'s `ElectronRtlSchematicApi`, which fronted
 * Slang (connectivity) and Yosys (elaborated logic cells) as child processes.
 * Neither tool can run in a browser, so these arrive from a fixture today and
 * from `edvformal_server` once it exposes them — the diagram layer above does
 * not care which.
 */

export interface RtlSourceLocation {
  readonly path: string;
  readonly line: number;
  readonly column?: number;
}

export interface RtlPort {
  readonly name: string;
  readonly direction: 'input' | 'output' | 'inout';
  /** Design bit identifiers this port carries; drives net resolution. */
  readonly bits: readonly string[];
}

export interface RtlConnection extends RtlPort {
  /** The instance port this connection binds. */
  readonly port: string;
}

export interface RtlInstance {
  readonly id: string;
  readonly name: string;
  readonly moduleType: string;
  readonly source: RtlSourceLocation | null;
  readonly connections: readonly RtlConnection[];
}

export interface RtlNet {
  readonly name: string;
  readonly bits: readonly string[];
}

export type RtlDependencyKind = 'continuous' | 'combinational' | 'register' | 'latch';

/** How an output port depends on input ports, from HDL analysis. */
export interface RtlDependency {
  readonly output: string;
  readonly kind: RtlDependencyKind;
  readonly inputs: readonly string[];
  readonly source: RtlSourceLocation | null;
}

export interface RtlModule {
  readonly name: string;
  readonly source: RtlSourceLocation | null;
  readonly ports: readonly RtlPort[];
  readonly instances: readonly RtlInstance[];
  readonly nets: readonly RtlNet[];
  /** Absent for an unresolved leaf, which stays a conservative black box. */
  readonly dependencies?: readonly RtlDependency[];
}

export interface RtlDesign {
  readonly engine: 'slang' | 'fixture';
  readonly topModule: string;
  readonly modules: readonly RtlModule[];
  readonly warnings: readonly string[];
}

/** The symbol a Yosys cell is drawn as in the logic view. */
export type RtlLogicSymbol =
  | 'mux'
  | 'register'
  | 'arithmetic'
  | 'gate'
  | 'compare'
  | 'shift'
  | 'instance'
  | 'generic';

export interface RtlLogicPin {
  /** The Yosys pin name, which identifies the pin: `A`, `S`, `ALOAD`. */
  readonly name: string;
  /** How that pin is drawn: a multiplexer's `S` reads as `sel`. */
  readonly label: string;
  readonly direction: 'input' | 'output';
  readonly bits: number;
  /** The RTL net wired to this pin, or null when Yosys generated the wire. */
  readonly net: string | null;
  /** Set instead of `net` when the pin is tied to a literal. */
  readonly constant: string | null;
}

export interface RtlLogicCell {
  readonly id: string;
  /** The signal the cell drives, when the RTL named it. */
  readonly name: string | null;
  /** The HDL line the cell came from, ready to print. */
  readonly statement: string | null;
  /** Drawn inside the symbol: an operator glyph, a register kind or a name. */
  readonly label: string;
  readonly detail: string;
  /** The Yosys cell type, such as `$mux` or `$aldff`. */
  readonly type: string;
  readonly symbol: RtlLogicSymbol;
  readonly pins: readonly RtlLogicPin[];
  readonly source: RtlSourceLocation | null;
}

export interface RtlLogicPort {
  readonly id: string;
  readonly name: string;
  readonly direction: 'input' | 'output' | 'inout';
  readonly bits: number;
}

export interface RtlLogicConnection {
  readonly id: string;
  readonly net: string | null;
  readonly bits: number;
  readonly source: string;
  readonly sourcePin: string;
  readonly target: string;
  readonly targetPin: string;
}

/** One module elaborated to RTL cells: multiplexers, registers and gates. */
export interface RtlLogic {
  readonly module: string;
  readonly ports: readonly RtlLogicPort[];
  readonly cells: readonly RtlLogicCell[];
  readonly connections: readonly RtlLogicConnection[];
  readonly warnings: readonly string[];
}

/* ---------------------------- diagram model ---------------------------- */

/**
 * One drawn block. The connectivity view fills these from the module
 * hierarchy and the logic view from Yosys cells, so both share the layout,
 * routing, panning and minimap that operate on them.
 */
export interface DiagramNode {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly kind: 'port' | 'instance' | 'cell';
  readonly direction?: string;
  readonly moduleType?: string;
  readonly symbol?: RtlLogicSymbol;
  readonly cellType?: string;
  readonly cellName?: string;
  readonly statement?: string;
  readonly source: RtlSourceLocation | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly pins: readonly DiagramPin[];
}

export interface DiagramPin {
  readonly id: string;
  /** The port declared on the block, printed inside it. */
  readonly name: string;
  /** The net wired to that port, printed outside it. */
  readonly net: string;
  readonly direction: 'input' | 'output' | 'inout';
  readonly bits: number;
  /** `'bottom'` is only ever a mux's own `sel` pin — visually distinct from
   * the data inputs it selects between, entering from underneath rather
   * than alongside them on the left. */
  readonly side: 'left' | 'right' | 'bottom';
  readonly x: number;
  readonly y: number;
}

export interface DiagramEdge {
  readonly id: string;
  /** Null for a wire the RTL never named; drawn unlabelled. */
  readonly net: string | null;
  readonly source: string;
  readonly target: string;
  readonly sourcePinId?: string;
  readonly targetPinId?: string;
  /** The design bits this wire carries, when the engine resolves them. */
  readonly bits?: readonly string[];
  readonly path: string;
}

export interface DiagramLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly DiagramNode[];
  readonly edges: readonly DiagramEdge[];
  readonly transitions?: readonly PinTransition[];
}

/** How a signal may cross one block, from an input pin to an output pin. */
export interface PinTransition {
  readonly nodeId: string;
  readonly inputPinId: string;
  readonly outputPinId: string;
  readonly inputBits: readonly string[];
  readonly outputBits: readonly string[];
  readonly sequential: boolean;
}

export type TraceDirection = 'upstream' | 'downstream';

/** One level of the drill-down breadcrumb. */
export interface HierarchyLevel {
  readonly module: string;
  /** False while the module is shown as a black-box symbol. */
  readonly expanded: boolean;
  readonly selectedPinId?: string | null;
  readonly traceDirection?: TraceDirection | 'both' | null;
}

export const portNodeId = (name: string): string => `port:${name}`;
export const instanceNodeId = (id: string): string => `instance:${id}`;
export const modulePinId = (name: string): string => `module-pin:${name}`;
export const instancePinId = (instanceId: string, port: string): string =>
  `instance-pin:${instanceId}:${port}`;
export const logicPinId = (nodeId: string, pinName: string): string => `logic-pin:${nodeId}:${pinName}`;
