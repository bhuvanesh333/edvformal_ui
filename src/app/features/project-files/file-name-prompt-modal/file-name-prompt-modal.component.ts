import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  type OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { validateResourceName } from '@core/domain/models';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalModule } from 'ng-zorro-antd/modal';

export type FileNamePromptMode = 'new-file' | 'new-folder' | 'rename';

export interface FileNamePromptState {
  readonly mode: FileNamePromptMode;
  /** Directory the new entry is created in, or the existing entry's parent when renaming. */
  readonly targetDir: string;
  /** Rename only: the entry's current relative path. */
  readonly path?: string;
  readonly initialName?: string;
}

const TITLE: Record<FileNamePromptMode, string> = {
  'new-file': 'New file',
  'new-folder': 'New folder',
  rename: 'Rename',
};

/**
 * Single name-entry modal shared by "New file", "New folder" and "Rename"
 * (React `FileNamePromptModal`). Validation mirrors `validateResourceName`,
 * the rule the server enforces on the leaf of a create/move path. The parent
 * renders it behind `@if`, so each prompt starts with a clean name/touched
 * state.
 */
@Component({
  selector: 'app-file-name-prompt-modal',
  standalone: true,
  imports: [FormsModule, NzFormModule, NzInputModule, NzModalModule],
  templateUrl: './file-name-prompt-modal.component.html',
  styleUrl: './file-name-prompt-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileNamePromptModalComponent implements OnInit {
  readonly state = input.required<FileNamePromptState>();
  readonly confirmLoading = input(false);
  readonly submitted = output<string>();
  readonly cancelled = output<void>();

  readonly name = signal('');
  readonly touched = signal(false);
  readonly title = computed(() => TITLE[this.state().mode]);
  readonly placeholder = computed(() => (this.state().mode === 'new-folder' ? 'my_folder' : 'top.sv'));
  readonly validation = computed(() => validateResourceName(this.name()));
  readonly error = computed(() => (this.touched() ? (this.validation().error ?? '') : ''));
  private readonly inputRef = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  ngOnInit(): void {
    this.name.set(this.state().initialName ?? '');
  }

  /** The modal's open transition swallows `autofocus`; focus once it has settled. */
  focusInput(): void {
    setTimeout(() => this.inputRef()?.nativeElement.focus(), 0);
  }

  submit(): void {
    this.touched.set(true);
    const validation = this.validation();
    if (!validation.valid) return;
    this.submitted.emit(validation.directoryName);
  }
}
