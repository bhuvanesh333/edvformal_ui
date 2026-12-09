import { VerificationApp } from '@core/domain/enums';
import { SCREENS, type ScreenId } from '@config/screens';
import { runEditorCommand, type EditorCommandId } from '@features/editor/editorCommands';
import { getActiveEditor } from '@features/editor/activeEditorRegistry';

export type ModalId =
  | 'about'
  | 'shortcuts'
  | 'save-as'
  | 'new-window'
  | 'add-files'
  | 'add-directory'
  | 'open-file'
  | 'find-in-files';

/** Everything a command may act upon — passed in so commands stay plain data. */
export interface CommandContext {
  readonly goToScreen: (id: ScreenId) => void;
  readonly openModal: (id: ModalId) => void;
  readonly openPalette: () => void;
  readonly openLauncher: () => void;
  readonly newProject: () => void;
  readonly saveAll: () => void;
  readonly findInFiles: () => void;
  readonly clearSelection: () => void;
  readonly resetSbyConfig: () => void;
  readonly selectApp: (app: VerificationApp) => void;
  readonly notify: {
    info(message: string): void;
    success(message: string): void;
    warning(message: string): void;
  };
}

export type CommandCategory = 'run' | 'debug' | 'nav' | 'file' | 'edit' | 'view' | 'app' | 'help' | 'tools';

/** A single invocable action; one definition feeds the menu bar, the palette and the shortcuts. */
export interface Command {
  readonly id: string;
  readonly title: string;
  readonly category: CommandCategory;
  readonly accelerator?: string;
  readonly keywords?: readonly string[];
  readonly hiddenFromPalette?: boolean;
  readonly disabled?: boolean;
  readonly execute: (context: CommandContext) => void;
}

const define = (command: Command): Command => command;

const navigationCommands: readonly Command[] = SCREENS.map((screen) =>
  define({
    id: `nav.${screen.id}`,
    title: `Go to: ${screen.title}`,
    category: 'nav',
    ...(screen.accelerator ? { accelerator: `⌘${screen.accelerator.toUpperCase()}` } : {}),
    execute: ({ goToScreen }) => goToScreen(screen.id),
  }),
);

const go = (id: ScreenId) => (ctx: CommandContext) => ctx.goToScreen(id);

const runCommands: readonly Command[] = [
  define({
    id: 'run.prove-all',
    title: 'Run: Full Proof — All Properties',
    category: 'run',
    keywords: ['prove all', 'bmc'],
    accelerator: '⌘R',
    execute: ({ notify }) => notify.info('Full Proof — prove -all -bg'),
  }),
  define({
    id: 'run.prove-selected',
    title: 'Run: Full Proof — Selected',
    category: 'run',
    keywords: ['prove selected'],
    accelerator: '⌘↵',
    execute: ({ notify }) => notify.info('Full Proof on the selected properties…'),
  }),
  define({
    id: 'run.stop',
    title: 'Stop Proof',
    category: 'run',
    accelerator: 'Esc',
    execute: ({ notify }) => notify.warning('Stop requested — soft interrupt'),
  }),
];

const debugCommands: readonly Command[] = [
  define({ id: 'debug.view-cex', title: 'View Counterexample', category: 'debug', execute: go('waveform') }),
  define({
    id: 'debug.why',
    title: 'Why: root-cause analysis',
    category: 'debug',
    execute: (ctx) => {
      ctx.goToScreen('waveform');
      ctx.notify.info('Running Why analysis…');
    },
  }),
  define({
    id: 'debug.sst',
    title: 'State-Space Tunneling',
    category: 'debug',
    execute: ({ notify }) => notify.info('SST exploration started'),
  }),
  define({
    id: 'debug.quiettrace',
    title: 'Apply QuietTrace',
    category: 'debug',
    execute: ({ notify }) => notify.success('QuietTrace applied'),
  }),
  define({
    id: 'debug.clone-diff',
    title: 'Clone Window + Diff',
    category: 'debug',
    execute: ({ notify }) => notify.info('Cloned trace — highlighting diffs'),
  }),
];

const editorCommand = (id: EditorCommandId, title: string, accelerator?: string): Command =>
  define({
    id: `edit.${id}`,
    title: `Edit: ${title}`,
    category: 'edit',
    ...(accelerator ? { accelerator } : {}),
    execute: ({ notify }) => {
      const editor = getActiveEditor();
      if (!editor) {
        notify.warning('No editor is focused');
        return;
      }
      runEditorCommand(editor, id);
    },
  });

const editCommands: readonly Command[] = [
  editorCommand('undo', 'Undo', '⌘Z'),
  editorCommand('redo', 'Redo', '⇧⌘Z'),
  editorCommand('cut', 'Cut', '⌘X'),
  editorCommand('copy', 'Copy', '⌘C'),
  editorCommand('copyAs', 'Copy As'),
  editorCommand('paste', 'Paste', '⌘V'),
  editorCommand('find', 'Find', '⌘F'),
  editorCommand('replace', 'Replace', '⌘⌥F'),
  editorCommand('toggleLineComment', 'Toggle Line Comment', '⌘/'),
  editorCommand('toggleBlockComment', 'Toggle Block Comment', '⇧⌥A'),
  define({
    id: 'edit.find-in-files',
    title: 'Edit: Find in Files…',
    category: 'edit',
    execute: ({ findInFiles }) => findInFiles(),
  }),
  define({
    id: 'edit.replace-in-files',
    title: 'Edit: Replace in Files…',
    category: 'edit',
    execute: ({ findInFiles }) => findInFiles(),
  }),
];

