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
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzDividerModule } from 'ng-zorro-antd/divider';

@Component({
  selector: 'app-testbench-analyzer-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    ReadoutHeaderComponent,
    NzTableModule,
    NzAlertModule,
    NzButtonModule,
    NzProgressModule,
    NzDividerModule,
  ],
  templateUrl: './testbench-analyzer-screen.component.html',
  styleUrl: './testbench-analyzer-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestbenchAnalyzerScreenComponent {
  private readonly repo = injectService(TOKENS.AnalysisRepository);
  readonly router = inject(Router);
  readonly message = inject(NzMessageService);
  readonly stimulus = repositoryResource(
    () => this.repo.getStimulusCoverage(),
    [] as readonly Models.StimulusCoverage[],
  );
  readonly issues = repositoryResource(
    () => this.repo.getTestbenchIssues(),
    [] as readonly Models.TestbenchIssue[],
  );
  readonly byCoverage = (a: Models.StimulusCoverage, b: Models.StimulusCoverage) =>
    a.coveragePercent - b.coveragePercent;
  readonly metrics = computed<ReadoutMetric[]>(() => {
    const rows = this.stimulus.data(),
      n = rows.filter((r) => r.isAdequate).length;
    return [
      { key: 'adequate', label: 'adequate', value: n, tone: 'success' },
      { key: 'sparse', label: 'sparse', value: rows.length - n, tone: 'warning' },
      {
        key: 'avg',
        label: 'avg cover',
        value:
          (rows.length ? Math.round(rows.reduce((s, r) => s + r.coveragePercent, 0) / rows.length) : 0) + '%',
        tone: 'info',
      },
    ];
  });
  tone(n: number) {
    return n >= 80 ? 'var(--edv-success)' : n >= 50 ? 'var(--edv-info)' : 'var(--edv-warning)';
  }
}
