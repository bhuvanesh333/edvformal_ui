import { TCL_SOLVERS } from '@core/domain/models/tcl';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TclStateService } from '../tcl-state.service';

@Component({
  selector: 'app-tcl-fpv-form',
  standalone: true,
  imports: [FormsModule, NzFormModule, NzInputNumberModule, NzRadioModule, NzSelectModule, NzSwitchModule],
  templateUrl: './tcl-fpv-form.component.html',
  styleUrl: './tcl-fpv-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclFpvFormComponent {
  readonly kinds = ['all', 'assert', 'cover'].map((value) => ({ value, label: value }));
  readonly solvers = TCL_SOLVERS.map((value) => ({ value, label: value }));
  readonly state = inject(TclStateService);
}
