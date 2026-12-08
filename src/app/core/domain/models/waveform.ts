import type { VcdSignal } from './vcd';
import type { VcdComparisonOperator, VcdComparisonSummary, VcdComparisonUnknownPolicy } from './vcd';

/** Radix a value is displayed in. */
export type SignalRadix = 'hex' | 'decimal' | 'binary' | 'ascii';

export interface WaveformViewport {
  readonly start: bigint;
  readonly end: bigint;
}

/** One row of the hierarchy browser: a scope, or a signal inside one. */
export interface HierarchyRow {
  readonly key: string;
  readonly label: string;
  readonly depth: number;
  readonly kind: 'scope' | 'signal';
  readonly expanded?: boolean;
  readonly signal?: VcdSignal;
}

/**
 * A drawn row. A bus contributes one row for the vector plus, when expanded,
 * one per bit — hence `bit`/`vectorIndex` rather than a plain signal list.
 */
export interface WaveformTrack {
  readonly key: string;
  readonly signal: VcdSignal;
  /** Declared bit number, e.g. 3 in `data[3]`. Null for the whole vector. */
  readonly bit: number | null;
  /** Position within the normalised msb-first value string. */
  readonly vectorIndex: number | null;
}

export type TransitionSearchMode = 'transition' | 'rising' | 'falling' | 'value';

export interface WaveformBookmark {
  readonly id: string;
  /** Decimal tick string; JSON cannot carry a bigint. */
  readonly time: string;
  readonly label: string;
  readonly annotation: string;
  readonly color: string;
}

/**
 * One A/B measurement pair, numbered from 1: A1/B1, A2/B2, and so on.
 *
 * `b` stays null between the click that opens a pair and the click that closes
 * it, so a half-finished pair is a normal state rather than an error.
 */
export interface MarkerPair {
  readonly id: string;
  readonly index: number;
  readonly a: bigint;
  readonly b: bigint | null;
}

/** Serialised form of a marker pair; times are decimal tick strings. */
export interface StoredMarkerPair {
  readonly index: number;
  readonly a: string;
  readonly b: string | null;
}

export interface MarkerHandle {
  readonly pairId: string;
  readonly side: 'a' | 'b';
  readonly label: string;
  readonly time: bigint;
}

export interface MarkerReadout {
  readonly id: string;
  readonly index: number;
  readonly aLabel: string;
  readonly bLabel: string;
  readonly deltaLabel: string;
  readonly frequencyLabel: string;
  readonly complete: boolean;
}

/**
 * A group holds *references* to signals, never the signals themselves. The same
 * signal may appear in any number of groups, and deleting a group never touches
 * the underlying nets.
 *
 * Groups nest to any depth but are stored flat with a parent pointer: every
 * mutation (rename, reorder, reparent, delete) is then a single pass over one
 * list, and a persisted layout stays a flat array whose entries validate
 * independently.
 */
export interface SignalGroup {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  /** Containing group, or null for a top-level group. */
  readonly parentId: string | null;
  /** Ordered signal references; order is user-controlled by drag and drop. */
  readonly signalIds: readonly number[];
  readonly expanded: boolean;
  readonly visible: boolean;
}

/** A group resolved into the tree the panel and canvas walk. */
export interface SignalGroupNode extends SignalGroup {
  /** 0 for a top-level group, 1 for its subgroups, and so on. */
  readonly depth: number;
  readonly children: readonly SignalGroupNode[];
}

/** Assigned round-robin so new groups stay visually distinguishable. */
export const SIGNAL_GROUP_COLORS: readonly string[] = [
  '#4f8cff',
  '#f59e0b',
  '#22c55e',
  '#e879f9',
  '#06b6d4',
  '#fb7185',
  '#a78bfa',
  '#84cc16',
  '#f97316',
  '#2dd4bf',
];

export type WaveformComparisonSource = 'primary' | 'reference';

/** A portable pairwise rule. Several rules together form a comparison workspace. */
export interface WaveformComparisonRule {
  readonly id: string;
  readonly name: string;
  readonly leftSignalPath: string;
  readonly rightSource: WaveformComparisonSource;
  readonly rightSignalPath: string;
  readonly operation: VcdComparisonOperator;
  readonly unknownPolicy: VcdComparisonUnknownPolicy;
  /** Binary mask; zero bits are excluded from equality and statistics. */
  readonly mask: string;
  /** Shift of the right-hand trace, in primary-session ticks. */
  readonly rightOffset: number;
  readonly enabled: boolean;
}

export interface WaveformComparisonAnalysis {
  readonly transitions: ReadonlyArray<readonly [string, string]>;
  readonly summary: VcdComparisonSummary;
}

export interface StoredWaveformGroup {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly parentId?: string | null;
  readonly signalPaths: readonly string[];
  readonly expanded: boolean;
  readonly visible: boolean;
}

/**
 * Persisted viewer layout.
 *
 * Signals are stored by **path**, not by numeric id: ids are assigned in
 * declaration order by whichever engine parsed the file, so a re-run that adds
 * a signal would silently renumber everything and a saved layout would restore
 * the wrong traces.
 */
export interface StoredWaveformLayout {
  readonly version: 1;
  readonly signalPaths: readonly string[];
  readonly groups: readonly StoredWaveformGroup[];
  readonly expandedBusPaths: readonly string[];
  /** Per-signal overrides only; signals absent here follow `commonRadix`. */
  readonly radixByPath: Readonly<Record<string, SignalRadix>>;
  readonly commonRadix?: SignalRadix;
  readonly viewport: { readonly start: string; readonly end: string };
  readonly cursorTime: string | null;
  readonly markerPairs?: readonly StoredMarkerPair[];
  readonly comparisons?: readonly WaveformComparisonRule[];
  readonly comparisonReferencePath?: string | null;
}

/** Portable waveform configuration. Compatible with Edva_ui's RC files. */
export interface WaveformRcFile {
  readonly kind: 'edva-waveform-rc';
  readonly version: 1;
  readonly sourcePath: string;
  readonly sourceKey?: string;
  readonly savedAt: string;
  readonly layout: StoredWaveformLayout;
  readonly bookmarks: readonly WaveformBookmark[];
}

export type RendererPreference = 'auto' | 'webgl2' | 'canvas2d';
export type RendererMode = 'webgl2' | 'canvas2d';
