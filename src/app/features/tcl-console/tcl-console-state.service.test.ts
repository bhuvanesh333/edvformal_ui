import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import { LogLevel } from '@core/domain/enums';
import type { ConsoleLine, TclSession } from '@core/domain/models';
import type { ProofRepository } from '@core/ports';
import { domainError, err, ok, type Result } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { TclConsoleStateService } from './tcl-console-state.service';

const injectors: EnvironmentInjector[] = [];
afterEach(() => {
  for (const injector of injectors.splice(0)) if (!injector.destroyed) injector.destroy();
});
const line = (id: string, level: LogLevel, message = id): ConsoleLine => ({
  id,
  level,
  message,
  timestamp: null,
});

function setup() {
  let nextId = 0;
  const disk = [
    line('info', LogLevel.Info),
    line('ok', LogLevel.Ok),
    line('warning', LogLevel.Warn),
    line('error', LogLevel.Error),
  ];
  const listConsoleLines = vi.fn(async (): Promise<Result<readonly ConsoleLine[]>> => ok([...disk]));
  const listSessions = vi.fn(
    async (): Promise<Result<readonly TclSession[]>> => ok([{ id: 's', name: 'local', state: 'active' }]),
  );
  const executeTcl = vi.fn(async (command: string): Promise<Result<readonly ConsoleLine[]>> => {
    const emitted = [
      line(`command-${nextId++}`, LogLevel.Command, command),
      line(`result-${nextId++}`, LogLevel.Info, 'Executed'),
    ];
    disk.push(...emitted);
    return ok(emitted);
  });
  const container = new Container().registerValue(TOKENS.ProofRepository, {
    listConsoleLines,
    listSessions,
    executeTcl,
  } as unknown as ProofRepository);
  const injector = createEnvironmentInjector(
    [{ provide: SERVICE_CONTAINER, useValue: container }],
    null as unknown as EnvironmentInjector,
  );
  injectors.push(injector);
  return {
    state: runInInjectionContext(injector, () => new TclConsoleStateService()),
    injector,
    disk,
    listConsoleLines,
    listSessions,
    executeTcl,
  };
}

describe('TCL console state', () => {
  it('filters proof and lint messages and clears only the current view', async () => {
    const h = setup();
    await Promise.all([h.state.loadLines(), h.state.loadSessions()]);
    expect(h.state.sessions()[0]?.name).toBe('local');
    expect(h.state.proofLines().map((item) => item.id)).toEqual(['ok', 'error']);
    expect(h.state.lintLines().map((item) => item.id)).toEqual(['warning']);
    h.state.clear();
    expect(h.state.lines()).toEqual([]);
    await h.state.loadLines();
    expect(h.state.lines()).toEqual([]);
    h.state.command.set('get_clock');
    expect(await h.state.submit()).toBe(true);
    expect(h.state.lines().map((item) => item.message)).toEqual(['get_clock', 'Executed']);
    expect(h.disk).toHaveLength(6);
    expect(new Set(h.state.lines().map((item) => item.id)).size).toBe(2);
  });

  it('trims successful commands and navigates history without crossing its bounds', async () => {
    const h = setup();
    h.state.command.set('   ');
    expect(await h.state.submit()).toBe(false);
    expect(h.executeTcl).not.toHaveBeenCalled();
    h.state.command.set('  first  ');
    await h.state.submit();
    h.state.command.set('second');
    await h.state.submit();
    expect(h.executeTcl.mock.calls.map(([command]) => command)).toEqual(['first', 'second']);
    expect(h.state.historyKey('Escape')).toBe(false);
    h.state.historyKey('ArrowUp');
    expect(h.state.command()).toBe('second');
    h.state.historyKey('ArrowUp');
    h.state.historyKey('ArrowUp');
    expect(h.state.command()).toBe('first');
    h.state.historyKey('ArrowDown');
    expect(h.state.command()).toBe('second');
    h.state.historyKey('ArrowDown');
    expect(h.state.command()).toBe('');
    expect(h.state.historyIndex()).toBeNull();
  });

  it('retains a failed command for retry and does not add it to history', async () => {
    const h = setup();
    h.executeTcl.mockResolvedValueOnce(err(domainError('TRANSPORT_FAILED', 'Interpreter unavailable')));
    h.state.command.set('prove -all');
    expect(await h.state.submit()).toBe(false);
    expect(h.state.command()).toBe('prove -all');
    expect(h.state.history()).toEqual([]);
    expect(h.state.commandError()?.message).toBe('Interpreter unavailable');
    expect(h.state.executing()).toBe(false);
    expect(await h.state.submit()).toBe(true);
    expect(h.state.command()).toBe('');
    expect(h.state.commandError()).toBeUndefined();
    expect(h.state.history()).toEqual(['prove -all']);
  });

  it('prevents duplicate execution and preserves a newer input draft', async () => {
    const h = setup();
    let finish!: (value: Result<readonly ConsoleLine[]>) => void;
    h.executeTcl.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    h.state.command.set('first');
    const pending = h.state.submit();
    h.state.command.set('new draft');
    expect(await h.state.submit()).toBe(false);
    finish(ok([]));
    expect(await pending).toBe(true);
    expect(h.executeTcl).toHaveBeenCalledTimes(1);
    expect(h.state.command()).toBe('new draft');
    expect(h.state.history()).toEqual(['first']);
  });

  it('retries failed loads independently and ignores older refresh results', async () => {
    const h = setup();
    h.listConsoleLines.mockResolvedValueOnce(err(domainError('UNKNOWN', 'Output unavailable')));
    h.listSessions.mockRejectedValueOnce(new Error('Sessions unavailable'));
    await Promise.all([h.state.loadLines(), h.state.loadSessions()]);
    expect(h.state.linesLoading()).toBe(false);
    expect(h.state.sessionsLoading()).toBe(false);
    expect(h.state.linesError()?.message).toBe('Output unavailable');
    expect(h.state.sessionsError()?.message).toBe('Sessions unavailable');
    await Promise.all([h.state.loadLines(), h.state.loadSessions()]);
    expect(h.state.linesError()).toBeUndefined();
    expect(h.state.sessionsError()).toBeUndefined();
    let finish!: (value: Result<readonly ConsoleLine[]>) => void;
    h.listConsoleLines.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const older = h.state.loadLines();
    h.disk.push(line('latest', LogLevel.Ok));
    await h.state.loadLines();
    finish(ok([]));
    await older;
    expect(h.state.lines().at(-1)?.id).toBe('latest');
  });

  it('ignores commands completing after the console has been destroyed', async () => {
    const h = setup();
    let finish!: (value: Result<readonly ConsoleLine[]>) => void;
    h.executeTcl.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    h.state.command.set('pending');
    const pending = h.state.submit();
    h.injector.destroy();
    finish(ok([line('late', LogLevel.Ok)]));
    expect(await pending).toBe(false);
    expect(h.state.history()).toEqual([]);
    expect(h.state.lines()).toEqual([]);
    expect(h.listConsoleLines).not.toHaveBeenCalled();
  });
});
