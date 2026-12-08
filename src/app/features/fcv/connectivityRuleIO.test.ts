import { describe, expect, it } from 'vitest';
import {
  connectivityRulesToFile,
  importConnectivityRules,
  parseConnectivityRulesCsv,
} from './connectivityRuleIO';
import { emptyConnectivityRuleRow } from '@core/domain/models';

describe('parseConnectivityRulesCsv', () => {
  it('keeps a curly-braced multi-signal dest as one field, not four', () => {
    const text = [
      'name,src,dest,enable,delay,enable_delay,enable_hold,offset_delay',
      'from_test,chip_top.test_in,{chip_top.ibe,chip_top.din,chip_top.obe,chip_top.dout},chip_top.test_ctl[5],0,0,0,0',
    ].join('\n');

    const [row] = parseConnectivityRulesCsv(text);

    expect(row.name).toBe('from_test');
    expect(row.src).toBe('chip_top.test_in');
    expect(row.dest).toBe('{chip_top.ibe,chip_top.din,chip_top.obe,chip_top.dout}');
    expect(row.enable).toBe('chip_top.test_ctl[5]');
    expect(row.delay).toBe('0');
  });

  it('still splits an ordinary single-value row on plain commas', () => {
    const text = [
      'name,src,dest,enable',
      'to_ds,chip_top.test_ctl[4],chip_top.ds,~chip_top.test_ctl[5]',
    ].join('\n');

    const [row] = parseConnectivityRulesCsv(text);

    expect(row.src).toBe('chip_top.test_ctl[4]');
    expect(row.dest).toBe('chip_top.ds');
    expect(row.enable).toBe('~chip_top.test_ctl[5]');
  });

  it('honors real RFC4180 double-quoting too, not just braces', () => {
    const text = ['name,src,dest', '"has, a comma",a,b'].join('\n');

    const [row] = parseConnectivityRulesCsv(text);

    expect(row.name).toBe('has, a comma');
  });
});

describe('connectivityRulesToFile / parseConnectivityRulesCsv round-trip', () => {
  it('writes a brace group bare (no quotes) and reads it back unchanged', async () => {
    const row = {
      ...emptyConnectivityRuleRow('r1'),
      name: 'from_test',
      src: 'chip_top.test_in',
      dest: '{chip_top.ibe,chip_top.din,chip_top.obe,chip_top.dout}',
    };

    const file = connectivityRulesToFile([row]);
    const text = await file.text();

    expect(text).toContain('{chip_top.ibe,chip_top.din,chip_top.obe,chip_top.dout}');
    expect(text).not.toContain('"{');

    const [parsed] = parseConnectivityRulesCsv(text);
    expect(parsed.dest).toBe('{chip_top.ibe,chip_top.din,chip_top.obe,chip_top.dout}');
    expect(parsed.name).toBe('from_test');
  });

  it('quotes a field that genuinely needs it (a literal comma, no braces)', async () => {
    const row = {
      ...emptyConnectivityRuleRow('r1'),
      name: 'has, a comma',
      src: 'a',
      dest: 'b',
    };

    const file = connectivityRulesToFile([row]);
    const text = await file.text();
    const [parsed] = parseConnectivityRulesCsv(text);

    expect(parsed.name).toBe('has, a comma');
  });
});

describe('importConnectivityRules (.csv path)', () => {
  it('routes a .csv File through the brace-aware parser, not SheetJS', async () => {
    const text = [
      'name,src,dest',
      'from_test,chip_top.test_in,{chip_top.ibe,chip_top.din,chip_top.obe}',
    ].join('\n');
    const file = new File([text], 'connectivity_rules.csv', {
      type: 'text/csv',
    });

    const [row] = await importConnectivityRules(file);

    expect(row.dest).toBe('{chip_top.ibe,chip_top.din,chip_top.obe}');
  });
});
