import type {
  TclConfig,
  TclDefineEntry,
  TclParameterEntry,
  TclSourceEntry,
  TclTaskEntry,
} from '../domain/models/tcl';

let idCounter = 0;
const nextId = (prefix: string): string => `${prefix}-${(++idCounter).toString(36)}`;

export const createSourceEntry = (partial: Partial<Omit<TclSourceEntry, 'id'>> = {}): TclSourceEntry => ({
  id: nextId('src'),
  type: partial.type ?? 'design',
  format: partial.format ?? 'sverilog',
  paths: partial.paths ?? '',
  incdir: partial.incdir ?? '',
  define: partial.define ?? '',
  undefine: partial.undefine ?? '',
  fileList: partial.fileList ?? '',
});

export const createDefineEntry = (): TclDefineEntry => ({
  id: nextId('def'),
  name: '',
  value: '',
});

export const createParameterEntry = (): TclParameterEntry => ({
  id: nextId('param'),
  name: '',
  value: '',
});

export const createTaskEntry = (): TclTaskEntry => ({
  id: nextId('task'),
  name: '',
  tags: '',
});

/** Baseline config, matching the doc's own "Basic FPV script" example. */
export const createDefaultTclConfig = (): TclConfig => ({
  filename: 'run/run.tcl',

  workdir: './work',
  project: '',
  appMode: 'FPV',

  sources: [createSourceEntry({ type: 'design' }), createSourceEntry({ type: 'property' })],
  addFiles: '',
  defines: [],

  topModule: '',
  parameters: [],
  clockName: 'clk',
  resetName: 'rst_n',
  resetActiveLow: true,

  fpvMode: 'bounded_proof',
  depth: 20,
  coverCheck: false,
  coverDepth: null,
  propertyKind: 'all',
  solver: 'auto',

  tasks: [],
  currentTask: '',

  jobs: 'auto',
  timeout: '3600',
  propertyTimeout: 600,
  cache: false,
  debugArtifacts: false,
  keepOutput: false,

  fcvMode: 'check',
  extractOnly: false,
  connectivityFile: '',
  version: '',
  rtlName: '',

  dryRun: false,
  reportResults: true,

  extraScript: '',
});

/** Space-separated file list → `{a b c}`, or `{a}` for a single path. */
const brace = (list: string): string => {
  const paths = list.replace(/\\/g, ' ').split(/\s+/).filter(Boolean);
  return `{${paths.join(' ')}}`;
};

/**
 * One path per line → `{a {b c} d}`. Wrapper commands (`analyze`, `add_files`)
 * re-split their `{...}` argument as a Tcl list, so an entry containing a
 * space (e.g. a directory named "Design Files") must be individually braced
 * or Tcl splits it into two list elements and the wrapper can't find the file.
 */
const bracePaths = (list: string): string => {
  const paths = list
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);
  return `{${paths.map((p) => (/\s/.test(p) ? `{${p}}` : p)).join(' ')}}`;
};

/**
 * `edvformal`'s own `set_project` argument must be a plain identifier — a
 * hyphen fails at run time with `EdvFormal error: set_project: name must be
 * an identifier`, even though a hyphen is a perfectly valid project name
 * otherwise (and a valid directory name — `resourceName.ts`'s
 * `requireIdentifier` option blocks a *new* project from picking one, but a
 * project created before that check existed can still have one). Sanitizing
 * here means a legacy hyphenated name regenerates a working script instead
 * of failing every run; the sanitized value doesn't need to match the
 * project's own directory name — `edvformal_server`'s results reader already
 * tolerates `run/work/<name>/` differing from the project's own directory
 * (see `tcl_run_output_dir`'s fallback scan).
 */
const toTclIdentifier = (name: string): string => name.replace(/[^A-Za-z0-9_]/g, '_');

/**
 * Builder that renders a `TclConfig` into the wrapper's Tcl script text.
 *
 * Mirrors `SbyConfigBuilder`'s line-builder pattern: one `append*` method per
 * command family, each using `pushIf` so a field only produces a line when
 * it's actually set, matching the wrapper's own "commands you don't call keep
 * their default" behaviour.
 */
export class TclConfigBuilder {
  private readonly lines: string[] = [];

  constructor(private readonly config: TclConfig) {}

  static from(config: TclConfig): TclConfigBuilder {
    return new TclConfigBuilder(config);
  }

  build(): string {
    this.lines.length = 0;
    this.appendSetup();
    this.appendSources();
    this.appendElaboration();
    if (this.config.appMode === 'FPV') this.appendFpv();
    else this.appendFcv();
    this.appendTasks();
    this.appendScheduling();
    this.appendExtra();
    this.appendExecution();
    return this.lines.join('\n');
  }

  private push(line = ''): void {
    this.lines.push(line);
  }

  private pushIf(condition: unknown, line: string): void {
    if (condition) this.push(line);
  }

