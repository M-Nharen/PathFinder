import { useCallback } from 'react';
import { EChart } from '@/components';
import { formatShort, todayISO, mondayOf } from '@/lib';
import type { useChartTheme } from '@/theme';
import type { PortfolioProject, RBurnup, RPerson, RPhase } from './data';

type T = ReturnType<typeof useChartTheme>;

/** `rgb(r g b)` → `rgb(r g b / a)` (theme tokens are rgb triplets). */
const alpha = (c: string, a: number) => {
  const m = c.match(/[\d.]+/g);
  return m && m.length >= 3 ? `rgba(${m[0]},${m[1]},${m[2]},${a})` : c;
};

const tipRow = (color: string, label: string, value: string, dashed = false) =>
  `<div style="display:flex;align-items:center;gap:8px;justify-content:space-between;min-width:160px">` +
  `<span style="display:inline-flex;align-items:center;gap:6px"><span style="display:inline-block;width:10px;height:${dashed ? 0 : 10}px;${
    dashed ? `border-top:2px dashed ${color}` : `background:${color};border-radius:3px`
  }"></span>${label}</span><b style="font-variant-numeric:tabular-nums">${value}</b></div>`;

/** Burn-up: cumulative actual % vs planned % per week (single 0–100 % axis). */
export function BurnupChart({ data, height = 280 }: { data: RBurnup[]; height?: number }) {
  const option = useCallback(
    (t: T) => {
      const weeks = data.map((d) => d.week);
      const thisWeek = mondayOf(todayISO());
      const showToday = weeks.length > 0 && thisWeek >= weeks[0] && thisWeek <= weeks[weeks.length - 1];
      return {
        grid: { left: 8, right: 56, top: 16, bottom: 8, containLabel: true },
        legend: { show: false },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: t.muted, width: 1 } },
          formatter: (ps: any[]) => {
            const wk = ps[0]?.axisValue as string;
            const a = data.find((d) => d.week === wk);
            if (!a) return '';
            const gap = a.actual == null ? null : a.actual - a.planned;
            return (
              `<div style="font-weight:600;margin-bottom:4px">Week of ${formatShort(wk)}</div>` +
              tipRow(t.accent, 'Actual', a.actual == null ? '—' : `${a.actual.toFixed(1)}%`) +
              tipRow(t.muted, 'Planned', `${a.planned.toFixed(1)}%`, true) +
              (gap == null ? '' : `<div style="margin-top:4px;color:${t.muted}">Variance ${gap > 0 ? '+' : ''}${gap.toFixed(1)} pts</div>`)
            );
          },
        },
        xAxis: {
          type: 'category',
          data: weeks,
          boundaryGap: false,
          axisTick: { show: false },
          axisLabel: { formatter: (v: string) => formatShort(v), hideOverlap: true },
          splitLine: { show: false },
        },
        yAxis: { type: 'value', min: 0, max: 100, interval: 25, axisLabel: { formatter: '{value}%' } },
        series: [
          {
            name: 'Planned',
            type: 'line',
            data: data.map((d) => d.planned),
            showSymbol: false,
            lineStyle: { width: 2, type: 'dashed', color: t.muted },
            itemStyle: { color: t.muted },
            endLabel: { show: true, formatter: 'Planned', color: t.muted, fontSize: 11 },
            z: 2,
          },
          {
            name: 'Actual',
            type: 'line',
            data: data.map((d) => d.actual),
            connectNulls: false,
            symbol: 'circle',
            symbolSize: 8,
            showSymbol: false,
            lineStyle: { width: 2, color: t.accent },
            itemStyle: { color: t.accent, borderColor: t.surface, borderWidth: 2 },
            areaStyle: {
              color: {
                type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [{ offset: 0, color: alpha(t.accent, 0.22) }, { offset: 1, color: alpha(t.accent, 0) }],
              },
            },
            endLabel: { show: true, formatter: 'Actual', color: t.text, fontSize: 11, fontWeight: 600 },
            markLine: showToday
              ? {
                  symbol: 'none',
                  silent: true,
                  lineStyle: { color: t.warning, type: 'solid', width: 1 },
                  label: { formatter: 'This week', color: t.muted, fontSize: 10, position: 'insideEndTop' },
                  data: [{ xAxis: thisWeek }],
                }
              : undefined,
            z: 3,
          },
        ],
      };
    },
    [data],
  );
  return <EChart option={option} height={height} ariaLabel="Burn-up chart: cumulative actual versus planned percent complete per week" />;
}

