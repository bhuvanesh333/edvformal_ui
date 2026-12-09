import { describe, expect, it, vi } from 'vitest';
import { findCommand, type CommandContext } from './commands';

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  return {
    goToScreen: vi.fn(),
    openModal: vi.fn(),
    openPalette: vi.fn(),
    openLauncher: vi.fn(),
    newProject: vi.fn(),
    saveAll: vi.fn(),
    findInFiles: vi.fn(),
    clearSelection: vi.fn(),
    resetSbyConfig: vi.fn(),
    selectApp: vi.fn(),
    notify: { info: vi.fn(), success: vi.fn(), warning: vi.fn() },
    ...overrides,
  };
}

describe('tools.reset-sby command', () => {
  it('is titled like the React palette entry and resets the SBY config with a success notice', () => {
    const command = findCommand('tools.reset-sby');
    expect(command?.title).toBe('Tools: Reset SBY Config');
    const ctx = context();
    command?.execute(ctx);
    expect(ctx.resetSbyConfig).toHaveBeenCalledOnce();
    expect(ctx.notify.success).toHaveBeenCalledWith('SBY config reset to defaults');
  });
});
