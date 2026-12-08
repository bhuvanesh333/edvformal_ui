import { describe, expect, it } from 'vitest';
import { classifyRunLogLine } from './logLevel';

describe('classifyRunLogLine', () => {
  it('flags an error line', () => {
    expect(classifyRunLogLine('error: referenced design file not found: ../design/scctest.v')).toBe('error');
  });

  it('flags a failure line', () => {
    expect(classifyRunLogLine('property no_overflow FAILED after 12 steps')).toBe('error');
  });

  it('flags a warning line', () => {
    expect(classifyRunLogLine('Warning: unused signal foo')).toBe('warn');
  });

  it('flags a success line', () => {
    expect(classifyRunLogLine('DONE (PASS)')).toBe('ok');
  });

  it('defaults plain output to info', () => {
    expect(classifyRunLogLine('SBY 15:32:10 [task] engine_0.smtbmc: starting process')).toBe('info');
  });
});
