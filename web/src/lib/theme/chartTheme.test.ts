import { describe, expect, it } from 'vitest';
import { getChartTheme, getNarrowChartMedia } from './chartTheme';

describe('chartTheme.ts', () => {
  it('returns distinct light and dark chart palettes and responsive media breakpoints', () => {
    const light = getChartTheme(false);
    const dark = getChartTheme(true);
    expect(light.tooltipBg).not.toBe(dark.tooltipBg);
    expect(dark.corridorUncovered).not.toBe(light.corridorUncovered);

    const media = getNarrowChartMedia(10, 12);
    expect(media).toHaveLength(2);
    expect(media[0].query?.maxWidth).toBe(540);
  });
});
