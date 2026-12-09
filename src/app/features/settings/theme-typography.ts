import type { ThemeDefinition } from '@core/domain/models';

/** Match the font scale used by the React app's Ant Design theme algorithm. */
export function themeTypographyVariables(theme: ThemeDefinition): Record<string, string> {
  const scale = (base: number) =>
    Array.from({ length: 10 }, (_, index) => {
      if (index === 1) return base;
      const size = base * Math.exp((index - 1) / 5);
      return Math.floor((index > 1 ? Math.floor(size) : Math.ceil(size)) / 2) * 2;
    });
  const seed = theme.typography.fontSize;
  const sizes = scale(theme.density === 'compact' ? scale(seed)[0]! : seed);
  const base = sizes[1]!;
  return {
    'font-size': base + 'px',
    'font-size-sm': sizes[0] + 'px',
    'font-size-lg': sizes[2] + 'px',
    'font-line-height': String((base + 8) / base),
    ...Object.fromEntries(
      [1, 2, 3, 4, 5].flatMap((level) => {
        const size = sizes[7 - level]!;
        return [
          [`font-heading-${level}`, size + 'px'],
          [`font-heading-${level}-line-height`, String((size + 8) / size)],
        ];
      }),
    ),
  };
}
