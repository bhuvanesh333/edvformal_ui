/** A workspace is the on-disk container chosen in the launcher screen. */
export interface Workspace {
  readonly id: string;
  readonly name: string;
  /** Absolute directory holding sources, formal setup and proof results. */
  readonly path: string;
  readonly topModule: string;
  readonly mode: string;
  readonly fileCount: number;
  readonly projectCount: number;
  /** ISO-8601 timestamp of the last open. */
  readonly lastOpenedAt: string;
}

/**
 * What creating a workspace needs.
 *
 * No location: the server decides where workspaces live
 * (`EDVF_WORKSPACE_ROOT`) and returns the resolved path, so a path typed in the
 * UI would either be ignored or point somewhere the server refuses.
 */
export interface CreateWorkspaceRequest {
  readonly name: string;
  readonly topModule?: string;
}

/** Filesystem-safe slug used for the workspace directory name. */
export const toWorkspaceSlug = (raw: string): string =>
  raw
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\w.-]/g, '') || 'workspace';

/** Where a workspace of this name sits under a given root. */
export const resolveWorkspacePath = (location: string, name: string): string =>
  `${location.replace(/\/+$/, '')}/${toWorkspaceSlug(name)}`;

/**
 * A project directory scaffolded inside a workspace (`props/`, `design/`, `run/`).
 *
 * Distinct from the `Project` model in `project.ts`, which represents the
 * *elaborated* design database of whichever project is currently open. This is
 * the lighter-weight resource used to create and list projects before one is
 * opened.
 */
export interface ProjectSummary {
  readonly id: string;
  readonly name: string;
  readonly directoryName: string;
  readonly slug: string;
  readonly description: string | null;
  readonly status: 'draft' | 'active' | 'archived';
  readonly topModule: string | null;
  /** Absolute directory on the server. */
  readonly path: string;
  readonly workspaceId: string;
  /** ISO timestamp of the project's last change — shown in the picker so an
   * operator with several drafts can tell which one is current. */
  readonly updatedAt: string;
  /** Total size of the project directory on disk. */
  readonly sizeBytes: number;
}

export interface CreateProjectRequest {
  readonly name: string;
  readonly description?: string;
  readonly topModule?: string;
}
