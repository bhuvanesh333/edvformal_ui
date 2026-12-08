// monaco-editor's exports map is `"./*" -> "./esm/vs/*.js"`, so subpaths are
// written relative to `esm/vs` — not with it as a prefix.
//
// `editor/editor.api` is deliberate over the bare `monaco-editor` specifier:
// the package index eagerly imports every built-in language (abap, apex, azcli,
// and ~70 more). This application registers only SystemVerilog, Verilog and
// .sby, so the bare import would add megabytes of grammars it never uses.
import * as monaco from 'monaco-editor/editor/editor.api';
// `editor.api` only wires up the editor core — none of the standalone
// "contrib" features it's built to be assembled from are pulled in for free.
// These three are commands/actions this app calls directly
// (`editor.trigger`/`editor.getAction`, see `CodeEditor`'s custom context
// menu) rather than menu items monaco renders itself — its own
// `ContextMenuController` depends on an internal menu-registry service this
// lean import never wires up either, so it is left out rather than imported
// for an option (`contextmenu: true`) this app doesn't turn on. None of these
// are language grammars, so importing them individually does not reintroduce
// the "every language" cost the comment below is about.
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard';
import 'monaco-editor/features/find/register';
import 'monaco-editor/editor/standalone/browser/quickAccess/standaloneGotoLineQuickAccess';
import 'monaco-editor/editor/contrib/comment/browser/comment';
// Go to Definition / Find All References. Registering a definition or
// reference provider (see `infrastructure/lsp`) is only half of the feature —
// these contribs are what actually *consume* a provider, and without them the
// providers are registered and simply never called: `goToCommands` supplies
// the F12/Shift+F12 actions, `goToDefinitionAtPosition` the Ctrl+Click link
// gesture, and `referencesController` the peek widget the references result
// is shown in. Nothing errors when they're missing, which is exactly why
// their absence reads as "Ctrl+Click does nothing".
import 'monaco-editor/editor/contrib/gotoSymbol/browser/goToCommands';
import 'monaco-editor/editor/contrib/gotoSymbol/browser/link/goToDefinitionAtPosition';
import 'monaco-editor/editor/contrib/gotoSymbol/browser/peek/referencesController';
// Font zoom commands (`editor.action.fontZoomIn`/`Out`/`Reset`). Ctrl+wheel
// zooming itself is core and needs no contrib (see `CodeEditor`'s
// `mouseWheelZoom`), but the zoom level it drives is global and unpersisted —
// this is what provides the way back out of it.
import 'monaco-editor/editor/contrib/fontZoom/browser/fontZoom';
// The codicon font itself (case-sensitive/whole-word/regex toggles, the find
// widget's chevrons, …) — see `./codicon/codicon.css` for why this is a local
// copy rather than an import straight from the package.
import { EditorLanguage } from '@core/domain/enums';
import { defineCursorMatchedThemes, monacoThemeFor } from './cursorThemes';
import { MONOKAI_ALT_THEME_ID, monokaiAltTheme } from './monokaiAltTheme';
import { sbyConfiguration, sbyMonarch } from './sbyLanguage';
import { systemVerilogConfiguration, systemVerilogMonarch } from './systemVerilogLanguage';
import { tclConfiguration, tclMonarch } from './tclLanguage';

let isConfigured = false;

/** Configure the locally bundled editor and formal languages once. */
export function setupMonaco(): void {
  if (isConfigured) return;
  isConfigured = true;

  // monaco's only worker we need: no TS/JSON/HTML language services here.
  // `MonacoEnvironment` is read off the global object by monaco's loader and is
  // not declared on `Window`, so it is assigned through an explicit shape.
  (globalThis as unknown as { MonacoEnvironment: { getWorker: () => Worker } }).MonacoEnvironment = {
    getWorker: () =>
      new Worker(new URL('./monaco-editor.worker', import.meta.url), {
        type: 'module',
      }),
  };

  registerLanguage(
    EditorLanguage.SystemVerilog,
    ['.sv', '.svh', '.sva'],
    systemVerilogMonarch,
    systemVerilogConfiguration,
  );
  registerLanguage(EditorLanguage.Verilog, ['.v', '.vh'], systemVerilogMonarch, systemVerilogConfiguration);
  registerLanguage(EditorLanguage.Sby, ['.sby'], sbyMonarch, sbyConfiguration);
  registerLanguage(EditorLanguage.Tcl, ['.tcl'], tclMonarch, tclConfiguration);

  registerFormalCompletions();

  monaco.editor.defineTheme(MONOKAI_ALT_THEME_ID, monokaiAltTheme);
  // Caret-matches-text variants of monaco's built-ins (see `cursorThemes.ts`).
  defineCursorMatchedThemes();

  // Also needed by `monaco.editor.colorize` (see `CodeBlock`), which reads
  // straight off this global theme — without setting it here, a page that
  // colorizes a read-only snippet before any `<Editor>` has ever mounted
  // would get monaco's light default instead of the app's dark theme.
  monaco.editor.setTheme(monacoThemeFor('vs-dark'));
}

