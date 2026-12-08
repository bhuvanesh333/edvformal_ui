import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { EditorLanguage } from '@core/domain/enums';
import { parallelDisplayStatus, type ParallelAssume, type ParallelPropertyResult } from '@core/domain/models';
import { CodeBlockComponent } from '@shared/components/code-block/code-block.component';
import {
  KeyValueListComponent,
  type KeyValueEntry,
} from '@shared/components/key-value-list/key-value-list.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzTableModule } from 'ng-zorro-antd/table';
import { DisplayStatusTagComponent } from '../display-status-tag/display-status-tag.component';
import { PropertyActionsService } from '../property-actions.service';

/** One row of the FCV rule table (React `FcvRuleDetailTable`). */
interface RuleRow {
  readonly key: string;
  readonly field: string;
  readonly value?: string;
  readonly expected?: string;
  readonly actual?: string;
}

/**
 * The Property Detail panel's body for a selected result or assume (React
 * `RealPropertiesTable`'s detail branch).
 */
@Component({
  selector: 'app-property-detail-pane',
  standalone: true,
  imports: [
    CodeBlockComponent,
    DisplayStatusTagComponent,
    KeyValueListComponent,
    NzButtonModule,
    NzDividerModule,
    NzTableModule,
  ],
  templateUrl: './property-detail-pane.component.html',
  styleUrl: './property-detail-pane.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertyDetailPaneComponent {
  readonly actions = inject(PropertyActionsService);
  readonly property = input<ParallelPropertyResult | null>(null);
  readonly assume = input<ParallelAssume | null>(null);
  readonly sv = EditorLanguage.SystemVerilog;
  readonly status = parallelDisplayStatus;
  private readonly nameTpl = viewChild<TemplateRef<unknown>>('nameTpl');
  private readonly statusTpl = viewChild<TemplateRef<unknown>>('statusTpl');
  private readonly assumeNameTpl = viewChild<TemplateRef<unknown>>('assumeNameTpl');

  readonly falsifiedWithTrace = computed(() => {
    const property = this.property();
    return Boolean(property && parallelDisplayStatus(property) === 'falsified' && property.traceVcd);
  });

  readonly entries = computed<readonly KeyValueEntry[]>(() => {
    const property = this.property();
    if (!property) return [];
    const running = parallelDisplayStatus(property) === 'running';
    return [
      { key: 'name', label: 'Name', value: property.name, content: this.nameTpl() },
      { key: 'kind', label: 'Type', value: property.kind },
      { key: 'status', label: 'Status', value: '', content: this.statusTpl() },
      { key: 'engine', label: 'Engine', value: property.engine ?? '—' },
      // A property still being worked on has no elapsed time yet, and its depth
      // is progress towards the budget rather than where a verdict landed.
      ...(running
        ? [
            {
              key: 'progress',
              label: 'Progress',
              value: `depth ${property.depth}${property.maxDepth === undefined ? '' : ` / ${property.maxDepth}`}`,
            },
            { key: 'time', label: 'Time', value: '—' },
          ]
        : [{ key: 'time', label: 'Time', value: `${property.elapsedSeconds.toFixed(2)} s` }]),
      { key: 'traces', label: 'Traces', value: property.traceVcd ? 1 : 0 },
    ];
  });

  readonly assumeEntries = computed<readonly KeyValueEntry[]>(() => {
    const assume = this.assume();
    return assume
      ? [
          { key: 'name', label: 'Name', value: assume.name, content: this.assumeNameTpl() },
          { key: 'kind', label: 'Type', value: 'assume' },
          { key: 'source', label: 'Source', value: `${assume.sourceFile}:${assume.line}` },
        ]
      : [];
  });

  /** React `FcvRuleDetailTable`'s rows for the current FCV mode. */
  readonly ruleRows = computed<readonly RuleRow[]>(() => {
    const fcv = this.property()?.fcv;
    switch (this.actions.fcvMode()) {
      case 'extraction':
        return [
          { key: 'enable', field: 'enable', expected: fcv?.enable, actual: fcv?.actualEnable },
          { key: 'delay', field: 'Path delay', expected: fcv?.delay, actual: fcv?.actualDelay },
          {
            key: 'enable_delay',
            field: 'enable_delay',
            expected: fcv?.enableDelay,
            actual: fcv?.actualEnableDelay,
          },
          {
            key: 'enable_hold',
            field: 'enable_hold',
            expected: fcv?.enableHold,
            actual: fcv?.actualEnableHold,
          },
        ];
      case 'extract_only':
        return [
          { key: 'delay', field: 'Delay', value: fcv?.delay },
          { key: 'enable_delay', field: 'Enable delay', value: fcv?.enableDelay },
          { key: 'enable_hold', field: 'enable_hold', value: fcv?.enableHold },
        ];
      default:
        return [
          { key: 'delay', field: 'delay', value: fcv?.delay },
          { key: 'offset_delay', field: 'offset_delay', value: fcv?.offsetDelay },
          { key: 'enable_delay', field: 'enable_delay', value: fcv?.enableDelay },
          { key: 'enable_hold', field: 'enable_hold', value: fcv?.enableHold },
        ];
    }
  });
}
