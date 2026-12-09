import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SearchStateService } from '@features/search/search-state.service';
import { SearchScreenComponent } from '@features/search/search-screen/search-screen.component';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { injectService, TOKENS } from '@core/di/providers';
import { EditorStateService } from '@features/editor/editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { replaceSearchMatches } from '../replaceSearchMatches';
@Component({
  selector: 'app-find-in-files-modal',
  standalone: true,
  imports: [SearchScreenComponent, NzModalModule, FormsModule, NzInputModule, NzButtonModule, NzAlertModule],
  templateUrl: './find-in-files-modal.component.html',
  styleUrl: './find-in-files-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FindInFilesModalComponent {
  readonly closed = output<void>();
  readonly workspace = inject(WorkspaceStateService);
  constructor() {
    const search = inject(SearchStateService);
    search.clear();
    inject(DestroyRef).onDestroy(() => search.clear());
  }
  readonly screen = viewChild(SearchScreenComponent);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly editor = inject(EditorStateService);
  private readonly modal = inject(NzModalService);
  readonly busy = signal(false);
  readonly status = signal('');
  replacement = '';
  canReplace(): boolean {
    const screen = this.screen(),
      submitted = screen?.submitted();
    return (
      !!screen &&
      !!submitted &&
      !this.busy() &&
      !screen.search.loading() &&
      !!this.replacement &&
      screen.query === submitted.query &&
      screen.caseSensitive === submitted.caseSensitive &&
      screen.isRegex === submitted.isRegex &&
      screen.search.matches().length > 0
    );
  }
  confirmReplace(): void {
    const screen = this.screen(),
      submitted = screen?.submitted(),
      project = screen?.workspace.project();
    if (!this.canReplace() || !screen || !submitted || !project) return;
    const paths = [...new Set(screen.search.matches().map((match) => match.path))];
    const replacement = this.replacement;
    this.modal.confirm({
      nzTitle: 'Replace in files?',
      nzContent: `This overwrites ${screen.search.matches().length} matches across ${paths.length} files. This cannot be undone.`,
      nzOkText: 'Replace All',
      nzOkDanger: true,
      nzOnOk: async () => {
        this.busy.set(true);
        try {
          const result = await replaceSearchMatches(
            this.files,
            project.id,
            paths,
            submitted.query,
            replacement,
            submitted.caseSensitive,
            submitted.isRegex,
          );
          this.status.set(
            `Replaced in ${result.changed.length} files${result.failed.length ? '; ' + result.failed.length + ' failed' : ''}.`,
          );
          for (const path of result.changed) await this.editor.refreshUnedited(project.id, path);
          screen.search.clear();
        } catch (cause) {
          this.status.set(cause instanceof Error ? cause.message : 'Replacement failed.');
        } finally {
          this.busy.set(false);
        }
      },
    });
  }
}
