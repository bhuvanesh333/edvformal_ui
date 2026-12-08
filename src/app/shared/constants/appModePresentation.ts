import { VerificationApp } from '@core/domain/enums';

/**
 * The verification applications, named in full.
 *
 * A project picks one as its mode when it is created, and the app-mode switch
 * changes it later. The apps share one design database, so a mode is a lens on
 * the same project rather than a different project — which is why switching is
 * a confirmation rather than a reload.
 */
export interface AppModePresentation {
  /** Short form, used on the tab. */
  readonly label: string;
  /** Full name, used wherever there is room for it. */
  readonly name: string;
  readonly description: string;
  /** What the mode is for, in the operator's terms. */
  readonly highlights: readonly string[];
}

export const APP_MODE_PRESENTATION: Readonly<Record<VerificationApp, AppModePresentation>> = {
  [VerificationApp.FPV]: {
    label: 'FPV',
    name: 'Formal Property Verification',
    description: 'Prove assertions about the design exhaustively, and get a counterexample when one fails.',
    highlights: [
      'Assertions, assumptions and covers',
      'Counterexample waveforms',
      'Proof depth and coverage',
    ],
  },
  [VerificationApp.FCV]: {
    label: 'FCV',
    name: 'Formal Connectivity Verification',
    description: 'Prove that signals are wired point to point as the connectivity spec says.',
    highlights: [
      'Source → destination pairs',
      'Conditional and delayed paths',
      'Spec-driven, no properties to write',
    ],
  },
};

export const appModeLabel = (app: VerificationApp): string => APP_MODE_PRESENTATION[app].label;
export const appModeName = (app: VerificationApp): string => APP_MODE_PRESENTATION[app].name;

const isVerificationApp = (value: unknown): value is VerificationApp =>
  typeof value === 'string' && Object.values<string>(VerificationApp).includes(value);

/** Reads a stored or supplied mode, falling back to the default lens. */
export const toVerificationApp = (value: unknown): VerificationApp =>
  isVerificationApp(value) ? value : VerificationApp.FPV;
