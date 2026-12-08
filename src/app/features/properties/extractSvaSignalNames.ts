/** SVA/Verilog keywords and common system-function names that would
 * otherwise be mistaken for signal references when scanning a property's
 * definition — mirrors the backend's own list
 * (`edvformal_server/app/services/netlist.py`'s `_SVA_KEYWORDS`), since both
 * exist to solve the same problem: a best-effort scan, not a real parser. */
const SVA_KEYWORDS: ReadonlySet<string> = new Set([
  'assert',
  'assume',
  'cover',
  'property',
  'sequence',
  'endproperty',
  'endsequence',
  'disable',
  'iff',
  'posedge',
  'negedge',
  'edge',
  'and',
  'or',
  'not',
  'throughout',
  'within',
  'intersect',
  'always',
  'eventually',
  'nexttime',
  'until',
  'before',
  'matched',
  'first_match',
  's_always',
  's_eventually',
  's_nexttime',
  's_until',
  'if',
  'else',
  'case',
  'default',
  'past',
  'rose',
  'fell',
  'stable',
  'onehot',
  'onehot0',
  'isunknown',
  'countones',
  'bits',
]);

const IDENTIFIER_RE = /\b[A-Za-z_][A-Za-z0-9_]*\b/g;

/**
 * Identifiers referenced by a property's SVA text, in first-seen order —
 * the frontend counterpart to `_extract_signal_names` in
 * `edvformal_server/app/services/netlist.py`, used there to seed a
 * cone-of-influence selection for the (older) per-property Schematic View.
 * Here it seeds which nets to highlight when opening the RTL Logic View
 * from a property's detail panel — a hierarchical reference like
 * `chip_top.en` yields both `chip_top` and `en` as separate identifiers
 * (`.` isn't a word character), which is harmless: `chip_top` just won't
 * match any net in the diagram, and `en` will.
 *
 * Deliberately doesn't try to strip a leading `label:` first (as the
 * backend counterpart does, splitting on the first `:`) — `definition` here
 * can be a whole `property <name>; ... endproperty` block plus the
 * statement that checks it (see `_read_property_definition` on the
 * backend), so the *only* `:` in the text is often the checked
 * statement's own label, buried after everything else; splitting on it
 * would discard the entire property body — the very expression this needs
 * to read signal names out of. A label or property name occasionally
 * leaking through as an extra "signal" is harmless: it simply won't match
 * any real net in the diagram, so it highlights nothing extra.
 *
 * Best-effort, not a real SVA parser: good enough for the common case
 * (comparisons, `|->` implications, simple boolean logic), not a guarantee
 * against ever including a stray keyword or missing a signal buried in an
 * unusual construct.
 */
export function extractSvaSignalNames(definition: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const match of definition.matchAll(IDENTIFIER_RE)) {
    const name = match[0];
    if (SVA_KEYWORDS.has(name) || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}
