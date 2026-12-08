import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject } from '@angular/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { ActivatedRoute } from '@angular/router';
import type { DiagramNode } from '@core/domain/models/schematic';
import { RtlSchematicStateService } from '../rtl-schematic-state.service';
import { RtlSchematicCanvasComponent } from '../rtl-schematic-canvas/rtl-schematic-canvas.component';
@Component({
  selector: 'app-rtl-schematic-view-page',
  standalone: true,
  imports: [NzAlertModule, NzButtonModule, NzSpinModule, RtlSchematicCanvasComponent],
  providers: [RtlSchematicStateService],
  templateUrl: './rtl-schematic-view-page.component.html',
  styleUrl: './rtl-schematic-view-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RtlSchematicViewPageComponent {
  readonly state = inject(RtlSchematicStateService);
  private readonly route = inject(ActivatedRoute);
  private projectId = '';
  constructor() {
    const subscription = this.route.queryParamMap.subscribe((params) => {
      this.projectId = params.get('projectId') ?? '';
      const module = params.get('module') ?? '';
      this.state.highlights.set((params.get('highlight') ?? '').split(',').filter(Boolean));
      this.state.property.set(params.get('property') ?? '');
      document.title = 'RTL Logic — ' + module;
      void this.state.load(this.projectId, module);
    });
    inject(DestroyRef).onDestroy(() => {
      subscription.unsubscribe();
      this.state.destroy();
    });
  }
  source(node: DiagramNode): void {
    if (!node.source) return;
    window.opener?.postMessage(
      {
        type: 'edvformal:go-to-rtl-source',
        projectId: this.projectId,
        path: node.source.path,
        line: node.source.line,
        column: node.source.column ?? 1,
      },
      window.location.origin,
    );
    window.opener?.focus();
  }
  @HostListener('window:message', ['$event']) message(event: MessageEvent): void {
    if (event.origin !== window.location.origin || event.data?.type !== 'edvformal:rtl-logic-highlight')
      return;
    this.state.highlights.set(
      Array.isArray(event.data.signalNames)
        ? event.data.signalNames.filter((value: unknown) => typeof value === 'string')
        : [],
    );
    if (typeof event.data.propertyName === 'string') this.state.property.set(event.data.propertyName);
  }
}
