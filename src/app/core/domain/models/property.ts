import type { ProofStatus, PropertyKind } from '../enums';

/** A single formal property (assert / assume / cover) bound to a design instance. */
export interface FormalProperty {
  readonly id: string;
  readonly name: string;
  /** Owning instance path, e.g. `u_fifo`. */
  readonly instance: string;
  readonly module: string;
  readonly kind: PropertyKind;
  readonly status: ProofStatus;
  /** Proof bound reached, or `null` for unbounded/full proofs. */
  readonly bound: number | null;
  /** Engine label with job count, e.g. `Hp (3)`. */
  readonly engine: string;
  /** Wall-clock seconds; negative means "still running for N seconds". */
  readonly elapsedSeconds: number;
  readonly isRunning: boolean;
  readonly traceCount: number;
  /** Trace-reduction tags, e.g. `QT` (QuietTrace), `TM` (Trace Minimizer). */
  readonly tags: readonly string[];
  readonly isDisabled: boolean;
  /** Raw SVA text for the detail pane. */
  readonly sva?: string;
}

/** Properties grouped by owning instance, as rendered in the property table. */
export interface PropertyGroup {
  readonly instance: string;
  readonly module: string;
  readonly properties: readonly FormalProperty[];
}

export interface PropertySummary {
  readonly total: number;
  readonly proven: number;
  readonly falsified: number;
  readonly bounded: number;
  readonly undetermined: number;
  readonly running: number;
  readonly errored: number;
  readonly conclusive: number;
}

export interface PropertyFilter {
  /** Free-text match against `instance.name`. */
  readonly query: string;
  /** `null` means "All". */
  readonly status: ProofStatus | null;
}

export const EMPTY_PROPERTY_FILTER: PropertyFilter = {
  query: '',
  status: null,
};

export const propertyFullName = (property: FormalProperty): string => `${property.instance}.${property.name}`;
