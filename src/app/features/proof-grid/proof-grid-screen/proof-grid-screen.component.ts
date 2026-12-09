import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  ElementRef,
} from '@angular/core';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { injectService, TOKENS } from '@core/di/providers';
import type * as Models from '@core/domain/models';
import type { ReadoutMetric } from '@shared/components/readout-header/readout-header.component';
import { repositoryResource } from '@shared/utils/repositoryResource';
import { themedCanvas } from '@shared/utils/themedCanvas';
import { formatElapsed } from '@shared/utils/format';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { AsyncBoundaryComponent } from '@shared/components/async-boundary/async-boundary.component';
import { ReadoutHeaderComponent } from '@shared/components/readout-header/readout-header.component';
import { StatusTagComponent } from '@shared/components/status-tag/status-tag.component';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { ok } from '@core/result/Result';

@Component({
  selector: 'app-proof-grid-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    ReadoutHeaderComponent,
    StatusTagComponent,
    NzTableModule,
    NzButtonModule,
    NzProgressModule,
  ],
  templateUrl: './proof-grid-screen.component.html',
  styleUrl: './proof-grid-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProofGridScreenComponent {
  private readonly repo = injectService(TOKENS.ProofRepository);
  readonly message = inject(NzMessageService);
  readonly formatElapsed = formatElapsed;
  readonly threads = repositoryResource(() => this.repo.listThreads(), [] as readonly Models.ProofThread[]);
  readonly selected = signal('');
  readonly active = computed(() => this.selected() || this.threads.data()[0]?.id || '');
  readonly jobs = repositoryResource(
    () =>
      this.active()
        ? this.repo.listEngineJobs(this.active())
        : Promise.resolve(ok([] as readonly Models.EngineJob[])),
    [] as readonly Models.EngineJob[],
  );
  constructor() {
    effect(() => {
      this.active();
      void this.jobs.reload();
    });
  }
  readonly metrics = computed<ReadoutMetric[]>(() => [
    { key: 'threads', label: 'threads', value: this.threads.data().length },
    {
      key: 'running',
      label: 'running',
      value: this.threads.data().filter((t) => t.status === 'running').length,
      tone: 'info',
    },
    {
      key: 'done',
      label: 'conclusive',
      value:
        this.threads.data().reduce((s, t) => s + t.completed, 0) +
        '/' +
        this.threads.data().reduce((s, t) => s + t.total, 0),
      tone: 'success',
    },
  ]);
  formatProgress(t: Models.ProofThread) {
    return () => t.completed + '/' + t.total;
  }
  percent(t: Models.ProofThread) {
    return t.total ? Math.round((t.completed / t.total) * 100) : 0;
  }
}
