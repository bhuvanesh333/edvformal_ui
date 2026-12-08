/**
 * Minimal, dependency-free parser for the Markdown the agent emits: fenced code
 * blocks, inline code, bold/italic, links, headings, blockquotes, GFM tables and
 * nested lists. A small line-based parser (not CommonMark) so it stays cheap on
 * every streamed token and tolerant of a not-yet-closed ``` fence mid-stream.
 */

export type Inline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'strong' | 'em' | 'code'; readonly text: string }
  | { readonly kind: 'link'; readonly text: string; readonly href: string | null };

export interface ListNode {
  readonly ordered: boolean;
  readonly items: readonly { readonly inline: readonly Inline[]; readonly children: ListNode | null }[];
}

export type Block =
  | { readonly kind: 'code'; readonly content: string }
  | { readonly kind: 'gap' }
  | { readonly kind: 'heading'; readonly level: number; readonly inline: readonly Inline[] }
  | { readonly kind: 'line'; readonly inline: readonly Inline[] }
  | {
      readonly kind: 'table';
      readonly header: readonly (readonly Inline[])[];
      readonly rows: readonly (readonly (readonly Inline[])[])[];
    }
  | { readonly kind: 'quote'; readonly lines: readonly (readonly Inline[])[] }
  | { readonly kind: 'list'; readonly list: ListNode };

/** Strip leaked tool-call syntax some local models emit as literal text. */
export function stripToolSyntax(text: string): string {
  return text
    .replace(/<function\b[^>]*>[\s\S]*?<\/function>/gi, '')
    .replace(/<parameter\b[^>]*>[\s\S]*?<\/parameter>/gi, '')
    .replace(/<(?:function|parameter|tool_call)\b[\s\S]*$/i, '')
    .replace(/<\/?(?:tool_call|function|parameter)\b[^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n');
}

interface Segment {
  readonly type: 'code' | 'text';
  readonly content: string;
}

function splitFences(text: string): Segment[] {
  const segments: Segment[] = [];
  const fence = /```([\w-]*)\n?([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text))) {
    if (match.index > last) segments.push({ type: 'text', content: text.slice(last, match.index) });
    segments.push({ type: 'code', content: match[2] });
    last = fence.lastIndex;
  }
  const rest = text.slice(last);
  const openFence = rest.match(/```([\w-]*)\n?([\s\S]*)$/);
  if (openFence) {
    const before = rest.slice(0, openFence.index);
    if (before) segments.push({ type: 'text', content: before });
    segments.push({ type: 'code', content: openFence[2] });
  } else if (rest) {
    segments.push({ type: 'text', content: rest });
  }
  return segments;
}

/** Only allow safe link targets; anything else renders as plain text. */
export function safeHref(href: string): string | null {
  const trimmed = href.trim();
  if (/^(https?:\/\/|mailto:|\/|\.{0,2}\/)/i.test(trimmed)) return trimmed;
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export function parseInline(text: string): Inline[] {
  const nodes: Inline[] = [];
  const inline =
    /(\*\*([^*]+)\*\*|\*([^*\n]+)\*|_([^_\n]+)_|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,:;!?)]))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = inline.exec(text))) {
    if (match.index > last) nodes.push({ kind: 'text', text: text.slice(last, match.index) });
    if (match[2] !== undefined) nodes.push({ kind: 'strong', text: match[2] });
    else if (match[3] !== undefined || match[4] !== undefined)
      nodes.push({ kind: 'em', text: (match[3] ?? match[4])! });
    else if (match[5] !== undefined) nodes.push({ kind: 'code', text: match[5] });
    else if (match[6] !== undefined && match[7] !== undefined)
      nodes.push({ kind: 'link', text: match[6], href: safeHref(match[7]) });
    else if (match[8] !== undefined) nodes.push({ kind: 'link', text: match[8], href: safeHref(match[8]) });
    last = inline.lastIndex;
  }
  if (last < text.length) nodes.push({ kind: 'text', text: text.slice(last) });
  return nodes;
}

interface FlatItem {
  readonly indent: number;
  readonly ordered: boolean;
  readonly text: string;
}

const LIST_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;

const listItemOf = (line: string): FlatItem | null => {
  const m = line.match(LIST_RE);
  if (!m) return null;
  return { indent: m[1].replace(/\t/g, '  ').length, ordered: /\d+\./.test(m[2]), text: m[3] };
};

function buildList(items: readonly FlatItem[], start: number): [ListNode, number] {
  const level = items[start].indent;
  const ordered = items[start].ordered;
  const out: { inline: Inline[]; children: ListNode | null }[] = [];
  let i = start;
  while (i < items.length && items[i].indent >= level) {
    if (items[i].indent > level) break;
    const item = items[i];
    i += 1;
    let children: ListNode | null = null;
    if (i < items.length && items[i].indent > level) [children, i] = buildList(items, i);
    out.push({ inline: parseInline(item.text), children });
  }
  return [{ ordered, items: out }, i];
}

const splitRow = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

const isTableDelimiter = (line: string): boolean =>
  /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

function parseText(text: string): Block[] {
  const lines = text.split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      out.push({ kind: 'gap' });
      i += 1;
      continue;
    }
    const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (heading) {
      out.push({ kind: 'heading', level: heading[1].length, inline: parseInline(heading[2]) });
      i += 1;
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && isTableDelimiter(lines[i + 1])) {
      const header = splitRow(line).map(parseInline);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(splitRow(lines[i]).map(parseInline));
        i += 1;
      }
      out.push({ kind: 'table', header, rows });
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const quote: Inline[][] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(parseInline(lines[i].replace(/^\s*>\s?/, '')));
        i += 1;
      }
      out.push({ kind: 'quote', lines: quote });
      continue;
    }
    if (listItemOf(line)) {
      const items: FlatItem[] = [];
      while (i < lines.length) {
        const item = listItemOf(lines[i]);
        if (!item) break;
        items.push(item);
        i += 1;
      }
      out.push({ kind: 'list', list: buildList(items, 0)[0] });
      continue;
    }
    out.push({ kind: 'line', inline: parseInline(line) });
    i += 1;
  }
  return out;
}

export function parseMarkdown(text: string): Block[] {
  return splitFences(stripToolSyntax(text)).flatMap((segment): Block[] =>
    segment.type === 'code' ? [{ kind: 'code', content: segment.content }] : parseText(segment.content),
  );
}
