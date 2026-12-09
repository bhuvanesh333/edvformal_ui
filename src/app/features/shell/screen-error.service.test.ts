import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { expect, it, vi } from 'vitest';
import { ScreenErrorHandler, ScreenErrorService } from './screen-error.service';
it('exposes wrapped async errors and resets after retry', () => {
  const injector = createEnvironmentInjector([ScreenErrorService], null as unknown as EnvironmentInjector);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const handler = runInInjectionContext(injector, () => new ScreenErrorHandler());
    const state = injector.get(ScreenErrorService);
    handler.handleError({ rejection: new Error('Screen failed') });
    expect(state.error()).toBe('Screen failed');
    state.reset();
    expect(state.error()).toBeNull();
  } finally {
    injector.destroy();
    log.mockRestore();
  }
});
