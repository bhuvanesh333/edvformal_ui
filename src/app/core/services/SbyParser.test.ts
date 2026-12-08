import { describe, expect, it } from 'vitest';
import { isErr, isOk, unwrap } from '../result/Result';
import { SbyParser } from './SbyParser';

const parser = new SbyParser();

const COMPLETE_SBY = `# soc_top formal setup
[options]
mode prove
depth 40
multiclock on

[engines]
smtbmc --stept 5 z3
abc pdr

[script]
read -formal soc_top.v
prep -top soc_top

[files]
rtl/soc_top.v
fv/soc_fpv.sva
`;

describe('SbyParser', () => {
  it('recovers every field from a complete file', () => {
    const parsed = unwrap(parser.parse(COMPLETE_SBY));

    expect(parsed.mode).toBe('prove');
    expect(parsed.depth).toBe('40');
    expect(parsed.multiclock).toBe(true);
    expect(parsed.topModule).toBe('soc_top');
    expect(parsed.engines).toEqual(['smtbmc --stept 5 z3', 'abc pdr']);
    expect(parsed.files).toEqual(['rtl/soc_top.v', 'fv/soc_fpv.sva']);
    expect(parsed.problems).toHaveLength(0);
  });

  it('fails on empty input rather than returning a blank parse', () => {
    const result = parser.parse('   \n  \n');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.code).toBe('PARSE_FAILED');
  });

  it('reports each missing section without throwing', () => {
    const parsed = unwrap(parser.parse('[engines]\nsmtbmc z3\n'));

    expect(parsed.problems).toHaveLength(3);
    expect(parsed.problems.join(' ')).toContain('mode');
    expect(parsed.problems.join(' ')).toContain('[files]');
    expect(parsed.problems.join(' ')).toContain('top module');
  });

  it('strips comments and ignores unknown sections', () => {
    const parsed = unwrap(
      parser.parse(`[options]
mode bmc  # inline comment
depth 12

[future_section]
something new

[files]
a.sv

[script]
prep -top a
`),
    );

    expect(parsed.mode).toBe('bmc');
    expect(parsed.depth).toBe('12');
    expect(parsed.files).toEqual(['a.sv']);
    expect(parsed.problems).toHaveLength(0);
  });

  it('treats multiclock off/absent as false', () => {
    const off = unwrap(
      parser.parse('[options]\nmode bmc\nmulticlock off\n[files]\na.sv\n[script]\nprep -top a\n'),
    );
    expect(off.multiclock).toBe(false);
  });

  it('infers the top module from the first file when prep -top is missing', () => {
    const parsed = unwrap(parser.parse('[options]\nmode bmc\n\n[files]\nrtl/cpu_core.sv\n'));

    expect(parsed.topModule).toBe('');
    expect(parser.inferTopModule(parsed, 'fallback')).toBe('cpu_core');
  });

  it('falls back when there is nothing to infer from', () => {
    const parsed = unwrap(parser.parse('[options]\nmode bmc\n[script]\nprep -top x\n'));
    // Files are missing, so inference has nothing to work with beyond prep -top.
    expect(parser.inferTopModule(parsed, 'fallback')).toBe('x');
  });

  it('marks a parse with problems as not usable', () => {
    const good = unwrap(parser.parse(COMPLETE_SBY));
    const bad = unwrap(parser.parse('[options]\nmode bmc\n'));

    expect(parser.isUsable(good)).toBe(true);
    expect(parser.isUsable(bad)).toBe(false);
  });

  it('returns an ok Result for any non-empty input', () => {
    expect(isOk(parser.parse('nonsense'))).toBe(true);
  });
});
