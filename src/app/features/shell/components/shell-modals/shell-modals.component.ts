import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzDescriptionsModule } from 'ng-zorro-antd/descriptions';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTableModule } from 'ng-zorro-antd/table';
import { APP_CONFIG } from '@config/app.config';
import { ShellStateService } from '@features/shell/shell-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { BrandMarkComponent } from '@shared/components/brand-mark/brand-mark.component';
import { AppModeChoiceOverlayComponent } from '../app-mode-choice-overlay/app-mode-choice-overlay.component';
import { CommandPaletteComponent } from '../command-palette/command-palette.component';

const SHORTCUTS: readonly { keys: string; action: string }[] = [
  { keys: '⌘K / ⌘P', action: 'Open command palette' },
  { keys: '⌘1 … ⌘5', action: 'Switch to screens 1–5' },
  { keys: '⌘S', action: 'Save all files' },
  { keys: '⌘N', action: 'New project' },
  { keys: '⌘O', action: 'Open project (.sby)' },
  { keys: '⇧⌘O', action: 'Open workspace launcher' },
  { keys: '⌘,', action: 'Open settings' },
  { keys: '⌘?', action: 'Keyboard shortcuts' },
  { keys: 'Esc', action: 'Close dialog / palette' },
];

/** All shell dialogs, driven by `ShellStateService.openModal`. */
@Component({
  selector: 'app-shell-modals',
  standalone: true,
  imports: [
    FormsModule,
    NzDescriptionsModule,
    NzFormModule,
    NzInputModule,
    NzModalModule,
    NzTableModule,
    BrandMarkComponent,
    CommandPaletteComponent,
    AppModeChoiceOverlayComponent,
  ],
  templateUrl: './shell-modals.component.html',
  styleUrl: './shell-modals.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellModalsComponent {
  readonly shell = inject(ShellStateService);
  readonly workspace = inject(WorkspaceStateService);
  private readonly message = inject(NzMessageService);
  readonly config = APP_CONFIG;
  readonly shortcuts = SHORTCUTS;
  close(): void {
    this.shell.openModal.set(null);
  }
  saveAs(): void {
    this.message.success('Project saved');
    this.close();
  }
  openWindow(): void {
    this.message.info('Opening a second view of the current database…');
    this.close();
  }
}
