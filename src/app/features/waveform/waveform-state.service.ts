import { randomId } from '../../shared/utils/id';
import { computed, effect, Injectable, signal, untracked } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { VcdRangeResult, VcdSession, VcdSignal } from '@core/domain/models/vcd';
import type {
  SignalGroup,
  SignalGroupNode,
  SignalRadix,
  StoredMarkerPair,
  TransitionSearchMode,
  WaveformBookmark,
  WaveformTrack,
} from '@core/domain/models/waveform';
import {
  buildHierarchyRows,
  buildWaveformTracks,
  defaultExpandedScopes,
  preferVectorSignals,
  selectSignalIdsByName,
  trackLabel,
} from '@core/services/waveform/waveformHierarchy';
import { formatSimulationTime } from '@core/services/waveform/waveformTime';
import { bitTransitions, formatSignalValue, vectorBitValue } from '@core/services/waveform/signalValues';
import * as groupOperations from '@core/services/waveform/signalGroups';
import type { VcdSource } from '@core/ports/VcdEnginePort';
import { stripFormalWitnessSignals } from '@core/services/vcd/formalWitnessFilter';
import { SAMPLE_VCD_NAME, SAMPLE_VCD_TEXT } from '@infra/adapters/vcd/SampleVcd';
import { shellStorage } from '@infra/storage/PreferencesStorage';
import { loadBookmarks, saveBookmarks } from '@infra/storage/waveformBookmarks';

export interface TraceSourceContext {
  readonly projectId: string;
  readonly topModule: string;
}

/** Smallest viewport, in ticks. */
const MIN_SPAN = 2n;

