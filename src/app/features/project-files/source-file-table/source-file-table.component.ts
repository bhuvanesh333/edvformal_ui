import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { WorkspaceFileNode } from '@core/domain/models';
@Component({
  selector: 'app-source-file-table',
  standalone: true,
  imports: [],
  templateUrl: './source-file-table.component.html',
  styleUrl: './source-file-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceFileTableComponent {
  readonly entries = input<readonly WorkspaceFileNode[]>([]);
  readonly selected = output<WorkspaceFileNode>();
}
