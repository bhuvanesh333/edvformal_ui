import type { TclConfig, TclValidationIssue, TclValidationReport } from '../domain/models/tcl';

/** Rule interface — each rule contributes zero or more issues (Strategy pattern). */
export interface TclValidationRule {
  readonly name: string;
  evaluate(config: TclConfig): readonly TclValidationIssue[];
}

const error = (message: string, field?: keyof TclConfig): TclValidationIssue => ({
  level: 'error',
  message,
  ...(field ? { field } : {}),
});

const warning = (message: string, field?: keyof TclConfig): TclValidationIssue => ({
  level: 'warning',
  message,
  ...(field ? { field } : {}),
});

/** A source entry counts once it has a path list or a `-f <filelist>` — the
 * two are alternatives, not a pair both required (see `TclConfigBuilder`,
 * which already treats them the same way when emitting `analyze`). */
const hasFiles = (source: TclConfig['sources'][number]): boolean =>
  Boolean(source.paths.trim() || source.fileList.trim());

/** Fields the toolbar counts as "required complete". */
const requiredChecks = (config: TclConfig): readonly boolean[] => [
  Boolean(config.workdir.trim()),
  Boolean(config.project.trim()),
  config.sources.some(hasFiles),
  Boolean(config.topModule.trim()),
  config.appMode === 'FPV' ? Boolean(config.fpvMode) : Boolean(config.fcvMode),
];

const requiredFieldsRule: TclValidationRule = {
  name: 'required-fields',
  evaluate(config) {
    const issues: TclValidationIssue[] = [];
    if (!config.workdir.trim()) issues.push(error('Work directory is required (set_workdir)', 'workdir'));
    if (!config.project.trim()) issues.push(error('Project name is required (set_project)', 'project'));
    if (!config.sources.some(hasFiles)) {
      issues.push(error('At least one source (analyze) is required', 'sources'));
    }
    if (!config.sources.some((s) => s.type === 'design' && hasFiles(s))) {
      issues.push(error('At least one design source is required (analyze -type design)', 'sources'));
    }
    if (!config.topModule.trim()) {
      issues.push(error('Top module is required (elaborate -top)', 'topModule'));
    }
    return issues;
  },
};

const fcvRule: TclValidationRule = {
  name: 'fcv-requirements',
  evaluate(config) {
    if (config.appMode !== 'FCV') return [];
    const issues: TclValidationIssue[] = [];
    if (config.fcvMode === 'check' && !config.connectivityFile.trim()) {
      issues.push(error('FCV check mode requires set_connectivity_file', 'connectivityFile'));
    }
    return issues;
  },
};

const coverDepthRule: TclValidationRule = {
  name: 'cover-depth-without-check',
  evaluate(config) {
    if (config.coverDepth !== null && !config.coverCheck) {
      return [warning('Cover depth is set but set_cover_check is off — it will be ignored', 'coverDepth')];
    }
    return [];
  },
};

/**
 * `set_timeout` and `set_property_timeout` are both plain seconds — nothing
 * in the form or the generated Tcl converts either, so a property timeout
 * larger than the overall run timeout is directly comparable and always
 * pointless: the run stops before any property could ever hit its own limit.
 */
const timeoutOrderRule: TclValidationRule = {
  name: 'timeout-order',
  evaluate(config) {
    const overallTimeout = Number(config.timeout.trim());
    if (!config.timeout.trim() || !Number.isFinite(overallTimeout) || overallTimeout <= 0) return [];
    if (config.propertyTimeout === null || config.propertyTimeout <= overallTimeout) return [];

    return [
      warning(
        `Property timeout (${config.propertyTimeout}s) exceeds the overall Timeout (${overallTimeout}s) — the run stops first, so no property can ever hit its own limit`,
        'propertyTimeout',
      ),
    ];
  },
};

const taskCurrentTaskRule: TclValidationRule = {
  name: 'current-task-declared',
  evaluate(config) {
    if (!config.currentTask.trim()) return [];
    const declared = config.tasks.some((t) => t.name.trim() === config.currentTask.trim());
    if (!declared) {
      return [warning(`current_task "${config.currentTask.trim()}" was never created`, 'currentTask')];
    }
    return [];
  },
};

export const DEFAULT_TCL_RULES: readonly TclValidationRule[] = [
  requiredFieldsRule,
  fcvRule,
  coverDepthRule,
  timeoutOrderRule,
  taskCurrentTaskRule,
];

/** Runs a rule set over a config and aggregates the report. */
export class TclValidator {
  constructor(private readonly rules: readonly TclValidationRule[] = DEFAULT_TCL_RULES) {}

  validate(config: TclConfig): TclValidationReport {
    const issues = this.rules.flatMap((rule) => rule.evaluate(config));

    const errorCount = issues.filter((i) => i.level === 'error').length;
    const warningCount = issues.filter((i) => i.level === 'warning').length;

    const reported: readonly TclValidationIssue[] =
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

export const tclValidator = new TclValidator();
