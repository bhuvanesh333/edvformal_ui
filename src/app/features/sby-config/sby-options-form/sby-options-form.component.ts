import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { SbyMode } from '@core/domain/enums';
import { SBY_MODE_PRESENTATION } from '@shared/constants/sbyModePresentation';
import { SbyStateService } from '../sby-state.service';

@Component({
  selector: 'app-sby-options-form',
  imports: [FormsModule, NzFormModule, NzInputModule, NzInputNumberModule, NzSelectModule, NzSwitchModule],
  templateUrl: './sby-options-form.component.html',
  styleUrl: './sby-options-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyOptionsFormComponent {
  readonly state = inject(SbyStateService);
  readonly modes = Object.entries(SBY_MODE_PRESENTATION).map(([value, item]) => ({
    value,
    label: item.label,
  }));
  readonly expectOptions = ['', 'pass', 'fail', 'unknown'].map((value) => ({
    value,
    label: value || '(any)',
  }));
  readonly prove = SbyMode.Prove;
  readonly fields = [
    {
      key: 'depth',
      label: 'Depth',
      kind: 'number',
      hint: 'Time steps: the bound for a Bounded Proof, or k for a Full Proof',
    },
    {
      key: 'expect',
      label: 'Expected outcome',
      kind: 'expect',
      hint: 'sby exits non-zero on mismatch — useful in CI',
    },
    { key: 'timeout', label: 'Timeout (s)', kind: 'number', hint: 'Wall-clock seconds before sby gives up' },
    {
      key: 'multiclock',
      label: 'Multi-clock',
      kind: 'switch',
      hint: 'Required when the design has more than one clock domain',
    },
    {
      key: 'smtc',
      label: 'SMT constraints',
      kind: 'text',
      hint: '.smtc file with extra SMT-LIB2 assertions',
    },
    { key: 'tbtop', label: 'Testbench top', kind: 'text', hint: 'tbtop wrapper module name' },
    {
      key: 'assumeAsserts',
      label: 'assume_asserts',
      kind: 'switch',
      hint: 'Treat every assert as an assume — used for hierarchical proofs',
    },
    {
      key: 'assertAssumes',
      label: 'assert_assumes',
      kind: 'switch',
      hint: 'Treat every assume as an assert — checks the constraints are consistent',
    },
    {
      key: 'skipMissingFiles',
      label: 'Skip missing files',
      kind: 'switch',
      hint: 'Continue when a file in [files] is absent',
    },
    {
      key: 'append',
      label: 'Append cycles',
      kind: 'number',
      hint: 'Extra trace steps after a counterexample',
    },
    {
      key: 'waitForAllEngines',
      label: 'Wait for all engines',
      kind: 'switch',
      hint: 'Do not stop when the first engine concludes',
    },
    {
      key: 'generateFst',
      label: 'Generate FST',
      kind: 'switch',
      hint: 'Write .fst waveforms in addition to .vcd',
    },
    {
      key: 'proveDepth',
      label: 'Induction depth',
      kind: 'number',
      hint: 'Separate depth for the k-induction step of a Full Proof',
    },
  ] as const;
}
