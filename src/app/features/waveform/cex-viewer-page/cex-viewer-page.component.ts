import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
import { WaveformScreenComponent } from '../waveform-screen/waveform-screen.component';
@Component({
  selector: 'app-cex-viewer-page',
  standalone: true,
  imports: [NzAlertModule, WaveformScreenComponent],
  templateUrl: './cex-viewer-page.component.html',
  styleUrl: './cex-viewer-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CexViewerPageComponent {
  readonly state = inject(WaveformStateService);
  private readonly route = inject(ActivatedRoute);
  readonly missing = signal(false);
  constructor() {
    const subscription = this.route.queryParamMap.subscribe((params) => {
      const projectId = params.get('projectId');
      const path = params.get('path');
      this.missing.set(!projectId || !path);
      if (projectId && path) {
        const name = params.get('name') ?? path;
        document.title = 'CEX — ' + name;
        void this.state.openProjectTrace(
          projectId,
          path,
          name,
          (params.get('signals') ?? '').split(',').filter(Boolean),
          params.get('module') ?? '',
        );
      }
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }
}
