"use client";
import { Fragment, useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { registerByKey } from "@/lib/registers";
import { faceSite } from "@/lib/progress";
import { RegisterView } from "@/components/register-view";
import { PeriodChart } from "@/components/period-chart";
import { addDays, fdate, fmt, sum, today } from "@/lib/util";
import { Badge, Empty } from "@/components/ui";

type Key = "site" | "face" | "category" | "cause" | "responsibility" | "month";
const GROUP_LABEL: Record<Key, string> = { site: "Site / front", face: "Face", category: "Category", cause: "Cause", responsibility: "Responsibility", month: "Month" };
const PERIODS: [number, string][] = [[30, "Last 30 days"], [90, "Last 90 days"], [365, "Last 12 months"], [0, "All time"]];

export default function StoppagesPage() {
  const reg = registerByKey("stoppages")!;
  const { project } = useProject();
  const stops = useTable("ug_stoppages", project.id, { order: "stop_date" });
  const faces = useTable("ug_faces", project.id, { ascending: true });
  const structs = useTable("ug_structures", project.id, { ascending: true });
  const [by, setBy] = useState<Key>("site");
  const [then, setThen] = useState<Key>("cause");
  const [period, setPeriod] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  const faceById = useMemo(() => new Map(faces.rows.map((f) => [f.id, f])), [faces.rows]);
  const site = (r: Row) => (r.face_id ? faceSite(faceById.get(r.face_id), structs.rows) : r.site || "Unassigned");
  const keyOf = (k: Key, r: Row): string =>
    k === "site" ? site(r) : k === "face" ? faceById.get(r.face_id)?.name ?? (r.site || "No face") :
    k === "month" ? new Date(r.stop_date + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" }) :
    (r[k] as string) || "Not set";

  const from = period ? addDays(today(), -period) : "";
  const rows = stops.rows.filter((r) => !from || r.stop_date > from);
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) { const k = keyOf(by, r); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
    const list = [...m.entries()];
    return by === "month" ? list.sort((a, b) => (a[1][0].stop_date < b[1][0].stop_date ? 1 : -1)) : list.sort((a, b) => sum(b[1], (r) => r.hours) - sum(a[1], (r) => r.hours));
  }, [rows, by, faceById, structs.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalH = sum(rows, (r) => r.hours) || 1;
  const days = (h: number) => fmt(h / 24, 1);
  const resp = (rs: Row[], who: string[]) => sum(rs.filter((r) => who.includes(r.responsibility)), (r) => r.hours);

  const analysis = (
    <div className="mb-5 space-y-5">
      <div className="card overflow-hidden">
        <div className="card-h flex-wrap gap-2">
          <span className="card-t">Stoppages & delays grouped by {GROUP_LABEL[by].toLowerCase()}</span>
          <span className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1">Group by
              <select className="input w-auto py-1 text-xs" value={by} onChange={(e) => { setBy(e.target.value as Key); setOpen(null); }}>
                {(Object.keys(GROUP_LABEL) as Key[]).map((k) => <option key={k} value={k}>{GROUP_LABEL[k]}</option>)}
              </select></label>
            <label className="flex items-center gap-1">then by
              <select className="input w-auto py-1 text-xs" value={then} onChange={(e) => setThen(e.target.value as Key)}>
                {(Object.keys(GROUP_LABEL) as Key[]).filter((k) => k !== by).map((k) => <option key={k} value={k}>{GROUP_LABEL[k]}</option>)}
              </select></label>
            <select className="input w-auto py-1 text-xs" value={period} onChange={(e) => setPeriod(Number(e.target.value))} aria-label="Period">
              {PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </span>
        </div>
        {stops.loading ? <Empty>Loading…</Empty> : rows.length === 0 ? <Empty>No stoppages in this period.</Empty> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>{GROUP_LABEL[by]}</th><th>Events</th><th>Days lost</th><th className="w-40">Share</th><th>Employer / force majeure</th><th>Contractor</th><th>Open</th><th>Main cause</th><th>Latest</th></tr></thead>
              <tbody>
                {groups.map(([g, rs]) => {
                  const h = sum(rs, (r) => r.hours);
                  const causes = [...rs.reduce((m, r) => m.set(keyOf("cause", r), (m.get(keyOf("cause", r)) ?? 0) + Number(r.hours || 0)), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
                  const sub = [...rs.reduce((m, r) => { const k = keyOf(then, r); m.set(k, [...(m.get(k) ?? []), r]); return m; }, new Map<string, Row[]>())].sort((a, b) => sum(b[1], (r) => r.hours) - sum(a[1], (r) => r.hours));
                  const openN = rs.filter((r) => r.is_open).length;
                  return (
                    <Fragment key={g}>
                      <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(open === g ? null : g)}>
                        <td className="font-medium"><span className="mr-1 text-slate-400">{open === g ? "▾" : "▸"}</span>{g}</td>
                        <td className="tabular-nums">{rs.length}</td>
                        <td className="tabular-nums">{days(h)}</td>
                        <td><div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-amber-500" style={{ width: `${(h / totalH) * 100}%` }} /></div><div className="text-xs text-slate-500">{fmt((h / totalH) * 100, 1)}%</div></td>
                        <td className="tabular-nums">{days(resp(rs, ["Employer", "Force majeure"]))}</td>
                        <td className="tabular-nums">{days(resp(rs, ["Contractor"]))}</td>
                        <td>{openN ? <Badge tone="red">{openN}</Badge> : "–"}</td>
                        <td className="text-xs">{causes[0]?.[0]}{causes[0] ? ` (${days(causes[0][1])} d)` : ""}</td>
                        <td className="whitespace-nowrap text-xs">{fdate(rs.reduce((m, r) => (r.stop_date > m ? r.stop_date : m), ""))}</td>
                      </tr>
                      {open === g ? sub.map(([k, ss]) => (
                        <tr key={g + k} className="bg-slate-50/60 text-xs">
                          <td className="pl-8">{k}</td><td className="tabular-nums">{ss.length}</td><td className="tabular-nums">{days(sum(ss, (r) => r.hours))}</td><td />
                          <td className="tabular-nums">{days(resp(ss, ["Employer", "Force majeure"]))}</td><td className="tabular-nums">{days(resp(ss, ["Contractor"]))}</td>
                          <td>{ss.filter((r) => r.is_open).length || "–"}</td><td /><td className="whitespace-nowrap">{fdate(ss.reduce((m, r) => (r.stop_date > m ? r.stop_date : m), ""))}</td>
                        </tr>
                      )) : null}
                    </Fragment>
                  );
                })}
                <tr className="font-medium"><td>Total</td><td className="tabular-nums">{rows.length}</td><td className="tabular-nums">{days(sum(rows, (r) => r.hours))}</td><td />
                  <td className="tabular-nums">{days(resp(rows, ["Employer", "Force majeure"]))}</td><td className="tabular-nums">{days(resp(rows, ["Contractor"]))}</td>
                  <td>{rows.filter((r) => r.is_open).length || "–"}</td><td /><td /></tr>
              </tbody>
            </table>
            <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Days lost = hours lost ÷ 24. Click a row to break it down by {GROUP_LABEL[then].toLowerCase()}.</div>
          </div>
        )}
      </div>
      <PeriodChart title="Days lost over time" unit="days" rows={stops.rows} date={(r) => r.stop_date} value={(r) => Number(r.hours || 0) / 24} cumulative={false}
        groupings={[{ key: "site", label: "Site", fn: site }, { key: "category", label: "Category", fn: (r) => keyOf("category", r) },
          { key: "cause", label: "Cause", fn: (r) => keyOf("cause", r) }, { key: "resp", label: "Responsibility", fn: (r) => keyOf("responsibility", r) }]} />
    </div>
  );

  return <RegisterView reg={reg} extra={analysis} />;
}
