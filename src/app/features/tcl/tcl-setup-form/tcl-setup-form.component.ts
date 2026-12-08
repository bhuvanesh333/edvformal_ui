import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TclStateService } from '../tcl-state.service';

@Component({
  selector: 'app-tcl-setup-form',
  standalone: true,
  imports: [NzFormModule, NzInputModule, NzTagModule],
  templateUrl: './tcl-setup-form.component.html',
  styleUrl: './tcl-setup-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclSetupFormComponent {
  readonly state = inject(TclStateService);
}
