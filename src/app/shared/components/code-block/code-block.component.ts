import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import type { EditorLanguage } from '@core/domain/enums';

/**
 * Monospace block for SVA snippets, Tcl scripts and `.sby` previews (React
 * `CodeBlock`).
 *
 * Highlights via Monaco's own `colorize` — the same tokenizers the main editor
 * uses, so an SVA definition here reads identically to the same line opened
 * in the file. Falls back to plain text while `colorize` is resolving, and
 * when no `language` is given.
 */
@Component({
  selector: 'app-code-block',
  imports: [],
  templateUrl: './code-block.component.html',
  styleUrl: './code-block.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeBlockComponent {
  readonly code = input.required<string>();
  readonly maxHeight = input<number>();
  /** Preserve whitespace but allow wrapping. */
  readonly wrap = input(true);
  /** Monaco language id to highlight as; omit for plain monospace text. */
  readonly language = input<EditorLanguage>();
  private readonly colorized = signal<{ code: string; html: string } | null>(null);
  /** Only the highlight for the current text — never a stale one from before it changed. */
  readonly html = computed(() => {
    const colorized = this.colorized();
    return colorized && colorized.code === this.code() && this.language() ? colorized.html : null;
  });

  constructor() {
    effect((onCleanup) => {
      const code = this.code();
      const language = this.language();
      if (!language || !code) return;
      let cancelled = false;
      onCleanup(() => (cancelled = true));
      void (async () => {
        const [monaco, setup] = await Promise.all([
          import('monaco-editor/editor/editor.api'),
          import('@features/editor/monaco/setupMonaco'),
        ]);
        setup.setupMonaco();
        const html = await monaco.editor.colorize(code, language, {});
        if (!cancelled) this.colorized.set({ code, html });
      })().catch(() => undefined);
    });
  }
}
