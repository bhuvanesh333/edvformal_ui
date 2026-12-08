import type { languages } from 'monaco-editor';

/**
 * IEEE 1800-2017 keywords, split the way VS Code's own scopes (and every
 * TextMate-based SystemVerilog grammar) split them, so this app's default
 * theme — `type`/`keyword.flow` are two of monaco's built-in `vs-dark` colours
 * already, unused until the tokenizer actually emits them — reads the same
 * way a VS Code user's does: data types teal, control flow pink/magenta,
 * everything else (module structure, port directions, storage modifiers)
 * the plain keyword blue.
 */

/** Built-in data types and type-introducing keywords → the `type` token. */
export const TYPE_KEYWORDS: readonly string[] = [
  'bit',
  'byte',
  'chandle',
  'class',
  'enum',
  'event',
  'genvar',
  'int',
  'integer',
  'interface',
  'logic',
  'longint',
  'modport',
  'real',
  'realtime',
  'reg',
  'shortint',
  'shortreal',
  'string',
  'struct',
  'time',
  'tri',
  'typedef',
  'union',
  'void',
  'wand',
  'wire',
  'wor',
];

/** Control flow and case/constraint-matching keywords → the `keyword.flow` token. */
export const CONTROL_FLOW_KEYWORDS: readonly string[] = [
  'break',
  'case',
  'casex',
  'casez',
  'continue',
  'disable',
  'dist',
  'do',
  'else',
  'first_match',
  'for',
  'foreach',
  'forever',
  'if',
  'iff',
  'inside',
  'intersect',
  'matches',
  'priority',
  'randcase',
  'randsequence',
  'repeat',
  'return',
  'tagged',
  'throughout',
  'unique',
  'wait',
  'while',
  'wildcard',
  'with',
  'within',
];

/**
 * Everything else: module/interface structure, always-blocks, port
 * directions, storage modifiers — the plain `keyword` token, minus the
 * assertion keywords highlighted separately and the two lists above.
 */
export const SYSTEM_VERILOG_KEYWORDS: readonly string[] = [
  'alias',
  'always',
  'always_comb',
  'always_ff',
  'always_latch',
  'and',
  'assign',
  'automatic',
  'before',
  'begin',
  'bind',
  'clocking',
  'config',
  'const',
  'constraint',
  'context',
  'default',
  'defparam',
  'design',
  'edge',
  'end',
  'endcase',
  'endclass',
  'endclocking',
  'endconfig',
  'endfunction',
  'endgenerate',
  'endgroup',
  'endinterface',
  'endmodule',
  'endpackage',
  'endprogram',
  'endproperty',
  'endsequence',
  'endtask',
  'export',
  'extends',
  'extern',
  'final',
  'force',
  'fork',
  'forkjoin',
  'function',
  'generate',
  'ifnone',
  'import',
  'initial',
  'inout',
  'input',
  'instance',
  'join',
  'join_any',
  'join_none',
  'local',
  'localparam',
  'module',
  'nand',
  'negedge',
  'new',
  'nor',
  'not',
  'null',
  'or',
  'output',
  'package',
  'packed',
  'parameter',
  'posedge',
  'program',
  'protected',
  'pure',
  'rand',
  'randc',
  'ref',
  'release',
  'signed',
  'solve',
  'static',
  'super',
  'task',
  'this',
  'timeprecision',
  'timeunit',
  'type',
  'unsigned',
  'var',
  'virtual',
  'xnor',
  'xor',
];

/** Assertion vocabulary — highlighted distinctly because it is what formal work targets. */
export const ASSERTION_KEYWORDS: readonly string[] = [
  'assert',
  'assume',
  'cover',
  'expect',
  'property',
  'sequence',
  'restrict',
  'bind',
  'let',
];

const SYSTEM_TASKS: readonly string[] = [
  '$stable',
  '$past',
  '$rose',
  '$fell',
  '$changed',
  '$onehot',
  '$onehot0',
  '$isunknown',
  '$countones',
  '$display',
  '$error',
  '$fatal',
  '$warning',
  '$info',
  '$time',
  '$bits',
  '$signed',
  '$unsigned',
  '$clog2',
  '$sampled',
];

/**
 * Monarch tokenizer for SystemVerilog.
 *
 * monaco ships Verilog support but not SystemVerilog's assertion syntax, which
 * is the whole point of this application — so `assert`/`property`/`$stable` get
 * their own token classes rather than falling through to plain identifiers.
 */
