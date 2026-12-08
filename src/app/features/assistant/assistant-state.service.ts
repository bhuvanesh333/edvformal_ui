import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { env } from '@config/env';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import {
  newId,
  parseFrame,
  readStoredMessages,
  readStoredSession,
  writeStoredMessages,
  writeStoredSession,
  type ChatMessage,
  type ChatStatus,
} from './chat-protocol';

@Injectable({ providedIn: 'root' })
export class AssistantStateService {
  private readonly workspace = inject(WorkspaceStateService);
  private controller: AbortController | null = null;
  private version = 0;
  private session = readStoredSession();
  readonly messages = signal<readonly ChatMessage[]>(readStoredMessages());
  readonly streaming = signal(false);
  readonly status = signal<ChatStatus>(null);
  readonly error = signal('');
  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }
  cancel() {
    this.version++;
    this.controller?.abort();
    this.controller = null;
    this.streaming.set(false);
    this.status.set(null);
    writeStoredMessages([...this.messages()]);
  }
  reset() {
    this.cancel();
    this.session = null;
    writeStoredSession(null);
    this.messages.set([]);
    writeStoredMessages([]);
    this.error.set('');
  }
  async send(text: string) {
    const message = text.trim();
    if (!message || this.streaming()) return;
    const version = ++this.version;
    const controller = new AbortController();
    this.controller = controller;
    this.streaming.set(true);
    this.error.set('');
    this.status.set({ kind: 'thinking' });
    this.messages.update((items) => [
      ...items,
      { id: newId(), role: 'user', content: message },
      { id: newId(), role: 'assistant', content: '', parts: [] },
    ]);
    const project = this.workspace.project();
    const workspace = this.workspace.workspace();
    try {
      const response = await fetch(env.apiBaseUrl.replace(/\/+$/, '') + '/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
        body: JSON.stringify({
          message,
          session_id: this.session ?? undefined,
          stream: true,
          project: project
            ? {
                id: project.id,
                name: project.name,
                path: project.path,
                workspace: workspace?.path,
              }
            : undefined,
        }),
      });
      if (!response.ok || !response.body) {
        let detail = 'Assistant is unavailable (' + response.status + ')';
        try {
          const body = await response.json();
          detail = body.error?.message ?? body.detail ?? detail;
        } catch {}
        throw new Error(detail);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const consume = (frame: string) => {
        if (version !== this.version) return;
        const { event, data } = parseFrame(frame);
        if (event === 'session' && typeof data['session_id'] === 'string') {
          this.session = data['session_id'];
          writeStoredSession(this.session);
        }
        if (event === 'tool' && typeof data['tool'] === 'string')
          this.status.set({ kind: 'tool', tool: data['tool'] });
        if (event === 'error')
          throw new Error(
            typeof data['error'] === 'string' ? data['error'] : 'The assistant failed to answer.',
          );
        if (event === 'token' && typeof data['token'] === 'string') {
          this.status.set(null);
          const token = data['token'];
          this.messages.update((items) => {
            const last = items.at(-1);
            if (!last || last.role !== 'assistant') return items;
            const parts = [...(last.parts ?? [])];
            const tail = parts.at(-1);
            if (tail?.kind === 'text')
              parts[parts.length - 1] = {
                kind: 'text',
                text: tail.text + token,
              };
            else parts.push({ kind: 'text', text: token });
            return [...items.slice(0, -1), { ...last, content: last.content + token, parts }];
          });
        }
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let separator: RegExpExecArray | null;
          while ((separator = /\r?\n\r?\n/.exec(buffer))) {
            consume(buffer.slice(0, separator.index));
            buffer = buffer.slice(separator.index + separator[0].length);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) consume(buffer);
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    } catch (error) {
      if (version === this.version && !controller.signal.aborted)
        this.error.set(error instanceof Error ? error.message : 'The assistant failed to answer.');
    } finally {
      if (version === this.version) {
        this.streaming.set(false);
        this.status.set(null);
        this.controller = null;
        writeStoredMessages([...this.messages()]);
      }
    }
  }
}
