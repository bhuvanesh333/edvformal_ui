import { describe, expect, it } from 'vitest';
import { parallelDisplayStatus, parallelStatusShowsDepth } from './parallelResults';

describe('parallelDisplayStatus', () => {
  it('maps a passing assert to proven', () => {
    expect(parallelDisplayStatus({ kind: 'assert', status: 'PASS' })).toBe('proven');
  });

  it('maps a failing assert to falsified', () => {
    expect(parallelDisplayStatus({ kind: 'assert', status: 'FAIL' })).toBe('falsified');
  });

  it('maps a passing cover to reachable', () => {
    expect(parallelDisplayStatus({ kind: 'cover', status: 'PASS' })).toBe('reachable');
  });

  it('maps a failing cover to unreachable', () => {
    expect(parallelDisplayStatus({ kind: 'cover', status: 'FAIL' })).toBe('unreachable');
  });

  it('maps a live RUNNING row to running, whichever kind it is', () => {
    expect(parallelDisplayStatus({ kind: 'assert', status: 'RUNNING' })).toBe('running');
    expect(parallelDisplayStatus({ kind: 'cover', status: 'RUNNING' })).toBe('running');
  });
});

describe('parallelStatusShowsDepth', () => {
  it('shows depth for falsified and reachable — the two "how deep" verdicts', () => {
    expect(parallelStatusShowsDepth('falsified')).toBe(true);
    expect(parallelStatusShowsDepth('reachable')).toBe(true);
  });

  it('hides depth for proven and unreachable — unconditional verdicts', () => {
    expect(parallelStatusShowsDepth('proven')).toBe(false);
    expect(parallelStatusShowsDepth('unreachable')).toBe(false);
  });

  it('shows depth for a running row — there it is progress towards maxDepth', () => {
    expect(parallelStatusShowsDepth('running')).toBe(true);
  });
});
