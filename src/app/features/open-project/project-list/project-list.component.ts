import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { ProjectSummary } from '@core/domain/models';
import { formatBytes, formatDateTime } from '@shared/utils/format';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzGridModule } from 'ng-zorro-antd/grid';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';

@Component({
  selector: 'app-project-list',
  standalone: true,
  imports: [NzButtonModule, NzCardModule, NzGridModule, NzIconModule, NzSkeletonModule],
  templateUrl: './project-list.component.html',
  styleUrl: './project-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectListComponent {
  readonly projects = input<readonly ProjectSummary[]>([]);
  /** Id of the card whose own delete is in flight. */
  readonly deletingId = input<string | null>(null);
  /** Id of the card whose own open is in flight. */
  readonly openingId = input<string | null>(null);
  readonly deleteRequested = output<ProjectSummary>();
  readonly selected = output<ProjectSummary>();
  readonly formatBytes = formatBytes;
  readonly formatDateTime = formatDateTime;

  busy(project: ProjectSummary): boolean {
    return this.deletingId() === project.id || this.openingId() === project.id;
  }
}
