import type { LogLevel, ProofStatus } from '../enums';

/** A ProofGrid worker thread. */
export interface ProofThread {
  readonly id: string;
  readonly target: string;
  readonly status: ProofStatus;
  readonly engineMode: string;
  readonly completed: number;
  readonly total: number;
  readonly elapsedSeconds: number;
}

/** A single engine job inside a proof thread. */
export interface EngineJob {
  readonly id: string;
  readonly engine: string;
  readonly mode: string;
  readonly pid: string | null;
  readonly status: ProofStatus;
  readonly depth: number | null;
}

/** Live run telemetry rendered by the status bar. */
export interface ProofRunStatus {
  readonly isRunning: boolean;
  readonly propertyCount: number;
  readonly jobsActive: number;
  readonly jobsTotal: number;
  readonly licensesUsed: number;
  readonly licensesTotal: number;
  readonly conclusive: number;
  readonly engineSummary: string;
  readonly elapsedSeconds: number;
  readonly memoryBytes: number;
  /** Fractions of the segmented progress bar; each in [0, 1]. */
  readonly progress: ProofProgressBreakdown;
}

export interface ProofProgressBreakdown {
  readonly proven: number;
  readonly falsified: number;
  readonly undetermined: number;
  readonly running: number;
}

export interface ConsoleLine {
  readonly id: string;
  readonly level: LogLevel;
  readonly timestamp: string | null;
  readonly message: string;
  /** Optional navigation target for clickable log lines. */
  readonly link?: { readonly screenId: string; readonly label: string };
}

export interface TclSession {
  readonly id: string;
  readonly name: string;
  readonly state: 'active' | 'idle' | 'running';
}

/** Proof-structure (assume-guarantee decomposition) graph node. */
export interface ProofStructureNode {
  readonly id: string;
  readonly label: string;
  readonly role: 'goal' | 'assume' | 'guarantee';
  readonly status: ProofStatus;
  /** Normalised layout coordinates in [0, 1]. */
  readonly x: number;
  readonly y: number;
}

export interface ProofStructureEdge {
  readonly from: string;
  readonly to: string;
}

export interface ProofStructureGraph {
  readonly nodes: readonly ProofStructureNode[];
  readonly edges: readonly ProofStructureEdge[];
}
