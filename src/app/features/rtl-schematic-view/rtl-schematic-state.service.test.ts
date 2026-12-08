import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { DiagramLayout, DiagramNode, RtlLogic } from '@core/domain/models/schematic';
import { ok, err, domainError, type Result } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { RtlSchematicStateService } from './rtl-schematic-state.service';
import { renderExpandedLogicLayout } from '@core/services/schematic/renderLogicLayout';
vi.mock('@core/services/schematic/renderLogicLayout', () => ({
  renderExpandedLogicLayout: vi.fn(
    async (logic: RtlLogic, expansions: ReadonlyMap<string, DiagramLayout>) => ({
      width: 100 + expansions.size * 100,
      height: 100,
      nodes: logic.cells.map((cell) => ({
        id: cell.id,
        label: cell.label,
        detail: '',
        kind: 'cell',
        symbol: cell.symbol,
        source: null,
        x: 0,
        y: 0,
        width: 100,
        height: 50,
        pins: [],
      })),
      edges: [],
    }),
  ),
}));
TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.clearAllMocks();
});
const design = (module: string): RtlLogic => ({
  module,
  ports: [],
  cells: [
    {
      id: 'u_child',
      label: 'child',
      detail: '',
      name: null,
      statement: null,
      type: 'child',
      symbol: 'instance',
      pins: [],
      source: null,
    },
  ],
  connections: [],
  warnings: [],
});
const node: DiagramNode = {
  id: 'u_child',
  label: 'child',
  detail: '',
  kind: 'cell',
  symbol: 'instance',
  source: null,
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  pins: [],
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { resolve, promise };
}
function harness() {
  const logic = vi.fn(async () => ok(design('top')) as Result<RtlLogic>);
  const container = new Container().registerValue(TOKENS.RtlSchematic, { logic } as never);
  TestBed.configureTestingModule({
    providers: [RtlSchematicStateService, { provide: SERVICE_CONTAINER, useValue: container }],
  });
  return { state: TestBed.inject(RtlSchematicStateService), logic };
}
describe('inline RTL schematic hierarchy', () => {
  it('expands nested cells with the child module identity and reflows each ancestor', async () => {
    const { state, logic } = harness();
    await state.load('p', 'top');
    logic.mockResolvedValueOnce(ok(design('middle')));
    await state.expand('u_child', node, 'top');
    logic.mockResolvedValueOnce(ok(design('leaf')));
    await state.expand('u_child/u_child', node, 'middle');
    expect(logic.mock.calls.at(-1)).toEqual([
      { projectId: 'p', module: 'top', instanceCellId: 'u_child', parentModule: 'middle' },
    ]);
    expect(state.views().get('u_child/u_child')?.logic?.module).toBe('leaf');
    expect(state.views().get('u_child')?.graph?.width).toBe(200);
    expect(state.layout()?.width).toBe(200);
    expect(state.focus()?.path).toBe('u_child/u_child');
    const root = vi.mocked(renderExpandedLogicLayout).mock.calls.at(-1)!;
    expect(root[1].get('u_child')?.width).toBe(200);
  });
  it('does not restore an expansion after its parent was collapsed while loading', async () => {
    const { state, logic } = harness();
    await state.load('p', 'top');
    await state.expand('u_child', node, 'top');
    const pending = deferred<Result<RtlLogic>>();
    logic.mockImplementationOnce(() => pending.promise);
    const expand = state.expand('u_child/u_child', node, 'top');
    state.collapse('u_child');
    pending.resolve(ok(design('late')));
    await expand;
    expect(state.views().size).toBe(0);
    await vi.waitFor(() => expect(state.layout()?.width).toBe(100));
  });
  it('discards old project loads and expansion results on a new project', async () => {
    const { state, logic } = harness();
    const pending = deferred<Result<RtlLogic>>();
    logic.mockImplementationOnce(() => pending.promise);
    const old = state.load('old', 'old');
    await state.load('new', 'new');
    pending.resolve(ok(design('old')));
    await old;
    expect(state.logic()?.module).toBe('top');
    expect(state.error()).toBe('');
  });
  it('keeps expansion failures retryable and ignores duplicate expansion requests', async () => {
    const { state, logic } = harness();
    await state.load('p', 'top');
    logic.mockResolvedValueOnce(err(domainError('UNSUPPORTED', 'No source')));
    await state.expand('u_child', node, 'top');
    await state.expand('u_child', node, 'top');
    expect(logic).toHaveBeenCalledTimes(2);
    expect(state.views().get('u_child')?.error).toBe('No source');
    state.retry('u_child', node, 'top');
    await vi.waitFor(() => expect(state.views().get('u_child')?.graph).toBeDefined());
  });
  it('traces pin hops independently per nested graph and preserves property highlights on clear trace', async () => {
    const { state } = harness();
    await state.load('p', 'top');
    state.layout.set({
      width: 100,
      height: 100,
      nodes: [node],
      edges: [
        {
          id: 'e',
          source: 'u_child',
          target: 'other',
          sourcePinId: 'out',
          targetPinId: 'in',
          path: 'M0 0',
          net: 'data',
        },
      ],
    });
    state.highlights.set(['data']);
    state.togglePin('', 'out');
    expect(state.traces().get('')?.has('e')).toBe(true);
    state.togglePin('', 'out');
    expect(state.hasTrace()).toBe(false);
    state.togglePin('', 'in');
    state.clearTrace();
    expect(state.highlighted('', 'e', 'data')).toBe(true);
    state.clearHighlight();
    expect(state.highlighted('', 'e', 'data')).toBe(false);
  });
});
