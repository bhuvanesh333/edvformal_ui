import type {
  TclAppMode,
  TclConfig,
  TclFcvMode,
  TclFpvMode,
  TclPropertyKind,
  TclSolver,
} from '../domain/models/tcl';
import {
  createDefineEntry,
  createParameterEntry,
  createSourceEntry,
  createTaskEntry,
} from './TclConfigBuilder';

/** `{a b c}` (or a bare, unbraced token) → the space-joined items inside. */
const unbrace = (token: string): string => token.replace(/^\{|\}$/g, '').trim();

/** Splits a line into whitespace-separated tokens, treating a `{...}` group
 * — including one level of nested `{...}` sub-groups, which `bracePaths`
 * uses to protect a path containing a space — as a single token. */
const tokenize = (text: string): string[] => text.match(/\{(?:[^{}]|\{[^{}]*\})*\}|\S+/g) ?? [];

/**
 * Recovers the newline-joined path list `bracePaths` wrote from a `{...}`
 * token. A token with no nested `{...}` sub-groups is a legacy/hand-written
 * flat list (e.g. `{fifo.sv ctrl.sv}`) and is returned untouched — same as
 * plain `unbrace` — so existing scripts don't get reformatted on load.
 */
const unbracePathList = (token: string): string => {
  const inner = unbrace(token);
  if (!inner.includes('{')) return inner;
  const entries = inner.match(/\{[^}]*\}|\S+/g) ?? [];
  return entries.map(unbrace).join('\n');
};

/**
 * Recovers a `TclConfig` (minus `filename`) from the wrapper script text
 * `TclConfigBuilder` itself generates.
 *
 * This is a best-effort reader for the one grammar the generator screen's own
 * "Create / Update Script" writes — one command per line, braces only around
 * multi-word lists — not a general Tcl parser. Lines it doesn't recognise
 * (including ones the operator hand-added) are preserved verbatim in
 * `extraScript` rather than dropped, so round-tripping through the generator
 * doesn't quietly lose them.
 */
