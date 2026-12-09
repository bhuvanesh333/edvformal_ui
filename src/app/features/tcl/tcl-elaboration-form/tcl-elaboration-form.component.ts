import { NzAutocompleteModule } from 'ng-zorro-antd/auto-complete';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { ChangeDetectionStrategy, Component, inject, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TclStateService } from '../tcl-state.service';

@Component({
  selector: 'app-tcl-elaboration-form',
  standalone: true,
  imports: [
    FormsModule,
    NzAutocompleteModule,
    NzButtonModule,
    NzDividerModule,
    NzFormModule,
    NzIconModule,
    NzInputModule,
    NzSwitchModule,
  ],
  templateUrl: './tcl-elaboration-form.component.html',
  styleUrl: './tcl-elaboration-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclElaborationFormComponent {
  readonly state = inject(TclStateService);
  readonly suggestions = computed(() =>
    this.state
      .moduleCandidates()
      .filter((name) => name.toLowerCase().includes(this.state.config().topModule.toLowerCase())),
  );
}
