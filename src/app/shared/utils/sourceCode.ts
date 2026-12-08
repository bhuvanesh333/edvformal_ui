/** `module foo` / `module foo #(...)` / `module foo (...)`  — not `endmodule`,
 * since `\b` doesn't match between two word characters ("nd" | "module"). */
const MODULE_DECLARATION = /\bmodule\s+([A-Za-z_$][\w$]*)/g;

/** Strips block/line comments and string literals before a `module` scan runs
 * — otherwise prose like "This module contains the following macros" in a
 * header comment, or the literal text of a quoted string, reads as a
 * declaration and its next word ("contains") gets picked up as a module
 * name. Single quotes are left alone: Verilog uses them for sized numeric
 * literals (`8'hFF`), not string delimiters, so treating them as a quote pair
 * would corrupt real code instead of prose. */
function stripCommentsAndStrings(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, '')
    .replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

/** Every module name actually declared in `text`, in first-seen order. */
export function extractModuleDeclarations(text: string): readonly string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const match of stripCommentsAndStrings(text).matchAll(MODULE_DECLARATION)) {
    if (!seen.has(match[1])) {
      seen.add(match[1]);
      names.push(match[1]);
    }
  }
  return names;
}