@Injectable({ providedIn: 'root' })
export class WaveformStateService {
  readonly engine = injectService(TOKENS.VcdEngine);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private openVersion = 0;
  private fetchVersion = 0;
  private rangeVersion = 0;
  private cursorVersion = 0;
  readonly session = signal<VcdSession | null>(null);
  readonly sourceName = signal('');
  readonly sourceContext = signal<TraceSourceContext | null>(null);
  readonly signals = signal<readonly VcdSignal[]>([]);
  readonly selectedIds = signal<readonly number[]>([]);
  readonly highlightedIds = signal<readonly number[]>([]);
  readonly expandedBusIds = signal<ReadonlySet<number>>(new Set());
  readonly expandedScopes = signal<ReadonlySet<string>>(new Set());
  readonly groups = signal<readonly SignalGroup[]>([]);
  readonly groupError = signal('');
  private groupSequence = 0;
  readonly radixById = signal<Readonly<Partial<Record<number, SignalRadix>>>>({});
  readonly markerPairs = signal<readonly StoredMarkerPair[]>([]);
  readonly measuring = signal(false);
  readonly start = signal(0n);
  readonly end = signal(1n);
  readonly pixelWidth = signal(1000);
  readonly changes = signal<VcdRangeResult>({});
  readonly cursor = signal<bigint | null>(null);
  readonly values = signal<Readonly<Record<string, string>>>({});
  readonly query = signal('');
  readonly radix = signal<SignalRadix>('hex');
  readonly transitionSearchMode = signal<TransitionSearchMode>('transition');
  /** null searches every signal on the wave. */
  readonly transitionSearchSignalId = signal<number | null>(null);
  readonly transitionSearchValue = signal('');
  readonly navigationStatus = signal('');
  readonly rendererPreference = signal<'auto' | 'webgl2' | 'canvas2d'>(this.loadRendererPreference());
  private loadRendererPreference(): 'auto' | 'webgl2' | 'canvas2d' {
    const value = shellStorage.read<unknown>('waveform-renderer', 'auto');
    return value === 'webgl2' || value === 'canvas2d' ? value : 'auto';
  }
  setRendererPreference(value: 'auto' | 'webgl2' | 'canvas2d'): void {
    this.rendererPreference.set(value);
    shellStorage.write('waveform-renderer', value);
  }
  readonly loading = signal(false);
  readonly progress = signal(0);
  readonly error = signal('');
  readonly bookmarks = signal<readonly WaveformBookmark[]>([]);
  readonly selectedSignals = computed(() => {
    const byId = new Map(this.signals().map((signal) => [signal.id, signal]));
    return this.selectedIds().flatMap((id) => {
      const signal = byId.get(id);
      return signal ? [signal] : [];
    });
  });
  readonly tracks = computed(() =>
    buildWaveformTracks(this.selectedSignals(), this.expandedBusIds(), this.groups()),
  );
  readonly visibleSignalIds = computed(() => [...new Set(this.tracks().map((track) => track.signal.id))]);
  readonly groupColors = computed(() => groupOperations.colorBySignalId(this.groups()));
  readonly groupRows = computed(() => {
    const rows: SignalGroupNode[] = [];
    const visit = (nodes: readonly SignalGroupNode[]) => {
      for (const node of nodes) {
        rows.push(node);
        if (node.expanded) visit(node.children);
      }
    };
    visit(groupOperations.groupTree(this.groups()));
    return rows;
  });
  readonly filteredSignals = computed(() => {
    const query = this.query().toLowerCase();
    return preferVectorSignals(this.signals()).filter((s) =>
      (s.scope + '.' + s.name).toLowerCase().includes(query),
    );
  });
  readonly hierarchyRows = computed(() =>
    buildHierarchyRows(this.filteredSignals(), this.expandedScopes(), Boolean(this.query().trim())),
  );
  readonly trackLabel = trackLabel;
  constructor() {
    effect((onCleanup) => {
      const session = this.session();
      const tracks = this.tracks();
      const start = this.start();
      const end = this.end();
      const pixelWidth = this.pixelWidth();
      // Invalidate immediately, before the debounce, so a previous window cannot repaint this one.
      const version = ++this.rangeVersion;
      if (!session || !tracks.length) {
        this.changes.set({});
        return;
      }
      const timer = setTimeout(
        () => void this.loadRange(session.sessionId, tracks, start, end, pixelWidth, version),
        70,
      );
      onCleanup(() => clearTimeout(timer));
    });
    effect(() => {
      const session = this.session();
      const ids = this.visibleSignalIds();
      untracked(() => {
        const time = this.cursor();
        if (session && time !== null) void this.loadCursorValues(session.sessionId, ids, time);
      });
    });
  }
  async open(
    source: VcdSource,
    preferredNames: readonly string[] = [],
    context: TraceSourceContext | null = null,
  ): Promise<void> {
    this.fetchVersion++;
    const version = ++this.openVersion;
    const old = this.session();
    this.session.set(null);
    this.sourceContext.set(null);
    this.signals.set([]);
    this.selectedIds.set([]);
    this.highlightedIds.set([]);
    this.expandedBusIds.set(new Set());
    this.radixById.set({});
    this.markerPairs.set([]);
    this.transitionSearchSignalId.set(null);
    this.navigationStatus.set('');
    this.error.set('');
    this.loading.set(true);
    this.progress.set(0);
    this.changes.set({});
    this.cursor.set(null);
    this.values.set({});
    if (old) await this.engine.close(old.sessionId);
    try {
      const result = await this.engine.open(
        source.kind === 'text' ? { ...source, text: stripFormalWitnessSignals(source.text) } : source,
        (percent) => {
          if (version === this.openVersion) this.progress.set(percent);
        },
      );
      if (version !== this.openVersion) {
        if (result.ok) await this.engine.close(result.value.sessionId);
        return;
      }
      if (!result.ok) {
        this.error.set(result.error.message);
        return;
      }
      const hierarchy = await this.engine.hierarchy(result.value.sessionId);
      if (version !== this.openVersion) {
        await this.engine.close(result.value.sessionId);
        return;
      }
      if (!hierarchy.ok) {
        await this.engine.close(result.value.sessionId);
        this.error.set(hierarchy.error.message);
        return;
      }
      const signals = hierarchy.value;
      this.signals.set(signals);
      this.expandedScopes.set(defaultExpandedScopes(signals));
      this.groups.set(
        groupOperations.retainSignals(this.groups(), new Set(signals.map((signal) => signal.id))),
      );
      this.start.set(BigInt(result.value.minTime));
      this.end.set(
        BigInt(result.value.maxTime) > BigInt(result.value.minTime)
          ? BigInt(result.value.maxTime)
          : BigInt(result.value.minTime) + 1n,
      );
      const browsable = preferVectorSignals(signals);
      const preferred = selectSignalIdsByName(browsable, preferredNames);
      this.selectedIds.set(preferred.length ? preferred : browsable.slice(0, 12).map((signal) => signal.id));
      this.sourceName.set(source.kind === 'file' ? source.file.name : source.name);
      this.sourceContext.set(context);
      this.bookmarks.set(loadBookmarks(this.sourceName()));
      this.session.set(result.value);
    } catch (error) {
      if (version === this.openVersion)
        this.error.set(error instanceof Error ? error.message : 'Could not open trace.');
    } finally {
      if (version === this.openVersion) this.loading.set(false);
    }
  }
  sample() {
    return this.open({
      kind: 'text',
      name: SAMPLE_VCD_NAME,
      text: SAMPLE_VCD_TEXT,
    });
  }
  async openProjectTrace(
    projectId: string,
    path: string,
    name: string,
    signals: readonly string[] = [],
    topModule = '',
  ) {
    const version = ++this.fetchVersion;
    this.loading.set(true);
    this.error.set('');
    const result = await this.files.readFile(projectId, path);
    if (version !== this.fetchVersion) return;
    if (result.ok)
      await this.open({ kind: 'text', text: result.value, name }, signals, { projectId, topModule });
    else {
      this.error.set(result.error.message);
      this.loading.set(false);
    }
  }
  close(): void {
    this.openVersion++;
    this.fetchVersion++;
    this.rangeVersion++;
    this.cursorVersion++;
    const session = this.session();
    this.session.set(null);
    this.sourceContext.set(null);
    this.sourceName.set('');
    this.signals.set([]);
    this.selectedIds.set([]);
    this.highlightedIds.set([]);
    this.cursor.set(null);
    this.values.set({});
    this.changes.set({});
    this.loading.set(false);
    this.error.set('');
    if (session) void this.engine.close(session.sessionId);
  }
  toggle(id: number) {
    this.selectedIds.update((items) => (items.includes(id) ? items.filter((x) => x !== id) : [...items, id]));
  }
  addSignals(ids: readonly number[]) {
    const known = new Set(this.signals().map((signal) => signal.id));
    this.selectedIds.update((current) => [...new Set([...current, ...ids.filter((id) => known.has(id))])]);
  }
  highlight(id: number, extend = false) {
    this.highlightedIds.update((ids) =>
      extend ? (ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]) : [id],
    );
  }
  toggleBus(id: number) {
    this.expandedBusIds.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  toggleScope(path: string) {
    this.expandedScopes.update((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }
  radixFor(track: WaveformTrack): SignalRadix {
    return this.radixById()[track.signal.id] ?? this.radix();
  }
  setSignalRadix(id: number, radix: SignalRadix | '') {
    this.radixById.update((current) => {
      const next = { ...current };
      if (radix) next[id] = radix;
      else delete next[id];
      return next;
    });
  }
  valueFor(track: WaveformTrack): string {
    const value = this.values()[String(track.signal.id)];
    if (value === undefined) return '';
    return track.vectorIndex === null
      ? formatSignalValue(value, this.radixFor(track))
      : vectorBitValue(value, track.signal.width, track.vectorIndex);
  }
  moveSignal(id: number, position: number) {
    this.selectedIds.update((current) => {
      if (!current.includes(id)) return current;
      const next = current.filter((value) => value !== id);
      next.splice(Math.max(0, Math.min(next.length, position)), 0, id);
      return next;
    });
  }
  createGroup(parentId: string | null = null, name?: string) {
    const result = groupOperations.createGroup(
      this.groups(),
      name ?? groupOperations.suggestGroupName(this.groups(), 'Group', parentId),
      this.highlightedIds(),
      parentId,
      ++this.groupSequence,
    );
    this.applyGroupResult(result);
    if (result.ok) this.addSignals(this.highlightedIds());
  }
  renameGroup(id: string, name: string) {
    this.applyGroupResult(groupOperations.renameGroup(this.groups(), id, name));
  }
  reparentGroup(id: string, parentId: string | null) {
    this.applyGroupResult(groupOperations.moveGroupToParent(this.groups(), id, parentId));
  }
  deleteGroup(id: string) {
    this.groups.update((groups) => groupOperations.deleteGroupSubtree(groups, id));
  }
  dissolveGroup(id: string) {
    this.groups.update((groups) => groupOperations.dissolveGroup(groups, id));
  }
  colorGroup(id: string, color: string) {
    this.groups.update((groups) => groupOperations.setGroupColor(groups, id, color));
  }
  toggleGroup(id: string) {
    this.groups.update((groups) => groupOperations.toggleGroupExpanded(groups, id));
  }
  toggleGroupVisible(id: string) {
    this.groups.update((groups) => groupOperations.toggleGroupVisible(groups, id));
  }
  addToGroup(id: string, ids = this.highlightedIds()) {
    const known = new Set(this.signals().map((signal) => signal.id));
    const valid = ids.filter((signalId) => known.has(signalId));
    this.groups.update((groups) => groupOperations.addSignalsToGroup(groups, id, valid));
    this.addSignals(valid);
  }
  removeFromGroup(id: string, signalId: number) {
    this.groups.update((groups) => groupOperations.removeSignalsFromGroup(groups, id, [signalId]));
  }
  reorderGroup(id: string, position: number) {
    this.groups.update((groups) => groupOperations.moveGroupAmongSiblings(groups, id, position));
  }
  private applyGroupResult(result: groupOperations.GroupResult) {
    this.groupError.set(result.ok ? '' : result.error);
    if (result.ok) this.groups.set(result.groups);
  }
  fit() {
    const session = this.session();
    if (session) {
      this.start.set(BigInt(session.minTime));
      this.end.set(
        BigInt(session.maxTime) > BigInt(session.minTime)
          ? BigInt(session.maxTime)
          : BigInt(session.minTime) + 1n,
      );
    }
  }
  /** Scales the span by `factor` (<1 zooms in), keeping the time at `anchorRatio` of the window fixed (0.5 = centre). */
  zoom(factor: number, anchorRatio = 0.5) {
    if (!this.session()) return;
    const start = this.start();
    const span = this.end() - start > MIN_SPAN ? this.end() - start : MIN_SPAN;
    const permille = (value: number) => BigInt(Math.round(value * 1000));
    const scaled = (span * permille(factor)) / 1000n;
    const newSpan = scaled > MIN_SPAN ? scaled : MIN_SPAN;
    const anchorTime = start + (span * permille(anchorRatio)) / 1000n;
    const newStart = anchorTime - (newSpan * permille(anchorRatio)) / 1000n;
    this.setWindow(newStart, newStart + newSpan);
  }
  /** Shifts the window by `fraction` of its span in `direction` (default a quarter span). */
  pan(direction: -1 | 1, fraction = 0.25) {
    const delta =
      ((this.end() - this.start()) * BigInt(Math.round(fraction * 1000)) * BigInt(direction)) / 1000n;
    this.setWindow(this.start() + delta, this.end() + delta);
  }
  setWindow(start: bigint, end: bigint) {
    const session = this.session();
    if (!session) return;
    const min = BigInt(session.minTime);
    const max = BigInt(session.maxTime) > min ? BigInt(session.maxTime) : min + 1n;
    const span = end - start > 0n ? end - start : 1n;
    if (start < min) {
      start = min;
      end = start + span;
    }
    if (end > max) {
      end = max;
      start = end - span;
    }
    if (start < min) start = min;
    if (end <= start) end = start + 1n;
    this.start.set(start);
    this.end.set(end);
  }
  async selectTime(time: bigint) {
    this.cursor.set(time);
    const session = this.session();
    if (!session) return;
    await this.loadCursorValues(session.sessionId, this.visibleSignalIds(), time);
  }
  centerOn(time: bigint) {
    const span = this.end() - this.start();
    this.setWindow(time - span / 2n, time + span / 2n);
  }
  goToTime(time: bigint) {
    this.centerOn(time);
    void this.selectTime(time);
  }
  placeMarker(time: bigint) {
    const last = this.markerPairs().at(-1);
    if (last?.b === null)
      this.markerPairs.update((pairs) =>
        pairs.map((pair) => (pair === last ? { ...pair, b: time.toString() } : pair)),
      );
    else
      this.markerPairs.update((pairs) => [
        ...pairs,
        { index: Math.max(0, ...pairs.map((pair) => pair.index)) + 1, a: time.toString(), b: null },
      ]);
  }
  private async loadCursorValues(sessionId: number, ids: readonly number[], time: bigint) {
    const version = ++this.cursorVersion;
    const result = await this.engine.valuesAt(sessionId, ids, time.toString());
    if (version === this.cursorVersion && this.session()?.sessionId === sessionId && result.ok)
      this.values.set(result.value);
  }
  async nextTransition(direction: -1 | 1) {
    const session = this.session();
    if (!session || !this.selectedIds().length) return;
    const result = await this.engine.findTransition({
      sessionId: session.sessionId,
      signalIds: this.highlightedIds().length ? this.highlightedIds() : this.visibleSignalIds(),
      from: (this.cursor() ?? this.start()).toString(),
      direction,
      mode: 'transition',
    });
    if (result.ok && result.value) await this.selectTime(BigInt(result.value.time));
  }
  /** Previous/next match for the toolbar's transition search (mirrors the React toolbar). */
  async searchTransition(direction: -1 | 1) {
    const session = this.session();
    if (!session) return;
    const searchId = this.transitionSearchSignalId();
    const signalIds = searchId !== null ? [searchId] : [...this.selectedIds()];
    if (signalIds.length === 0) {
      this.navigationStatus.set('Add a signal to the wave first.');
      return;
    }
    const mode = this.transitionSearchMode();
    const result = await this.engine.findTransition({
      sessionId: session.sessionId,
      signalIds,
      from: (this.cursor() ?? BigInt(session.minTime)).toString(),
      direction,
      mode,
      ...(mode === 'value' ? { value: this.transitionSearchValue() } : {}),
    });
    if (this.session()?.sessionId !== session.sessionId) return;
    if (!result.ok) {
      this.navigationStatus.set('Transition search failed.');
      return;
    }
    if (!result.value) {
      this.navigationStatus.set(`No ${mode} found ${direction === 1 ? 'after' : 'before'} the cursor.`);
      return;
    }
    const time = BigInt(result.value.time);
    this.goToTime(time);
    this.navigationStatus.set(
      `${formatSimulationTime(time, session.timescale)} · value ${result.value.value}`,
    );
  }
  /** Drops every per-signal radix override so the common radix applies everywhere. */
  applyRadixToAll() {
    this.radixById.set({});
  }
  clearMarkers() {
    this.markerPairs.set([]);
  }
  clearSignals() {
    this.selectedIds.set([]);
    this.highlightedIds.set([]);
    this.expandedBusIds.set(new Set());
  }
  bookmark(label: string) {
    const time = this.cursor();
    if (time === null) return;
    this.bookmarks.update((items) => [
      ...items,
      {
        id: randomId(),
        time: time.toString(),
        label,
        annotation: '',
        color: '#f0b429',
      },
    ]);
    saveBookmarks(this.sourceName(), this.bookmarks());
  }
  removeBookmark(id: string) {
    this.bookmarks.update((items) => items.filter((item) => item.id !== id));
    saveBookmarks(this.sourceName(), this.bookmarks());
  }
  updateBookmark(id: string, patch: Partial<WaveformBookmark>) {
    this.bookmarks.update((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch, id } : item)),
    );
    saveBookmarks(this.sourceName(), this.bookmarks());
  }
  private async loadRange(
    sessionId: number,
    tracks: readonly WaveformTrack[],
    start: bigint,
    end: bigint,
    pixelWidth: number,
    version: number,
  ) {
    const result = await this.engine.range({
      sessionId,
      signalIds: [...new Set(tracks.map((track) => track.signal.id))],
      start: start.toString(),
      end: end.toString(),
      pixelWidth,
    });
    if (version !== this.rangeVersion || this.session()?.sessionId !== sessionId) return;
    if (result.ok)
      this.changes.set(
        Object.fromEntries(
          tracks.map((track) => {
            const vector = result.value[String(track.signal.id)] ?? [];
            return [
              track.key,
              track.vectorIndex === null
                ? vector
                : bitTransitions(vector, track.signal.width, track.vectorIndex),
            ];
          }),
        ),
      );
    else this.error.set(result.error.message);
  }
}
