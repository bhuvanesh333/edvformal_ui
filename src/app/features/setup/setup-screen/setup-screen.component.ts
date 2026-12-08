import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import type { DomainError } from '@core/result/Result';
import { AsyncBoundaryComponent } from '@shared/components/async-boundary/async-boundary.component';
import { CodeBlockComponent } from '@shared/components/code-block/code-block.component';
import { KeyValueListComponent } from '@shared/components/key-value-list/key-value-list.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { injectService, TOKENS } from '@core/di/providers';
import type { EngineSettings, SetupStep } from '@core/domain/models';
@Component({
  selector: 'app-setup-screen',
  standalone: true,
  imports: [
    NzBadgeModule,
    NzButtonModule,
    NzIconModule,
    NzStepsModule,
    NzTabsModule,
    AsyncBoundaryComponent,
    CodeBlockComponent,
    KeyValueListComponent,
    PanelComponent,
    ScreenContainerComponent,
  ],
  templateUrl: './setup-screen.component.html',
  styleUrl: './setup-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupScreenComponent {
  private readonly repository = injectService(TOKENS.ProofRepository);
  readonly steps = signal<readonly SetupStep[]>([]);
  readonly settings = signal<EngineSettings | null>(null);
  readonly loading = signal(false);
  readonly stepsError = signal<DomainError | undefined>(undefined);
  readonly settingsError = signal<DomainError | undefined>(undefined);
  readonly notify = inject(NzMessageService);
  readonly activeIndex = computed(() =>
    Math.max(
      0,
      this.steps().findIndex((step) => step.state === 'active'),
    ),
  );
  readonly basicEntries = computed(() => {
    const s = this.settings();
    return s
      ? [
          { key: 'mode', label: 'Engine mode', value: s.engineMode },
          { key: 'orch', label: 'Orchestration', value: s.orchestration },
          { key: 'limit', label: 'Proof time limit', value: `${s.proofTimeLimitSeconds} s` },
          { key: 'perprop', label: 'Per-property limit', value: `${s.perPropertyLimitSeconds} s` },
          { key: 'jobs', label: 'Max ProofGrid jobs', value: s.maxJobs },
          { key: 'lic', label: 'Max licenses', value: s.maxLicenses },
        ]
      : [];
  });
  readonly solverEntries = computed(() => {
    const s = this.settings();
    return s
      ? [
          { key: 'sat', label: 'SAT solver', value: s.satSolver },
          { key: 'smt', label: 'SMT solver', value: s.smtSolver },
          {
            key: 'note',
            label: 'Note',
            value: 'Solver binaries are resolved from Settings → Paths & Tools.',
          },
        ]
      : [];
  });
  readonly script =
    '# setup.tcl — auto-captured\nanalyze -sv top.v fifo_ctrl.v\nelaborate -top top\nclock clk; reset {!rst_n}\nprove -all -bg';
  private version = 0;
  constructor() {
    void this.load();
  }
  async load(): Promise<void> {
    const version = ++this.version;
    this.loading.set(true);
    this.stepsError.set(undefined);
    this.settingsError.set(undefined);
    try {
      const [steps, settings] = await Promise.all([
        this.repository.getSetupSteps(),
        this.repository.getEngineSettings(),
      ]);
      if (version !== this.version) return;
      if (steps.ok) this.steps.set(steps.value);
      else this.stepsError.set(steps.error);
      if (settings.ok) this.settings.set(settings.value);
      else this.settingsError.set(settings.error);
    } catch (cause) {
      if (version === this.version)
        this.stepsError.set({
          code: 'UNKNOWN',
          message: cause instanceof Error ? cause.message : 'Could not load setup.',
        });
    } finally {
      if (version === this.version) this.loading.set(false);
    }
  }
}
