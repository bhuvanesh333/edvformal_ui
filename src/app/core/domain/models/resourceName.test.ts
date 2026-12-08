import { describe, expect, it } from 'vitest';
import { validateResourceName } from './resourceName';

describe('validateResourceName', () => {
  it('accepts plain letters, digits, dots, hyphens and underscores', () => {
    for (const name of ['workspaceA', 'fifo_proof', 'v2.proof', 'my-design', 'a1']) {
      const result = validateResourceName(name);
      expect(result).toEqual({ valid: true, directoryName: name });
    }
  });

  it('converts spaces to underscores rather than rejecting them', () => {
    expect(validateResourceName('My Block')).toEqual({
      valid: true,
      directoryName: 'My_Block',
    });
  });

  it('trims surrounding whitespace before validating', () => {
    expect(validateResourceName('  workspaceA  ')).toEqual({
      valid: true,
      directoryName: 'workspaceA',
    });
  });

  it('rejects an empty or whitespace-only name', () => {
    for (const name of ['', '   ']) {
      const result = validateResourceName(name);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('A name is required.');
    }
  });

  it('rejects unwanted special characters', () => {
    for (const name of [
      'workspace!',
      'proof@2',
      'a b/c',
      'name$',
      'name%',
      'a&b',
      'quote"name',
      "quote'name",
      'name*',
      'name?',
      'name<x>',
      'name|pipe',
      'name:colon',
    ]) {
      const result = validateResourceName(name);
      expect(result.valid).toBe(false);
    }
  });

  it('rejects path separators explicitly, even though the regex would already catch them', () => {
    for (const name of ['a/b', 'a\\b', '..']) {
      const result = validateResourceName(name);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Name cannot contain path separators.');
    }
  });

  it('rejects a name starting with a dot, hyphen, or underscore', () => {
    for (const name of ['.hidden', '-flag', '_private']) {
      const result = validateResourceName(name);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('starting with a letter or digit');
    }
  });

  it('rejects names over 100 characters', () => {
    const result = validateResourceName('a'.repeat(101));
    expect(result.valid).toBe(false);
    expect(result.error).toBe('Name must be at most 100 characters.');
  });

  it('accepts exactly 100 characters', () => {
    const name = 'a'.repeat(100);
    expect(validateResourceName(name)).toEqual({
      valid: true,
      directoryName: name,
    });
  });

  it('rejects a reserved directory name that would otherwise pass the character rules', () => {
    // Most reserved names (`.git`, `__pycache__`, …) start with `.` or `_` and
    // are already rejected by the "must start with a letter or digit" rule
    // first; `node_modules` is the one reserved name that reaches this check.
    const result = validateResourceName('node_modules');
    expect(result.valid).toBe(false);
    expect(result.error).toBe('That name is reserved.');
  });

  it('still reports the would-be directory name when invalid, for a live preview', () => {
    const result = validateResourceName('My Design!');
    expect(result.valid).toBe(false);
    expect(result.directoryName).toBe('My_Design!');
  });

  it('allows a hyphen by default, same as any other resource name', () => {
    expect(validateResourceName('my-design')).toEqual({
      valid: true,
      directoryName: 'my-design',
    });
  });

  describe('with requireIdentifier (project names)', () => {
    it('rejects a hyphen — edvformal requires set_project to be a plain identifier', () => {
      const result = validateResourceName('my-design', {
        requireIdentifier: true,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Hyphens are not allowed in a project name — use an underscore instead.');
    });

    it('still accepts a hyphen-free name', () => {
      expect(validateResourceName('my_design', { requireIdentifier: true })).toEqual({
        valid: true,
        directoryName: 'my_design',
      });
    });

    it('still converts spaces to underscores rather than flagging them as a hyphen issue', () => {
      expect(validateResourceName('My Block', { requireIdentifier: true })).toEqual({
        valid: true,
        directoryName: 'My_Block',
      });
    });
  });
});
