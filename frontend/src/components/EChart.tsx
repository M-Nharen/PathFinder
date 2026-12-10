import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart, ScatterChart } from 'echarts/charts';
import {
  DatasetComponent, GridComponent, LegendComponent, MarkLineComponent, TitleComponent, TooltipComponent, VisualMapComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { useChartTheme } from '@/theme';

echarts.use([
  BarChart, LineChart, PieChart, HeatmapChart, ScatterChart,
  GridComponent, TooltipComponent, LegendComponent, DatasetComponent, MarkLineComponent, TitleComponent, VisualMapComponent,
  SVGRenderer,
]);

type Option = echarts.EChartsCoreOption;

function deepMerge(base: any, over: any): any {
  if (Array.isArray(over) || typeof over !== 'object' || over === null) return over;
  const out: any = { ...(base ?? {}) };
  for (const k of Object.keys(over)) out[k] = typeof over[k] === 'object' && !Array.isArray(over[k]) && over[k] !== null ? deepMerge(base?.[k], over[k]) : over[k];
  return out;
}

export interface EChartProps {
  /** ECharts option. Theme defaults (text, axis, tooltip, palette) are merged underneath. */
  option: Option | ((t: ReturnType<typeof useChartTheme>) => Option);
  height?: number | string;
  className?: string;
  ariaLabel?: string;
  onEvents?: Record<string, (params: any) => void>;
}

/**
 * Theme-aware ECharts wrapper (SVG renderer → crisp in print). Colors come from the
 * live CSS variables and update when the theme or accent changes.
 */
export function EChart({ option, height = 280, className, ariaLabel, onEvents }: EChartProps) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const theme = useChartTheme();

  useEffect(() => {
    if (!el.current) return;
    chart.current = echarts.init(el.current, undefined, { renderer: 'svg' });
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const opt = typeof option === 'function' ? option(theme) : option;
    const base = theme.base as Record<string, unknown>;
    const merged: any = deepMerge(base, opt);
    // apply axis defaults to each axis when arrays are used
    for (const ax of ['xAxis', 'yAxis'] as const) {
      const v = (opt as any)[ax];
      if (Array.isArray(v)) merged[ax] = v.map((a: any) => deepMerge(base[ax], a));
    }
    chart.current?.setOption(merged, true);
  }, [option, theme]);

  useEffect(() => {
    const c = chart.current;
    if (!c || !onEvents) return;
    for (const [k, fn] of Object.entries(onEvents)) c.on(k, fn);
    return () => { for (const k of Object.keys(onEvents)) c.off(k); };
  }, [onEvents]);

  return <div ref={el} role="img" aria-label={ariaLabel} className={cn('w-full', className)} style={{ height }} />;
}
