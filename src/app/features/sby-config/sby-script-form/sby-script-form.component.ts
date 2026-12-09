import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { SbyStateService } from '../sby-state.service';

@Component({
  selector: 'app-sby-script-form',
  imports: [FormsModule, NzFormModule, NzInputModule, NzSwitchModule],
  templateUrl: './sby-script-form.component.html',
  styleUrl: './sby-script-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyScriptFormComponent {
  readonly state = inject(SbyStateService);
}
