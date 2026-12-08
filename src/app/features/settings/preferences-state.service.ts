import { computed, effect, Injectable, signal } from '@angular/core';
import { DISPLAY_SCALE_PRESENTATION, toDisplayScaleId } from '@shared/constants/displayScalePresentation';
import { settingsStorage } from '@infra/storage/PreferencesStorage';
export const DEFAULT_SETTINGS: Record<string, string | number | boolean> = {
  autoSave: true,
  liveStatusBar: true,
  projectRoot: '/home/eda/projects',
  displayScale: 'auto',

  fontSize: 13,
  tabSize: 2,
  wordWrap: false,
  sourceLock: true,
  minimap: false,
  codeTheme: 'vs-dark',

  engineMode: 'Hp Ht B N',
  satSolver: 'CaDiCaL',
  smtSolver: 'Bitwuzla',
  defaultDepth: 40,
  proofTimeLimitSeconds: 300,
  perPropertyLimitSeconds: 60,
  maxJobs: 20,
  maxLicenses: 8,

  defaultRadix: 'hex',
  preloadSignals: true,
  showStructValues: false,
  autoRunWhyOnCex: true,

  reportFormat: 'HTML',
  includeVacuityWarnings: true,
  compareRevision: 'HEAD~1',

  yosysPath: '/usr/local/bin/yosys',
  cadicalPath: '/opt/edvformal/bin/cadical',
  bitwuzlaPath: '/usr/local/bin/bitwuzla',
  z3Path: '/usr/local/bin/z3',

  gridServer: 'srv01.fpv.local',
  authMethod: 'SSH key',
  maxRemoteHosts: 8,

  verbosity: 'info',
  logRetentionDays: 30,
  autoExportOnCompletion: false,

  experimentalEngines: false,
  overrideOrchestration: false,
  traceMinimizerCycles: 200,
};

@Injectable({ providedIn: 'root' })
export class PreferencesStateService {
  constructor() {
    effect(() => {
      const zoom = DISPLAY_SCALE_PRESENTATION[toDisplayScaleId(this.values()['displayScale'])].zoom;
      if (zoom === null) document.documentElement.style.removeProperty('--edv-ui-zoom');
      else document.documentElement.style.setProperty('--edv-ui-zoom', String(zoom));
    });
  }
  readonly values = signal({ ...DEFAULT_SETTINGS, ...settingsStorage.read('values', DEFAULT_SETTINGS) });
  readonly draft = signal({ ...this.values() });
  readonly category = signal('appearance');
  readonly dirty = computed(() => JSON.stringify(this.values()) !== JSON.stringify(this.draft()));
  set(key: string, value: string | number | boolean): void {
    this.draft.update((current) => ({ ...current, [key]: value }));
  }
  apply(): void {
    this.values.set({ ...this.draft() });
    settingsStorage.write('values', this.values());
  }
  discard(): void {
    this.draft.set({ ...this.values() });
  }
  reset(): void {
    this.values.set({ ...DEFAULT_SETTINGS });
    this.draft.set({ ...DEFAULT_SETTINGS });
    settingsStorage.write('values', this.values());
  }
}
