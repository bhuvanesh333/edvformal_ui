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
import { StatusTagComponent } from '@shared/components/status-tag/status-tag.component';
import { KeyValueListComponent } from '@shared/components/key-value-list/key-value-list.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { paintProofStructure } from '../proofStructureRenderer';

@Component({
  selector: 'app-proof-structure-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    StatusTagComponent,
    KeyValueListComponent,
    NzButtonModule,
    NzDividerModule,
  ],
  templateUrl: './proof-structure-screen.component.html',
  styleUrl: './proof-structure-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProofStructureScreenComponent {
  private readonly repo = injectService(TOKENS.ProofRepository);
  readonly message = inject(NzMessageService);
  readonly graph = repositoryResource(() => this.repo.getProofStructure(), {
    nodes: [],
    edges: [],
  } as Models.ProofStructureGraph);
  readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  readonly operations = ['Assume-Guarantee', 'Partition', 'Stopat', 'Case Split', 'Edit'];
  constructor() {
    themedCanvas(
      () => this.canvas()?.nativeElement,
      () => {
        const graph = this.graph.data();
        return (c, p) => paintProofStructure(c, graph, p);
      },
    );
  }
}