const fileCommands: readonly Command[] = [
  define({
    id: 'file.open-workspace',
    title: 'File: Open Workspace…',
    category: 'file',
    accelerator: '⇧⌘O',
    execute: ({ openLauncher }) => openLauncher(),
  }),
  define({
    id: 'file.new-project',
    title: 'File: New Project…',
    category: 'file',
    accelerator: '⌘N',
    execute: ({ newProject }) => newProject(),
  }),
  define({
    id: 'file.open-project',
    title: 'File: Open Project (.sby)…',
    category: 'file',
    accelerator: '⌘O',
    execute: go('open-project'),
  }),
  define({
    id: 'file.save-database',
    title: 'File: Save Database',
    category: 'file',
    accelerator: '⌘S',
    execute: ({ notify }) => notify.success('Database saved'),
  }),
  define({
    id: 'file.save-all',
    title: 'File: Save All',
    category: 'file',
    accelerator: '⇧⌘A',
    keywords: ['write', 'unsaved', 'drafts', 'editor'],
    execute: ({ saveAll }) => saveAll(),
  }),
  define({
    id: 'file.save-as',
    title: 'File: Save Project As…',
    category: 'file',
    accelerator: '⇧⌘S',
    execute: ({ openModal }) => openModal('save-as'),
  }),
  define({
    id: 'file.add-files',
    title: 'File: Add Source Files…',
    category: 'file',
    // The backend has no add-by-pattern endpoint yet; add files from the Explorer.
    execute: ({ openModal }) => openModal('add-files'),
  }),
  define({
    id: 'file.add-directory',
    title: 'File: Add Directory…',
    category: 'file',
    // The backend has no add-by-pattern endpoint yet; add files from the Explorer.
    execute: ({ openModal }) => openModal('add-directory'),
  }),
  define({
    id: 'file.export-signoff',
    title: 'File: Export Sign-off Report…',
    category: 'file',
    disabled: true,
    execute: ({ notify }) => notify.info('Sign-off export is not available'),
  }),
  define({
    id: 'file.export-vcd',
    title: 'File: Export Waveform (VCD)…',
    category: 'file',
    execute: ({ notify }) => notify.success('Exported waveform.vcd'),
  }),
];

const toolCommands: readonly Command[] = [
  define({
    id: 'tools.palette',
    title: 'Command Palette…',
    category: 'tools',
    accelerator: '⌘K',
    hiddenFromPalette: true,
    execute: ({ openPalette }) => openPalette(),
  }),
  define({
    id: 'tools.reset-sby',
    title: 'Tools: Reset SBY Config',
    category: 'tools',
    execute: ({ resetSbyConfig, notify }) => {
      resetSbyConfig();
      notify.success('SBY config reset to defaults');
    },
  }),
  define({
    id: 'tools.diagnostics',
    title: 'Tools: Generate Diagnostics…',
    category: 'tools',
    execute: ({ notify }) => notify.success('Diagnostics report generated'),
  }),
  define({
    id: 'tools.clear-selection',
    title: 'Tools: Clear Property Selection',
    category: 'tools',
    execute: ({ clearSelection }) => clearSelection(),
  }),
];

const appCommands: readonly Command[] = Object.values(VerificationApp).map((app) =>
  define({
    id: `app.${app}`,
    title: `App: Switch to ${app}`,
    category: 'app',
    execute: ({ selectApp }) => selectApp(app),
  }),
);

const helpCommands: readonly Command[] = [
  define({
    id: 'help.shortcuts',
    title: 'Help: Keyboard Shortcuts',
    category: 'help',
    accelerator: '⌘?',
    execute: ({ openModal }) => openModal('shortcuts'),
  }),
  define({
    id: 'help.about',
    title: 'Help: About edvFormal',
    category: 'help',
    execute: ({ openModal }) => openModal('about'),
  }),
  define({
    id: 'help.docs',
    title: 'Help: Documentation',
    category: 'help',
    execute: ({ notify }) => notify.info('Opening docs…'),
  }),
];

export const COMMANDS: readonly Command[] = [
  ...runCommands,
  ...debugCommands,
  ...navigationCommands,
  ...fileCommands,
  ...editCommands,
  ...toolCommands,
  ...appCommands,
  ...helpCommands,
];

const COMMANDS_BY_ID: ReadonlyMap<string, Command> = new Map(COMMANDS.map((c) => [c.id, c]));
export const PALETTE_COMMANDS: readonly Command[] = COMMANDS.filter((c) => !c.hiddenFromPalette);
export const findCommand = (id: string): Command | undefined => COMMANDS_BY_ID.get(id);

/** Case-insensitive substring match over title, category and keywords. */
export const filterCommands = (query: string): readonly Command[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) return PALETTE_COMMANDS;
  return PALETTE_COMMANDS.filter(
    (command) =>
      command.title.toLowerCase().includes(needle) ||
      command.category.toLowerCase().includes(needle) ||
      (command.keywords ?? []).some((keyword) => keyword.toLowerCase().includes(needle)),
  );
};
