/**
 * Explicit success/failure envelope used across ports and domain services.
 *
 * Domain code never throws for expected failures (invalid .sby, missing file,
 * validation error) — it returns a `Result`. Only genuinely exceptional
 * conditions (programmer error) throw.
 */
export type Result<T, E = DomainError> = Ok<T> | Err<E>;

export interface Ok<T> {
  readonly ok: true;
  readonly value: T;
}

export interface Err<E> {
  readonly ok: false;
  readonly error: E;
}

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

export const isOk = <T, E>(r: Result<T, E>): r is Ok<T> => r.ok;
export const isErr = <T, E>(r: Result<T, E>): r is Err<E> => !r.ok;

/** Unwrap or fall back. Never throws. */
export const unwrapOr = <T, E>(r: Result<T, E>, fallback: T): T => (r.ok ? r.value : fallback);

/** Unwrap or throw — only for call sites that treat failure as a bug. */
export function unwrap<T, E>(r: Result<T, E>): T {
  if (r.ok) return r.value;
  throw new Error(`Result.unwrap on Err: ${JSON.stringify(r.error)}`);
}

export const mapResult = <T, U, E>(r: Result<T, E>, fn: (value: T) => U): Result<U, E> =>
  r.ok ? ok(fn(r.value)) : r;

export type DomainErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'PARSE_FAILED'
  | 'CONFLICT'
  | 'TRANSPORT_FAILED'
  | 'UNSUPPORTED'
  | 'UNKNOWN';

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  /** Field-level detail for form/validation surfaces. */
  readonly details?: Readonly<Record<string, string[]>>;
  readonly cause?: unknown;
}

export const domainError = (
  code: DomainErrorCode,
  message: string,
  extra?: Omit<DomainError, 'code' | 'message'>,
): DomainError => ({ code, message, ...extra });

export const notFound = (what: string) => domainError('NOT_FOUND', `${what} not found`);
export const conflict = (message: string) => domainError('CONFLICT', message);
