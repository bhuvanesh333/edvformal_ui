import { ChangeDetectionStrategy, Component, computed, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzTableModule } from 'ng-zorro-antd/table';
import type { ProtocolSchema } from '@core/domain/models/protocol';
import {
  DEFAULT_HANDSHAKE_DRAFT,
  buildHandshakeSchema,
  createPayloadDraft,
  payloadEventLabel,
  validateHandshakeDraft,
  type HandshakeDraft,
  type PayloadDraft,
  type PayloadEvent,
} from '@core/services/protocol/customProtocolBuilder';
import { validateProtocolSchema } from '@core/services/protocol/protocolSchema';

type Field<K> = {
  key: K;
  label: string;
  type: 'text' | 'number' | 'checkbox' | 'select';
  options?: readonly string[];
  min?: number;
};
@Component({
  selector: 'app-custom-protocol-builder',
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzCardModule,
    NzIconModule,
    NzInputModule,
    NzInputNumberModule,
    NzSelectModule,
    NzSwitchModule,
    NzTableModule,
  ],
  templateUrl: './custom-protocol-builder.component.html',
  styleUrl: './custom-protocol-builder.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomProtocolBuilderComponent {
  readonly created = output<ProtocolSchema>();
  readonly cancelled = output<void>();
  readonly draft = signal<HandshakeDraft>({ ...DEFAULT_HANDSHAKE_DRAFT });
  readonly payloads = signal<readonly PayloadDraft[]>([]);
  readonly errors = signal<readonly string[]>([]);
  private nextId = 1;
  readonly events: readonly PayloadEvent[] = [
    'start-rise',
    'start-fall',
    'completion-rise',
    'completion-fall',
  ];
  readonly eventOptions = computed(() =>
    this.events.map((value) => ({ value, label: payloadEventLabel(value, this.draft()) })),
  );
  readonly fields: readonly Field<keyof HandshakeDraft>[] = [
    { key: 'name', label: 'Protocol name', type: 'text' },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'resetEnabled', label: 'Include reset', type: 'checkbox' },
    { key: 'resetActiveLevel', label: 'Reset polarity', type: 'select', options: ['high', 'low'] },
    { key: 'startLabel', label: 'Start label', type: 'text' },
    { key: 'startKey', label: 'Start signal key', type: 'text' },
    { key: 'startActiveLevel', label: 'Start polarity', type: 'select', options: ['high', 'low'] },
    { key: 'requestStyle', label: 'Request style', type: 'select', options: ['pulse', 'hold', 'either'] },
    { key: 'completionLabel', label: 'Completion label', type: 'text' },
    { key: 'completionKey', label: 'Completion signal key', type: 'text' },
    { key: 'completionActiveLevel', label: 'Completion polarity', type: 'select', options: ['high', 'low'] },
    { key: 'completionRequired', label: 'Require completion', type: 'checkbox' },
    { key: 'minimumLatency', label: 'Minimum latency (cycles)', type: 'number', min: 0 },
    { key: 'maximumLatency', label: 'Maximum latency (cycles)', type: 'number', min: 0 },
    { key: 'maximumOutstanding', label: 'Maximum outstanding transactions', type: 'number', min: 1 },
    { key: 'completionPulseWidth', label: 'Completion pulse width', type: 'number', min: 1 },
    { key: 'correlationMode', label: 'Correlation mode', type: 'select', options: ['fifo', 'id'] },
    { key: 'triggerIdKey', label: 'Trigger ID signal key', type: 'text' },
    { key: 'responseIdKey', label: 'Response ID signal key', type: 'text' },
  ];
  readonly payloadFields: readonly Field<Exclude<keyof PayloadDraft, 'id'>>[] = [
    { key: 'key', label: 'Signal key', type: 'text' },
    { key: 'label', label: 'Label', type: 'text' },
    {
      key: 'role',
      label: 'Role',
      type: 'select',
      options: ['payload', 'address', 'command', 'opcode', 'id', 'tag', 'data'],
    },
    { key: 'width', label: 'Width', type: 'number', min: 1 },
    { key: 'required', label: 'Required', type: 'checkbox' },
    { key: 'validFrom', label: 'Valid from event', type: 'select', options: this.events },
    { key: 'validFromOffset', label: 'Valid from offset (cycles)', type: 'number', min: 0 },
    { key: 'validUntil', label: 'Valid until event', type: 'select', options: this.events },
    { key: 'validUntilOffset', label: 'Valid until offset (cycles)', type: 'number', min: 0 },
    { key: 'sampleEvent', label: 'Sample event', type: 'select', options: this.events },
    { key: 'sampleOffset', label: 'Sample offset (cycles)', type: 'number', min: 0 },
    { key: 'stability', label: 'Stability check', type: 'select', options: ['sample', 'window'] },
    { key: 'unknownPolicy', label: 'Unknown data policy', type: 'select', options: ['fail', 'ignore'] },
    { key: 'qualifierEnabled', label: 'Use validity qualifier', type: 'checkbox' },
    { key: 'qualifierKey', label: 'Qualifier signal key', type: 'text' },
    { key: 'qualifierScope', label: 'Qualifier scope', type: 'select', options: ['sample', 'window'] },
    {
      key: 'format',
      label: 'Display format',
      type: 'select',
      options: ['hex', 'decimal', 'binary', 'signed'],
    },
  ];
  readonly levels = [
    { value: 'high', label: 'active high' },
    { value: 'low', label: 'active low' },
  ];
  readonly styles = [
    { value: 'hold', label: 'held until completion' },
    { value: 'pulse', label: 'single pulse' },
    { value: 'either', label: 'either' },
  ];
  readonly correlations = [
    { value: 'fifo', label: 'in order (FIFO)' },
    { value: 'id', label: 'by id' },
  ];
  readonly roles = ['payload', 'address', 'command', 'opcode', 'id', 'tag', 'data'].map((value) => ({
    value,
    label: value,
  }));
  readonly formats = ['hex', 'decimal', 'binary', 'signed'].map((value) => ({ value, label: value }));
  readonly stabilities = [
    { value: 'sample', label: 'stable at the sample' },
    { value: 'window', label: 'stable across the window' },
  ];
  readonly unknowns = [
    { value: 'fail', label: 'X/Z fails' },
    { value: 'ignore', label: 'X/Z allowed' },
  ];
  readonly scopes = [
    { value: 'sample', label: 'checked at the sample' },
    { value: 'window', label: 'checked across the window' },
  ];
  readonly payloadOptions = computed(() =>
    this.payloads().map((payload) => ({ value: payload.key, label: payload.label })),
  );
  patch<K extends keyof HandshakeDraft>(key: K, value: HandshakeDraft[K]): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
    this.errors.set([]);
  }
  patchPayload<K extends keyof PayloadDraft>(id: number, key: K, value: PayloadDraft[K]): void {
    this.payloads.update((items) => items.map((item) => (item.id === id ? { ...item, [key]: value } : item)));
    this.errors.set([]);
  }
  addPayload(): void {
    this.payloads.update((items) => [...items, createPayloadDraft(this.nextId++)]);
    this.errors.set([]);
  }
  removePayload(id: number): void {
    this.payloads.update((items) => items.filter((item) => item.id !== id));
    this.errors.set([]);
  }
  eventLabel(value: string): string {
    const event = this.eventOptions().find((event) => event.value === value);
    return event?.label ?? value;
  }
  create(): void {
    const errors = validateHandshakeDraft(this.draft(), this.payloads());
    if (errors.length) {
      this.errors.set(errors);
      return;
    }
    const result = validateProtocolSchema(buildHandshakeSchema(this.draft(), this.payloads()));
    if (!result.ok) {
      this.errors.set(result.errors);
      return;
    }
    this.created.emit(result.schema);
  }
}
