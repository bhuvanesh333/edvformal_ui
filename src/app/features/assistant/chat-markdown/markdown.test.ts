import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';

describe('parseMarkdown', () => {
  it('splits fenced code, including an unclosed trailing fence', () => {
    const blocks = parseMarkdown('hi\n```sv\nassert x;\n```\nafter\n```\nopen');
    expect(blocks.filter((b) => b.kind === 'code').map((b) => (b.kind === 'code' ? b.content : ''))).toEqual([
      'assert x;\n',
      'open',
    ]);
  });
  it('parses headings, nested lists and tables', () => {
    const blocks = parseMarkdown('# T\n- a\n  - b\n\n| h |\n|---|\n| c |');
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    const list = blocks.find((b) => b.kind === 'list');
    expect(list && list.kind === 'list' && list.list.items[0].children?.items).toHaveLength(1);
    expect(blocks.some((b) => b.kind === 'table')).toBe(true);
  });
  it('drops unsafe links and leaked tool syntax', () => {
    const [block] = parseMarkdown('[x](javascript:alert) <function=a>q</function>done');
    expect(block).toMatchObject({ kind: 'line' });
    if (block.kind === 'line') expect(block.inline[0]).toMatchObject({ kind: 'link', href: null });
  });
});
