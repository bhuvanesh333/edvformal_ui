import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import { LogLevel } from '@core/domain/enums';
import type { ConsoleLine, TclSession } from '@core/domain/models';
import { domainError, type DomainError } from '@core/result/Result';

/** A console visit owns its clear boundary, input draft and command history. */
@Injectable()
export class TclConsoleStateService {
  private readonly repository = injectService(TOKENS.ProofRepository);
  private disposed = false;
  private linesRequest = 0;
  private sessionsRequest = 0;
  private readonly allLines = signal<readonly ConsoleLine[]>([]);
  private readonly clearedBefore = signal<string | null>(null);
  readonly sessions = signal<readonly TclSession[]>([]);
  readonly command = signal('');
  readonly history = signal<readonly string[]>([]);
  readonly historyIndex = signal<number | null>(null);
  readonly linesLoading = signal(true);
  readonly sessionsLoading = signal(true);
  readonly linesError = signal<DomainError | undefined>(undefined);
  readonly sessionsError = signal<DomainError | undefined>(undefined);
  readonly commandError = signal<DomainError | undefined>(undefined);
  readonly executing = signal(false);
  readonly lines = computed(() => {
    const all = this.allLines();
    const marker = this.clearedBefore();
    if (!marker) return all;
    const index = all.findIndex((line) => line.id === marker);
    return index < 0 ? all : all.slice(index + 1);
  });
  readonly proofLines = computed(() =>
    this.lines().filter((line) => line.level === LogLevel.Ok || line.level === LogLevel.Error),
  );
  readonly lintLines = computed(() => this.lines().filter((line) => line.level === LogLevel.Warn));

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.disposed = true;
      this.linesRequest++;
      this.sessionsRequest++;
    });
  }

  async loadLines(showLoading = true): Promise<void> {
    if (this.disposed) return;
    const request = ++this.linesRequest;
    if (showLoading) this.linesLoading.set(true);
    this.linesError.set(undefined);
    try {
      const result = await this.repository.listConsoleLines();
      if (this.disposed || request !== this.linesRequest) return;
      if (result.ok) this.allLines.set(result.value);
      else this.linesError.set(result.error);
    } catch (cause) {
      if (!this.disposed && request === this.linesRequest)
        this.linesError.set(
          domainError('UNKNOWN', cause instanceof Error ? cause.message : 'Could not load console output.'),
        );
    } finally {
      if (!this.disposed && request === this.linesRequest) this.linesLoading.set(false);
    }
  }

  async loadSessions(): Promise<void> {
    if (this.disposed) return;
    const request = ++this.sessionsRequest;
    this.sessionsLoading.set(true);
    this.sessionsError.set(undefined);
    try {
      const result = await this.repository.listSessions();
      if (this.disposed || request !== this.sessionsRequest) return;
      if (result.ok) this.sessions.set(result.value);
      else this.sessionsError.set(result.error);
    } catch (cause) {
      if (!this.disposed && request === this.sessionsRequest)
        this.sessionsError.set(
          domainError('UNKNOWN', cause instanceof Error ? cause.message : 'Could not load sessions.'),
        );
    } finally {
      if (!this.disposed && request === this.sessionsRequest) this.sessionsLoading.set(false);
    }
  }

  clear(): void {
    this.clearedBefore.set(this.allLines().at(-1)?.id ?? null);
  }

  historyKey(key: string): boolean {
    const history = this.history();
    if (!history.length || (key !== 'ArrowUp' && key !== 'ArrowDown')) return false;
    const index = this.historyIndex();
    if (key === 'ArrowUp') {
      const next = index === null ? history.length - 1 : Math.max(0, index - 1);
      this.historyIndex.set(next);
      this.command.set(history[next]!);
    } else if (index !== null) {
      const next = index + 1;
      this.historyIndex.set(next >= history.length ? null : next);
      this.command.set(history[next] ?? '');
    }
    return true;
  }

  async submit(): Promise<boolean> {
    const command = this.command().trim();
    if (!command || this.executing() || this.disposed) return false;
    this.executing.set(true);
    this.commandError.set(undefined);
    try {
      const result = await this.repository.executeTcl(command);
      if (this.disposed) return false;
      if (!result.ok) {
        this.commandError.set(result.error);
        return false;
      }
      // A read started before execution must not replace the new output.
      this.linesRequest++;
      this.linesLoading.set(false);
      const existing = new Set(this.allLines().map((line) => line.id));
      this.allLines.update((lines) => [...lines, ...result.value.filter((line) => !existing.has(line.id))]);
      this.history.update((history) => [...history, command]);
      this.historyIndex.set(null);
      if (this.command().trim() === command) this.command.set('');
      // React invalidates the Console query after a successful command.
      void this.loadLines(false);
      return !this.disposed;
    } catch (cause) {
      if (!this.disposed)
        this.commandError.set(
          domainError('UNKNOWN', cause instanceof Error ? cause.message : 'Command failed.'),
        );
      return false;
    } finally {
      if (!this.disposed) this.executing.set(false);
    }
  }
}
