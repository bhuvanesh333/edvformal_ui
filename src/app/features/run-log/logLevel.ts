/** Log severity, inferred from raw `edv-parallel` output — the tool has no
 * structured levels of its own, just plain lines. */
export type RunLogLevel = 'error' | 'warn' | 'ok' | 'info';

const ERROR_PATTERN = /\b(error|fail(ed|ure)?)\b/i;
const WARN_PATTERN = /\bwarn(ing)?\b/i;
const OK_PATTERN = /\b(pass(ed)?|success(ful)?|done|ok)\b/i;

/** Maps onto the app's existing `.console-line--{level}` colour classes. */
export function classifyRunLogLine(line: string): RunLogLevel {
  if (ERROR_PATTERN.test(line)) return 'error';
  if (WARN_PATTERN.test(line)) return 'warn';
  if (OK_PATTERN.test(line)) return 'ok';
  return 'info';
}
