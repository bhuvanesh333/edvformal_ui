import { describe, expect, it } from 'vitest';
import { toLocations } from './LspClient';

const RANGE = {
  start: { line: 7, character: 15 },
  end: { line: 7, character: 20 },
};

describe('toLocations', () => {
  it('returns [] for a null result', () => {
    // LSP's documented "nothing found" answer, distinct from an error.
    expect(toLocations(null)).toEqual([]);
  });

  it('wraps a single Location', () => {
    const one = { uri: 'file:///p/top_pkg.sv', range: RANGE };
    expect(toLocations(one)).toEqual([one]);
  });

  it('passes a Location[] through', () => {
    const many = [
      { uri: 'file:///p/a.sv', range: RANGE },
      { uri: 'file:///p/b.sv', range: RANGE },
    ];
    expect(toLocations(many)).toEqual(many);
  });

  it('normalises LocationLink[], preferring the selection range', () => {
    // Servers advertising linkSupport may answer with LocationLink instead;
    // the selection range is the symbol itself, the target range its whole body.
    const selection = {
      start: { line: 7, character: 15 },
      end: { line: 7, character: 20 },
    };
    const links = [
      {
        targetUri: 'file:///p/top_pkg.sv',
        targetRange: RANGE,
        targetSelectionRange: selection,
      },
    ];
    expect(toLocations(links)).toEqual([{ uri: 'file:///p/top_pkg.sv', range: selection }]);
  });

  it('falls back to targetRange when no selection range is given', () => {
    const links = [{ targetUri: 'file:///p/top_pkg.sv', targetRange: RANGE }];
    expect(toLocations(links)).toEqual([{ uri: 'file:///p/top_pkg.sv', range: RANGE }]);
  });

  it('drops malformed entries rather than surfacing them', () => {
    const mixed = [{ uri: 'file:///p/a.sv', range: RANGE }, { nonsense: true }, null];
    expect(toLocations(mixed)).toEqual([{ uri: 'file:///p/a.sv', range: RANGE }]);
  });
});
