import { describe, expect, it } from 'vitest';
import { extractSvaSignalNames } from './extractSvaSignalNames';

describe('extractSvaSignalNames', () => {
  it('pulls signal identifiers out of a property body, dropping SVA keywords', () => {
    const definition =
      'in2_out1_ed_3_eh_3_pd_2: assert property (\n' +
      '  disable iff (chip_top.rst)\n' +
      '  ##0\n' +
      '  ((chip_top.en && ~chip_top.en2))[*4] |- ##2 (chip_top.out1 == $past(chip_top.in2, 2))\n' +
      ');';

    const names = extractSvaSignalNames(definition);

    expect(names).not.toContain('disable');
    expect(names).not.toContain('iff');
    expect(names).not.toContain('past'); // $past's own name, not an argument
    expect(names).toEqual(expect.arrayContaining(['chip_top', 'rst', 'en', 'en2', 'out1', 'in2']));
  });

  it("reads signals out of a property's body even when the whole definition is widened to include it — not just the trailing labeled statement", () => {
    // `_read_property_definition` (backend) widens `.definition` to the full
    // `property <name>; ... endproperty` block plus the statement that
    // checks it, when that statement just names the property instead of
    // spelling out its expression inline. The label (and the resulting `:`)
    // then sits at the very *end* of the text, after the whole expression —
    // splitting on the first `:` (as this used to) would throw away the
    // entire property body, exactly the part with the real signal names.
    const definition =
      'property in2_out1_ed_3_eh_3_pd_2_p;\n' +
      '  @(posedge chip_top.clk)\n' +
      '  disable iff (chip_top.rst)\n' +
      '  ##0\n' +
      '  ((chip_top.en && ~chip_top.en2))[*4] |-> ##2 (chip_top.out1 == $past(chip_top.in2, 2));\n' +
      'endproperty\n' +
      'in2_out1_ed_3_eh_3_pd_2: assert property (in2_out1_ed_3_eh_3_pd_2_p);';

    const names = extractSvaSignalNames(definition);

    expect(names).toEqual(expect.arrayContaining(['chip_top', 'clk', 'rst', 'en', 'en2', 'out1', 'in2']));
  });

  it('keeps only the first occurrence of a repeated identifier', () => {
    const names = extractSvaSignalNames('p: assert property (a == a);');
    expect(names.filter((n) => n === 'a')).toHaveLength(1);
  });

  it('handles a definition with no label at all', () => {
    const names = extractSvaSignalNames('foo && bar');
    expect(names).toEqual(['foo', 'bar']);
  });
});
