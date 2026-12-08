/**
 * Validates a workspace or project name against the same rules
 * edvformal_server enforces server-side (`safe_directory_name` in
 * `app/services/filesystem.py`): the name becomes a directory on disk, so
 * whatever the user types must survive as one — this is checked in the form,
 * not discovered from a 422 after a round trip.
 *
 * Deliberately validates rather than silently mangling: a name with an
 * unsupported character is rejected with a specific reason, not stripped down
 * to whatever happens to remain.
 */

export interface NameValidation {
  readonly valid: boolean;
  /**
   * The directory name that would actually be created — the typed name with
   * spaces turned into underscores, matching the server's own normalization.
   * Present even when invalid, so a live preview can still show what a corrected
   * name would look like once the offending character is fixed.
   */
  readonly directoryName: string;
  /** Present only when `valid` is false. */
  readonly error?: string;
}

const MAX_NAME_LENGTH = 100;

/** A name may not start with the character class allowed elsewhere in it. */
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Names the server treats as noise when walking a directory (`.git`,
 * `node_modules`, …) and therefore refuses to create — see
 * `EDVF_FILES_IGNORE` in edvformal_server's README.
 */
const RESERVED_NAMES: ReadonlySet<string> = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  '__pycache__',
  '.venv',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
  '.DS_Store',
]);

export interface NameValidationOptions {
  /**
   * Reject a hyphen even though it's otherwise a perfectly good directory-name
   * character. A project name is written verbatim into `set_project <name>`
   * in the generated `run/run.tcl` (see `TclConfigBuilder.ts`) — `edvformal`
   * requires that argument to be a plain identifier and rejects a hyphen with
   * `set_project: name must be an identifier`, failing every run. A workspace
   * name never reaches a Tcl script, so it has no such constraint and this
   * should stay unset there.
   */
  readonly requireIdentifier?: boolean;
}

export function validateResourceName(raw: string, options: NameValidationOptions = {}): NameValidation {
  const trimmed = raw.trim();
  // Only the literal space is converted — matching the server's own
  // `name.strip().replace(" ", "_")` exactly, so what the preview shows is
  // what gets created.
  const directoryName = trimmed.replace(/ /g, '_');

  if (!trimmed) {
    return { valid: false, directoryName, error: 'A name is required.' };
  }
  if (directoryName.length > MAX_NAME_LENGTH) {
    return {
      valid: false,
      directoryName,
      error: `Name must be at most ${MAX_NAME_LENGTH} characters.`,
    };
  }
  if (directoryName === '.' || directoryName === '..' || /[/\\]/.test(directoryName)) {
    return {
      valid: false,
      directoryName,
      error: 'Name cannot contain path separators.',
    };
  }
  if (!NAME_PATTERN.test(directoryName)) {
    return {
      valid: false,
      directoryName,
      error:
        'Only letters, digits, dots, hyphens, and underscores are allowed, starting with a letter or digit.',
    };
  }
  if (options.requireIdentifier && directoryName.includes('-')) {
    return {
      valid: false,
      directoryName,
      error: 'Hyphens are not allowed in a project name — use an underscore instead.',
    };
  }
  if (RESERVED_NAMES.has(directoryName)) {
    return { valid: false, directoryName, error: 'That name is reserved.' };
  }

  return { valid: true, directoryName };
}
