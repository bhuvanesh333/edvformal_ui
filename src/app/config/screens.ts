import { VerificationApp } from '@core/domain/enums';

/**
 * Screen registry — the single source of truth for navigation.
 *
 * The nav rail, the router, the View menu and the command palette are all
 * generated from this list, so adding a screen means adding one entry here
 * (Registry pattern).
 */
export interface ScreenDefinition {
  readonly id: ScreenId;
  /** Short label shown under the rail icon. */
  readonly railLabel: string;
  /** Full title used by tooltips, routes and the palette. */
  readonly title: string;
  readonly path: string;
  readonly iconName: ScreenIconName;
  readonly group: ScreenGroup;
  /** Owning application; screens without one are always available. */
  readonly app?: VerificationApp;
  /** Hidden from the rail but still routable (reachable via menus/palette). */
  readonly hiddenFromRail?: boolean;
  /** Optional `Ctrl/Cmd+<key>` accelerator. */
  readonly accelerator?: string;
}

export type ScreenId =
  | 'files'
  | 'search'
  | 'open-project'
  | 'editor'
  | 'new-project'
  | 'config'
  | 'setup'
  | 'properties'
  | 'waveform'
  | 'source'
  | 'tcl'
  //| 'proof-grid'
  //| 'clock'
  //| 'combo-loop'
  //| 'proof-structure'
  //| 'coverage'
  //| 'profiler'
  | 'fcv'
  //| 'fta'
  //| 'fec'
  //| 'console'
  | 'settings'
  | 'admin';

export type ScreenGroup = 'project' | 'setup' | 'verify' | 'visualize' | 'analyze' | 'apps' | 'system';

export type ScreenIconName =
  | 'files'
  | 'folder'
  | 'search'
  | 'switch'
  | 'editor'
  | 'plus'
  | 'console'
  | 'setup'
  | 'props'
  | 'wave'
  | 'source'
  | 'schematic'
  | 'tcl'
  | 'grid'
  | 'clock'
  | 'loop'
  | 'structure'
  | 'coverage'
  | 'profiler'
  | 'settings'
  | 'admin';

