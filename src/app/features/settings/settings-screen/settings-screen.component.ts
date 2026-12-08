import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDescriptionsModule } from 'ng-zorro-antd/descriptions';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { APP_CONFIG } from '@config/app.config';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import {
  CODE_THEME_OPTIONS,
  CODE_THEME_PRESENTATION,
  DISPLAY_SCALE_OPTIONS,
  DISPLAY_SCALE_PRESENTATION,
  type CodeThemeId,
  type DisplayScaleId,
} from '@shared/constants';
import { ThemeSettingsComponent } from '../theme/theme-settings/theme-settings.component';
import { PreferencesStateService } from '../preferences-state.service';

interface Field {
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly kind: 'toggle' | 'text' | 'number' | 'choice';
  readonly width?: number;
  readonly min?: number;
  readonly max?: number;
  readonly options?: readonly { value: string; label: string }[];
}

const opts = (values: readonly string[]) => values.map((value) => ({ value, label: value }));
const toggle = (key: string, label: string, description?: string): Field => ({
  key,
  label,
  description,
  kind: 'toggle',
});
const text = (key: string, label: string, width = 280, description?: string): Field => ({
  key,
  label,
  description,
  kind: 'text',
  width,
});
const number = (key: string, label: string, min = 1, max = 100_000, description?: string): Field => ({
  key,
  label,
  description,
  kind: 'number',
  min,
  max,
});
const choice = (key: string, label: string, values: readonly string[], description?: string): Field => ({
  key,
  label,
  description,
  kind: 'choice',
  width: 160,
  options: opts(values),
});

const CATEGORIES = [
  {
    id: 'general',
    label: 'General',
    group: 'General',
    description: 'Default behavior and workspace settings.',
  },
  {
    id: 'editor',
    label: 'Editor',
    group: 'General',
    description: 'Source editor preferences (Verilog / SystemVerilog).',
  },
  {
    id: 'appearance',
    label: 'Appearance',
    group: 'General',
    description: 'Theme, palette, typography and density. Changes apply immediately.',
  },
  {
    id: 'engine',
    label: 'Engine & Solvers',
    group: 'Verification',
    description: 'Default proof orchestration parameters.',
  },
  {
    id: 'visualize',
    label: 'Visualize',
    group: 'Verification',
    description: 'Waveform and counterexample defaults.',
  },
  {
    id: 'coverage',
    label: 'Coverage',
    group: 'Verification',
    description: 'Coverage and sign-off report defaults.',
  },
  { id: 'remote', label: 'Remote / Grid', group: 'Environment', description: 'Distributed proof execution.' },
  {
    id: 'logging',
    label: 'Logging',
    group: 'Environment',
    description: 'Console verbosity and log retention.',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    group: 'About',
    description: 'For experienced users. Changes can affect proof results.',
  },
  { id: 'about', label: 'About edvFormal', group: 'About', description: 'edvformal property verification.' },
] as const;

