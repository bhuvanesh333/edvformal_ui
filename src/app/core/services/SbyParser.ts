import type { ParsedSby } from '../domain/models';
import { err, ok, type Result, domainError } from '../result/Result';

type SbySection = 'options' | 'engines' | 'script' | 'files' | 'overrides' | null;

/**
 * Line-based parser for SymbiYosys `.sby` files.
 *
 * Recovers the fields the UI needs to rebuild a project: mode, depth,
 * multiclock, the engine lines, the `prep -top` module and the `[files]` list.
 * Comments (`#`) are stripped; unknown sections are ignored rather than fatal,
 * because `.sby` grows new sections over time.
 */
export class SbyParser {
  parse(text: string): Result<ParsedSby> {
    if (!text || !text.trim()) {
      return err(domainError('PARSE_FAILED', 'Empty .sby content.'));
    }

    let mode = '';
    let depth = '';
    let multiclock = false;
    let topModule = '';
    const engines: string[] = [];
    const files: string[] = [];

    let section: SbySection = null;

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.replace(/#.*$/, '').trim();
      if (!line) continue;

      const sectionMatch = /^\[(\w+)\]$/.exec(line);
      if (sectionMatch) {
        section = sectionMatch[1].toLowerCase() as SbySection;
        continue;
      }

      switch (section) {
        case 'options': {
          const modeMatch = /^mode\s+(\w+)/.exec(line);
          if (modeMatch) mode = modeMatch[1];

          const depthMatch = /^depth\s+(\d+)/.exec(line);
          if (depthMatch) depth = depthMatch[1];

          if (/^multiclock\s+(on|true|1)\b/.test(line)) multiclock = true;
          break;
        }
        case 'engines':
          engines.push(line);
          break;
        case 'script': {
          const topMatch = /prep\s+.*-top\s+(\w+)/.exec(line);
          if (topMatch) topModule = topMatch[1];
          break;
        }
        case 'files':
          files.push(line);
          break;
        default:
          break;
      }
    }

    const problems: string[] = [];
    if (!mode) problems.push('No [options] mode found — sby defaults to a Bounded Proof (mode bmc).');
    if (files.length === 0) problems.push('No files listed in [files] section.');
    if (!topModule) problems.push('No top module (prep -top) found in [script].');

    return ok({ mode, depth, multiclock, engines, topModule, files, problems });
  }

  /** A parse is usable when nothing structural is missing. */
  isUsable(parsed: ParsedSby): boolean {
    return parsed.problems.length === 0;
  }

  /**
   * Best-effort top module: the explicit `prep -top`, otherwise the basename of
   * the first listed file.
   */
  inferTopModule(parsed: ParsedSby, fallback: string): string {
    if (parsed.topModule) return parsed.topModule;
    const first = parsed.files[0] ?? '';
    const basename = first.replace(/.*\//, '').replace(/\.\w+$/, '');
    return basename || fallback;
  }
}

export const sbyParser = new SbyParser();
