"use client";
import Link from "next/link";
import { useMemo } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useProject } from "@/components/project-context";
import { useTable } from "@/lib/hooks";
import { itemProgress, rollup, sCurve, faceState, status } from "@/lib/progress";
import { PHASES } from "@/lib/catalog";
import { addDays, daysBetween, fdate, fmt, ftime, groupBy, pct, sum, today } from "@/lib/util";
import { Badge, Bar, Empty, Kpi, PageHeader } from "@/components/ui";

const TABLE_LABEL: Record<string, string> = {
  wbs_items: "activity", progress_entries: "progress", lifecycle_steps: "lifecycle step", permits: "permit", land_parcels: "land parcel",
  tasks: "task", decisions: "decision", daily_reports: "daily report", ug_entries: "tunnel entry", ug_stoppages: "stoppage", documents: "document",
  commissioning_tests: "test", generation_readings: "generation", maintenance_orders: "work order", contracts: "contract", payment_certificates: "IPC",
  hse_incidents: "HSE incident", risks: "risk", ug_faces: "face", ug_structures: "structure", budget_lines: "budget line", funding_sources: "funding", projects: "project",
};

export default function Dashboard() {
  const { project, memberName, userId } = useProject();
  const pid = project.id;
  const items = useTable("wbs_items", pid, { order: "planned_start", ascending: true });
  const entries = useTable("progress_entries", pid, { order: "entry_date" });
  const tasks = useTable("tasks", pid);
  const decisions = useTable("decisions", pid);
  const permits = useTable("permits", pid);
  const stops = useTable("ug_stoppages", pid, { order: "stop_date" });
  const structs = useTable("ug_structures", pid, { ascending: true });
  const faces = useTable("ug_faces", pid, { ascending: true });
  const ug = useTable("ug_entries", pid, { order: "entry_date" });
  const reports = useTable("daily_reports", pid, { order: "report_date", limit: 200 });
  const tests = useTable("commissioning_tests", pid);
  const gen = useTable("generation_readings", pid, { order: "reading_date", limit: 400 });
  const audit = useTable("audit_log", pid, { order: "at", limit: 12 });

  const ip = useMemo(() => itemProgress(items.rows, entries.rows), [items.rows, entries.rows]);
  const overall = rollup(ip);
  const byPhase = PHASES.map((p) => ({ ...p, r: rollup(ip.filter((i) => i.phase === p.key)), n: ip.filter((i) => i.phase === p.key).length }));
  const curve = useMemo(() => sCurve(items.rows, entries.rows), [items.rows, entries.rows]);
  const con = ip.filter((i) => i.phase === "construction");
  const disciplines = [...groupBy(con, (i) => i.discipline)].map(([d, list]) => ({ d, ...rollup(list) }));

  // Forecast completion (earned-schedule-lite): planned duration / SPI.
  const finishes = items.rows.map((i) => i.planned_finish).filter(Boolean).sort();
  const starts = items.rows.map((i) => i.planned_start).filter(Boolean).sort();
  const plannedEnd = finishes[finishes.length - 1];
  const forecastEnd = starts[0] && plannedEnd && overall.spi > 0.05 && overall.actual < 100
    ? addDays(starts[0], Math.round(daysBetween(starts[0], plannedEnd) / Math.min(1.5, overall.spi))) : plannedEnd;
  const codSlip = project.rcod && forecastEnd ? daysBetween(project.rcod, forecastEnd) : null;

  const t = today();
  const attention = [
    ...tasks.rows.filter((x) => !["Closed"].includes(x.status) && x.due_date && x.due_date < t).map((x) => ({ tone: "red", text: `Overdue task: ${x.title}`, sub: `${memberName(x.assignee)} · due ${fdate(x.due_date)}`, href: "/tasks" })),
    ...tasks.rows.filter((x) => x.status === "Blocked").map((x) => ({ tone: "red", text: `Blocked: ${x.title}`, sub: memberName(x.assignee), href: "/tasks" })),
    ...tasks.rows.filter((x) => x.status === "Submitted" && x.created_by === userId).map((x) => ({ tone: "amber", text: `Submitted for your review: ${x.title}`, sub: memberName(x.assignee), href: "/tasks" })),
    ...decisions.rows.filter((x) => x.status === "Pending" || x.status === "More information needed").map((x) => ({ tone: x.needed_by && x.needed_by < t ? "red" : "amber", text: `Decision needed: ${x.title}`, sub: x.needed_by ? `needed by ${fdate(x.needed_by)}` : "", href: "/decisions" })),
    ...permits.rows.filter((x) => x.expires_on && daysBetween(t, x.expires_on) <= 60 && x.status !== "Expired").map((x) => ({ tone: daysBetween(t, x.expires_on) < 0 ? "red" : "amber", text: `Permit expiring: ${x.name}`, sub: `${fdate(x.expires_on)} · ${x.authority ?? ""}`, href: "/r/permits" })),
    ...stops.rows.filter((x) => x.is_open).map((x) => ({ tone: "red", text: `Open stoppage: ${x.cause ?? x.category}`, sub: `${fmt(x.hours)} h · since ${fdate(x.stop_date)}`, href: "/r/stoppages" })),
    ...reports.rows.filter((x) => x.help_needed && !x.owner_remarks).map((x) => ({ tone: "amber", text: `Help requested by ${x.team}`, sub: x.help_needed, href: "/r/reports" })),
    ...tests.rows.filter((x) => x.result === "Failed").map((x) => ({ tone: "red", text: `Failed test: ${x.system} — ${x.test_name}`, sub: "", href: "/r/commissioning" })),
  ];

  const g30 = gen.rows.filter((g) => g.reading_date > addDays(t, -30));
  const e30 = sum(g30, (g) => g.energy_mwh);
  const c30 = sum(g30, (g) => g.contract_energy_mwh);
  const stopCause = [...groupBy(stops.rows.filter((s) => s.stop_date > addDays(t, -30)), (s) => s.category)].map(([k, v]) => ({ k, h: sum(v, (s) => s.hours) })).sort((a, b) => b.h - a.h);
  const todays = reports.rows.filter((r) => r.report_date === t);

  return (
    <div>
      <PageHeader title="Project dashboard" sub={<>Live view of all phases. Updates appear instantly as the team records work. {project.rcod ? <>Required COD: <b>{fdate(project.rcod)}</b>.</> : null}</>} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Overall progress" value={pct(overall.actual)} sub={`Planned ${pct(overall.planned)}`} tone={overall.actual + 5 < overall.planned ? "amber" : "green"} />
        <Kpi label="Schedule performance (SPI)" value={overall.spi ? overall.spi.toFixed(2) : "–"} sub={overall.spi >= 0.95 ? "On schedule" : overall.spi ? "Behind schedule" : "No plan yet"} tone={overall.spi && overall.spi < 0.9 ? "red" : overall.spi < 0.97 ? "amber" : "green"} />
        <Kpi label="Forecast completion" value={forecastEnd ? fdate(forecastEnd) : "–"} sub={codSlip === null ? "Set RCOD in settings" : codSlip > 0 ? `${codSlip} days after RCOD` : `${-codSlip} days ahead of RCOD`} tone={codSlip !== null && codSlip > 0 ? "red" : "green"} />
        <Kpi label="Needs attention" value={attention.length} sub="Tasks, decisions, permits, stoppages" tone={attention.length ? "amber" : "green"} />
        <Kpi label="Generation, last 30 days" value={g30.length ? `${fmt(e30 / 1000, 2)} GWh` : "–"} sub={c30 ? `${pct((e30 / c30) * 100, 0)} of contract energy` : "Operation not started"} />
      </div>

      <div className="mb-5 grid gap-3 md:grid-cols-4">
        {byPhase.map((p) => (
          <div key={p.key} className={`card p-4 ${project.current_phase === p.key ? "ring-2 ring-brand-500" : ""}`}>
            <div className="flex items-center justify-between"><span className="text-sm font-semibold">{p.label}</span>{project.current_phase === p.key ? <Badge tone="blue">Current</Badge> : null}</div>
            {p.key === "operation" ? (
              <div className="mt-3 text-sm text-slate-600">{g30.length ? <>Availability {pct((sum(g30, (g) => g.running_hours ?? 24) / (g30.length * 24)) * 100)}<br />Peak {fmt(Math.max(...g30.map((g) => Number(g.peak_mw) || 0)), 1)} MW</> : "Starts after COD"}</div>
            ) : p.n ? (
              <>
                <div className="mt-2 text-2xl font-semibold tabular-nums">{pct(p.r.actual)}</div>
                <Bar value={p.r.actual} planned={p.r.planned} tone={p.r.actual + 10 < p.r.planned ? "red" : p.r.actual + 2 < p.r.planned ? "amber" : undefined} />
                <div className="mt-1 text-xs text-slate-500">Planned {pct(p.r.planned)} · {p.n} activities</div>
              </>
            ) : <div className="mt-3 text-sm text-slate-500"><Link className="text-brand-600 underline" href={`/p/${pid}/progress`}>Add activities</Link></div>}
          </div>
        ))}
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <div className="card xl:col-span-2">
          <div className="card-h"><span className="card-t">S-curve — cumulative weighted progress</span><span className="muted">planned vs actual</span></div>
          <div className="h-72 p-3">
            {curve.length ? (
              <ResponsiveContainer>
                <LineChart data={curve} margin={{ left: -10, right: 10, top: 5 }}>
                  <CartesianGrid stroke="#eef2f6" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="planned" name="Planned" stroke="#94a3b8" strokeDasharray="5 4" dot={false} strokeWidth={2} />
                  <Line type="monotone" dataKey="actual" name="Actual" stroke="#1d7fa8" dot={false} strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            ) : <Empty>Add activities with planned dates to see the S-curve.</Empty>}
          </div>
        </div>
        <div className="card">
          <div className="card-h"><span className="card-t">Needs attention</span><span className="muted">{attention.length}</span></div>
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
            {attention.length === 0 ? <Empty>Nothing waiting. 🎉</Empty> : attention.slice(0, 40).map((a, i) => (
              <li key={i}><Link href={`/p/${pid}${a.href}`} className="flex gap-2 px-4 py-2 hover:bg-slate-50">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.tone === "red" ? "bg-red-500" : "bg-amber-500"}`} />
                <span className="min-w-0"><span className="block truncate text-sm">{a.text}</span>{a.sub ? <span className="block truncate text-xs text-slate-500">{a.sub}</span> : null}</span>
              </Link></li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <div className="card">
          <div className="card-h"><span className="card-t">Construction by discipline</span><Link href={`/p/${pid}/progress`} className="text-xs text-brand-600">Details →</Link></div>
          {disciplines.length === 0 ? <Empty>No construction activities yet.</Empty> : (
            <table className="tbl"><thead><tr><th>Discipline</th><th className="w-1/2">Actual vs planned</th><th>Actual</th><th>Status</th></tr></thead><tbody>
              {disciplines.map((d) => { const s = status(d.actual - d.planned, d.actual); return (
                <tr key={d.d}><td>{d.d}</td><td><Bar value={d.actual} planned={d.planned} tone={s.tone === "green" ? undefined : s.tone} /></td><td className="tabular-nums">{pct(d.actual)}</td><td><Badge tone={s.tone}>{s.label}</Badge></td></tr>
              ); })}
            </tbody></table>
          )}
        </div>
        <div className="card">
          <div className="card-h"><span className="card-t">Tunnel, shafts & penstock</span><Link href={`/p/${pid}/underground`} className="text-xs text-brand-600">Chainage view →</Link></div>
          {structs.rows.length === 0 ? <Empty>No underground structures set up.</Empty> : (
            <div className="space-y-3 p-4">
              {structs.rows.map((s) => {
                const fs = faces.rows.filter((f) => f.structure_id === s.id).map((f) => faceState(f, ug.rows));
                const len = Math.abs(s.end_ch - s.start_ch) || 1;
                const exc = sum(fs, (f) => f.exc), lin = sum(fs, (f) => f.lin), r7 = sum(fs, (f) => f.r7);
                return (
                  <div key={s.id}>
                    <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{s.name}</span><span className="tabular-nums text-slate-500">{fmt(exc)} / {fmt(len)} m · {fmt(r7 * 7, 1)} m last 7 days</span></div>
                    <Bar value={(exc / len) * 100} />
                    <div className="mt-1 text-xs text-slate-500">Excavation {pct((exc / len) * 100)} · Lining {pct((lin / len) * 100)}</div>
                  </div>
                );
              })}
              {stopCause.length ? <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">Stoppage hours (30 days): {stopCause.map((c) => `${c.k} ${fmt(c.h)} h`).join(" · ")}</div> : null}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <div className="card">
          <div className="card-h"><span className="card-t">Today&apos;s site reports</span><Link href={`/p/${pid}/r/reports`} className="text-xs text-brand-600">All reports →</Link></div>
          {todays.length === 0 ? <Empty>No reports submitted today yet.</Empty> : (
            <ul className="divide-y divide-slate-100">{todays.map((r) => (
              <li key={r.id} className="px-4 py-2 text-sm"><b>{r.team}</b> <span className="text-slate-500">· {r.labour ?? 0} labour · {r.weather ?? ""}</span><div className="text-slate-600">{r.work_done}</div>
                {r.help_needed ? <div className="mt-1 text-amber-700">Help needed: {r.help_needed}</div> : null}</li>
            ))}</ul>
          )}
        </div>
        <div className="card">
          <div className="card-h"><span className="card-t">Latest changes</span><Link href={`/p/${pid}/activity`} className="text-xs text-brand-600">Activity log →</Link></div>
          {audit.rows.length === 0 ? <Empty>No changes yet.</Empty> : (
            <ul className="divide-y divide-slate-100">{audit.rows.map((a) => (
              <li key={a.id} className="flex justify-between gap-3 px-4 py-2 text-sm">
                <span className="min-w-0 truncate"><b>{memberName(a.actor)}</b> {a.action === "insert" ? "added" : a.action === "update" ? "updated" : "deleted"} {TABLE_LABEL[a.table_name] ?? a.table_name} <span className="text-slate-500">{a.summary}</span></span>
                <span className="shrink-0 text-xs text-slate-400">{ftime(a.at)}</span>
              </li>
            ))}</ul>
          )}
        </div>
      </div>
    </div>
  );
}