  private appendSetup(): void {
    const c = this.config;
    this.push('clear -all');
    this.pushIf(c.workdir.trim(), `set_workdir ${c.workdir.trim()}`);
    this.pushIf(c.project.trim(), `set_project ${toTclIdentifier(c.project.trim())}`);
    this.push(`set_appmode ${c.appMode}`);
    this.push();
  }

  private appendSources(): void {
    const c = this.config;
    for (const source of c.sources) {
      if (!source.paths.trim() && !source.fileList.trim()) continue;

      let line = `analyze -format ${source.format} -type ${source.type}`;
      if (source.incdir.trim()) line += ` -incdir ${brace(source.incdir)}`;
      if (source.define.trim()) line += ` -define ${brace(source.define)}`;
      if (source.undefine.trim()) line += ` -undefine ${brace(source.undefine)}`;
      if (source.fileList.trim()) line += ` -f ${bracePaths(source.fileList)}`;
      if (source.paths.trim()) line += ` ${bracePaths(source.paths)}`;
      this.push(line);
    }

    if (c.addFiles.trim()) this.push(`add_files ${bracePaths(c.addFiles)}`);

    for (const define of c.defines) {
      if (!define.name.trim()) continue;
      this.push(
        define.value.trim()
          ? `set_define ${define.name.trim()} ${define.value.trim()}`
          : `unset_define ${define.name.trim()}`,
      );
    }
    this.push();
  }

  private appendElaboration(): void {
    const c = this.config;
    const params = c.parameters.filter((p) => p.name.trim());

    let elaborate = `elaborate -top ${c.topModule.trim() || '<TOP>'}`;
    if (params.length > 0) {
      elaborate += ` -parameter {${params.map((p) => `${p.name.trim()} ${p.value.trim()}`).join(' ')}}`;
    }
    this.push(elaborate);

    this.pushIf(c.clockName.trim(), `create_clock ${c.clockName.trim()}`);
    this.pushIf(
      c.resetName.trim(),
      `create_reset ${c.resetName.trim()} ${c.resetActiveLow ? '-low' : '-high'}`,
    );
    this.push();
  }

  private appendFpv(): void {
    const c = this.config;
    this.push(`set_fpv_mode ${c.fpvMode}`);
    // Only bounded proof has a bound to set — full proof runs until it
    // either proves or falsifies the property, so `set_depth` doesn't apply.
    this.pushIf(c.fpvMode === 'bounded_proof' && c.depth !== null, `set_depth ${c.depth}`);
    this.pushIf(c.coverCheck, 'set_cover_check on');
    this.pushIf(c.coverCheck && c.coverDepth !== null, `set_cover_depth ${c.coverDepth}`);
    this.pushIf(c.propertyKind !== 'all', `set_property_kind ${c.propertyKind}`);
    this.pushIf(c.solver !== 'auto', `set_solver ${c.solver}`);
    this.push();
  }

  private appendFcv(): void {
    const c = this.config;
    const extractOnlySuffix = c.fcvMode === 'extraction' && c.extractOnly ? ' -extract_only' : '';
    this.push(`set_fcv_mode ${c.fcvMode}${extractOnlySuffix}`);
    this.pushIf(c.connectivityFile.trim(), `set_connectivity_file ${c.connectivityFile.trim()}`);
    this.pushIf(c.version.trim(), `set_version ${c.version.trim()}`);
    this.pushIf(c.rtlName.trim(), `set_rtl_name ${c.rtlName.trim()}`);
    this.push();
  }

  private appendTasks(): void {
    const tasks = this.config.tasks.filter((t) => t.name.trim());
    if (tasks.length === 0) return;

    for (const task of tasks) {
      let line = `create_task ${task.name.trim()}`;
      if (task.tags.trim()) line += ` -tags ${brace(task.tags)}`;
      this.push(line);
    }
    this.pushIf(this.config.currentTask.trim(), `current_task ${this.config.currentTask.trim()}`);
    this.push();
  }

  private appendScheduling(): void {
    const c = this.config;
    this.pushIf(c.jobs.trim() && c.jobs.trim() !== 'auto', `set_jobs ${c.jobs.trim()}`);
    this.pushIf(c.jobs.trim() === 'auto', 'set_jobs auto');
    this.pushIf(c.timeout.trim(), `set_timeout ${c.timeout.trim()}`);
    this.pushIf(c.propertyTimeout !== null, `set_property_timeout ${c.propertyTimeout}`);
    this.pushIf(c.cache, 'set_cache on');
    this.pushIf(c.debugArtifacts, 'set_debug_artifacts on');
    this.pushIf(c.keepOutput, 'set_keep_output on');
    this.push();
  }

  private appendExtra(): void {
    const extra = this.config.extraScript.trim();
    if (!extra) return;
    for (const line of extra.split('\n')) {
      if (line.trim()) this.push(line.trim());
    }
    this.push();
  }

  private appendExecution(): void {
    this.push(this.config.dryRun ? 'run_formal -dry_run' : 'run_formal');
    this.pushIf(this.config.reportResults, 'report_results');
  }
}

export const generateTclText = (config: TclConfig): string => TclConfigBuilder.from(config).build();
