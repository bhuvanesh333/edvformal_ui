import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { SbyStateService } from '../sby-state.service';

@Component({
  selector: 'app-sby-overrides-form',
  imports: [FormsModule, NzButtonModule, NzEmptyModule, NzIconModule, NzInputModule],
  templateUrl: './sby-overrides-form.component.html',
  styleUrl: './sby-overrides-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyOverridesFormComponent {
  readonly state = inject(SbyStateService);
}
