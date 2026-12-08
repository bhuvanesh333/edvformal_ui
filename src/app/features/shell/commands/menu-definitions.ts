export type ShellToggleId = 'rail' | 'status-bar' | 'app-tabs' | 'run-log';

export type MenuBarItem =
  | { readonly kind: 'command'; readonly commandId: string; readonly label?: string }
  | { readonly kind: 'divider' }
  | { readonly kind: 'group'; readonly label: string }
  | { readonly kind: 'toggle'; readonly actionId: ShellToggleId; readonly label: string };

export interface MenuBarEntry {
  readonly key: string;
  readonly label: string;
  readonly items: readonly MenuBarItem[];
}

const c = (commandId: string, label?: string): MenuBarItem =>
  label ? { kind: 'command', commandId, label } : { kind: 'command', commandId };
const divider: MenuBarItem = { kind: 'divider' };

/** Menu-bar structure: items reference commands by id and carry no behaviour. */
export const MENU_BAR: readonly MenuBarEntry[] = [
  {
    key: 'file',
    label: 'File',
    items: [
      c('file.open-workspace', 'Open Workspace…'),
      c('file.new-project', 'New Project…'),
      c('file.open-project', 'Open Project…'),
      divider,
      c('file.save-database', 'Save Database'),
      c('file.save-all', 'Save All'),
      c('file.save-as', 'Save Project As…'),
      divider,
      c('file.add-files', 'Add Source Files…'),
      c('file.add-directory', 'Add Directory…'),
      divider,
      c('file.export-signoff', 'Export Sign-off Report…'),
      c('file.export-vcd', 'Export Waveform (VCD)…'),
    ],
  },
  {
    key: 'edit',
    label: 'Edit',
    items: [
      c('edit.undo', 'Undo'),
      c('edit.redo', 'Redo'),
      divider,
      c('edit.cut', 'Cut'),
      c('edit.copy', 'Copy'),
      c('edit.copyAs', 'Copy As'),
      c('edit.paste', 'Paste'),
      divider,
      c('edit.find', 'Find'),
      c('edit.replace', 'Replace'),
      divider,
      c('edit.find-in-files', 'Find in Files'),
      c('edit.replace-in-files', 'Replace in Files'),
      divider,
      c('edit.toggleLineComment', 'Toggle Line Comment'),
      c('edit.toggleBlockComment', 'Toggle Block Comment'),
    ],
  },
  {
    key: 'view',
    label: 'View',
    items: [
      { kind: 'group', label: 'Screens' },
      c('nav.properties', 'Property Table'),
      c('nav.waveform', 'Waveform'),
      c('nav.tcl', 'TCL Generator'),
      divider,
      { kind: 'group', label: 'Applications' },
      c('nav.fcv', 'Formal Connectivity Verification'),
      divider,
      { kind: 'group', label: 'Panels' },
      { kind: 'toggle', actionId: 'rail', label: 'Show Nav Rail' },
      { kind: 'toggle', actionId: 'status-bar', label: 'Show Status Bar' },
      { kind: 'toggle', actionId: 'app-tabs', label: 'Show App Tabs' },
      { kind: 'toggle', actionId: 'run-log', label: 'Open Console' },
    ],
  },
  {
    key: 'run',
    label: 'Run',
    items: [
      c('run.prove-all', 'Full Proof — All'),
      c('run.prove-selected', 'Full Proof — Selected'),
      c('run.stop', 'Stop Proof'),
    ],
  },
  {
    key: 'application',
    label: 'Application',
    items: [
      c('app.FPV', 'FPV — Property Verification'),
      c('app.FCV', 'FCV — Formal Connectivity Verification'),
    ],
  },
  {
    key: 'tools',
    label: 'Tools',
    items: [
      c('tools.palette', 'Command Palette…'),
      c('nav.editor', 'Find in Editor…'),
      c('nav.settings', 'Settings…'),
      divider,
      c('tools.clear-selection', 'Clear Property Selection'),
      c('tools.diagnostics', 'Generate Diagnostics…'),
      c('file.export-vcd', 'Export VCD Trace'),
    ],
  },
  {
    key: 'help',
    label: 'Help',
    items: [
      c('help.docs', 'Documentation'),
      c('help.shortcuts', 'Keyboard Shortcuts'),
      divider,
      c('help.about', 'About edvFormal'),
    ],
  },
];
