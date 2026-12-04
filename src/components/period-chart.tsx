"use client";
import { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Row } from "@/lib/hooks";
import { fmt, today } from "@/lib/util";
import { Empty } from "./ui";

export type Gran = "day" | "week" | "month";
export const CHART_COLORS = ["#1d7fa8", "#e07b39", "#2f9e6e", "#8e5cc7", "#c9483d", "#b5912b", "#3d6fd1", "#0f766e", "#be185d", "#64748b"];

const utc = (s: string) => new Date(s.slice(0, 10) + "T00:00:00Z");
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Bucket key for a date: the day, the Monday of its week, or the first of its month. */
export function bucketOf(date: string, g: Gran) {
  const d = utc(date);
  if (g === "month") return date.slice(0, 7) + "-01";
  if (g === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return iso(d);
}
function nextBucket(b: string, g: Gran) {
  const d = utc(b);
  if (g === "month") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCDate(d.getUTCDate() + (g === "week" ? 7 : 1));
  return iso(d);
}
function label(b: string, g: Gran) {
  const d = utc(b);
  if (g === "month") return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
}

const RANGES: Record<Gran, [number, string][]> = {
  day: [[30, "Last 30 days"], [60, "Last 60 days"], [90, "Last 90 days"]],
  week: [[13, "Last 13 weeks"], [26, "Last 26 weeks"], [52, "Last 52 weeks"], [0, "All time"]],
  month: [[12, "Last 12 months"], [24, "Last 24 months"], [0, "All time"]],
};

export type Grouping = { key: string; label: string; fn: (r: Row) => string };

type Props = {
  title: string;
  rows: Row[];                       // every row, used for the cumulative line
  counts?: (r: Row) => boolean;      // rows that count towards a period's bars (default: all)
  date: (r: Row) => string;
  value: (r: Row) => number;
  unit: string;
  groupings: Grouping[];
  cumulative?: boolean;
  cumulativeLabel?: string;
  decimals?: number;
  note?: string;
  defaultGran?: Gran;
};

/** Stacked bars per day / week / month, split by a chosen grouping, with an optional cumulative line. */
export function PeriodChart({ title, rows, counts, date, value, unit, groupings, cumulative = true, cumulativeLabel = "Cumulative", decimals = 1, note, defaultGran = "week" }: Props) {
  const [gran, setGran] = useState<Gran>(defaultGran);
  const [range, setRange] = useState(defaultGran === "month" ? 0 : defaultGran === "day" ? 30 : 26);
  const [gk, setGk] = useState(groupings[0]?.key);
  const grouping = groupings.find((g) => g.key === gk) ?? groupings[0];

  const { data, groups, periodTotal } = useMemo(() => {
    const dated = rows.filter((r) => date(r));
    if (!dated.length) return { data: [], groups: [] as string[], periodTotal: 0 };
    const t = today();
    const first = dated.reduce((m, r) => (date(r) < m ? date(r) : m), t);
    let start = bucketOf(first, gran);
    if (range) {
      const d = utc(bucketOf(t, gran));
      if (gran === "month") d.setUTCMonth(d.getUTCMonth() - (range - 1));
      else d.setUTCDate(d.getUTCDate() - (range - 1) * (gran === "week" ? 7 : 1));
      if (iso(d) > start) start = iso(d);
    }
    const end = bucketOf(t, gran);
    const keys: string[] = [];
    for (let b = start; b <= end && keys.length < 400; b = nextBucket(b, gran)) keys.push(b);
    const idx = new Map(keys.map((k, i) => [k, i]));
    const out = keys.map((k) => ({ key: k, label: label(k, gran) } as Record<string, any>));
    const gset = new Map<string, number>();
    let base = 0, periodTotal = 0;
    const perBucketAll = new Array(keys.length).fill(0);
    for (const r of dated) {
      const v = Number(value(r)) || 0;
      const b = bucketOf(date(r), gran);
      if (b < start) { base += v; continue; }
      const i = idx.get(b);
      if (i === undefined) continue;
      perBucketAll[i] += v;
      if (counts && !counts(r)) continue;
      const g = grouping?.fn(r) || "Other";
      out[i][g] = (out[i][g] ?? 0) + v;
      gset.set(g, (gset.get(g) ?? 0) + v);
      periodTotal += v;
    }
    let cum = base;
    out.forEach((o, i) => { cum += perBucketAll[i]; o.__cum = +cum.toFixed(3); });
    const groups = [...gset.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
    return { data: out, groups, periodTotal };
  }, [rows, counts, date, value, gran, range, grouping]); // eslint-disable-line react-hooks/exhaustive-deps

  const setG = (g: Gran) => { setGran(g); setRange(RANGES[g][g === "day" ? 0 : 1]?.[0] ?? RANGES[g][0][0]); };

  return (
    <div className="card">
      <div className="card-h flex-wrap gap-2">
        <span className="card-t">{title} <span className="font-normal text-slate-500">· {fmt(periodTotal, decimals)} {unit} in range</span></span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {(["day", "week", "month"] as Gran[]).map((g) => (
              <button key={g} onClick={() => setG(g)} className={`rounded-md px-2.5 py-1 ${gran === g ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}</button>
            ))}
          </span>
          <select className="input w-auto py-1 text-xs" value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label="Time range">
            {RANGES[gran].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {groupings.length > 1 ? (
            <select className="input w-auto py-1 text-xs" value={grouping?.key} onChange={(e) => setGk(e.target.value)} aria-label="Group by">
              {groupings.map((g) => <option key={g.key} value={g.key}>By {g.label.toLowerCase()}</option>)}
            </select>
          ) : null}
        </span>
      </div>
      {data.length === 0 ? <Empty>No records yet.</Empty> : (
        <div className="h-72 px-2 pb-2 pt-3">
          <ResponsiveContainer>
            <ComposedChart data={data} margin={{ left: -6, right: cumulative ? 4 : 12, top: 5 }}>
              <CartesianGrid stroke="#eef2f6" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={14} />
              <YAxis yAxisId="l" tick={{ fontSize: 11 }} width={48} />
              {cumulative ? <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} width={52} /> : null}
              <Tooltip formatter={(v, n) => [`${fmt(v, decimals)} ${unit}`, n === "__cum" ? cumulativeLabel : n]} labelStyle={{ fontWeight: 600 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => (v === "__cum" ? cumulativeLabel : v)} />
              {groups.map((g, i) => <Bar key={g} yAxisId="l" dataKey={g} stackId="s" fill={CHART_COLORS[i % CHART_COLORS.length]} maxBarSize={36} />)}
              {cumulative ? <Line yAxisId="r" type="monotone" dataKey="__cum" stroke="#0f172a" strokeWidth={2} dot={false} /> : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {note ? <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{note}</div> : null}
    </div>
  );
}
