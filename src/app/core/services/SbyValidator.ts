import { SbyMode } from '../domain/enums';
import type { SbyConfig, SbyValidationIssue, SbyValidationReport } from '../domain/models';
import { toStagedName } from './SbyConfigBuilder';

/** Rule interface — each rule contributes zero or more issues (Strategy pattern). */
export interface SbyValidationRule {
  readonly name: string;
  evaluate(config: SbyConfig): readonly SbyValidationIssue[];
}

const error = (message: string, field?: keyof SbyConfig): SbyValidationIssue => ({
  level: 'error',
  message,
  ...(field ? { field } : {}),
});

const warning = (message: string, field?: keyof SbyConfig): SbyValidationIssue => ({
  level: 'warning',
  message,
  ...(field ? { field } : {}),
});

/** The six fields the toolbar counts as "required complete". */
const requiredChecks = (config: SbyConfig): readonly boolean[] => [
  Boolean(config.mode),
  config.depth >= 1,
  config.engines.length > 0,
  Boolean(config.topModule.trim()),
  Boolean(config.slangFiles.trim()),
  config.files.length > 0,
];

const requiredFieldsRule: SbyValidationRule = {
  name: 'required-fields',
  evaluate(config) {
    const issues: SbyValidationIssue[] = [];
    if (!config.mode) issues.push(error('Mode is required', 'mode'));
    if (!config.depth || config.depth < 1) issues.push(error('Depth must be ≥ 1', 'depth'));
    if (config.engines.length === 0) issues.push(error('At least one engine required', 'engines'));
    if (!config.topModule.trim()) {
      issues.push(error('Top module is required (prep -top)', 'topModule'));
    }
    if (!config.slangFiles.trim()) {
      issues.push(error('At least one file must be passed to read_slang', 'slangFiles'));
    }
    if (config.files.length === 0) issues.push(error('[files] section cannot be empty', 'files'));
    return issues;
  },
};

const modeEngineCompatibilityRule: SbyValidationRule = {
  name: 'mode-engine-compatibility',
  evaluate(config) {
    if (config.mode === SbyMode.Prove) {
      const supportsProve = config.engines.some(
        (e) => (e.tool === 'smtbmc' && /--stept/.test(e.flags)) || (e.tool === 'abc' && e.solver === 'pdr'),
      );
      if (!supportsProve) {
        return [warning('Full Proof (mode prove): recommend smtbmc --stept or abc pdr', 'engines')];
      }
    }

    /*  if (config.mode === SbyMode.Live && !config.engines.some((e) => e.tool === 'smtbmc')) {
      return [warning('Liveness (mode live): smtbmc is the typical engine', 'engines')];
    } */

    return [];
  },
};

const assumeAssertConsistencyRule: SbyValidationRule = {
  name: 'assume-assert-consistency',
  evaluate(config) {
    if (config.assumeAsserts && config.assertAssumes) {
      return [warning('Both assume_asserts and assert_assumes enabled — unusual')];
    }
    return [];
  },
};

/**
 * Every file read by `read_slang` must also appear in `[files]`, otherwise sby
 * will not copy it into the work directory and elaboration fails.
 *
 * Compared by staged name, because `[files]` holds project-relative paths while
 * the read command refers to the flat name inside the work directory.
 */
const slangFilesInFilesRule: SbyValidationRule = {
  name: 'slang-files-declared',
  evaluate(config) {
    const declared = new Set(config.files.map((f) => toStagedName(f.path)));
    const sourceExtension = /\.(sv|v|svh|sva)$/;

    return config.slangFiles
      .replace(/\\/g, ' ')
      .split(/\s+/)
      .filter((path) => path && sourceExtension.test(path))
      .filter((path) => !declared.has(toStagedName(path)))
      .map((path) => warning(`${path} read by slang but not in [files]`, 'files'));
  },
};

/**
 * `[files]` entries must have distinct file names.
 *
 * sby copies them into the work directory's `src/` flat, so two entries sharing
 * a name — `rtl/a/pkg.sv` and `rtl/b/pkg.sv` — silently overwrite each other and
 * the proof runs against whichever landed last. That is a wrong result rather
 * than a failed run, so it is reported as an error.
 */
const uniqueStagedNamesRule: SbyValidationRule = {
  name: 'files-unique-staged-names',
  evaluate(config) {
    const byStagedName = new Map<string, string[]>();

    for (const entry of config.files) {
      if (!entry.path.trim()) continue;

      const staged = toStagedName(entry.path);
      byStagedName.set(staged, [...(byStagedName.get(staged) ?? []), entry.path]);
    }

    return [...byStagedName.entries()]
      .filter(([, paths]) => paths.length > 1)
      .map(([staged, paths]) =>
        error(
          `Duplicate file name "${staged}" (${paths.join(', ')}) — sby stages [files] flat, so these overwrite each other`,
          'files',
        ),
      );
  },
};

const multiclockHintRule: SbyValidationRule = {
  name: 'multiclock-hint',
  evaluate(config) {
    if (config.mode === SbyMode.Prove && !config.multiclock && config.files.length > 6) {
      return [warning('Large multi-file design: enable multiclock if more than one clock domain exists')];
    }
    return [];
  },
};

export const DEFAULT_SBY_RULES: readonly SbyValidationRule[] = [
  requiredFieldsRule,
  modeEngineCompatibilityRule,
  assumeAssertConsistencyRule,
  slangFilesInFilesRule,
  uniqueStagedNamesRule,
  multiclockHintRule,
];

/** Runs a rule set over a config and aggregates the report. */
export class SbyValidator {
  constructor(private readonly rules: readonly SbyValidationRule[] = DEFAULT_SBY_RULES) {}

  validate(config: SbyConfig): SbyValidationReport {
    const issues = this.rules.flatMap((rule) => rule.evaluate(config));

    const errorCount = issues.filter((i) => i.level === 'error').length;
    const warningCount = issues.filter((i) => i.level === 'warning').length;

    const reported: readonly SbyValidationIssue[] =
      issues.length > 0
        ? issues
        : [
            {
              level: 'ok',
              message: 'Configuration looks good — no issues detected',
            },
          ];

    const checks = requiredChecks(config);

    return {
      issues: reported,
      errorCount,
      warningCount,
      isValid: errorCount === 0,
      requiredComplete: checks.filter(Boolean).length,
      requiredTotal: checks.length,
    };
  }
}

export const sbyValidator = new SbyValidator();
