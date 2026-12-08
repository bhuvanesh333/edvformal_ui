import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTableModule } from 'ng-zorro-antd/table';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
@Component({
  selector: 'app-tcl-source-file-browser-modal',
  standalone: true,
  imports: [NzAlertModule, NzModalModule, NzTableModule],
  templateUrl: './tcl-source-file-browser-modal.component.html',
  styleUrl: './tcl-source-file-browser-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclSourceFileBrowserModalComponent implements OnInit {
  readonly type = input('source');
  readonly paths = input('');
  readonly multiple = input(true);
  readonly cancelled = output<void>();
  readonly confirmed = output<readonly string[]>();
  private readonly port = injectService(TOKENS.WorkspaceFiles);
  private readonly workspace = inject(WorkspaceStateService);
  readonly files = signal<readonly string[]>([]);
  readonly selected = signal<readonly string[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  async ngOnInit(): Promise<void> {
    const project = this.workspace.project();
    if (!project) {
      this.error.set('No project is open.');
      this.loading.set(false);
      return;
    }
    const existing = new Set(this.paths().replace(/\\/g, ' ').split(/\s+/).filter(Boolean));
    const files: string[] = [];
    const pending = [''];
    try {
      while (pending.length) {
        const dir = pending.shift()!;
        const result = await this.port.listDirectory(project.id, dir);
        if (!result.ok) throw new Error(result.error.message);
        for (const entry of result.value.entries) {
          if (entry.isDirectory) pending.push(entry.path);
          else if (this.matches(entry.path)) files.push('../' + entry.path);
        }
        if (result.value.truncated)
          this.error.set('Some files were omitted because the directory listing was truncated.');
      }
      if (this.workspace.project()?.id !== project.id) return;
      files.sort((a, b) => a.localeCompare(b));
      this.files.set(files);
      this.selected.set(files.filter((path) => existing.has(path)).slice(0, this.multiple() ? undefined : 1));
    } catch (cause) {
      this.error.set(cause instanceof Error ? cause.message : 'Could not load files.');
    } finally {
      this.loading.set(false);
    }
  }
  matches(path: string): boolean {
    const extension = path.slice(path.lastIndexOf('.')).toLowerCase();
    if (this.type() === 'connectivity') return ['.csv', '.xlsx', '.xls'].includes(extension);
    if (this.type() === 'file list')
      return /^(design|props)\//.test(path) && !['.sv', '.tcl'].includes(extension);
    if (this.type() === 'design') return path.startsWith('design/');
    if (this.type() === 'property') return path.startsWith('props/');
    return /^(design|props)\//.test(path);
  }
  name(path: string): string {
    return path.replace(/.*\//, '');
  }
  toggle(path: string): void {
    this.selected.update((current) =>
      this.multiple()
        ? current.includes(path)
          ? current.filter((item) => item !== path)
          : [...current, path]
        : [path],
    );
  }
}