export const systemVerilogMonarch: languages.IMonarchLanguage = {
  defaultToken: '',
  ignoreCase: false,

  keywords: [...SYSTEM_VERILOG_KEYWORDS],
  typeKeywords: [...TYPE_KEYWORDS],
  flowKeywords: [...CONTROL_FLOW_KEYWORDS],
  assertionKeywords: [...ASSERTION_KEYWORDS],
  systemTasks: [...SYSTEM_TASKS],

  operators: [
    '|->',
    '|=>',
    '##',
    '->',
    '<->',
    '&&',
    '||',
    '==',
    '!=',
    '===',
    '!==',
    '==?',
    '!=?',
    '<=',
    '>=',
    '<<',
    '>>',
    '<<<',
    '>>>',
    '+',
    '-',
    '*',
    '/',
    '%',
    '&',
    '|',
    '^',
    '~',
    '!',
    '?',
    ':',
    '=',
    '<',
    '>',
  ],

  symbols: /[=><!~?:&|+\-*/^%#]+/,

  tokenizer: {
    root: [
      // Sized/based literals: 8'hFF, 4'b1010, 'd12
      [/\d+'[sS]?[bBoOdDhH][0-9a-fA-FxXzZ_?]+/, 'number.hex'],
      [/'[sS]?[bBoOdDhH][0-9a-fA-FxXzZ_?]+/, 'number.hex'],
      [/'[01xXzZ]/, 'number'],
      [/\d[\d_]*\.\d[\d_]*([eE][+-]?\d+)?/, 'number.float'],
      [/\d[\d_]*/, 'number'],

      // System tasks and functions
      [
        /\$[a-zA-Z_]\w*/,
        {
          cases: {
            '@systemTasks': 'keyword.control',
            '@default': 'predefined',
          },
        },
      ],

      // Compiler directives
      [/`[a-zA-Z_]\w*/, 'keyword.directive'],

      // Identifiers and keywords
      [
        /[a-zA-Z_]\w*/,
        {
          cases: {
            '@assertionKeywords': 'keyword.control',
            '@typeKeywords': 'type',
            '@flowKeywords': 'keyword.flow',
            '@keywords': 'keyword',
            '@default': 'identifier',
          },
        },
      ],

      // Attribute blocks
      [/\(\*/, { token: 'annotation', next: '@attribute' }],

      { include: '@whitespace' },

      [/[{}()[\]]/, '@brackets'],
      [/@symbols/, { cases: { '@operators': 'operator', '@default': '' } }],

      [/"/, { token: 'string.quote', bracket: '@open', next: '@string' }],
      [/[;,.]/, 'delimiter'],
    ],

    whitespace: [
      [/[ \t\r\n]+/, ''],
      [/\/\*/, 'comment', '@comment'],
      [/\/\/.*$/, 'comment'],
    ],

    comment: [
      [/[^/*]+/, 'comment'],
      [/\*\//, 'comment', '@pop'],
      [/[/*]/, 'comment'],
    ],

    attribute: [
      [/\*\)/, { token: 'annotation', next: '@pop' }],
      [/./, 'annotation'],
    ],

    string: [
      [/[^\\"]+/, 'string'],
      [/\\./, 'string.escape'],
      [/"/, { token: 'string.quote', bracket: '@close', next: '@pop' }],
    ],
  },
};

export const systemVerilogConfiguration: languages.LanguageConfiguration = {
  comments: { lineComment: '//', blockComment: ['/*', '*/'] },
  brackets: [
    ['{', '}'],
    ['[', ']'],
    ['(', ')'],
  ],
  autoClosingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
    { open: '(', close: ')' },
    { open: '"', close: '"', notIn: ['string', 'comment'] },
  ],
  surroundingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
    { open: '(', close: ')' },
    { open: '"', close: '"' },
  ],
  // Block-structured indentation: `begin`/`end`, `module`/`endmodule`, and friends.
  indentationRules: {
    increaseIndentPattern:
      /^\s*(begin|fork|case[xz]?|module|interface|class|package|program|function|task|generate|property|sequence|clocking|covergroup)\b.*$/,
    decreaseIndentPattern:
      /^\s*(end|endcase|endmodule|endinterface|endclass|endpackage|endprogram|endfunction|endtask|endgenerate|endproperty|endsequence|endclocking|endgroup|join(_any|_none)?)\b.*$/,
  },
  folding: {
    markers: {
      start: /^\s*(module|interface|class|package|function|task|generate|property|sequence)\b/,
      end: /^\s*(endmodule|endinterface|endclass|endpackage|endfunction|endtask|endgenerate|endproperty|endsequence)\b/,
    },
  },
};
