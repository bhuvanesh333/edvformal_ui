import { VerificationApp } from '@core/domain/enums';
import type { TclAppMode } from '@core/domain/models';

/** The wrapper DSL's own `TclAppMode` and the app tab's `VerificationApp`
 * happen to share the same two string values (`FPV`/`FCV`) — this mapping is
 * still the single place that pairs them up, so a future divergence between
 * the two only needs a change here. */
export const TCL_APP_MODE_BY_VERIFICATION_APP: Readonly<Record<VerificationApp, TclAppMode>> = {
  [VerificationApp.FPV]: 'FPV',
  [VerificationApp.FCV]: 'FCV',
};
