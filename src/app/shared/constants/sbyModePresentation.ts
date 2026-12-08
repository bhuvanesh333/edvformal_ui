import { SbyMode } from '@core/domain/enums';

/**
 * Product names for the verification modes.
 *
 * The mode *values* are SymbiYosys syntax and must never change — `bmc` and
 * `prove` are what get written into `[options] mode` and what a hand-written
 * `.sby` file contains. Only the words shown to the operator live here:
 * "Bounded Proof" for `bmc` and "Full Proof" for `prove`.
 *
 * Centralised for the same reason as `STATUS_PRESENTATION`: the config form,
 * the parse preview, the project list and the workspace launcher all name a
 * mode, and they must not drift apart.
 */
export interface SbyModePresentation {
  readonly label: string;
  /** One line explaining what the mode actually does. */
  readonly description: string;
  /** antd `Tag` colour. */
  readonly tagColor: string;
}

export const SBY_MODE_PRESENTATION: Readonly<Record<SbyMode, SbyModePresentation>> = {
  [SbyMode.Bmc]: {
    label: 'Bounded Proof',
    description: 'Searches for a counterexample up to the configured depth.',
    tagColor: 'cyan',
  },
  [SbyMode.Prove]: {
    label: 'Full Proof',
    description: 'Unbounded proof by k-induction — holds for every depth.',
    tagColor: 'geekblue',
  } /*
  [SbyMode.Cover]: {
    label: 'Cover',
    description: 'Finds a trace that reaches each cover statement.',
    tagColor: 'purple',
  },
  [SbyMode.Live]: {
    label: 'Liveness',
    description: 'Checks that liveness properties can always still be satisfied.',
    tagColor: 'magenta',
  },*/,
};

const isKnownMode = (mode: string): mode is SbyMode => mode in SBY_MODE_PRESENTATION;

/**
 * Product name for a mode read out of a file.
 *
 * An unknown value is returned verbatim: a `.sby` written by hand may carry a
 * mode this build does not know, and inventing a friendly name for it would
 * misreport what the file says.
 */
export const sbyModeLabel = (mode: string | undefined | null): string => {
  if (!mode) return SBY_MODE_PRESENTATION[SbyMode.Bmc].label;
  return isKnownMode(mode) ? SBY_MODE_PRESENTATION[mode].label : mode;
};

export const sbyModeDescription = (mode: string | undefined | null): string | undefined =>
  mode && isKnownMode(mode) ? SBY_MODE_PRESENTATION[mode].description : undefined;

export const sbyModeTagColor = (mode: string | undefined | null): string =>
  mode && isKnownMode(mode) ? SBY_MODE_PRESENTATION[mode].tagColor : 'default';
