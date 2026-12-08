import type { DomainError } from '@core/result/Result';

/**
 * Narrow an RTK Query `error` union down to a `DomainError`.
 *
 * `repositoryBaseQuery` always yields a `DomainError`, but RTK Query types the
 * field as `unknown` because a base query is free to return anything. This is
 * the single place that assertion is made.
 */
export const asDomainError = (error: unknown): DomainError | undefined => {
  if (error === undefined || error === null) return undefined;

  if (typeof error === 'object' && 'code' in error && 'message' in error) {
    return error as DomainError;
  }
  return { code: 'UNKNOWN', message: describeUnknown(error) };
};

/** `String(someObject)` yields '[object Object]', which tells the operator nothing. */
function describeUnknown(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;

  try {
    return JSON.stringify(error) ?? 'Unknown error';
  } catch {
    return 'Unknown error';
  }
}
