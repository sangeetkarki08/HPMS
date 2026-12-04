"use client";
import { useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { registerByKey } from "@/lib/registers";
import { RegisterView } from "@/components/register-view";
import { discGroup, itemProgress, status } from "@/lib/progress";
import { fdate, fmt, pct, today } from "@/lib/util";
import { Empty } from "@/components/ui";

const ms = (d: string) => new Date(d + "T00:00:00Z").getTime();
const TONE: Record<string, string> = { green: "#2f9e6e", amber: "#d97706", red: "#c9483d" };

/** Gantt of every dated activity: planned bar, progress fill, today line, milestones as diamonds. */
function Gantt({ items, milestones }: { items: Row[]; milestones: Row[] }) {
  const [by, setBy] = useState<"family" | "site">("family");
  const [only, setOnly] = useState<"all" | "open" | "late">("open");
  const dated = items.filter((i) => i.planned_start && i.planned_finish);
  const t = today();
  const list = dated.filter((i) => only === "all" || (only === "open" ? i.actual < 100 : i.actual < 100 && status(i.slip, i.actual).tone !== "green"));
  const ms0 = milestones.map((m) => m.actual_date ?? m.forecast_date ?? m.baseline_date).filter(Boolean) as string[];
  const all = [...list.flatMap((i) => [i.planned_start, i.planned_finish]), ...ms0, t].sort();
  if (!dated.length) return <div className="card mb-5"><Empty>Give activities planned start and finish dates on the Progress page to see the schedule here.</Empty></div>;
  const lo = ms(all[0].slice(0, 8) + "01"), hi = ms(all[all.length - 1]) + 15 * 864e5, W = 900, L = 260;
  const x = (d: string) => L + ((ms(d) - lo) / (hi - lo)) * W;
  const groups = new Map<string, Row[]>();
  for (const i of [...list].sort((a, b) => (a.planned_start < b.planned_start ? -1 : 1))) {
    const k = by === "family" ? discGroup(i.discipline) : i.site || "Unassigned";
    if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(i);
  }
  const rows: ({ head: string } | { item: Row })[] = [];
  for (const [k, is] of groups) { rows.push({ head: k }); is.forEach((item) => rows.push({ item })); }
  const H = 34 + rows.length * 22 + 30;
  const months: string[] = [];
  for (let d = new Date(lo); d.getTime() <= hi; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 10));
  const step = Math.max(1, Math.ceil(months.length / 18));

  return (
    <div className="card mb-5 overflow-hidden">
      <div className="card-h flex-wrap gap-2">
        <span className="card-t">Construction schedule <span className="font-normal text-slate-500">· {list.length} activities</span></span>
        <span className="flex gap-2">
          <select className="input w-auto py-1 text-xs" value={only} onChange={(e) => setOnly(e.target.value as typeof only)} aria-label="Show">
            <option value="open">Not yet complete</option><option value="late">Behind plan only</option><option value="all">All activities</option>
          </select>
          <select className="input w-auto py-1 text-xs" value={by} onChange={(e) => setBy(e.target.value as typeof by)} aria-label="Group by">
            <option value="family">By discipline</option><option value="site">By site front</option>
          </select>
        </span>
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${L + W + 20} ${H}`} className="min-w-[900px]" role="img" aria-label="Gantt chart">
          {months.map((m, i) => i % step === 0 ? (
            <g key={m}><line x1={x(m)} x2={x(m)} y1={24} y2={H - 26} stroke="#eef2f6" />
              <text x={x(m) + 2} y={16} fontSize="10" fill="#64748b">{new Date(m + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })}</text></g>) : null)}
          {rows.map((r, ri) => {
            const y = 30 + ri * 22;
            if ("head" in r) return <text key={"h" + r.head} x={6} y={y + 14} fontSize="11.5" fontWeight="600" fill="#0f172a">{r.head}</text>;
            const i = r.item, st = status(i.slip, i.actual);
            const x1 = x(i.planned_start), x2 = Math.max(x1 + 2, x(i.planned_finish));
            return (
              <g key={i.id}>
                <text x={14} y={y + 14} fontSize="11" fill="#334155">{String(i.name).length > 40 ? String(i.name).slice(0, 39) + "…" : i.name}</text>
                <rect x={x1} y={y + 4} width={x2 - x1} height={13} rx={3} fill="#e2e8f0"><title>{`${i.name}\nPlanned ${fdate(i.planned_start)} → ${fdate(i.planned_finish)}\nActual ${pct(i.actual)} vs planned ${pct(i.planned)}`}</title></rect>
                <rect x={x1} y={y + 4} width={(x2 - x1) * Math.min(1, i.actual / 100)} height={13} rx={3} fill={i.actual >= 100 ? TONE.green : TONE[st.tone] ?? "#1d7fa8"} opacity={0.9} />
                <text x={x2 + 4} y={y + 14} fontSize="10" fill="#64748b">{fmt(i.actual)}%</text>
              </g>
            );
          })}
          {milestones.map((m) => {
            const d = m.actual_date ?? m.forecast_date ?? m.baseline_date;
            if (!d || ms(d) < lo || ms(d) > hi) return null;
            return <g key={m.id}><polygon points={`${x(d)},${H - 22} ${x(d) + 5},${H - 16} ${x(d)},${H - 10} ${x(d) - 5},${H - 16}`} fill={m.actual_date ? TONE.green : "#8e5cc7"}><title>{`${m.name}: ${fdate(d)}${m.actual_date ? " (achieved)" : ""}`}</title></polygon></g>;
          })}
          <line x1={x(t)} x2={x(t)} y1={22} y2={H - 8} stroke="#c9483d" strokeDasharray="4 3" />
          <text x={x(t) + 3} y={H - 2} fontSize="10" fill="#c9483d">Today</text>
        </svg>
      </div>
      <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Grey = planned duration; fill = actual progress (green on track or done, amber minor delay, red delayed). Diamonds along the bottom are milestones (green achieved). Edit dates and log progress on the Progress page.</div>
    </div>
  );
}

export default function SchedulePage() {
  const reg = registerByKey("milestones")!;
  const { project } = useProject();
  const items = useTable("wbs_items", project.id, { order: "planned_start", ascending: true });
  const entries = useTable("progress_entries", project.id, { order: "entry_date" });
  const mst = useTable("schedule_milestones", project.id, { order: "baseline_date", ascending: true });
  const ip = useMemo(() => itemProgress(items.rows.filter((i) => i.phase !== "pre_construction"), entries.rows), [items.rows, entries.rows]);
  return <RegisterView reg={reg} extra={<Gantt items={ip} milestones={mst.rows} />} />;
}
