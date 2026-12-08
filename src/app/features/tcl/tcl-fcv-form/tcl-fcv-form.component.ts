import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TclSourceFileBrowserModalComponent } from '../tcl-source-file-browser-modal/tcl-source-file-browser-modal.component';
import { TclStateService } from '../tcl-state.service';

@Component({
  selector: 'app-tcl-fcv-form',
  standalone: true,
  imports: [
    FormsModule,
    NzButtonModule,
    NzFormModule,
    NzIconModule,
    NzInputModule,
    NzRadioModule,
    TclSourceFileBrowserModalComponent,
  ],
  templateUrl: './tcl-fcv-form.component.html',
  styleUrl: './tcl-fcv-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclFcvFormComponent {
  readonly browsing = signal(false);
  readonly state = inject(TclStateService);
}