export const SCREENS: readonly ScreenDefinition[] = [
  {
    id: 'open-project',
    railLabel: 'SWITCH',
    title: 'Switch Project',
    path: '/open',
    iconName: 'switch',
    group: 'project',
    accelerator: 'o',
  },
  {
    id: 'files',
    railLabel: 'EXPLORER',
    title: 'Explorer',
    path: '/files',
    iconName: 'files',
    group: 'project',
  },
  {
    id: 'search',
    railLabel: 'SEARCH',
    title: 'Search in Files',
    path: '/search',
    iconName: 'search',
    group: 'project',
  },
  {
    id: 'editor',
    railLabel: 'EDIT',
    title: 'Source Editor',
    path: '/editor',
    iconName: 'editor',
    group: 'project',
    // Off the rail per explicit request — still routable via the palette.
    hiddenFromRail: true,
  },
  {
    id: 'new-project',
    railLabel: 'NEW',
    title: 'New Project',
    path: '/new',
    iconName: 'plus',
    group: 'project',
    accelerator: 'n',
    // Creating a project is part of opening a workspace, not a place you go:
    // the launcher hands straight over to the wizard. Still routable, so
    // "New Project…" in the File menu and the palette keep working.
    hiddenFromRail: true,
  },

  /* {
    id: 'config',
    railLabel: 'Config',
    title: 'Config Generator',
    path: '/config',
    iconName: 'console',
    group: 'setup',
  }, */
  /* {
    id: 'setup',
    railLabel: 'SETUP',
    title: 'Environment Setup',
    path: '/setup',
    iconName: 'setup',
    group: 'setup',
  }, */

  {
    id: 'properties',
    railLabel: 'PROPS',
    title: 'Property Table',
    path: '/properties',
    iconName: 'props',
    group: 'verify',
    // No `app` restriction — `RealPropertiesTable` already renders an
    // FCV-specific layout (rule results instead of SVA properties) when the
    // active app is FCV, and the backend's `/properties` endpoint is
    // app-agnostic (it just reports whatever the last run's summary.json
    // has). Restricting this to FPV only hid a screen that already worked.
    accelerator: '1',
  },

  {
    id: 'waveform',
    railLabel: 'WAVE',
    title: 'Visualize — Waveform',
    path: '/waveform',
    iconName: 'wave',
    group: 'visualize',
    accelerator: '2',
    // Waveform viewing now happens through the counterexample viewer's own
    // window (opened from the Properties table), so the docked rail no
    // longer needs its own entry — the route/screen itself stays reachable
    // via the command palette and `⌘2` for anyone who wants it directly.
    hiddenFromRail: true,
  },
  {
    id: 'source',
    railLabel: 'SRC',
    title: 'Source Browser',
    path: '/source',
    iconName: 'source',
    group: 'visualize',
    accelerator: '3',
    // Off the rail and out of the View menu, but still routable — the
    // Properties screen's "Go to source" and the Explorer's "reveal in
    // source" both navigate here directly (`goToScreen('source')`), same
    // reasoning as `waveform` above.
    hiddenFromRail: true,
  },
  {
    id: 'tcl',
    railLabel: 'TCL',
    title: 'TCL Generator',
    path: '/tcl',
    iconName: 'tcl',
    group: 'visualize',
    accelerator: '4',
  },

  /*   {
    id: 'proof-grid',
    railLabel: 'GRID',
    title: 'ProofGrid Manager',
    path: '/proof-grid',
    iconName: 'grid',
    group: 'analyze',
    hiddenFromRail: true,
    accelerator: '5',
  }, 
  {
    id: 'clock',
    railLabel: 'CLOCK',
    title: 'Clock Viewer',
    path: '/clock',
    iconName: 'clock',
    group: 'analyze',
    hiddenFromRail: true,
  },
  {
    id: 'combo-loop',
    railLabel: 'LOOP',
    title: 'Combo Loop Viewer',
    path: '/combo-loop',
    iconName: 'loop',
    group: 'analyze',
    hiddenFromRail: true,
  },
  {
    id: 'proof-structure',
    railLabel: 'PROOF',
    title: 'Proof Structure',
    path: '/proof-structure',
    iconName: 'structure',
    group: 'analyze',
  },
  {
    id: 'coverage',
    railLabel: 'COV',
    title: 'Coverage & Dashboard',
    path: '/coverage',
    iconName: 'coverage',
    group: 'analyze',
    app: VerificationApp.Coverage,
  },
  {
    id: 'profiler',
    railLabel: 'PROF',
    title: 'Complexity & Profiler',
    path: '/profiler',
    iconName: 'profiler',
    group: 'analyze',
  },*/

  {
    id: 'fcv',
    railLabel: 'FCV',
    title: 'Formal Connectivity Verification',
    path: '/fcv',
    iconName: 'schematic',
    group: 'apps',
    app: VerificationApp.FCV,
  },
  /*{
    id: 'fta',
    railLabel: 'FTA',
    title: 'Formal Testbench Analyzer',
    path: '/fta',
    iconName: 'wave',
    group: 'apps',
    app: VerificationApp.FTA,
  },
  {
    id: 'fec',
    railLabel: 'FEC',
    title: 'Formal Equivalence Check',
    path: '/fec',
    iconName: 'structure',
    group: 'apps',
    app: VerificationApp.FEC,
  },

  {
    id: 'console',
    railLabel: 'TCL',
    title: 'Tcl Console & Sessions',
    path: '/console',
    iconName: 'console',
    group: 'system',
  }, */
  {
    id: 'settings',
    railLabel: 'CFG',
    title: 'Settings',
    path: '/settings',
    iconName: 'settings',
    group: 'system',
    accelerator: ',',
  },
  {
    id: 'admin',
    railLabel: 'ADMIN',
    title: 'Admin',
    path: '/admin',
    iconName: 'admin',
    group: 'system',
    // Not a day-to-day screen — reachable directly at `/admin` or via the
    // command palette, same reasoning as `waveform`/`source` above, not
    // cluttering the rail every operator sees.
    hiddenFromRail: true,
  },
];

export const SCREENS_BY_ID: Readonly<Record<ScreenId, ScreenDefinition>> = Object.fromEntries(
  SCREENS.map((screen) => [screen.id, screen]),
) as Readonly<Record<ScreenId, ScreenDefinition>>;

export const RAIL_SCREENS: readonly ScreenDefinition[] = SCREENS.filter((s) => !s.hiddenFromRail);

export const DEFAULT_SCREEN_ID: ScreenId = 'properties';

/** Landing screen for each app tab. */
export const APP_LANDING_SCREEN: Readonly<Record<VerificationApp, ScreenId>> = {
  [VerificationApp.FPV]: 'properties',
  [VerificationApp.FCV]: 'fcv',
  //[VerificationApp.FTA]: 'fta',
  //[VerificationApp.FEC]: 'fec',
  // [VerificationApp.Coverage]: 'coverage',
};

/** Ctrl/Cmd+1..5 accelerators, in order. */
export const NUMERIC_ACCELERATOR_SCREENS: readonly ScreenId[] = [
  'properties',
  'waveform',
  'source',
  'tcl',
  // 'proof-grid',
];

export const screenPath = (id: ScreenId): string => SCREENS_BY_ID[id].path;
