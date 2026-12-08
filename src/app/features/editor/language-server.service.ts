import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { env } from '@config/env';
import type { ProjectSummary } from '@core/domain/models';
import { LspClient, registerLspProviders, type LspRegistration } from '@infra/lsp';
import { resolveWebSocketUrl } from '@infra/websocket';
import type * as Monaco from 'monaco-editor/editor/editor.api';
import { EditorStateService } from './editor-state.service';

@Injectable({ providedIn: 'root' })
export class LanguageServerService {
  private readonly editor = inject(EditorStateService);
  private readonly router = inject(Router);
  private client: LspClient | null = null;
  private registration: LspRegistration | null = null;
  private projectId: string | null = null;
  readonly error = signal('');
  constructor() {
    inject(DestroyRef).onDestroy(() => this.disconnect());
  }
  connect(monaco: typeof Monaco, project: ProjectSummary | null) {
    if (project?.id === this.projectId) return;
    this.disconnect();
    if (!project || env.dataSource !== 'http') return;
    this.projectId = project.id;
    const client = new LspClient(
      resolveWebSocketUrl(env.apiBaseUrl, `/projects/${project.id}/lsp`, new URLSearchParams()),
      `file://${project.path}`,
    );
    this.client = client;
    this.registration = registerLspProviders(monaco, {
      client: () => this.client,
      projectRoot: () => project.path,
      openFile: (path, line, column) => void this.reveal(project.id, path, line, column),
    });
    void client.start().catch((error) => {
      if (this.client === client)
        this.error.set(error instanceof Error ? error.message : 'Language server unavailable.');
    });
  }
  disconnect() {
    this.registration?.dispose();
    this.client?.dispose();
    this.registration = null;
    this.client = null;
    this.projectId = null;
    this.error.set('');
  }
  private async reveal(projectId: string, path: string, line: number, column: number) {
    const result = await this.editor.open(projectId, path);
    if (result.ok) {
      this.editor.reveal.set({ projectId, path, line, column });
      await this.router.navigateByUrl('/source');
    }
  }
}
