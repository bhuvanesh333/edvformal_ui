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
import { MetricTileComponent } from '@shared/components/metric-tile/metric-tile.component';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzAlertModule } from 'ng-zorro-antd/alert';

@Component({
  selector: 'app-profiler-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    ReadoutHeaderComponent,
    MetricTileComponent,
    NzTableModule,
    NzTagModule,
    NzAlertModule,
  ],
  templateUrl: './profiler-screen.component.html',
  styleUrl: './profiler-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilerScreenComponent {
  private readonly repo = injectService(TOKENS.AnalysisRepository);
  readonly entries = repositoryResource(
    () => this.repo.getProfilerEntries(),
    [] as readonly Models.ProfilerEntry[],
  );
  readonly buckets = repositoryResource(() => this.repo.getComplexityBuckets(), {
    high: 0,
    medium: 0,
    low: 0,
  });
  readonly byTime = (a: Models.ProfilerEntry, b: Models.ProfilerEntry) => a.seconds - b.seconds;
  readonly byName = (a: Models.ProfilerEntry, b: Models.ProfilerEntry) =>
    a.property.localeCompare(b.property);
  readonly slowest = computed(
    () => [...this.entries.data()].sort((a, b) => b.seconds - a.seconds)[0]?.property,
  );
  readonly metrics = computed<ReadoutMetric[]>(() => [
    {
      key: 'total',
      label: 'total s',
      value: this.entries
        .data()
        .reduce((s, e) => s + e.seconds, 0)
        .toFixed(1),
      tone: 'info',
    },
    { key: 'tracked', label: 'tracked', value: this.entries.data().length },
    { key: 'high', label: 'high complexity', value: this.buckets.data().high, tone: 'error' },
  ]);
}
