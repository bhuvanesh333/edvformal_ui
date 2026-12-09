import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { WorkspaceFileNode } from '@core/domain/models';
@Component({
  selector: 'app-source-file-table',
  standalone: true,
  imports: [NzButtonModule, NzIconModule, NzTooltipModule],
  templateUrl: './source-file-table.component.html',
  styleUrl: './source-file-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceFileTableComponent {
  readonly entries = input<readonly WorkspaceFileNode[]>([]);
  readonly selected = output<WorkspaceFileNode>();
  /** Per-row "Open in editor" (React `onOpenInEditor`); the host opens it via EditorStateService. */
  readonly openInEditor = output<WorkspaceFileNode>();
  /** Per-row "Reveal in source browser" (React `onRevealInSource`); the host navigates to /source. */
  readonly revealInSource = output<WorkspaceFileNode>();
}
