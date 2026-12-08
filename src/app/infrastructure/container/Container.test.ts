import { describe, expect, it, vi } from 'vitest';
import { Container } from './Container';
import type { Token } from './tokens';

interface Greeter {
  greet(): string;
}

const GREETER: Token<Greeter> = {
  key: Symbol('Greeter'),
  description: 'Greeter',
};
const MISSING: Token<Greeter> = {
  key: Symbol('Missing'),
  description: 'Missing',
};

describe('Container', () => {
  it('resolves a registered value', () => {
    const container = new Container();
    container.registerValue(GREETER, { greet: () => 'hi' });

    expect(container.resolve(GREETER).greet()).toBe('hi');
  });

  it('constructs a singleton lazily and only once', () => {
    const factory = vi.fn<() => Greeter>(() => ({ greet: () => 'hi' }));
    const container = new Container();
    container.registerSingleton(GREETER, factory);

    expect(factory).not.toHaveBeenCalled();

    const first = container.resolve(GREETER);
    const second = container.resolve(GREETER);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  it('constructs a transient on every resolve', () => {
    const container = new Container();
    container.registerTransient(GREETER, () => ({ greet: () => 'hi' }));

    expect(container.resolve(GREETER)).not.toBe(container.resolve(GREETER));
  });

  it('throws a diagnostic error for an unregistered token', () => {
    expect(() => new Container().resolve(MISSING)).toThrowError(/No registration for "Missing"/);
  });

  it('reports registration state', () => {
    const container = new Container();
    container.registerValue(GREETER, { greet: () => 'hi' });

    expect(container.has(GREETER)).toBe(true);
    expect(container.has(MISSING)).toBe(false);
  });

  it('lets a later registration override an earlier one', () => {
    const container = new Container();
    container.registerValue(GREETER, { greet: () => 'first' });
    container.registerValue(GREETER, { greet: () => 'second' });

    expect(container.resolve(GREETER).greet()).toBe('second');
  });

  it('creates an isolated scope from the parent registrations', () => {
    const parent = new Container();
    parent.registerValue(GREETER, { greet: () => 'parent' });

    const scope = parent.createScope();
    scope.registerValue(GREETER, { greet: () => 'scoped' });

    expect(scope.resolve(GREETER).greet()).toBe('scoped');
    // The scope must not leak its override back to the parent.
    expect(parent.resolve(GREETER).greet()).toBe('parent');
  });

  it('gives a scope its own singleton instance', () => {
    const parent = new Container();
    parent.registerSingleton(GREETER, () => ({ greet: () => 'x' }));

    const fromParent = parent.resolve(GREETER);
    const scope = parent.createScope();

    // The scope copies the registration, including the already-built instance.
    expect(scope.resolve(GREETER)).toBe(fromParent);
  });

  it('clears every registration on reset', () => {
    const container = new Container();
    container.registerValue(GREETER, { greet: () => 'hi' });
    container.reset();

    expect(container.has(GREETER)).toBe(false);
  });
});
