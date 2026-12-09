import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { afterEach, expect, it, vi } from 'vitest';
import { ok, err, domainError, type Result } from '@core/result/Result';
import { repositoryResource } from './repositoryResource';
const injectors: EnvironmentInjector[] = [];
afterEach(() => injectors.splice(0).forEach((i) => i.destroyed || i.destroy()));
function setup(load: () => Promise<Result<string>>) {
  const injector = createEnvironmentInjector([], null as unknown as EnvironmentInjector);
  injectors.push(injector);
  return { injector, resource: runInInjectionContext(injector, () => repositoryResource(load, 'initial')) };
}
it('ignores older responses after retry', async () => {
  let finish!: (value: Result<string>) => void;
  const load = vi
    .fn()
    .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    .mockResolvedValueOnce(ok('new'));
  const { resource } = setup(load);
  await resource.reload();
  finish(ok('old'));
  await Promise.resolve();
  expect(resource.data()).toBe('new');
  expect(resource.loading()).toBe(false);
});
it('retains data on failure and clears the error on successful retry', async () => {
  const load = vi
    .fn()
    .mockResolvedValueOnce(err(domainError('UNKNOWN', 'offline')))
    .mockResolvedValueOnce(ok('ready'));
  const { resource } = setup(load);
  await Promise.resolve();
  expect(resource.error()?.message).toBe('offline');
  expect(resource.data()).toBe('initial');
  await resource.reload();
  expect(resource.data()).toBe('ready');
  expect(resource.error()).toBeUndefined();
});
it('ignores completion after destruction and converts rejected requests to errors', async () => {
  let finish!: (value: Result<string>) => void;
  const { injector, resource } = setup(() => new Promise((resolve) => (finish = resolve)));
  injector.destroy();
  finish(ok('late'));
  await Promise.resolve();
  expect(resource.data()).toBe('initial');
  const rejected = setup(async () => {
    throw new Error('failure');
  }).resource;
  await Promise.resolve();
  expect(rejected.error()?.message).toBe('failure');
});
