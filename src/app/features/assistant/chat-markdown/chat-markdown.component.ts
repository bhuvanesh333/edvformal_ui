import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { parseMarkdown } from './markdown';

@Component({
  selector: 'app-chat-markdown',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './chat-markdown.component.html',
  styleUrl: './chat-markdown.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMarkdownComponent {
  readonly content = input('');
  readonly blocks = computed(() => parseMarkdown(this.content()));
}
