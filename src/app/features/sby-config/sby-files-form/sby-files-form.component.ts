import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { SbyStateService } from '../sby-state.service';

@Component({
  selector: 'app-sby-files-form',
  imports: [FormsModule, NzAlertModule, NzButtonModule, NzIconModule, NzInputModule, NzTagModule],
  templateUrl: './sby-files-form.component.html',
  styleUrl: './sby-files-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyFilesFormComponent {
  readonly state = inject(SbyStateService);
}