const FIELDS: Record<string, readonly Field[]> = {
  general: [
    toggle('autoSave', 'Auto-save session', 'Save work every 5 minutes'),
    toggle('liveStatusBar', 'Live status bar', 'Show running engines and progress in the status bar'),
    text('projectRoot', 'Project root', 280, 'Default location for new projects'),
  ],
  editor: [
    number('fontSize', 'Font size', 9, 32, 'px'),
    number('tabSize', 'Tab size', 1, 8, 'spaces'),
    toggle('wordWrap', 'Word wrap', 'Wrap long lines instead of scrolling horizontally'),
    toggle('minimap', 'Minimap', 'Show the editor overview ruler'),
    toggle('sourceLock', 'Source lock', 'Prevent edits to elaborated source until re-elaboration'),
  ],
  engine: [
    { ...text('engineMode', 'Engine mode', 180) },
    choice('satSolver', 'SAT solver', ['CaDiCaL', 'Kissat', 'MiniSAT', 'Glucose']),
    choice('smtSolver', 'SMT solver', ['Bitwuzla', 'Z3', 'Yices', 'CVC5']),
    number('defaultDepth', 'Default depth', 1, 100_000, 'Depth of a Bounded Proof'),
    number('proofTimeLimitSeconds', 'Proof time limit', 1, 100_000, 'seconds, global'),
    number('perPropertyLimitSeconds', 'Per-property limit', 1, 100_000, 'seconds'),
    number('maxJobs', 'Max ProofGrid jobs', 1, 512),
    number('maxLicenses', 'Max licenses', 1, 512),
  ],
  visualize: [
    choice('defaultRadix', 'Default radix', ['hex', 'bin', 'dec', 'signed']),
    toggle(
      'preloadSignals',
      'Preload signal list',
      'Eagerly cache all counterexample signals when a trace opens',
    ),
    toggle('showStructValues', 'Show full struct values', 'Render packed struct fields inline'),
    toggle('autoRunWhyOnCex', 'Auto-run Why on CEX', 'Compute root cause when opening a counterexample'),
  ],
  coverage: [
    choice('reportFormat', 'Report format', ['HTML', 'PDF', 'JSON']),
    toggle('includeVacuityWarnings', 'Include vacuity warnings'),
    text('compareRevision', 'Compare against revision', 160, 'Default base revision for the regression diff'),
  ],
  remote: [
    text('gridServer', 'Grid server', 260),
    choice('authMethod', 'Auth method', ['SSH key', 'Kerberos', 'Password']),
    number('maxRemoteHosts', 'Max remote hosts', 1, 256),
  ],
  logging: [
    choice('verbosity', 'Verbosity', ['error', 'warn', 'info', 'debug', 'trace']),
    number('logRetentionDays', 'Log retention', 1, 3650, 'days'),
    toggle(
      'autoExportOnCompletion',
      'Auto-export on completion',
      'Write a sign-off report at the end of every run',
    ),
  ],
  advanced: [
    toggle('experimentalEngines', 'Enable experimental engines', 'PDR-IC3-Light, SyGuS assist'),
    toggle('overrideOrchestration', 'Override orchestration', 'Bypass automatic engine selection'),
    number('traceMinimizerCycles', 'Trace minimizer cycles', 1, 10_000),
  ],
};

@Component({
  selector: 'app-settings-screen',
  standalone: true,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    NzButtonModule,
    NzDescriptionsModule,
    NzInputModule,
    NzInputNumberModule,
    NzLayoutModule,
    NzMenuModule,
    NzSelectModule,
    NzSwitchModule,
    PanelComponent,
    ScreenContainerComponent,
    ThemeSettingsComponent,
  ],
  templateUrl: './settings-screen.component.html',
  styleUrl: './settings-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsScreenComponent {
  readonly state = inject(PreferencesStateService);
  readonly appConfig = APP_CONFIG;
  readonly groups = [...new Set(CATEGORIES.map((category) => category.group))].map((group) => ({
    group,
    items: CATEGORIES.filter((category) => category.group === group),
  }));
  readonly category = computed(() => CATEGORIES.find((entry) => entry.id === this.state.category()));
  readonly fields = computed(() => FIELDS[this.state.category()] ?? []);
  readonly displayScaleOptions = DISPLAY_SCALE_OPTIONS.map((id) => ({
    value: id,
    label: DISPLAY_SCALE_PRESENTATION[id].label,
  }));
  readonly codeThemeOptions = CODE_THEME_OPTIONS.map((id) => ({
    value: id,
    label: CODE_THEME_PRESENTATION[id].label,
  }));
  readonly displayScaleDescription = computed(
    () =>
      DISPLAY_SCALE_PRESENTATION[this.state.draft()['displayScale'] as DisplayScaleId]?.description ||
      'Overrides the automatic large-display scaling — pick the monitor you actually have.',
  );
  readonly codeThemeDescription = computed(
    () => CODE_THEME_PRESENTATION[this.state.draft()['codeTheme'] as CodeThemeId]?.description,
  );
}
