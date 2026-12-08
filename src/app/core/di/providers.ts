import { DestroyRef, InjectionToken, inject, makeEnvironmentProviders } from '@angular/core';
import { Container } from '@infra/container/Container';
import { registerServices } from '@infra/container/registerServices';
import { TOKENS, type Token } from '@infra/container/tokens';

/** Keep the existing adapter contracts while moving consumers to Angular DI. */
export const SERVICE_CONTAINER = new InjectionToken<Container>('edvFormal service container');

export function injectService<T>(token: Token<T>): T {
  return inject(SERVICE_CONTAINER).resolve(token);
}

export function provideDomainServices() {
  return makeEnvironmentProviders([
    {
      provide: SERVICE_CONTAINER,
      useFactory: () => {
        const container = registerServices();
        inject(DestroyRef).onDestroy(() => {
          (container.peek(TOKENS.VcdEngine) as { dispose?: () => void } | undefined)?.dispose?.();
          container.peek(TOKENS.TelemetryPort)?.disconnect();
          container.reset();
        });
        return container;
      },
    },
  ]);
}

export { TOKENS };
