import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, type TemplateRef } from '@angular/core';
import { NzDescriptionsModule } from 'ng-zorro-antd/descriptions';

export interface KeyValueEntry {
  readonly key: string;
  readonly label: string;
  readonly value: string | number;
  /** Colour the value like antd `<Text type=…>` (e.g. a "(not set)" warning). */
  readonly tone?: 'secondary' | 'warning' | 'danger' | 'success';
  /** Render this template as the value instead (React passes a node here, e.g. a tag). */
  readonly content?: TemplateRef<unknown>;
  /** Span more than one column in a multi-column layout. */
  readonly span?: number;
}

/** Dense label/value readout used by every detail pane. */
@Component({
  selector: 'app-key-value-list',
  imports: [NgTemplateOutlet, NzDescriptionsModule],
  templateUrl: './key-value-list.component.html',
  styleUrl: './key-value-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeyValueListComponent {
  readonly entries = input.required<readonly KeyValueEntry[]>();
  readonly columns = input(1);
  readonly bordered = input(false);
}
