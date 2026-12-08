import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createTaskEntry } from '@core/services/TclConfigBuilder';
import { TclStateService } from '../tcl-state.service';
@Component({
  selector: 'app-tcl-tasks-form',
  standalone: true,
  imports: [FormsModule, NzAlertModule, NzButtonModule, NzFormModule, NzIconModule, NzInputModule],
  templateUrl: './tcl-tasks-form.component.html',
  styleUrl: './tcl-tasks-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclTasksFormComponent {
  readonly state = inject(TclStateService);
  add() {
    this.state.field('tasks', [...this.state.config().tasks, createTaskEntry()]);
  }
  edit(id: string, key: 'name' | 'tags', value: string) {
    this.state.field(
      'tasks',
      this.state.config().tasks.map((row) => (row.id === id ? { ...row, [key]: value } : row)),
    );
  }
  remove(id: string) {
    this.state.field(
      'tasks',
      this.state.config().tasks.filter((row) => row.id !== id),
    );
  }
}
