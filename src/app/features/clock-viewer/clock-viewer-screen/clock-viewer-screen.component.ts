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
import { KeyValueListComponent } from '@shared/components/key-value-list/key-value-list.component';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { paintClocks } from '../clockRenderer';

@Component({
  selector: 'app-clock-viewer-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    ReadoutHeaderComponent,
    KeyValueListComponent,
    NzTableModule,
    NzTagModule,
    NzAlertModule,
    NzButtonModule,
    NzDividerModule,
  ],
  templateUrl: './clock-viewer-screen.component.html',
  styleUrl: './clock-viewer-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClockViewerScreenComponent {
  private readonly repo = injectService(TOKENS.AnalysisRepository);
  readonly router = inject(Router);
  readonly message = inject(NzMessageService);
  readonly clocks = repositoryResource(() => this.repo.getClocks(), [] as readonly Models.ClockDefinition[]);
  readonly problems = computed(() => this.clocks.data().filter((c) => !c.isDefined));
  readonly metrics = computed<ReadoutMetric[]>(() => [
    {
      key: 'defined',
      label: 'defined',
      value: this.clocks.data().filter((c) => c.isDefined).length,
      tone: 'success',
    },
    { key: 'problems', label: 'warnings', value: this.problems().length, tone: 'warning' },
  ]);
  readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  constructor() {
    themedCanvas(
      () => this.canvas()?.nativeElement,
      () => {
        const clocks = this.clocks.data();
        return (c, p) => paintClocks(c, clocks, p);
      },
    );
  }
}
