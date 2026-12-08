import { describe, expect, it } from 'vitest';
import { fromFileUri, toFileUri } from './projectUri';

const ROOT = '/home/u/workspaces/Open_titan_FCV';

describe('toFileUri', () => {
  it('joins a relative path onto the project root', () => {
    expect(toFileUri(ROOT, 'design/src/top.sv')).toBe(`file://${ROOT}/design/src/top.sv`);
  });

  it('tolerates a trailing slash on the root', () => {
    expect(toFileUri(`${ROOT}/`, 'design/top.sv')).toBe(`file://${ROOT}/design/top.sv`);
  });

  it('encodes characters that would otherwise truncate the URI', () => {
    // Legal in a POSIX filename, but `#` starts a fragment and would silently
    // cut the path short if left as-is.
    expect(toFileUri(ROOT, 'design/a#b.sv')).toBe(`file://${ROOT}/design/a%23b.sv`);
  });
});

describe('fromFileUri', () => {
  it('round-trips a path built by toFileUri', () => {
    const uri = toFileUri(ROOT, 'design/src/lc_ctrl.sv');
    expect(fromFileUri(ROOT, uri)).toBe('design/src/lc_ctrl.sv');
  });

  it('round-trips a path needing encoding', () => {
    expect(fromFileUri(ROOT, toFileUri(ROOT, 'design/a#b.sv'))).toBe('design/a#b.sv');
  });

  it('returns null for a file outside the project', () => {
    expect(fromFileUri(ROOT, 'file:///usr/share/verible/prim.sv')).toBeNull();
  });

  it('does not match a sibling project sharing a path prefix', () => {
    // `/…/Open_titan_FCV-old` starts with the root string but is a different
    // project; without the separator check this would resolve to a bogus
    // relative path inside the wrong tree.
    expect(fromFileUri(ROOT, `file://${ROOT}-old/design/top.sv`)).toBeNull();
  });

  it('ignores non-file schemes', () => {
    expect(fromFileUri(ROOT, 'inmemory://model/1')).toBeNull();
  });

  it('maps the root itself to the empty path', () => {
    expect(fromFileUri(ROOT, `file://${ROOT}`)).toBe('');
  });
});
