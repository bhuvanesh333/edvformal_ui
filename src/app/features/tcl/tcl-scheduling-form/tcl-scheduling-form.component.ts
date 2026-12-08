import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TclStateService } from '../tcl-state.service';

@Component({
  selector: 'app-tcl-scheduling-form',
  standalone: true,
  imports: [FormsModule, NzDividerModule, NzFormModule, NzInputModule, NzInputNumberModule, NzSwitchModule],
  templateUrl: './tcl-scheduling-form.component.html',
  styleUrl: './tcl-scheduling-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclSchedulingFormComponent {
  readonly state = inject(TclStateService);
}
