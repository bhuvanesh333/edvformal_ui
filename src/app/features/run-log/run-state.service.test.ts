import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { RunPort, RunStatus, RunStatusListener } from '@core/ports';
import { domainError, err, ok, type Result } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { RunStateService } from './run-state.service';
const idle: RunStatus = { state: null, logTail: [] };
const running: RunStatus = {
  state: 'running',
  command: 'edvformal -f run/run.tcl',
  startedAt: '2026-12-09T06:00:00Z',
  logTail: [],
};
const failed: RunStatus = {
  ...running,
  state: 'failed',
  logTail: ["Could not start 'edvformal -f run/run.tcl': [Errno 2] No such file or directory"],
};
const injectors: EnvironmentInjector[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  injectors.splice(0).forEach((i) => {
    if (!i.destroyed) i.destroy();
  });
  vi.useRealTimers();
});
function setup(initial: RunStatus = idle) {
  const listeners: RunStatusListener[] = [];
  const stops: ReturnType<typeof vi.fn>[] = [];
  const getStatus = vi.fn(async (_id: string): Promise<Result<RunStatus>> => ok(initial));
  const startTcl = vi.fn(async (): Promise<Result<RunStatus>> => ok(running));
  const stop = vi.fn(async (): Promise<Result<RunStatus>> => ok({ ...running, state: 'stopped' }));
  const watchLog = vi.fn((_id: string, listener: RunStatusListener) => {
    listeners.push(listener);
    const dispose = vi.fn();
    stops.push(dispose);
    return dispose;
  });
  const container = new Container().registerValue(TOKENS.Run, {
    getStatus,
    startTcl,
    start: startTcl,
    stop,
    watchLog,
  } as unknown as RunPort);
  const injector = createEnvironmentInjector(
    [{ provide: SERVICE_CONTAINER, useValue: container }],
    null as unknown as EnvironmentInjector,
  );
  injectors.push(injector);
  const state = runInInjectionContext(injector, () => new RunStateService());
  return { state, getStatus, startTcl, watchLog, listeners, stops, injector };
}
it('polls an active run to failure and retrieves its missing launch error without a socket frame', async () => {
  const { state, getStatus } = setup(running);
  await state.connect('p');
  getStatus.mockResolvedValue(ok(failed));
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.status()).toEqual(failed);
  await vi.advanceTimersByTimeAsync(10000);
  expect(getStatus).toHaveBeenCalledTimes(2);
});
it('reopens the log subscription for each new run after an idle/terminal socket closes', async () => {
  const { state, watchLog, stops, listeners, getStatus } = setup();
  await state.connect('p');
  await state.execute('startTcl');
  expect(watchLog).toHaveBeenCalledTimes(2);
  expect(stops[0]).toHaveBeenCalledOnce();
  listeners[0](failed);
  expect(state.status()?.state).toBe('running');
  listeners[1](failed);
  expect(state.status()).toEqual(failed);
  await vi.advanceTimersByTimeAsync(5000);
  expect(getStatus).toHaveBeenCalledOnce();
});
it('accepts immediate launch failure and does not revive it from a delayed running frame', async () => {
  const { state, startTcl, listeners, getStatus } = setup();
  await state.connect('p');
  startTcl.mockResolvedValue(ok(failed));
  await state.execute('startTcl');
  listeners[1](running);
  expect(state.status()).toEqual(failed);
  await vi.advanceTimersByTimeAsync(5000);
  expect(getStatus).toHaveBeenCalledOnce();
});
it('accepts a terminal REST result despite a running heartbeat arriving during the read', async () => {
  const { state, getStatus, listeners } = setup(running);
  await state.connect('p');
  let finish!: (result: Result<RunStatus>) => void;
  getStatus.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const pending = state.refresh();
  listeners[0]({ ...running, logTail: ['Starting…'] });
  finish(ok(failed));
  await pending;
  expect(state.status()).toEqual(failed);
});
it('rejects a delayed running REST result after the socket reports failure', async () => {
  const { state, getStatus, listeners } = setup(running);
  await state.connect('p');
  let finish!: (result: Result<RunStatus>) => void;
  getStatus.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const pending = state.refresh();
  listeners[0](failed);
  finish(ok(running));
  await pending;
  expect(state.status()).toEqual(failed);
});
it('accepts the new run response even if the previous subscription updates during launch', async () => {
  const { state, startTcl, listeners } = setup({ ...failed, startedAt: '2026-12-08T06:00:00Z' });
  await state.connect('p');
  let finish!: (result: Result<RunStatus>) => void;
  startTcl.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const pending = state.execute('startTcl');
  listeners[0]({ ...failed, startedAt: '2026-12-08T06:00:00Z' });
  finish(ok(running));
  await pending;
  expect(state.status()).toEqual(running);
});
it('ignores a status read from before the launch and old-project socket callbacks', async () => {
  const { state, getStatus, listeners } = setup();
  let finish!: (result: Result<RunStatus>) => void;
  getStatus.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const connecting = state.connect('old');
  await state.execute('startTcl');
  finish(ok(idle));
  await connecting;
  expect(state.status()?.state).toBe('running');
  await state.connect('new');
  listeners[1](failed);
  expect(state.status()).toEqual(idle);
});
it('retries failed status reads and stops timers/subscriptions on destruction', async () => {
  const { state, getStatus, injector, stops } = setup(running);
  await state.connect('p');
  getStatus.mockResolvedValueOnce(err(domainError('TRANSPORT_FAILED', 'offline')));
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.error()?.message).toBe('offline');
  getStatus.mockResolvedValue(ok(failed));
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.status()).toEqual(failed);
  expect(state.error()).toBeNull();
  injector.destroy();
  await vi.advanceTimersByTimeAsync(10000);
  expect(getStatus).toHaveBeenCalledTimes(3);
  expect(stops[0]).toHaveBeenCalledOnce();
});

it('cancels an active poll on destruction and ignores its late response', async () => {
  const { state, getStatus, injector, listeners } = setup(running);
  await state.connect('p');
  let finish!: (result: Result<RunStatus>) => void;
  getStatus.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await vi.advanceTimersByTimeAsync(2000);
  injector.destroy();
  finish(ok(failed));
  listeners[0](failed);
  await vi.advanceTimersByTimeAsync(10000);
  expect(state.status()).toBeNull();
  expect(getStatus).toHaveBeenCalledTimes(2);
});
