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
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzProgressModule } from 'ng-zorro-antd/progress';

@Component({
  selector: 'app-combo-loop-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    ReadoutHeaderComponent,
    NzTableModule,
    NzTagModule,
    NzAlertModule,
    NzProgressModule,
  ],
  templateUrl: './combo-loop-screen.component.html',
  styleUrl: './combo-loop-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComboLoopScreenComponent {
  private readonly repo = injectService(TOKENS.AnalysisRepository);
  readonly loops = repositoryResource(() => this.repo.getComboLoops(), [] as readonly Models.ComboLoop[]);
  readonly heatmap = repositoryResource(
    () => this.repo.getLoopHeatmap(),
    [] as readonly Models.LoopHeatmapEntry[],
  );
  readonly metrics = computed<ReadoutMetric[]>(() => {
    const live = this.loops.data().filter((l) => !l.isCut).length;
    return [
      { key: 'live', label: 'live', value: live, tone: 'error' },
      { key: 'cut', label: 'cut', value: this.loops.data().length - live, tone: 'success' },
    ];
  });
  readonly Math = Math;
}
