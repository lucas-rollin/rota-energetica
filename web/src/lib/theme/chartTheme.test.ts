import { describe, expect, it } from 'vitest';
import {
  getBaseTooltipOptions,
  getChartTheme,
  getNarrowChartMedia,
  getTcoBreakdownColors,
} from './chartTheme';
import { FUEL_THEME, getFuelHex } from './fuels';

describe('chartTheme.ts', () => {
  it('returns distinct light and dark chart palettes and responsive media breakpoints', () => {
    const light = getChartTheme(false);
    const dark = getChartTheme(true);
    expect(light.tooltipBg).not.toBe(dark.tooltipBg);
    expect(dark.corridorUncovered).not.toBe(light.corridorUncovered);

    const lightTooltip = getBaseTooltipOptions(light);
    expect(lightTooltip.confine).toBe(true);
    expect(lightTooltip.backgroundColor).toBe(light.tooltipBg);
    expect(lightTooltip.extraCssText).toContain('max-width');
    expect(lightTooltip.extraCssText).toContain('white-space: normal');

    const lightBreakdown = getTcoBreakdownColors(false);
    const darkBreakdown = getTcoBreakdownColors(true);
    expect(darkBreakdown.netInvestment).not.toBe(lightBreakdown.netInvestment);

    for (const id of ['diesel', 'gnv', 'biometano', 'eletrico'] as const) {
      expect(getFuelHex(id, false)).toBe(FUEL_THEME[id].hex);
      expect(getFuelHex(id, true)).toBe(FUEL_THEME[id].hexDark);
      expect(getFuelHex(id, true)).not.toBe(getFuelHex(id, false));
    }

    const media = getNarrowChartMedia(10, 12);
    expect(media).toHaveLength(2);
    expect(media[0].query?.maxWidth).toBe(540);
  });
});
