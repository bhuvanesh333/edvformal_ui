import type { languages } from 'monaco-editor';

/**
 * Monarch tokenizer for SymbiYosys `.sby` files.
 *
 * INI-like, but the section names, option keys, `mode`/engine/solver values
 * and the task-tagging syntax (`tag:` / `~tag:` blocks, `--` terminators,
 * `--pycode-begin--`/`--pycode-end--`) are all a fixed vocabulary defined by
 * the format spec —
 * https://symbiyosys.readthedocs.io/en/latest/reference.html — worth
 * distinguishing so a typo is visible before `sby` rejects the file.
 */
export const sbyMonarch: languages.IMonarchLanguage = {
  defaultToken: '',
  ignoreCase: false,

  sections: ['options', 'engines', 'script', 'files', 'tasks', 'cancelledby'],

  optionKeys: [
    // Common to every mode.
    'mode',
    'expect',
    'timeout',
    'multiclock',
    'wait',
    'vcd',
    'vcd_sim',
    'fst',
    'cycle_width',
    'aigsmt',
    'tbtop',
    'make_model',
    'skip_prep',
    'smtc',
    // bmc/prove-specific.
    'depth',
    'prove_depth',
    'prove_asserts',
    'prove',
    'skip',
    'append',
    'append_assume',
    // cover-specific.
    'cover_assert',
    // Legacy/back-compat keys still accepted by older sby releases.
    'assume_asserts',
    'assert_assumes',
    'skip_missing_files',
  ],

  // `mode` values — one appears on the RHS of the `mode` option line.
  modeValues: ['bmc', 'prove', 'live', 'cover', 'prep'],

  // `[engines]` line 1st word: which solver-driver sby hands off to.
  engineNames: ['smtbmc', 'btor', 'aiger', 'abc', 'itp', 'none'],

  // `[engines]` line 2nd+ word: the actual SMT/BMC solver backend.
  solverNames: [
    'yices',
    'boolector',
    'bitwuzla',
    'z3',
    'mathsat',
    'cvc4',
    'cvc5',
    'btormc',
    'pono',
    'rIC3',
    'suprove',
    'avy',
    'aigbmc',
    'bmc3',
    'sim3',
    'pdr',
    'itp-bmc',
  ],

  yosysCommands: [
    'read',
    'read_verilog',
    'read_slang',
    'prep',
    'plugin',
    'hierarchy',
    'proc',
    'opt',
    'flatten',
    'memory',
    'techmap',
    'blackbox',
    'chformal',
    'setattr',
    'select',
    'clk2fflogic',
    'async2sync',
    'formalff',
    'write_smt2',
    'stat',
  ],

  tokenizer: {
    root: [
      [/^\s*#.*$/, 'comment'],
      // `[file <name>]` — the section name itself is fixed, the argument is
      // a path the author chose, so only the keyword half is highlighted.
      [
        /^(\s*\[)(file)(\s+)([^\]]+)(\])(\s*)$/,
        ['keyword.control', 'keyword.control', '', 'string', 'keyword.control', ''],
      ],
      [/^\s*\[(\w+)\]\s*$/, { cases: { '$1@sections': 'keyword.control', '@default': 'invalid' } }],
      // `--pycode-begin--` / `--pycode-end--` bracket an embedded Python
      // block used to compute `output(...)` from `task`/`tags`.
      [/^\s*--pycode-(begin|end)--\s*$/, 'keyword'],
      // A bare `--` on its own line ends a task-tag conditional block.
      [/^\s*--\s*$/, 'keyword'],
      // `taskname:` / `~taskname:` opens a conditional block scoped to a task.
      [/^\s*(~?)([\w-]+)(:)/, ['operator', 'identifier.task', 'keyword.control']],
      [
        /^\s*([a-zA-Z_][\w]*)(?=\s|$)/,
        {
          cases: {
            '$1@optionKeys': 'attribute.name',
            '$1@yosysCommands': 'keyword',
            '$1@engineNames': 'keyword',
            '@default': 'identifier',
          },
        },
      ],
      [/\b(?:on|off|true|false)\b/, 'keyword'],
      // Order matters below: numbers and filenames must be claimed before
      // the generic word-matcher, or its bare `\b[\w-]+\b` (which also
      // matches digits) swallows them into an uncolored default token first.
      [/-{1,2}[\w-]+/, 'attribute.value'],
      [/\b\d+\b/, 'number'],
      [/\\$/, 'operator'],
      [/[a-zA-Z0-9_./-]+\.(sv|svh|sva|v|vh)\b/, 'string'],
      [
        /\b[\w-]+\b/,
        {
          cases: {
            '@modeValues': 'keyword.control',
            '@solverNames': 'keyword.control',
            '@default': 'identifier',
          },
        },
      ],
      [/#.*$/, 'comment'],
    ],
  },
};

export const sbyConfiguration: languages.LanguageConfiguration = {
  comments: { lineComment: '#' },
  brackets: [['[', ']']],
  autoClosingPairs: [{ open: '[', close: ']' }],
};
