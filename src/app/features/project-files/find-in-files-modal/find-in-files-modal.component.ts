import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { SearchScreenComponent } from '@features/search/search-screen/search-screen.component';
@Component({
  selector: 'app-find-in-files-modal',
  standalone: true,
  imports: [SearchScreenComponent],
  templateUrl: './find-in-files-modal.component.html',
  styleUrl: './find-in-files-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FindInFilesModalComponent {
  readonly closed = output<void>();
}
