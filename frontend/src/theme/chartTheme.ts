import { useMemo } from 'react';
import { useTheme } from './ThemeProvider';
import { chartPalette, cssVar } from './themes';

/**
 * ECharts base option derived from the live CSS variables. Merge it into chart
 * options; it recomputes whenever the theme/accent changes.
 */
export function useChartTheme() {
  const { version, mode } = useTheme();
  return useMemo(() => {
    const text = cssVar('text');
    const muted = cssVar('text-muted');
    const border = cssVar('border');
    const surface = cssVar('surface');
    return {
      mode,
      colors: chartPalette(),
      text,
      muted,
      border,
      surface,
      accent: cssVar('accent'),
      accent2: cssVar('accent-2'),
      success: cssVar('success'),
      warning: cssVar('warning'),
      danger: cssVar('danger'),
      base: {
        color: chartPalette(),
        backgroundColor: 'transparent',
        textStyle: { color: text, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' },
        grid: { left: 40, right: 16, top: 24, bottom: 32, containLabel: true },
        tooltip: {
          backgroundColor: surface,
          borderColor: border,
          textStyle: { color: text, fontSize: 12 },
          extraCssText: 'border-radius:10px;box-shadow:0 12px 32px -8px rgba(0,0,0,.35);',
        },
        legend: { textStyle: { color: muted }, icon: 'roundRect', itemWidth: 10, itemHeight: 10 },
        xAxis: { axisLine: { lineStyle: { color: border } }, axisLabel: { color: muted }, splitLine: { lineStyle: { color: border, opacity: 0.5 } } },
        yAxis: { axisLine: { lineStyle: { color: border } }, axisLabel: { color: muted }, splitLine: { lineStyle: { color: border, opacity: 0.5 } } },
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, mode]);
}
