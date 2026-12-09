import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Monaco from 'monaco-editor/editor/editor.api';
import { registerLspProviders } from './registerLspProviders';
import type { LspClient } from './LspClient';

const model = {
  uri: { path: '/props/counter_props.sv' },
  getValue: () => 'module counter_props; endmodule',
} as Monaco.editor.ITextModel;
const position = { lineNumber: 1, column: 8 } as Monaco.Position;
const token = { isCancellationRequested: false } as Monaco.CancellationToken;

function setup() {
  const definition = vi.fn((_language: string, _provider: Monaco.languages.DefinitionProvider) => ({
    dispose: vi.fn(),
  }));
  const references = vi.fn((_language: string, _provider: Monaco.languages.ReferenceProvider) => ({
    dispose: vi.fn(),
  }));
  const monaco = {
    languages: { registerDefinitionProvider: definition, registerReferenceProvider: references },
    editor: { registerEditorOpener: () => ({ dispose: vi.fn() }) },
  } as unknown as typeof Monaco;
  const client = {
    start: vi.fn(async () => {}),
    syncDocument: vi.fn(),
    definition: vi.fn(async () => []),
    references: vi.fn(async () => []),
  };
  let activeClient: LspClient | null = client as unknown as LspClient;
  registerLspProviders(monaco, {
    client: () => activeClient,
    projectRoot: () => '/project',
    openFile: vi.fn(),
  });
  return {
    client,
    disconnect: () => {
      activeClient = null;
    },
    lookup: (kind: 'definition' | 'references') =>
      kind === 'definition'
        ? definition.mock.calls[0][1].provideDefinition(model, position, token)
        : references.mock.calls[0][1].provideReferences(model, position, { includeDeclaration: true }, token),
  };
}

afterEach(() => vi.restoreAllMocks());

for (const kind of ['definition', 'references'] as const) {
  describe(`${kind} provider`, () => {
    it('waits for initialization before synchronizing the buffer', async () => {
      const { client, lookup } = setup();
      let initialize!: () => void;
      client.start.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            initialize = resolve;
          }),
      );
      const pending = lookup(kind);
      expect(client.syncDocument).not.toHaveBeenCalled();
      expect(client[kind]).not.toHaveBeenCalled();
      initialize();
      await expect(pending).resolves.toEqual([]);
      expect(client.syncDocument).toHaveBeenCalledWith(
        'file:///project/props/counter_props.sv',
        model.getValue(),
      );
      expect(client[kind]).toHaveBeenCalled();
    });

    it.each(['start', 'syncDocument', kind] as const)('contains failures during %s', async (stage) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { client, lookup } = setup();
      client[stage].mockImplementation(() => {
        throw new Error('Language server not connected.');
      });
      await expect(lookup(kind)).resolves.toBeNull();
    });

    it('contains a rejected connection attempt', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { client, lookup } = setup();
      client.start.mockRejectedValue(new Error('Language server connection failed.'));
      await expect(lookup(kind)).resolves.toBeNull();
      expect(client.syncDocument).not.toHaveBeenCalled();
    });

    it('does not query a project closed during initialization', async () => {
      const { client, lookup, disconnect } = setup();
      let initialize!: () => void;
      client.start.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            initialize = resolve;
          }),
      );
      const pending = lookup(kind);
      disconnect();
      initialize();
      await expect(pending).resolves.toBeNull();
      expect(client.syncDocument).not.toHaveBeenCalled();
      expect(client[kind]).not.toHaveBeenCalled();
    });
  });
}
