import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The rail's "AI" glyph: inline SVG in `currentColor` so it follows rail hover/active colours. */
@Component({
  selector: 'app-ai-text-icon',
  imports: [],
  templateUrl: './ai-text-icon.component.html',
  styleUrl: './ai-text-icon.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiTextIconComponent {}