function registerLanguage(
  id: string,
  extensions: readonly string[],
  monarch: monaco.languages.IMonarchLanguage,
  configuration: monaco.languages.LanguageConfiguration,
): void {
  const alreadyRegistered = monaco.languages.getLanguages().some((language) => language.id === id);
  if (!alreadyRegistered) {
    monaco.languages.register({ id, extensions: [...extensions] });
  }

  monaco.languages.setMonarchTokensProvider(id, monarch);
  monaco.languages.setLanguageConfiguration(id, configuration);
}

/** Snippets for the SVA constructs an engineer writes dozens of times a day. */
function registerFormalCompletions(): void {
  const provider: monaco.languages.CompletionItemProvider = {
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position);
      const range: monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const snippet = (
        label: string,
        detail: string,
        insertText: string,
      ): monaco.languages.CompletionItem => ({
        label,
        detail,
        insertText,
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      });

      return {
        suggestions: [
          snippet(
            'assert property',
            'Concurrent assertion with reset guard',
            [
              '${1:label}: assert property (',
              '  @(posedge ${2:clk}) disable iff (!${3:rst_n})',
              '  ${4:antecedent} |-> ${5:consequent}',
              ');',
            ].join('\n'),
          ),
          snippet(
            'assume property',
            'Environment constraint',
            [
              '${1:label}: assume property (',
              '  @(posedge ${2:clk}) disable iff (!${3:rst_n})',
              '  ${4:expression}',
              ');',
            ].join('\n'),
          ),
          snippet(
            'cover property',
            'Reachability cover point',
            [
              '${1:label}: cover property (',
              '  @(posedge ${2:clk}) disable iff (!${3:rst_n})',
              '  ${4:expression}',
              ');',
            ].join('\n'),
          ),
          snippet(
            'property block',
            'Named property declaration',
            [
              'property ${1:name};',
              '  @(posedge ${2:clk}) disable iff (!${3:rst_n})',
              '  ${4:expression};',
              'endproperty',
            ].join('\n'),
          ),
          snippet(
            'sequence block',
            'Named sequence declaration',
            ['sequence ${1:name};', '  ${2:expression};', 'endsequence'].join('\n'),
          ),
          snippet(
            'bind',
            'Bind a property module into the design',
            'bind ${1:module} ${2:props} ${3:u_props} (.*);',
          ),
          snippet(
            'always_ff',
            'Clocked process with async reset',
            [
              'always_ff @(posedge ${1:clk} or negedge ${2:rst_n}) begin',
              '  if (!${2:rst_n}) begin',
              '    $0',
              '  end else begin',
              '  end',
              'end',
            ].join('\n'),
          ),
          snippet('stable', 'Value unchanged since the previous clock', '$stable(${1:signal})'),
          snippet('rose', 'Rising edge in the sampled domain', '$rose(${1:signal})'),
          snippet('past', 'Value N cycles ago', '$past(${1:signal}, ${2:1})'),
          snippet('onehot', 'Exactly one bit set', '$onehot(${1:vector})'),
        ],
      };
    },
  };

  monaco.languages.registerCompletionItemProvider(EditorLanguage.SystemVerilog, provider);
  monaco.languages.registerCompletionItemProvider(EditorLanguage.Verilog, provider);
}

export { languageForPath } from './languageForPath';