export function parseTclConfig(text: string): Partial<TclConfig> {
  const config: {
    workdir?: string;
    project?: string;
    appMode?: TclAppMode;
    sources: ReturnType<typeof createSourceEntry>[];
    addFiles: string[];
    defines: ReturnType<typeof createDefineEntry>[];
    topModule?: string;
    parameters: ReturnType<typeof createParameterEntry>[];
    clockName?: string;
    resetName?: string;
    resetActiveLow?: boolean;
    fpvMode?: TclFpvMode;
    depth?: number | null;
    coverCheck?: boolean;
    coverDepth?: number | null;
    propertyKind?: TclPropertyKind;
    solver?: TclSolver;
    tasks: ReturnType<typeof createTaskEntry>[];
    currentTask?: string;
    jobs?: string;
    timeout?: string;
    propertyTimeout?: number | null;
    cache?: boolean;
    debugArtifacts?: boolean;
    keepOutput?: boolean;
    fcvMode?: TclFcvMode;
    extractOnly?: boolean;
    connectivityFile?: string;
    version?: string;
    rtlName?: string;
    dryRun?: boolean;
    reportResults?: boolean;
  } = { sources: [], addFiles: [], defines: [], parameters: [], tasks: [] };

  const extraLines: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === 'clear -all' || line === 'report_results') {
      if (line === 'report_results') config.reportResults = true;
      continue;
    }

    let m: RegExpMatchArray | null;

    if ((m = /^set_workdir\s+(\S+)$/.exec(line))) config.workdir = m[1];
    else if ((m = /^set_project\s+(\S+)$/.exec(line))) config.project = m[1];
    else if ((m = /^set_appmode\s+(FPV|FCV)$/.exec(line))) config.appMode = m[1] as TclAppMode;
    else if (line.startsWith('analyze ')) {
      // Tokenized rather than one big regex: `-f`'s argument can be the last
      // (or only) token on the line, with no trailing bare path list after
      // it, which a regex anchored on "the last token is always paths" can't
      // tell apart from an actual path.
      const tokens = tokenize(line).slice(1);
      let format = '';
      let type = '';
      let incdir = '';
      let define = '';
      let undefine = '';
      let fileList = '';
      let pathsToken = '';
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token === '-format') format = tokens[++i] ?? '';
        else if (token === '-type') type = tokens[++i] ?? '';
        else if (token === '-incdir') incdir = tokens[++i] ?? '';
        else if (token === '-define') define = tokens[++i] ?? '';
        else if (token === '-undefine') undefine = tokens[++i] ?? '';
        else if (token === '-f') fileList = tokens[++i] ?? '';
        else pathsToken = token;
      }
      if (format && type) {
        config.sources.push(
          createSourceEntry({
            type: type as TclConfig['sources'][number]['type'],
            format,
            paths: pathsToken ? unbracePathList(pathsToken) : '',
            incdir: incdir ? unbrace(incdir) : '',
            define: define ? unbrace(define) : '',
            undefine: undefine ? unbrace(undefine) : '',
            fileList: fileList ? unbracePathList(fileList) : '',
          }),
        );
      } else {
        extraLines.push(line);
      }
    } else if ((m = /^add_files\s+(\{(?:[^{}]|\{[^{}]*\})*\}|\S+)$/.exec(line))) {
      config.addFiles.push(...unbracePathList(m[1]).split('\n'));
    } else if ((m = /^set_define\s+(\S+)\s+(\S+)$/.exec(line))) {
      config.defines.push({ ...createDefineEntry(), name: m[1], value: m[2] });
    } else if ((m = /^unset_define\s+(\S+)$/.exec(line))) {
      config.defines.push({ ...createDefineEntry(), name: m[1], value: '' });
    } else if ((m = /^elaborate\s+-top\s+(\S+)(?:\s+-parameter\s+\{([^}]*)\})?$/.exec(line))) {
      config.topModule = m[1];
      if (m[2]) {
        const tokens = m[2].trim().split(/\s+/);
        for (let i = 0; i + 1 < tokens.length; i += 2) {
          config.parameters.push({
            ...createParameterEntry(),
            name: tokens[i],
            value: tokens[i + 1],
          });
        }
      }
    } else if ((m = /^create_clock\s+(\S+)$/.exec(line))) config.clockName = m[1];
    else if ((m = /^create_reset\s+(\S+)(?:\s+-(low|high))?$/.exec(line))) {
      config.resetName = m[1];
      // A bare `create_reset <name>` (no flag) is a legacy line from before
      // `-high` was written explicitly — it always meant active-high.
      config.resetActiveLow = m[2] === 'low';
    } else if ((m = /^set_fpv_mode\s+(bounded_proof|full_proof)$/.exec(line)))
      config.fpvMode = m[1] as TclFpvMode;
    else if ((m = /^set_depth\s+(\d+)$/.exec(line))) config.depth = Number(m[1]);
    else if (line === 'set_cover_check on') config.coverCheck = true;
    else if ((m = /^set_cover_depth\s+(\d+)$/.exec(line))) config.coverDepth = Number(m[1]);
    else if ((m = /^set_property_kind\s+(all|assert|cover)$/.exec(line)))
      config.propertyKind = m[1] as TclPropertyKind;
    else if ((m = /^set_solver\s+(\S+)$/.exec(line))) config.solver = m[1] as TclSolver;
    else if ((m = /^set_fcv_mode\s+(check|extraction)(\s+-extract_only)?$/.exec(line))) {
      config.fcvMode = m[1] as TclFcvMode;
      config.extractOnly = Boolean(m[2]);
    } else if ((m = /^set_connectivity_file\s+(\S+)$/.exec(line))) config.connectivityFile = m[1];
    else if ((m = /^set_version\s+(\S+)$/.exec(line))) config.version = m[1];
    else if ((m = /^set_rtl_name\s+(\S+)$/.exec(line))) config.rtlName = m[1];
    else if ((m = /^create_task\s+(\S+)(?:\s+-tags\s+(\{[^}]*\}|\S+))?$/.exec(line))) {
      config.tasks.push({
        ...createTaskEntry(),
        name: m[1],
        tags: m[2] ? unbrace(m[2]) : '',
      });
    } else if ((m = /^current_task\s+(\S+)$/.exec(line))) config.currentTask = m[1];
    else if ((m = /^set_jobs\s+(\S+)$/.exec(line))) config.jobs = m[1];
    else if ((m = /^set_timeout\s+(\S+)$/.exec(line))) config.timeout = m[1];
    else if ((m = /^set_property_timeout\s+(\d+)$/.exec(line))) config.propertyTimeout = Number(m[1]);
    else if (line === 'set_cache on') config.cache = true;
    else if (line === 'set_debug_artifacts on') config.debugArtifacts = true;
    else if (line === 'set_keep_output on') config.keepOutput = true;
    else if (line === 'run_formal' || line === 'run_formal -dry_run')
      config.dryRun = line.endsWith('-dry_run');
    else extraLines.push(line);
  }

  const { sources, addFiles, defines, parameters, tasks, ...scalars } = config;
  return {
    ...scalars,
    ...(sources.length > 0 && { sources }),
    ...(addFiles.length > 0 && { addFiles: addFiles.join('\n') }),
    ...(defines.length > 0 && { defines }),
    ...(parameters.length > 0 && { parameters }),
    ...(tasks.length > 0 && { tasks }),
    ...(extraLines.length > 0 && { extraScript: extraLines.join('\n') }),
  };
}
