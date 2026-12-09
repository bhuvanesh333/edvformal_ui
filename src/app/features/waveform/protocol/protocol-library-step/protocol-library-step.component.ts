import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  sameSchemaIdentity,
  type ProtocolSchema,
  type ProtocolSchemaIdentity,
} from '@core/domain/models/protocol';
import { parseProtocolSchema } from '@core/services/protocol/protocolSchema';
import { ProtocolStateService } from '../../protocol-state.service';
import { CustomProtocolBuilderComponent } from '../custom-protocol-builder/custom-protocol-builder.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzTagModule } from 'ng-zorro-antd/tag';

@Component({
  selector: 'app-protocol-library-step',
  imports: [
    FormsModule,
    CustomProtocolBuilderComponent,
    NzAlertModule,
    NzButtonModule,
    NzCardModule,
    NzIconModule,
    NzInputModule,
    NzPopconfirmModule,
    NzTagModule,
  ],
  templateUrl: './protocol-library-step.component.html',
  styleUrl: './protocol-library-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolLibraryStepComponent {
  readonly state = inject(ProtocolStateService);
  readonly builder = signal(false);
  readonly editing = signal(false);
  /** Errors for the schema being edited, shown inside the editor card. */
  readonly editorErrors = signal<readonly string[]>([]);
  private readonly message = inject(NzMessageService);
  json = '';
  private previous: ProtocolSchemaIdentity | null = null;
  readonly editTitle = signal('Update protocol schema');
  async import(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.state.importSchema(await file.text());
    } catch (cause) {
      this.state.importErrors.set([
        cause instanceof Error ? cause.message : 'Could not read the schema file.',
      ]);
    }
    input.value = '';
  }
  executableRules(schema: ProtocolSchema): number {
    return (schema.rules ?? []).filter((rule) => rule.check).length;
  }
  create(schema: ProtocolSchema): void {
    this.state.addSchema(schema);
    this.builder.set(false);
  }
  edit(schema?: ProtocolSchema): void {
    this.previous = schema ? { name: schema.name, version: schema.version } : null;
    this.json = schema ? JSON.stringify(schema, null, 2) : '';
    this.editTitle.set(schema ? `Update ${schema.name} · v${schema.version}` : 'Update protocol schema');
    this.editorErrors.set([]);
    this.editing.set(true);
  }
  cancelEdit(): void {
    this.editing.set(false);
    this.editorErrors.set([]);
    this.message.info('Protocol update cancelled.');
  }
  saveJSON(): void {
    const result = parseProtocolSchema(this.json);
    if (!result.ok) {
      this.editorErrors.set(result.errors);
      return;
    }
    const previous = this.previous;
    const collides = this.state
      .choices()
      .some(
        (choice) =>
          sameSchemaIdentity(choice.schema, result.schema) &&
          !(previous && sameSchemaIdentity(choice.schema, previous)),
      );
    if (collides) {
      this.editorErrors.set([
        `${result.schema.name} ${result.schema.version} already exists in the protocol library.`,
      ]);
      return;
    }
    if (previous) this.state.removeSchema(previous);
    this.state.addSchema(result.schema, result.warnings);
    this.editorErrors.set([]);
    this.editing.set(false);
  }
}
