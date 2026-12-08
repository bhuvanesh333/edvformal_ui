import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { ShellStateService } from '@features/shell/shell-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { AssistantStateService } from '../assistant-state.service';
import { clampWidth, computeMaxWidth, DEFAULT_WIDTH } from '../assistantPanelSizing';
import { ChatMarkdownComponent } from '../chat-markdown/chat-markdown.component';

@Component({
  selector: 'app-assistant-panel',
  standalone: true,
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzTooltipModule,
    ChatMarkdownComponent,
  ],
  templateUrl: './assistant-panel.component.html',
  styleUrl: './assistant-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantPanelComponent {
  readonly state = inject(AssistantStateService);
  readonly shell = inject(ShellStateService);
  private readonly workspace = inject(WorkspaceStateService);
  readonly mode = this.shell.assistantMode;
  readonly project = this.workspace.project;
  text = '';

  /** The width the operator dragged to is kept as intent; only the rendered width is clamped. */
  private readonly chosenWidth = signal(DEFAULT_WIDTH);
  private readonly maxWidth = signal(computeMaxWidth());
  readonly width = () => clampWidth(this.chosenWidth(), this.maxWidth());

  private readonly scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');
  /** Only auto-scroll while pinned to the bottom, so reading history isn't interrupted mid-stream. */
  private pinned = true;

  constructor() {
    const onResize = () => this.maxWidth.set(computeMaxWidth());
    window.addEventListener('resize', onResize);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', onResize));
    effect(() => {
      this.state.messages();
      this.mode();
      const el = this.scroller()?.nativeElement;
      if (!el) return;
      untracked(() => {
        if (this.pinned) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
      });
    });
  }

  onScroll(el: HTMLElement): void {
    this.pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  }

  startResize(event: PointerEvent): void {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = this.width();
    const previous = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const move = (e: PointerEvent) =>
      this.chosenWidth.set(clampWidth(startWidth + (startX - e.clientX), this.maxWidth()));
    const up = () => {
      document.body.style.userSelect = previous;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    this.send();
  }

  send(): void {
    const text = this.text.trim();
    if (!text || this.state.streaming()) return;
    this.text = '';
    this.pinned = true;
    void this.state.send(text);
  }
}
