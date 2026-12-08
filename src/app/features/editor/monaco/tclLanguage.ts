import type { languages } from 'monaco-editor';

/**
 * Monarch tokenizer for Tcl `.tcl` files.
 *
 * Yosys/SymbiYosys scripts are ordinary Tcl, so this covers the core language
 * (control flow, variable/command substitution, braces) rather than any
 * Yosys-specific vocabulary — those commands read fine as plain identifiers.
 *
 * Follows the approach outlined at https://eeyo.io/iro/documentation/ for
 * shell-like languages: approximate rather than fully parse (a `#` is
 * treated as a comment wherever a new command could start — line start or
 * after `;` — rather than tracking full command-boundary state), and escape
 * one char at a time inside strings (`\\.` before the "not backslash/quote"
 * body) so an escaped delimiter never prematurely closes the string.
 */
export const TCL_KEYWORDS = [
  'if',
  'else',
  'elseif',
  'while',
  'for',
  'foreach',
  'proc',
  'return',
  'break',
  'continue',
  'switch',
  'catch',
  'try',
  'finally',
  'throw',
  'error',
  'global',
  'variable',
  'upvar',
  'uplevel',
  'set',
  'unset',
  'incr',
  'append',
  'expr',
  'eval',
  'source',
  'exit',
  'namespace',
  'package',
  'proc',
  'default',
];

export const TCL_BUILTINS = [
  'puts',
  'gets',
  'list',
  'lappend',
  'lindex',
  'llength',
  'lrange',
  'lsearch',
  'lsort',
  'linsert',
  'lreplace',
  'lmap',
  'dict',
  'array',
  'string',
  'format',
  'scan',
  'regexp',
  'regsub',
  'split',
  'join',
  'concat',
  'file',
  'glob',
  'open',
  'close',
  'read',
  'write',
  'flush',
  'info',
  'proc',
  'apply',
];

export const tclMonarch: languages.IMonarchLanguage = {
  defaultToken: '',
  ignoreCase: false,

  keywords: TCL_KEYWORDS,
  builtins: TCL_BUILTINS,

  brackets: [
    { open: '{', close: '}', token: 'delimiter.curly' },
    { open: '[', close: ']', token: 'delimiter.square' },
    { open: '(', close: ')', token: 'delimiter.parenthesis' },
  ],

  tokenizer: {
    root: [
      // `#` starts a comment wherever a new command may begin: line start,
      // or after a `;` command separator (optionally with space between).
      [/^\s*#.*$/, 'comment'],
      [/;(\s*)#.*$/, 'comment'],
      [/\{\*\}/, 'operator'], // argument-expansion prefix
      [/\$\{?[a-zA-Z_][\w:]*\}?/, 'variable'],
      [/\[/, { token: 'delimiter.square', next: '@bracketed' }],
      [/-{1,2}[a-zA-Z][\w-]*/, 'attribute.name'],
      [
        /\b[a-zA-Z_][\w:]*\b/,
        {
          cases: {
            '@keywords': 'keyword',
            '@builtins': 'keyword.control',
            '@default': 'identifier',
          },
        },
      ],
      [/\b0[xX][0-9a-fA-F]+\b/, 'number.hex'],
      [/\b0[oO][0-7]+\b/, 'number.octal'],
      [/\b0[bB][01]+\b/, 'number.binary'],
      [/\b\d+\.\d+(?:[eE][+-]?\d+)?\b/, 'number.float'],
      [/\b\d+[eE][+-]?\d+\b/, 'number.float'],
      [/\b\d+\b/, 'number'],
      [/"/, { token: 'string.quote', next: '@dstring' }],
      [/\{/, { token: 'delimiter.curly', next: '@braced' }],
      [/[{}()]/, '@brackets'],
      [/\\$/, 'operator'], // line-continuation backslash
    ],

    // A `[...]` command substitution — same grammar as root, just tracked so
    // the closing bracket returns to it instead of falling out entirely.
    bracketed: [[/\]/, { token: 'delimiter.square', next: '@pop' }], { include: 'root' }],

    // Double-quoted strings still substitute `$var` and `[cmd]`.
    dstring: [
      [/\\./, 'string.escape'],
      [/\$\{?[a-zA-Z_][\w:]*\}?/, 'variable'],
      [/[^\\"$]+/, 'string'],
      [/"/, { token: 'string.quote', next: '@pop' }],
    ],

    // Braced `{...}` blocks are verbatim in real Tcl (no substitution), so
    // just track nesting depth and color the whole span as a string.
    braced: [
      [/\{/, { token: 'delimiter.curly', next: '@push' }],
      [/\}/, { token: 'delimiter.curly', next: '@pop' }],
      [/[^{}]+/, 'string'],
    ],
  },
};

export const tclConfiguration: languages.LanguageConfiguration = {
  comments: { lineComment: '#' },
  brackets: [
    ['{', '}'],
    ['[', ']'],
    ['(', ')'],
  ],
  autoClosingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
    { open: '(', close: ')' },
    { open: '"', close: '"' },
  ],
};
