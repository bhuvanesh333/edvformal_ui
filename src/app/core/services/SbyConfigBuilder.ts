import { SbyExpect, SbyMode } from '../domain/enums';
import type { SbyConfig, SbyEngine, SbyFileEntry, SbyOverride, ParsedSby } from '../domain/models';
import { SBY_ENGINE_CATALOG, type SbyEngineTool } from '../domain/models';

/**
 * Name a file takes inside the sby work directory.
 *
 * `[files]` entries are copied into `src/` by basename, so this is what any
 * read command in `[script]` must reference.
 */
export const toStagedName = (path: string): string => path.replace(/.*\//, '').trim();

let idCounter = 0;
const nextId = (prefix: string): string => `${prefix}-${(++idCounter).toString(36)}`;

export const createEngine = (partial: Partial<Omit<SbyEngine, 'id'>> = {}): SbyEngine => {
  const tool: SbyEngineTool = partial.tool ?? 'smtbmc';
  return {
    id: nextId('eng'),
    tool,
    flags: partial.flags ?? '',
    solver: partial.solver ?? SBY_ENGINE_CATALOG[tool][0],
  };
};

export const createFileEntry = (path = '', isTop = false): SbyFileEntry => ({
  id: nextId('file'),
  path,
  isTop,
});

export const createOverride = (): SbyOverride => ({
  id: nextId('ovr'),
  task: '',
  key: '',
  value: '',
});

/** Baseline config used when no project has been opened yet. */
export const createDefaultSbyConfig = (): SbyConfig => ({
  filename: 'verify.sby',

  mode: SbyMode.Bmc,
  depth: 20,
  expect: SbyExpect.Any,
  timeout: null,
  multiclock: false,
  smtc: '',
  tbtop: '',

  assumeAsserts: false,
  assertAssumes: false,
  skipMissingFiles: false,

  append: null,
  waitForAllEngines: false,
  generateFst: false,

  proveDepth: null,
  coverAssert: false,

  engines: [createEngine({ tool: 'smtbmc', solver: 'bitwuzla' })],

  useSlang: true,
  pluginPath: '',
  slangFlags: '',
  slangFiles: '',
  topModule: '',
  extraScript: '',

  files: [],
  overrides: [],
});

/**
 * Builder that renders a `SbyConfig` into `.sby` text.
 *
 * Kept separate from the config model so the same config can be serialised for
 * preview, for download, and for handing to `sby` without duplicating format
 * rules. Emits only the keys that are actually set, matching how SymbiYosys
 * treats absent keys as defaults.
 */
export class SbyConfigBuilder {
  private readonly lines: string[] = [];

  constructor(private readonly config: SbyConfig) {}

  static from(config: SbyConfig): SbyConfigBuilder {
    return new SbyConfigBuilder(config);
  }

  build(): string {
    this.lines.length = 0;
    this.appendOptions();
    this.appendEngines();
    this.appendScript();
    this.appendFiles();
    this.appendOverrides();
    return this.lines.join('\n');
  }

  private push(line = ''): void {
    this.lines.push(line);
  }

  private pushIf(condition: unknown, line: string): void {
    if (condition) this.push(line);
  }

  private appendOptions(): void {
    const c = this.config;
    this.push('[options]');
    this.push(`mode ${c.mode}`);
    this.push(`depth ${c.depth}`);
    this.pushIf(c.expect, `expect ${c.expect}`);
    this.pushIf(c.timeout, `timeout ${c.timeout}`);
    this.pushIf(c.multiclock, 'multiclock on');
    this.pushIf(c.smtc.trim(), `smtc ${c.smtc.trim()}`);
    this.pushIf(c.tbtop.trim(), `tbtop ${c.tbtop.trim()}`);
    this.pushIf(c.assumeAsserts, 'assume_asserts on');
    this.pushIf(c.assertAssumes, 'assert_assumes on');
    this.pushIf(c.skipMissingFiles, 'skip_missing_files on');
    this.pushIf(c.append, `append ${c.append}`);
    this.pushIf(c.waitForAllEngines, 'wait on');
    this.pushIf(c.generateFst, 'fst on');
    this.pushIf(c.mode === SbyMode.Prove && c.proveDepth, `prove_depth ${c.proveDepth}`);
    //this.pushIf(c.mode === SbyMode.Cover && c.coverAssert, 'cover_assert on');
    this.push();
  }

  private appendEngines(): void {
    this.push('[engines]');
    for (const engine of this.config.engines) {
      // Annotated: inference from `[engine.tool]` alone would give SbyEngineTool[],
      // which rejects the flag and solver strings pushed below.
      const parts: string[] = [engine.tool];
      if (engine.flags.trim()) parts.push(engine.flags.trim());
      if (engine.solver) parts.push(engine.solver);
      this.push(parts.join(' '));
    }
    this.push();
  }

  private appendScript(): void {
    const c = this.config;
    this.push('[script]');

    if (c.useSlang) {
      this.push(`plugin -i ${c.pluginPath.trim() || 'slang'}`);
      this.push(this.buildReadSlangCommand());
    }

    this.push(c.topModule.trim() ? `prep -top ${c.topModule.trim()}` : 'prep -top <TOP>');

    if (c.extraScript.trim()) {
      for (const line of c.extraScript.trim().split('\n')) {
        if (line.trim()) this.push(line.trim());
      }
    }
    this.push();
  }

  /** `read_slang` gets one file per continued line once the list grows. */
  /**
   * `read_slang` gets one file per continued line once the list grows.
   *
   * Paths are reduced to their staged names. SymbiYosys copies every `[files]`
   * entry into the work directory's `src/` **flat**, so a read command
   * referencing `rtl/fifo/fifo_ctrl.v` fails at elaboration with "No such file
   * or directory" even though the file was staged correctly. Verified against
   * sby 0.67 + yosys-slang: directory paths give `rc=16`, staged names run to
   * `DONE (PASS, rc=0)`.
   */
  private buildReadSlangCommand(): string {
    const c = this.config;
    let command = 'read_slang';
    if (c.slangFlags.trim()) command += ` ${c.slangFlags.trim()}`;

    const fileList = c.slangFiles.trim();
    if (!fileList) return command;

    const names = [...new Set(fileList.replace(/\\/g, ' ').split(/\s+/).filter(Boolean).map(toStagedName))];

    if (names.length > 2) {
      return `${command} \\\n  ${names.join(' \\\n  ')}`;
    }
    return `${command} ${names.join(' ')}`;
  }

  private appendFiles(): void {
    this.push('[files]');
    for (const file of this.config.files) {
      this.push(file.path);
    }
  }

  private appendOverrides(): void {
    const overrides = this.config.overrides.filter((o) => o.task.trim() && o.key.trim());
    if (overrides.length === 0) return;
    this.push();
    this.push('[overrides]');
    for (const o of overrides) {
      this.push(`${o.task.trim()}: ${o.key.trim()} ${o.value.trim()}`.trimEnd());
    }
  }
}

export const generateSbyText = (config: SbyConfig): string => SbyConfigBuilder.from(config).build();

/** Merge a parsed `.sby` into an existing config, preserving untouched fields. */
export const applyParsedSbyToConfig = (
  config: SbyConfig,
  parsed: ParsedSby,
  filename: string,
  topModule: string,
  files: readonly { path: string; isTop: boolean }[],
): SbyConfig => ({
  ...config,
  filename,
  mode: (parsed.mode || SbyMode.Bmc) as SbyConfig['mode'],
  depth: parsed.depth ? Number(parsed.depth) : config.depth,
  multiclock: parsed.multiclock,
  topModule,
  engines:
    parsed.engines.length > 0
      ? parsed.engines.map((line) => parseEngineLine(line))
      : [createEngine({ tool: 'smtbmc', solver: 'z3' })],
  files: files.map((f) => createFileEntry(f.path, f.isTop)),
  slangFiles: files
    .filter((f) => !f.path.endsWith('.sva'))
    .map((f) => f.path)
    .join(' \\\n             '),
});

/** `smtbmc --stept 5 z3` → { tool: 'smtbmc', flags: '--stept 5', solver: 'z3' }. */
export const parseEngineLine = (line: string): SbyEngine => {
  const parts = line.trim().split(/\s+/).filter(Boolean);
  const tool = (parts[0] ?? 'smtbmc') as SbyEngineTool;
  const known = SBY_ENGINE_CATALOG[tool] ? tool : 'smtbmc';
  const last = parts[parts.length - 1];
  const hasSolver = parts.length > 1 && last !== parts[0];

  return createEngine({
    tool: known,
    flags: hasSolver ? parts.slice(1, -1).join(' ') : parts.slice(1).join(' '),
    solver: hasSolver ? last : SBY_ENGINE_CATALOG[known][0],
  });
};
