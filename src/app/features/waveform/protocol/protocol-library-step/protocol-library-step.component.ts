import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ProtocolSchema, ProtocolSchemaIdentity } from '@core/domain/models/protocol';
import { parseProtocolSchema } from '@core/services/protocol/protocolSchema';
import { ProtocolStateService } from '../../protocol-state.service';
import { CustomProtocolBuilderComponent } from '../custom-protocol-builder/custom-protocol-builder.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzTagModule } from 'ng-zorro-antd/tag';

@Component({
  selector: 'app-protocol-library-step',
  imports: [
    FormsModule,
    CustomProtocolBuilderComponent,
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
  json = '';
  private previous: ProtocolSchemaIdentity | null = null;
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
    this.editing.set(true);
  }
  saveJSON(): void {
    const result = parseProtocolSchema(this.json);
    if (!result.ok) {
      this.state.importErrors.set(result.errors);
      return;
    }
    if (this.previous) this.state.removeSchema(this.previous);
    this.state.addSchema(result.schema, result.warnings);
    this.editing.set(false);
  }
}
