/**
 * Wires the language server into Monaco's own Go to Definition / Find All
 * References, using the editor's native provider interfaces.
 *
 * Registering against `monaco.languages.*` rather than adopting a full LSP
 * client means the built-in UI comes along for free: F12 and Ctrl+Click
 * navigate, Shift+F12 opens the references peek widget, and both already
 * behave the way people expect. The only piece standalone Monaco genuinely
 * cannot do on its own is *open a different file* — see `registerFileOpener`.
 */

import type * as monacoNs from 'monaco-editor/editor/editor.api';
import { EditorLanguage } from '@core/domain/enums';
import type { LspClient, LspLocation } from './LspClient';
import { fromFileUri, toFileUri } from './projectUri';

/** The languages this server understands; `.tcl`/`.sby` are not its business. */
const LSP_LANGUAGES = [EditorLanguage.SystemVerilog, EditorLanguage.Verilog];

/** Everything one project's registration owns, so a project switch can undo it. */
export interface LspRegistration {
  dispose(): void;
}

/**
 * What the providers need to know about the project they're serving.
 *
 * Passed as getters rather than values because a registration outlives any
 * single render: the active project and the client are both allowed to change
 * underneath it without the providers being torn down and rebuilt.
 */
export interface LspContext {
  readonly client: () => LspClient | null;
  readonly projectRoot: () => string | null;
  /** Opens a project-relative path at a 1-based line/column. */
  readonly openFile: (path: string, line: number, column: number) => void;
}

/** Monaco model URIs are opaque here; the *path* is what identifies a file. */
function modelPath(model: monacoNs.editor.ITextModel): string {
  // `inmemory://model/1`-style URIs carry the path in `path`, with the
  // leading slash Monaco adds; the app addresses files without it.
  return model.uri.path.replace(/^\/+/, '');
}

function toMonacoRange(monaco: typeof monacoNs, location: LspLocation): monacoNs.IRange {
  // LSP is 0-based in both axes; Monaco is 1-based in both.
  const { start, end } = location.range;
  return new monaco.Range(start.line + 1, start.character + 1, end.line + 1, end.character + 1);
}

/**
 * Resolve LSP locations into Monaco ones, dropping anything outside the
 * project or without a model Monaco can address.
 *
 * A target file is not necessarily open, and Monaco needs *some* URI for it
 * either way. Using the same `file://` URI the server returned would make
 * Monaco look for a model that does not exist and navigate nowhere; the
 * app's own opener (`registerFileOpener`) is what actually performs the
 * jump, and it keys off the path, so the URI here only has to be stable and
 * recognisable.
 */
function toMonacoLocations(
  monaco: typeof monacoNs,
  locations: readonly LspLocation[],
  projectRoot: string,
): monacoNs.languages.Location[] {
  const resolved: monacoNs.languages.Location[] = [];
  for (const location of locations) {
    const path = fromFileUri(projectRoot, location.uri);
    if (path === null) continue;
    resolved.push({
      uri: monaco.Uri.parse(`file:///${path}`),
      range: toMonacoRange(monaco, location),
    });
  }
  return resolved;
}

/**
 * Let Monaco hand cross-file navigation back to the application.
 *
 * Standalone Monaco has no concept of a workspace: asked to reveal a
 * location in a file it holds no model for, it gives up silently — which is
 * precisely every interesting definition, since a symbol defined in the file
 * you are already reading is the case that needed no help. This opener turns
 * that dead end into the app's existing "open tab and reveal line" action,
 * and is the single piece that makes cross-file Go to Definition work at all.
 */
function registerFileOpener(monaco: typeof monacoNs, context: LspContext) {
  return monaco.editor.registerEditorOpener({
    openCodeEditor(_source, resource, selectionOrPosition) {
      const path = resource.path.replace(/^\/+/, '');
      if (!path) return false;

      const line =
        selectionOrPosition && 'startLineNumber' in selectionOrPosition
          ? selectionOrPosition.startLineNumber
          : (selectionOrPosition?.lineNumber ?? 1);
      const column =
        selectionOrPosition && 'startColumn' in selectionOrPosition
          ? selectionOrPosition.startColumn
          : (selectionOrPosition?.column ?? 1);

      context.openFile(path, line, column);
      // `true` claims the navigation: Monaco stops here rather than falling
      // back to its own (no-op) handling.
      return true;
    },
  });
}

/**
 * Register definition and reference providers for SystemVerilog/Verilog.
 *
 * Returns a handle that removes every registration — required on project
 * switch, since the providers close over a client bound to one project's
 * socket.
 */
export function registerLspProviders(monaco: typeof monacoNs, context: LspContext): LspRegistration {
  const disposables: monacoNs.IDisposable[] = [];

  /** Shared preamble: both providers need a live client and a synced buffer. */
  const prepare = async (model: monacoNs.editor.ITextModel) => {
    const client = context.client();
    const projectRoot = context.projectRoot();
    if (!client || !projectRoot) return null;

    await client.start();
    if (context.client() !== client || context.projectRoot() !== projectRoot) return null;

    const uri = toFileUri(projectRoot, modelPath(model));
    // Sync on every query rather than on change: the server must answer
    // against the buffer as it is *now*, and an edit since the last sync
    // would otherwise shift every position below it.
    client.syncDocument(uri, model.getValue());
    return { client, projectRoot, uri };
  };

  for (const language of LSP_LANGUAGES) {
    disposables.push(
      monaco.languages.registerDefinitionProvider(language, {
        async provideDefinition(model, position) {
          try {
            const ready = await prepare(model);
            if (!ready) return null;
            const locations = await ready.client.definition(ready.uri, {
              line: position.lineNumber - 1,
              character: position.column - 1,
            });
            return toMonacoLocations(monaco, locations, ready.projectRoot);
          } catch (error) {
            // A failed lookup is not an application error: the server may be
            // missing, still indexing, or simply unable to resolve this
            // symbol. Monaco shows "no definition found" on an empty result,
            // which is the right thing for the user to see in all three cases.
            console.warn('[lsp] definition failed', error);
            return null;
          }
        },
      }),
    );

    disposables.push(
      monaco.languages.registerReferenceProvider(language, {
        async provideReferences(model, position, referenceContext) {
          try {
            const ready = await prepare(model);
            if (!ready) return null;
            const locations = await ready.client.references(
              ready.uri,
              { line: position.lineNumber - 1, character: position.column - 1 },
              referenceContext.includeDeclaration,
            );
            return toMonacoLocations(monaco, locations, ready.projectRoot);
          } catch (error) {
            console.warn('[lsp] references failed', error);
            return null;
          }
        },
      }),
    );
  }

  disposables.push(registerFileOpener(monaco, context));

  return {
    dispose() {
      for (const disposable of disposables) disposable.dispose();
      disposables.length = 0;
    },
  };
}