/** Horizontal bars per phase: actual % with a planned % marker. */
export function PhaseChart({ phases }: { phases: RPhase[] }) {
  const option = useCallback(
    (t: T) => {
      const rows = [...phases].reverse();
      return {
        grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow', shadowStyle: { color: t.border, opacity: 0.25 } },
          formatter: (ps: any[]) => {
            const ph = rows[ps[0]?.dataIndex];
            if (!ph) return '';
            const v = ph.percent - ph.planned_percent;
            return (
              `<div style="font-weight:600;margin-bottom:4px">${ph.name}</div>` +
              tipRow(t.accent, 'Actual', `${ph.percent.toFixed(1)}%`) +
              tipRow(t.muted, 'Planned', `${ph.planned_percent.toFixed(1)}%`, true) +
              `<div style="margin-top:4px;color:${t.muted}">Variance ${v > 0 ? '+' : ''}${v.toFixed(1)} pts</div>`
            );
          },
        },
        xAxis: { type: 'value', min: 0, max: 100, interval: 25, axisLabel: { formatter: '{value}%' } },
        yAxis: {
          type: 'category',
          data: rows.map((r) => r.name),
          axisTick: { show: false },
          axisLine: { show: false },
          axisLabel: { width: 130, overflow: 'truncate', color: t.text },
        },
        series: [
          {
            name: 'Actual',
            type: 'bar',
            data: rows.map((r) => r.percent),
            barWidth: 12,
            itemStyle: { color: t.accent, borderRadius: [0, 4, 4, 0] },
            showBackground: true,
            backgroundStyle: { color: t.border, opacity: 0.25, borderRadius: 4 },
            label: { show: true, position: 'right', color: t.text, fontSize: 11, formatter: (p: any) => `${Math.round(p.value)}%` },
          },
          {
            name: 'Planned',
            type: 'scatter',
            data: rows.map((r) => r.planned_percent),
            symbol: 'rect',
            symbolSize: [3, 20],
            itemStyle: { color: t.text, opacity: 0.7 },
            z: 5,
          },
        ],
      };
    },
    [phases],
  );
  return <EChart option={option} height={Math.max(140, phases.length * 40 + 30)} ariaLabel="Progress by phase: actual percent with planned marker" />;
}

/** Stacked horizontal bars: completed vs remaining effort days per person. */
export function PersonChart({ people }: { people: RPerson[] }) {
  const option = useCallback(
    (t: T) => {
      const rows = [...people].sort((a, b) => a.weight - b.weight);
      return {
        grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
        legend: { top: 0, right: 0, data: ['Completed', 'Remaining'] },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow', shadowStyle: { color: t.border, opacity: 0.25 } },
          formatter: (ps: any[]) => {
            const p = rows[ps[0]?.dataIndex];
            if (!p) return '';
            return (
              `<div style="font-weight:600;margin-bottom:4px">${p.name}</div>` +
              tipRow(t.accent, 'Completed', `${p.done_days.toFixed(1)}d`) +
              tipRow(t.border, 'Remaining', `${Math.max(0, p.weight - p.done_days).toFixed(1)}d`) +
              `<div style="margin-top:4px;color:${t.muted}">${p.task_count} task${p.task_count === 1 ? '' : 's'} · ${p.percent.toFixed(0)}% done</div>`
            );
          },
        },
        xAxis: { type: 'value', axisLabel: { formatter: '{value}d' } },
        yAxis: {
          type: 'category',
          data: rows.map((r) => r.name),
          axisTick: { show: false },
          axisLine: { show: false },
          axisLabel: { width: 120, overflow: 'truncate', color: t.text },
        },
        series: [
          {
            name: 'Completed',
            type: 'bar',
            stack: 'e',
            barWidth: 12,
            data: rows.map((r) => +r.done_days.toFixed(2)),
            itemStyle: { color: t.accent, borderColor: t.surface, borderWidth: 1 },
          },
          {
            name: 'Remaining',
            type: 'bar',
            stack: 'e',
            data: rows.map((r) => +Math.max(0, r.weight - r.done_days).toFixed(2)),
            itemStyle: { color: t.border, borderColor: t.surface, borderWidth: 1, borderRadius: [0, 4, 4, 0] },
          },
        ],
      };
    },
    [people],
  );
  return <EChart option={option} height={Math.max(160, people.length * 34 + 50)} ariaLabel="Effort per person: completed versus remaining days" />;
}

/** Portfolio: actual vs planned % per project (grouped bars). */
export function PortfolioChart({ projects }: { projects: PortfolioProject[] }) {
  const option = useCallback(
    (t: T) => ({
      grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
      legend: { top: 0, right: 0, data: ['Actual', 'Planned'] },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: t.border, opacity: 0.25 } }, valueFormatter: (v: number) => `${v.toFixed(1)}%` },
      xAxis: { type: 'category', data: projects.map((p) => p.code || p.name), axisTick: { show: false } },
      yAxis: { type: 'value', min: 0, max: 100, interval: 25, axisLabel: { formatter: '{value}%' } },
      series: [
        { name: 'Actual', type: 'bar', barWidth: 18, barGap: '15%', data: projects.map((p) => p.percent), itemStyle: { color: t.accent, borderRadius: [4, 4, 0, 0] } },
        { name: 'Planned', type: 'bar', barWidth: 18, data: projects.map((p) => p.planned_percent), itemStyle: { color: t.muted, opacity: 0.45, borderRadius: [4, 4, 0, 0] } },
      ],
    }),
    [projects],
  );
  return <EChart option={option} height={240} ariaLabel="Actual versus planned percent complete per project" />;
}
