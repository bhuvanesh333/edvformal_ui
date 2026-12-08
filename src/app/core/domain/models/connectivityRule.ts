/**
 * A row of the FCV connectivity rule grid — the manual/imported input to a
 * connectivity check, distinct from `ConnectivityCheck` (the check's own
 * computed result). Every field is free text: the grid is a data-entry
 * surface, not a validator, so it accepts whatever the operator or an
 * imported spreadsheet actually contains.
 */
export interface ConnectivityRuleRow {
  readonly id: string;
  readonly name: string;
  readonly src: string;
  readonly dest: string;
  readonly enable: string;
  readonly delay: string;
  readonly enableDelay: string;
  readonly enableHold: string;
  readonly offsetDelay: string;
  readonly clk: string;
  readonly disable: string;
}

export type ConnectivityRuleField = Exclude<keyof ConnectivityRuleRow, 'id'>;

export interface ConnectivityRuleColumn {
  readonly key: ConnectivityRuleField;
  /** Column header, and the name matched (case-insensitively) on import. */
  readonly label: string;
  readonly mandatory: boolean;
  /** Shown under the header for an optional column's default behaviour. */
  readonly hint?: string;
}

/** Column order matches the rule table's own reference layout exactly. */
export const CONNECTIVITY_RULE_COLUMNS: readonly ConnectivityRuleColumn[] = [
  { key: 'name', label: 'name', mandatory: true },
  { key: 'src', label: 'src', mandatory: true },
  { key: 'dest', label: 'dest', mandatory: true },
  { key: 'enable', label: 'enable', mandatory: false, hint: 'default = 1' },
  { key: 'delay', label: 'delay', mandatory: false, hint: 'default = 0' },
  {
    key: 'enableDelay',
    label: 'enable_delay',
    mandatory: false,
    hint: 'default = 0',
  },
  {
    key: 'enableHold',
    label: 'enable_hold',
    mandatory: false,
    hint: 'default : 0',
  },
  {
    key: 'offsetDelay',
    label: 'offset_delay',
    mandatory: false,
    hint: 'default : 0',
  },
  { key: 'clk', label: 'clk', mandatory: false },
  { key: 'disable', label: 'disable', mandatory: false },
];

export const emptyConnectivityRuleRow = (id: string): ConnectivityRuleRow => ({
  id,
  name: '',
  src: '',
  dest: '',
  enable: '',
  delay: '',
  enableDelay: '',
  enableHold: '',
  offsetDelay: '',
  clk: '',
  disable: '',
});

/**
 * A blank row pre-filled with the columns that have a literal tool default
 * (`enable`, `delay`, `enable_delay`) — used for rows the grid itself
 * creates. `enable_hold`/`offset_delay` are left blank since their default
 * is "taken from clk", not a fixed value there's anything useful to type in.
 *
 * Imported rows use `emptyConnectivityRuleRow` instead: a blank cell in an
 * imported sheet means blank, not "silently replaced by our default".
 */
export const defaultConnectivityRuleRow = (id: string): ConnectivityRuleRow => ({
  ...emptyConnectivityRuleRow(id),
  enable: '1',
  delay: '0',
  enableDelay: '0',
});

/** How many blank rows the grid starts with, before any editing or import. */
export const CONNECTIVITY_RULE_DEFAULT_ROW_COUNT = 5;

/**
 * The rule grid's on-disk mirror, project-relative — where the FCV screen
 * autosaves to and auto-loads from, and what `set_connectivity_file` in
 * `run/run.tcl` points at by default. Shared between the `fcv` and `tcl`
 * features rather than owned by either, so both stay pointed at the same file.
 */
export const CONNECTIVITY_RULES_RUN_PATH = 'run/connectivity_rules.csv';
