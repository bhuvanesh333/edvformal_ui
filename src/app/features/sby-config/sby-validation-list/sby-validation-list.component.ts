import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { SbyStateService } from '../sby-state.service';

@Component({
  selector: 'app-sby-validation-list',
  imports: [NzIconModule],
  templateUrl: './sby-validation-list.component.html',
  styleUrl: './sby-validation-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyValidationListComponent {
  readonly state = inject(SbyStateService);
}
