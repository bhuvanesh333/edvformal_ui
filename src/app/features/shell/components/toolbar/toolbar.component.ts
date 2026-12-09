import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { injectService, TOKENS } from '@core/di/providers';
import { PropertiesStateService } from '@features/properties/properties-state.service';
import { RunStateService } from '@features/run-log/run-state.service';
import { TclStateService } from '@features/tcl/tcl-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { CommandRunnerService } from '../../commands/command-runner.service';
import { ShellStateService } from '../../shell-state.service';
import { AppTabsComponent } from '../app-tabs/app-tabs.component';

/**
 * `run/run.tcl`'s own `set_depth` line — a plain line-replace, safe even
 * though the rest of the file may have been hand-edited, since the TCL
 * builder always emits it in this exact standalone form.
 */
const SET_DEPTH_LINE_RE = /^set_depth\s+\S+$/m;

/**
 * Primary action toolbar (React `Toolbar`): Open / Save, Run / Stop, the
 * bounded-proof depth, the FPV/FCV tabs and the command palette.
 */
@Component({
  selector: 'app-toolbar',
  standalone: true,
  imports: [
    AppTabsComponent,
    FormsModule,
    NzButtonModule,
    NzDividerModule,
    NzIconModule,
    NzInputNumberModule,
    NzTooltipModule,
  ],
  templateUrl: './toolbar.component.html',
  styleUrl: './toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolbarComponent {
  readonly run = inject(RunStateService);
  readonly shell = inject(ShellStateService);
  readonly commands = inject(CommandRunnerService);
  readonly router = inject(Router);
  private readonly tcl = inject(TclStateService);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly message = inject(NzMessageService);
  private readonly properties = inject(PropertiesStateService);
  private readonly pending = signal<'run' | 'stop' | null>(null);
  readonly starting = computed(() => this.pending() === 'run');
  readonly stopping = computed(() => this.pending() === 'stop');
  readonly depth = computed(() => this.tcl.config().depth ?? undefined);

  async onRun(): Promise<void> {
    if (this.pending()) return;
    this.pending.set('run');
    try {
      await this.run.execute('startTcl');
    } finally {
      this.pending.set(null);
    }
    const error = this.run.error();
    if (error) {
      this.message.error(error.message || 'Could not start the run');
      return;
    }
    // `run/work/` is about to be rebuilt; the Properties filter and selection
    // describe results this run will replace.
    this.shell.logVisible.set(true);
    this.properties.runStarted();
    const command = this.run.status()?.command;
    this.message.success(command ? `Started — ${command}` : 'Run started');
    await this.router.navigateByUrl('/properties');
  }

  async onStop(): Promise<void> {
    if (this.pending()) return;
    this.pending.set('stop');
    try {
      await this.run.execute('stop');
    } finally {
      this.pending.set(null);
    }
    const error = this.run.error();
    if (error) this.message.error(error.message || 'Could not stop the run');
  }

  /**
   * Updates the shared TCL config right away (the TCL Generator shows it
   * too), then patches `set_depth` in run.tcl when the file has that line.
   */
  async commitDepth(value: number | null): Promise<void> {
    if (value === null || value === undefined) return;
    this.tcl.patch({ depth: value });
    const project = this.workspace.project();
    if (!project) return;
    const path = this.tcl.config().filename;
    const current = await this.files.readFile(project.id, path);
    if (!current.ok || !SET_DEPTH_LINE_RE.test(current.value)) return;
    const updated = current.value.replace(SET_DEPTH_LINE_RE, `set_depth ${value}`);
    if (updated !== current.value) await this.files.writeFile(project.id, path, updated);
  }
}
