import { computed, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { DiagramLayout, DiagramNode, RtlLogic } from '@core/domain/models/schematic';
import { renderExpandedLogicLayout } from '@core/services/schematic/renderLogicLayout';
import { edgesTouchingNode, incidentEdges } from '@core/services/schematic/tracing';

export interface GateView {
  readonly loading: boolean;
  readonly logic?: RtlLogic;
  readonly graph?: DiagramLayout;
  readonly error?: string;
}
export interface SchematicSelection {
  readonly path: string;
  readonly node: DiagramNode;
  readonly parentPath: string;
  readonly module: string;
}
@Injectable()
export class RtlSchematicStateService {
  private readonly port = injectService(TOKENS.RtlSchematic);
  private generation = 0;
  private layoutVersion = 0;
  private sequence = 0;
  private readonly requests = new Map<string, number>();
  private projectId = '';
  private module = '';
  readonly logic = signal<RtlLogic | null>(null);
  readonly layout = signal<DiagramLayout | null>(null);
  readonly views = signal<ReadonlyMap<string, GateView>>(new Map());
  readonly loading = signal(false);
  readonly error = signal('');
  /** Heading for `error`: elaboration failures and layout failures read differently. */
  readonly errorTitle = signal('Could not elaborate this module');
  readonly selected = signal<SchematicSelection | null>(null);
  readonly highlights = signal<readonly string[]>([]);
  readonly property = signal('');
  readonly traces = signal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  readonly focus = signal<{ path: string; nonce: number } | null>(null);
  readonly hasTrace = computed(() => [...this.traces().values()].some((ids) => ids.size > 0));
  async load(projectId: string, module: string): Promise<void> {
    const generation = ++this.generation;
    this.layoutVersion++;
    this.requests.clear();
    this.projectId = projectId;
    this.module = module;
    this.logic.set(null);
    this.layout.set(null);
    this.views.set(new Map());
    this.selected.set(null);
    this.traces.set(new Map());
    this.error.set('');
    this.errorTitle.set('Could not elaborate this module');
    this.loading.set(true);
    try {
      if (!projectId || !module) {
        this.error.set('Supply projectId and module to open the schematic.');
        return;
      }
      const result = await this.port.logic({ projectId, module });
      if (generation !== this.generation) return;
      if (!result.ok) {
        this.error.set(result.error.message);
        return;
      }
      this.logic.set(result.value);
      await this.reflow();
      if (generation !== this.generation) return;
      const graph = this.layout();
      const wanted = new Set(this.highlights());
      if (graph && wanted.size)
        for (const node of graph.nodes) {
          if (
            node.symbol === 'instance' &&
            graph.edges.some(
              (edge) =>
                edge.net && wanted.has(edge.net) && (edge.source === node.id || edge.target === node.id),
            )
          )
            void this.expand(node.id, node, module);
        }
    } catch (cause) {
      if (generation === this.generation)
        this.error.set(cause instanceof Error ? cause.message : 'Could not render schematic.');
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
  destroy(): void {
    this.generation++;
    this.layoutVersion++;
    this.requests.clear();
  }
  select(path: string, node: DiagramNode, parentModule: string, parentPath = ''): void {
    this.selected.update((current) =>
      current?.path === path ? null : { path, node, parentPath, module: parentModule },
    );
    if (node.kind === 'cell' && node.symbol === 'instance') void this.expand(path, node, parentModule);
  }
  async expand(path: string, node: DiagramNode, parentModule: string): Promise<void> {
    if (node.symbol !== 'instance' || this.views().has(path)) return;
    const generation = this.generation;
    const request = ++this.sequence;
    this.requests.set(path, request);
    this.views.update((current) => new Map(current).set(path, { loading: true }));
    try {
      const result = await this.port.logic({
        projectId: this.projectId,
        module: this.module,
        instanceCellId: node.id,
        parentModule,
      });
      if (generation !== this.generation || this.requests.get(path) !== request) return;
      if (!result.ok) {
        this.views.update((current) =>
          new Map(current).set(path, { loading: false, error: result.error.message }),
        );
        return;
      }
      this.views.update((current) => new Map(current).set(path, { loading: false, logic: result.value }));
      await this.reflow(path);
    } catch (cause) {
      if (generation === this.generation && this.requests.get(path) === request)
        this.views.update((current) =>
          new Map(current).set(path, {
            loading: false,
            error: cause instanceof Error ? cause.message : 'Could not expand instance.',
          }),
        );
    }
  }
  collapse(path: string): void {
    for (const key of this.requests.keys())
      if (key === path || key.startsWith(path + '/')) this.requests.delete(key);
    const remove = <T>(current: ReadonlyMap<string, T>) =>
      new Map([...current].filter(([key]) => key !== path && !key.startsWith(path + '/')));
    this.views.update(remove);
    this.traces.update(remove);
    if (this.selected()?.path.startsWith(path + '/')) this.selected.set(null);
    void this.reflow();
  }
  retry(path: string, node: DiagramNode, parentModule: string): void {
    this.collapse(path);
    void this.expand(path, node, parentModule);
  }
  private async reflow(focusPath?: string): Promise<void> {
    const logic = this.logic();
    if (!logic) return;
    const version = ++this.layoutVersion;
    const generation = this.generation;
    const snapshot = this.views();
    const resolved = new Map<string, GateView>();
    const build = async (design: RtlLogic, parent: string): Promise<DiagramLayout> => {
      const children = [...snapshot].filter(([path, view]) => view.logic && this.parent(path) === parent);
      const expansions = new Map<string, DiagramLayout>();
      for (const [path, view] of children) {
        const graph = await build(view.logic!, path);
        expansions.set(path.slice(parent ? parent.length + 1 : 0), graph);
        resolved.set(path, { ...view, graph });
      }
      return renderExpandedLogicLayout(design, expansions);
    };
    try {
      const graph = await build(logic, '');
      if (generation !== this.generation || version !== this.layoutVersion) return;
      this.layout.set(graph);
      this.views.update(
        (current) => new Map([...current].map(([path, view]) => [path, resolved.get(path) ?? view])),
      );
      if (focusPath && this.views().has(focusPath))
        this.focus.update((current) => ({ path: focusPath, nonce: (current?.nonce ?? 0) + 1 }));
    } catch (cause) {
      if (generation === this.generation && version === this.layoutVersion) {
        this.errorTitle.set('Could not lay out the diagram');
        this.error.set(cause instanceof Error ? cause.message : 'Could not lay out diagram.');
      }
    }
  }
  private parent(path: string): string {
    const index = path.lastIndexOf('/');
    return index < 0 ? '' : path.slice(0, index);
  }
  graphAt(path: string): DiagramLayout | null {
    return path ? (this.views().get(path)?.graph ?? null) : this.layout();
  }
  togglePin(parentPath: string, pinId: string): void {
    const graph = this.graphAt(parentPath);
    if (!graph) return;
    const hop = incidentEdges(graph.edges, pinId);
    if (!hop.length) return;
    this.traces.update((current) => {
      const next = new Map(current);
      const ids = new Set(next.get(parentPath));
      const remove = hop.every((edge) => ids.has(edge.id));
      for (const edge of hop)
        if (remove) ids.delete(edge.id);
        else ids.add(edge.id);
      next.set(parentPath, ids);
      return next;
    });
  }
  readonly highlightedIds = computed(() => {
    const graphs = new Map<string, DiagramLayout>();
    const root = this.layout();
    if (root) graphs.set('', root);
    for (const [path, view] of this.views()) if (view.graph) graphs.set(path, view.graph);
    const result = new Map<string, ReadonlySet<string>>();
    const wanted = new Set(this.highlights());
    const selected = this.selected();
    for (const [path, graph] of graphs) {
      const ids = new Set(this.traces().get(path));
      for (const edge of graph.edges) if (edge.net && wanted.has(edge.net)) ids.add(edge.id);
      if (selected?.parentPath === path)
        for (const id of edgesTouchingNode(graph.edges, selected.node.id)) ids.add(id);
      result.set(path, ids);
    }
    return result;
  });
  highlighted(parentPath: string, edgeId: string, _net?: string | null): boolean {
    return this.highlightedIds().get(parentPath)?.has(edgeId) ?? false;
  }
  clearTrace(): void {
    this.traces.set(new Map());
  }
  clearHighlight(): void {
    this.highlights.set([]);
    this.property.set('');
  }
}
