import { DestroyRef, inject, signal } from '@angular/core';
import { domainError, type DomainError, type Result } from '@core/result/Result';

/** Scoped async data with retry, destruction and out-of-order response protection. */
export function repositoryResource<T>(load: () => Promise<Result<T>>, initial: T) {
  const data = signal(initial);
  const loading = signal(false);
  const error = signal<DomainError | undefined>(undefined);
  let request = 0;
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    request++;
  });
  const reload = async () => {
    if (destroyed) return;
    const version = ++request;
    loading.set(true);
    error.set(undefined);
    try {
      const result = await load();
      if (destroyed || version !== request) return;
      if (result.ok) data.set(result.value);
      else error.set(result.error);
    } catch (cause) {
      if (!destroyed && version === request)
        error.set(domainError('UNKNOWN', cause instanceof Error ? cause.message : 'Could not load data.'));
    } finally {
      if (!destroyed && version === request) loading.set(false);
    }
  };
  void reload();
  return { data, loading, error, reload };
}
