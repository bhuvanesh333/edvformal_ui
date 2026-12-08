import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { TclStateService } from '../tcl-state.service';
@Component({
  selector: 'app-tcl-validation-list',
  standalone: true,
  imports: [NzIconModule],
  templateUrl: './tcl-validation-list.component.html',
  styleUrl: './tcl-validation-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclValidationListComponent {
  readonly state = inject(TclStateService);
}
