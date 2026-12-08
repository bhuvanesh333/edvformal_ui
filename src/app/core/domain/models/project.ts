import type { SourceFileKind } from '../enums';

/** The elaborated design under verification. */
export interface Project {
  readonly id: string;
  /** Project database name, e.g. `soc_top`. */
  readonly name: string;
  /** Absolute project root. */
  readonly root: string;
  readonly topModule: string;
  /** Revision label used by the regression diff, e.g. `#214`. */
  readonly revision: string;
}

export interface SourceFile {
  readonly id: string;
  readonly name: string;
  /** Path relative to `Project.root`. */
  readonly path: string;
  readonly kind: SourceFileKind;
  /** True for the file declaring the top module. */
  readonly isTop: boolean;
  readonly lineCount: number;
  readonly sizeBytes: number;
  /** Properties bound to this file after elaboration, when known. */
  readonly boundProperties?: number;
  /** Elaboration produced a warning for this file. */
  readonly hasWarning: boolean;
}

export interface ProjectFileStats {
  readonly files: number;
  readonly lines: number;
  readonly boundProperties: number;
}

export const computeFileStats = (files: readonly SourceFile[]): ProjectFileStats => ({
  files: files.length,
  lines: files.reduce((sum, f) => sum + f.lineCount, 0),
  boundProperties: files.reduce((sum, f) => sum + (f.boundProperties ?? 0), 0),
});

/** Design hierarchy node used by the source browser and schematic COI views. */
export interface HierarchyNode {
  readonly id: string;
  readonly label: string;
  readonly nodeKind: 'module' | 'instance' | 'signal' | 'flop' | 'port';
  readonly moduleType?: string;
  readonly children?: readonly HierarchyNode[];
}
