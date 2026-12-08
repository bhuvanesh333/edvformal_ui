import type { Token } from './tokens';

type Factory<T> = (container: Container) => T;

interface Registration<T> {
  readonly factory: Factory<T>;
  readonly singleton: boolean;
  instance?: T;
}

/**
 * Minimal dependency-injection container.
 *
 * Deliberately tiny: it supports lazy singletons, transients and per-test
 * overrides, which is everything this application needs. Using a container
 * rather than module-level singletons is what lets a feature test swap a
 * repository without touching the component under test.
 */
export class Container {
  private readonly registry = new Map<symbol, Registration<unknown>>();

  /** Register a lazily-constructed singleton. */
  registerSingleton<T>(tokenRef: Token<T>, factory: Factory<T>): this {
    this.registry.set(tokenRef.key, { factory, singleton: true });
    return this;
  }

  /** Register a factory invoked on every resolve. */
  registerTransient<T>(tokenRef: Token<T>, factory: Factory<T>): this {
    this.registry.set(tokenRef.key, { factory, singleton: false });
    return this;
  }

  /** Register an already-built value. */
  registerValue<T>(tokenRef: Token<T>, value: T): this {
    this.registry.set(tokenRef.key, {
      factory: () => value,
      singleton: true,
      instance: value,
    });
    return this;
  }

  resolve<T>(tokenRef: Token<T>): T {
    const registration = this.registry.get(tokenRef.key) as Registration<T> | undefined;

    if (!registration) {
      throw new Error(
        `[Container] No registration for "${tokenRef.description}". ` +
          'Register it in src/infrastructure/container/registerServices.ts.',
      );
    }

    if (!registration.singleton) return registration.factory(this);

    registration.instance ??= registration.factory(this);
    return registration.instance;
  }

  peek<T>(tokenRef: Token<T>): T | undefined {
    return this.registry.get(tokenRef.key)?.instance as T | undefined;
  }

  has<T>(tokenRef: Token<T>): boolean {
    return this.registry.has(tokenRef.key);
  }

  /** Child scope inheriting this container's registrations; used by tests. */
  createScope(): Container {
    const scope = new Container();
    for (const [key, registration] of this.registry) {
      scope.registry.set(key, { ...registration });
    }
    return scope;
  }

  reset(): void {
    this.registry.clear();
  }
}
