import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { injectService, TOKENS } from '@core/di/providers';
import { formatLogTimestamp } from '@shared/utils/format';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { ShellStateService } from '../../shell/shell-state.service';
import { classifyRunLogLine, type RunLogLevel } from '../logLevel';
import { clampHeight, computeMaxHeight, DEFAULT_HEIGHT } from '../runLogPanelSizing';
import { RunStateService } from '../run-state.service';

interface Line {
  readonly index: number;
  readonly text: string;
  readonly level: RunLogLevel;
  readonly timestamp?: string;
}

const RUN_PRESENTATION = {
  idle: { badge: 'default', label: 'No run yet' },
  running: { badge: 'processing', label: 'Running' },
  completed: { badge: 'success', label: 'Completed' },
  failed: { badge: 'error', label: 'Failed' },
  stopped: { badge: 'warning', label: 'Stopped' },
} as const;

/**
 * Bottom log panel for a project's run. Lines are colour-coded by a keyword
 * heuristic; timestamps are captured client-side when a line first arrives,
 * since the run stream carries none of its own.
 */
@Component({
  selector: 'app-run-log-panel',
  standalone: true,
  imports: [NgTemplateOutlet, NzBadgeModule, NzButtonModule, NzIconModule, NzTabsModule, NzTooltipModule],
  templateUrl: './run-log-panel.component.html',
  styleUrl: './run-log-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunLogPanelComponent {
  readonly run = inject(RunStateService);
  readonly shell = inject(ShellStateService);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly reportPort = injectService(TOKENS.Run);
  private readonly files = injectService(TOKENS.WorkspaceFiles);

  readonly projectId = computed(() => this.workspace.project()?.id ?? null);
  private readonly runState = computed(() => this.run.status()?.state ?? null);
  readonly reportLines = signal<readonly Line[]>([]);
  private reportRequest = 0;
  readonly collapsed = signal(false);
  readonly fullscreen = signal(false);
  private readonly clearedCount = signal(0);
  private readonly stamps = signal<readonly string[]>([]);
  private readonly chosenHeight = signal(DEFAULT_HEIGHT);
  private readonly maxHeight = signal(computeMaxHeight());
  private trackedStartedAt: string | undefined;

  readonly height = computed(() => clampHeight(this.chosenHeight(), this.maxHeight()));
  readonly presentation = computed(
    () => RUN_PRESENTATION[this.run.status()?.state ?? 'idle'] ?? RUN_PRESENTATION.idle,
  );
  readonly lines = computed<readonly Line[]>(() => {
    const tail = this.run.status()?.logTail ?? [];
    const cleared = this.clearedCount();
    const stamps = this.stamps();
    return tail.slice(cleared).map((text, offset) => {
      const index = cleared + offset;
      return { index, text, level: classifyRunLogLine(text), timestamp: stamps[index] };
    });
  });
  readonly errorLines = computed(() =>
    this.lines().filter((line) => line.level === 'error' || line.level === 'warn'),
  );

  constructor() {
    effect((onCleanup) => {
      const projectId = this.projectId();
      this.reportRequest++;
      this.reportLines.set([]);
      if (!projectId) return;
      const stop = this.files.watch(projectId, '', (event) => {
        if (
          event.type === 'changes' &&
          event.changes.some((change) => /(^|\/)edvformal_report\.log$/.test(change.path))
        )
          void this.refreshReport(projectId);
      });
      onCleanup(stop);
    });
    effect((onCleanup) => {
      const projectId = this.projectId();
      const state = this.runState();
      if (!projectId) return;
      void this.refreshReport(projectId);
      if (state === 'running') {
        const timer = setInterval(() => void this.refreshReport(projectId), 2000);
        onCleanup(() => clearInterval(timer));
      }
    });
    const onResize = () => this.maxHeight.set(computeMaxHeight());
    window.addEventListener('resize', onResize);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', onResize));

    // A new run starts a fresh log from the panel's point of view.
    effect(() => {
      const startedAt = this.run.status()?.startedAt;
      const length = this.run.status()?.logTail.length ?? 0;
      untracked(() => {
        if (startedAt !== this.trackedStartedAt) {
          this.trackedStartedAt = startedAt;
          this.clearedCount.set(0);
          this.stamps.set([]);
        }
        this.stamps.update((current) => {
          if (current.length >= length) return current;
          const next = current.slice();
          while (next.length < length) next.push(formatLogTimestamp(new Date()));
          return next;
        });
      });
    });
    // Keep the newest output in view.
    effect(() => {
      this.lines().length;
      this.reportLines().length;
      queueMicrotask(() =>
        document.querySelectorAll<HTMLElement>('.run-log-panel .console-output').forEach((node) => {
          node.scrollTop = node.scrollHeight;
        }),
      );
    });
  }

  private async refreshReport(projectId: string): Promise<void> {
    const request = ++this.reportRequest;
    const result = await this.reportPort.getTclReport(projectId);
    if (request !== this.reportRequest || projectId !== this.projectId()) return;
    if (!result.ok) return;
    const previous = this.reportLines();
    const timestamp = formatLogTimestamp(new Date());
    this.reportLines.set(
      (result.value.available ? result.value.lines : []).map((text, index) => ({
        index,
        text,
        level: classifyRunLogLine(text),
        timestamp: previous[index]?.text === text ? previous[index]!.timestamp : timestamp,
      })),
    );
  }

  clear(): void {
    this.clearedCount.set(this.run.status()?.logTail.length ?? 0);
  }

  toggleFullscreen(): void {
    this.fullscreen.set(!this.fullscreen());
    this.collapsed.set(false);
  }

  /** Drag the panel's top edge to resize it; dragging up grows it. */
  startResize(event: PointerEvent): void {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = this.height();
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const onMove = (move: PointerEvent) =>
      this.chosenHeight.set(clampHeight(startHeight + (startY - move.clientY), this.maxHeight()));
    const onUp = () => {
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
}
