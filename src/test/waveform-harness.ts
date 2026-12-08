import '@angular/compiler';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { vi } from 'vitest';
import type { VcdSession, VcdSignal } from '@core/domain/models/vcd';
import type { VcdEnginePort } from '@core/ports/VcdEnginePort';
import type { WorkspaceFilesPort } from '@core/ports/WorkspaceFilesPort';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import { ok } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
import { ComparisonStateService } from '@features/waveform/comparison-state.service';

export { TestBed };
export const SESSION: VcdSession = {
  sessionId: 1,
  timescale: '1ns',
  minTime: '0',
  maxTime: '100',
  signalCount: 3,
};
export const SIGNALS: readonly VcdSignal[] = [
  { id: 1, name: 'clk', scope: 'tb', type: 'wire', width: 1 },
  { id: 2, name: 'data[3:0]', scope: 'tb', type: 'wire', width: 4 },
  { id: 3, name: 'enable', scope: 'tb', type: 'wire', width: 1 },
];
export const EMPTY_COMPARISON = {
  transitions: [] as readonly (readonly [string, string])[],
  summary: {
    comparedTicks: '100',
    mismatchTicks: '0',
    unknownTicks: '0',
    mismatchIntervals: 0,
    firstMismatch: null,
    lastMismatch: null,
    perBitMismatchTicks: [] as readonly string[],
  },
};
export function initializeWaveformTests(): void {
  TestBed.resetTestEnvironment();
  TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
}
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
export function createWaveformHarness(
  overrides: Partial<VcdEnginePort> = {},
  filesOverride: Partial<WorkspaceFilesPort> = {},
) {
  let sequence = 100;
  const engine: VcdEnginePort = {
    open: vi.fn(async () => ok({ ...SESSION, sessionId: ++sequence })),
    hierarchy: vi.fn(async () => ok(SIGNALS)),
    search: vi.fn(async () => ok(SIGNALS)),
    range: vi.fn(async () =>
      ok({
        '1': [
          ['0', '0'],
          ['10', '1'],
        ],
        '2': [
          ['0', '0000'],
          ['10', '1010'],
        ],
      } as const),
    ),
    trace: vi.fn(async () => ok({})),
    valuesAt: vi.fn(async () => ok({ '1': '1', '2': '1010', '3': '0' })),
    findTransition: vi.fn(async () => ok(null)),
    compare: vi.fn(async () => ok(EMPTY_COMPARISON)),
    close: vi.fn(async () => ok(undefined)),
    ...overrides,
  };
  const files = { readFile: vi.fn(async () => ok('')), ...filesOverride } as unknown as WorkspaceFilesPort;
  const container = new Container()
    .registerValue(TOKENS.VcdEngine, engine)
    .registerValue(TOKENS.WorkspaceFiles, files);
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), { provide: SERVICE_CONTAINER, useValue: container }],
  });
  const waveform = TestBed.inject(WaveformStateService);
  const comparison = TestBed.inject(ComparisonStateService);
  waveform.signals.set(SIGNALS);
  waveform.selectedIds.set(SIGNALS.map((signal) => signal.id));
  waveform.session.set(SESSION);
  waveform.start.set(0n);
  waveform.end.set(100n);
  TestBed.tick();
  return { waveform, comparison, engine, files };
}
