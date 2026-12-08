import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzModalModule } from 'ng-zorro-antd/modal';
import type { RtlOccurrencesState } from '../../rtl-navigation.service';
import type { RtlOccurrence } from '../../rtlSourceResolution';
@Component({
  selector: 'app-rtl-occurrences-modal',
  imports: [NzEmptyModule, NzModalModule],
  templateUrl: './rtl-occurrences-modal.component.html',
  styleUrl: './rtl-occurrences-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RtlOccurrencesModalComponent {
  readonly state = input.required<RtlOccurrencesState>();
  readonly selected = output<RtlOccurrence>();
  readonly closed = output<void>();
  readonly groups = computed(() => [
    { label: 'Driven at', items: this.state().drivers },
    { label: 'Loaded at', items: this.state().loads },
  ]);
  fileName(path: string): string {
    return path.split('/').pop() ?? path;
  }
}
