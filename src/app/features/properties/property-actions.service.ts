import { computed, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { VerificationApp } from '@core/domain/enums';
import { parallelDisplayStatus, type ParallelPropertyResult } from '@core/domain/models';
import { EditorStateService } from '@features/editor/editor-state.service';
import { openRtlSchematicView } from '@features/rtl-schematic-view/openRtlSchematicView';
import { ShellStateService } from '@features/shell/shell-state.service';
import { TracePanelStateService } from '@features/waveform/trace-panel-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { extractSvaSignalNames } from './extractSvaSignalNames';
import { PropertiesStateService } from './properties-state.service';

/**
 * What the Properties table and its detail pane can do with a row, and the
 * FCV/FPV lens both render through (React keeps these inside
 * `RealPropertiesTable`, shared by the table cells, the name menu and the
 * detail pane's Actions).
 */
@Injectable({ providedIn: 'root' })
export class PropertyActionsService {
  private readonly state = inject(PropertiesStateService);
  private readonly shell = inject(ShellStateService);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly editor = inject(EditorStateService);
  private readonly tracePanel = inject(TracePanelStateService);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);

  /**
   * `summary.fcvMode` only says what the *last run* was; the active app tab is
   * the operator's current choice, so it wins whenever the two disagree.
   */
  readonly isFcv = computed(
    () => this.shell.app() === VerificationApp.FCV || Boolean(this.state.summary()?.fcvMode),
  );
  readonly fcvMode = computed(() =>
    this.shell.app() === VerificationApp.FCV ? this.state.summary()?.fcvMode : undefined,
  );
  readonly topModule = computed(() => this.state.summary()?.topModule);

  /** FCV rule names reduce to their last dotted segment. */
  ruleName(name: string): string {
    return this.isFcv() ? name.slice(name.lastIndexOf('.') + 1) : name;
  }

  canGoToSource(result: ParallelPropertyResult): boolean {
    return !this.isFcv() && Boolean(result.sourceFile) && Boolean(result.line);
  }

  /** A trace exists for a falsified assert or reached cover; FCV offers it only when falsified. */
  canViewCex(result: ParallelPropertyResult): boolean {
    return Boolean(result.traceVcd) && (!this.isFcv() || parallelDisplayStatus(result) === 'falsified');
  }

  openCex(result: ParallelPropertyResult): void {
    const project = this.workspace.project();
    if (!project || !result.traceVcd) return;
    this.state.select(result);
    // FCV properties are generated from a rule, not hand-written SVA — their
    // src/dest/enable expressions are the equivalent signal reference.
    const source =
      result.definition ??
      [result.fcv?.src, result.fcv?.dest, result.fcv?.enable, result.fcv?.actualEnable]
        .filter(Boolean)
        .join(' ');
    void this.tracePanel.open({
      projectId: project.id,
      path: result.traceVcd,
      name: result.name,
      topModule: this.topModule() ?? '',
      signals: source ? extractSvaSignalNames(source) : [],
    });
  }

  /** Reveals the line in the Explorer (React `explorerSourceRevealed` + the files screen). */
  async goToSource(target: { readonly sourceFile?: string; readonly line?: number }): Promise<void> {
    const project = this.workspace.project();
    if (!project || !target.sourceFile || !target.line) return;
    const path = target.sourceFile;
    const opened = await this.editor.open(project.id, path);
    if (opened.ok) this.editor.reveal.set({ projectId: project.id, path, line: target.line, column: 1 });
    await this.router.navigateByUrl('/files');
  }

  openRtlLogic(propertyName?: string, definition?: string): void {
    const project = this.workspace.project();
    const module = this.topModule();
    if (!project || !module) return;
    openRtlSchematicView({
      projectId: project.id,
      module,
      label: propertyName,
      highlightNames: definition ? extractSvaSignalNames(definition) : [],
    });
  }

  async copyName(name: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(name);
      this.message.success('Copied property name');
    } catch {
      // Needs a secure context and permission; the name is on screen anyway.
      this.message.error('Clipboard unavailable');
    }
  }
}
