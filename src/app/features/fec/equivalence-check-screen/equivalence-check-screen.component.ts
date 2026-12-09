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
import { KeyValueListComponent } from '@shared/components/key-value-list/key-value-list.component';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { paintMiter } from '../miterRenderer';

@Component({
  selector: 'app-equivalence-check-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    ReadoutHeaderComponent,
    StatusTagComponent,
    KeyValueListComponent,
    NzTableModule,
    NzButtonModule,
  ],
  templateUrl: './equivalence-check-screen.component.html',
  styleUrl: './equivalence-check-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquivalenceCheckScreenComponent {
  private readonly repo = injectService(TOKENS.AnalysisRepository);
  readonly router = inject(Router);
  readonly message = inject(NzMessageService);
  readonly points = repositoryResource(
    () => this.repo.getEquivalencePoints(),
    [] as readonly Models.EquivalencePoint[],
  );
  readonly cex = repositoryResource(
    () => this.repo.getEquivalenceCounterexample(),
    null as Models.EquivalenceCounterexample | null,
  );
  readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  readonly metrics = computed<ReadoutMetric[]>(() => [
    {
      key: 'equivalent',
      label: 'equivalent',
      value: this.points.data().filter((p) => p.status === 'proven').length,
      tone: 'success',
    },
    {
      key: 'differ',
      label: 'differ',
      value: this.points.data().filter((p) => p.status === 'falsified').length,
      tone: 'error',
    },
    {
      key: 'bounded',
      label: 'bounded',
      value: this.points.data().filter((p) => p.status === 'bounded').length,
      tone: 'warning',
    },
  ]);
  readonly details = computed(() => {
    const c = this.cex.data();
    return c
      ? [
          { key: 'output', label: 'Output', value: c.output },
          { key: 'stimulus', label: 'Stimulus', value: c.stimulus },
          { key: 'cycle', label: 'Cycle', value: c.cycle },
          { key: 'v1', label: 'v1 result', value: c.referenceValue },
          { key: 'v2', label: 'v2 result', value: c.implementationValue },
          { key: 'cause', label: 'Root cause', value: c.rootCause },
        ]
      : [];
  });
  constructor() {
    themedCanvas(
      () => this.canvas()?.nativeElement,
      () => {
        const output = this.cex.data()?.output ?? 'out';
        return (c, p) => paintMiter(c, p, { reference: 'alu_v1', implementation: 'alu_v2', output });
      },
    );
  }
}
