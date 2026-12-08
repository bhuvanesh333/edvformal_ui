/**
 * Colour arithmetic for theme derivation and contrast checking.
 *
 * Kept to sRGB hex: a theme file has to be readable and hand-editable, and
 * every consumer (antd tokens, CSS variables, canvas painters) wants a plain
 * `#rrggbb` string.
 */

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const HEX_PATTERN = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `#abc`, `abc`, `#AABBCC` → `#aabbcc`; anything else → null. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!HEX_PATTERN.test(trimmed)) return null;
  const body = trimmed.replace('#', '').toLowerCase();
  const full =
    body.length === 3
      ? body
          .split('')
          .map((char) => char + char)
          .join('')
      : body;
  return `#${full}`;
}

export function parseHex(value: string): Rgb | null {
  const hex = normalizeHex(value);
  if (!hex) return null;
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

const clampChannel = (value: number): number => Math.max(0, Math.min(255, Math.round(value)));

export function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((channel) => clampChannel(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** Linear blend in sRGB space. `weight` 0 returns `from`, 1 returns `to`. */
export function mixHex(from: string, to: string, weight: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a || !b) return normalizeHex(from) ?? '#000000';
  const t = Math.max(0, Math.min(1, weight));
  return toHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

/** CSS `rgb(... / a)` for the few places that need translucency. */
export function withAlpha(color: string, alpha: number): string {
  const rgb = parseHex(color);
  const a = Math.max(0, Math.min(1, alpha));
  if (!rgb) return `rgb(0 0 0 / ${a})`;
  return `rgb(${rgb.r} ${rgb.g} ${rgb.b} / ${a})`;
}

/** WCAG 2.1 relative luminance. */
export function relativeLuminance(color: string): number {
  const rgb = parseHex(color);
  if (!rgb) return 0;
  const channel = (value: number) => {
    const scaled = value / 255;
    return scaled <= 0.04045 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** WCAG 2.1 contrast ratio, 1…21. Order of arguments does not matter. */
export function contrastRatio(left: string, right: string): number {
  const a = relativeLuminance(left);
  const b = relativeLuminance(right);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isDarkColor(color: string): boolean {
  return relativeLuminance(color) < 0.2;
}

/** Whichever of `light`/`dark` reads better on `background`. */
export function readableOn(background: string, light: string, dark: string): string {
  return contrastRatio(background, light) >= contrastRatio(background, dark) ? light : dark;
}
