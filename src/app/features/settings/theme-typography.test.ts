import { describe, expect, it } from 'vitest';
import { BUILT_IN_THEMES } from '@config/themes';
import { themeTypographyVariables } from './theme-typography';

// Reference values from the React app's installed antd getDesignToken(),
// using its default and compact algorithms at supported base font sizes.
describe('React typography parity', () => {
  it.each([
    [10, 'comfortable', 10, 8, 12, 26, 12],
    [13, 'comfortable', 13, 10, 14, 34, 14],
    [17, 'comfortable', 17, 14, 20, 46, 20],
    [20, 'comfortable', 20, 16, 24, 54, 24],
    [10, 'compact', 8, 6, 8, 20, 8],
    [13, 'compact', 10, 8, 12, 26, 12],
    [17, 'compact', 14, 12, 16, 38, 16],
    [20, 'compact', 16, 14, 18, 42, 18],
  ] as const)('matches a %ipx %s theme', (fontSize, density, base, small, large, h1, h5) => {
    const theme = BUILT_IN_THEMES[0]!;
    expect(
      themeTypographyVariables({
        ...theme,
        density,
        typography: { ...theme.typography, fontSize },
      }),
    ).toMatchObject({
      'font-size': base + 'px',
      'font-size-sm': small + 'px',
      'font-size-lg': large + 'px',
      'font-heading-1': h1 + 'px',
      'font-heading-5': h5 + 'px',
      'font-line-height': String((base + 8) / base),
    });
  });
});
