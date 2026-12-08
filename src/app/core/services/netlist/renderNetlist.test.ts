import { describe, expect, it } from 'vitest';
import { scopeEmbeddedStyles } from './renderNetlist';

describe('scopeEmbeddedStyles', () => {
  it('prefixes every selector in the embedded <style> block', () => {
    const svg = `<svg><style>
svg {
  stroke:#000;
  fill:none;
}
.nodelabel {
  text-anchor: middle;
}
</style><path/></svg>`;

    const result = scopeEmbeddedStyles(svg, '.schematic-canvas');

    expect(result).toContain('.schematic-canvas svg {');
    expect(result).toContain('.schematic-canvas .nodelabel {');
    // netlistsvg's skin ships a bare `svg { fill: none }` rule that, left
    // unscoped, overrides every SVG icon elsewhere on the page (a <style>
    // tag applies document-wide regardless of DOM nesting) — this is the
    // exact bug scoping fixes, so assert the bare selector is gone.
    expect(result).not.toMatch(/(?<!\.schematic-canvas )\bsvg\s*\{/);
  });

  it('scopes a comma-separated selector list', () => {
    const svg = '<style>a, b { fill: none; }</style>';
    expect(scopeEmbeddedStyles(svg, '.scope')).toBe('<style>.scope a, .scope b { fill: none; }</style>');
  });

  it('leaves the SVG unchanged when there is no <style> block', () => {
    const svg = '<svg><path d="M0 0"/></svg>';
    expect(scopeEmbeddedStyles(svg, '.scope')).toBe(svg);
  });
});
