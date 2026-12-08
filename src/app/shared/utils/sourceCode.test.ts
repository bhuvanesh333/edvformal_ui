import { describe, expect, it } from 'vitest';
import { extractModuleDeclarations } from './sourceCode';

describe('extractModuleDeclarations', () => {
  it('finds a plain module declaration', () => {
    expect(extractModuleDeclarations('module prim_arbiter_ppc (input a);')).toEqual(['prim_arbiter_ppc']);
  });

  it('ignores the word "module" inside a line comment', () => {
    const text = [
      '// This module contains the following macros:',
      'module prim_leading_one_ppc (input b);',
    ].join('\n');
    expect(extractModuleDeclarations(text)).toEqual(['prim_leading_one_ppc']);
  });

  it('ignores the word "module" inside a block comment', () => {
    const text = ['/* This module contains helpers */', 'module prim_assert (input c);'].join('\n');
    expect(extractModuleDeclarations(text)).toEqual(['prim_assert']);
  });

  it('ignores the word "module" inside a string literal', () => {
    const text = '$display("this module contains a bug"); module real_top (input d);';
    expect(extractModuleDeclarations(text)).toEqual(['real_top']);
  });

  it('does not match endmodule', () => {
    expect(extractModuleDeclarations('module foo; endmodule')).toEqual(['foo']);
  });

  it('does not corrupt a sized numeric literal', () => {
    const text = "module foo (input [7:0] x); assign x = 8'hFF; endmodule";
    expect(extractModuleDeclarations(text)).toEqual(['foo']);
  });
});
