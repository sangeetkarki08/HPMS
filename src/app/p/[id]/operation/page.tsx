"use client";
import { useMemo, useState } from "react";
import { Bar as RBar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { seedGeneration } from "@/lib/seed";
import { addDays, downloadText, fdate, fmt, groupBy, pct, sum, toCSV, today } from "@/lib/util";
import { RecordForm } from "@/components/record-form";
import { Empty, ErrorNote, Kpi, Modal, PageHeader } from "@/components/ui";
import type { Field } from "@/lib/registers";

const FIELDS: Field[] = [
  { key: "reading_date", label: "Date", type: "date", required: true, def: "today" },
  { key: "unit", label: "Unit", def: "Plant", required: true },
  { key: "energy_mwh", label: "Energy exported (MWh)", type: "number", required: true },
  { key: "contract_energy_mwh", label: "Contract energy (MWh)", type: "number" },
  { key: "peak_mw", label: "Peak output (MW)", type: "number" },
  { key: "discharge_m3s", label: "Discharge (m³/s)", type: "number" },
  { key: "net_head_m", label: "Net head (m)", type: "number" },
  { key: "running_hours", label: "Running hours", type: "number", def: 24 },
  { key: "forced_outage_hours", label: "Forced outage (h)", type: "number", def: 0 },
  { key: "planned_outage_hours", label: "Planned outage (h)", type: "number", def: 0 },
  { key: "spill", label: "Spilling", type: "checkbox" },
  { key: "remarks", label: "Remarks", type: "textarea" },
];

export default function OperationPage() {
  const { project, canWrite } = useProject();
  const g = useTable("generation_readings", project.id, { order: "reading_date", ascending: true, limit: 5000 });
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [range, setRange] = useState(90);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cap = Number(project.capacity_mw) || 0;
  const t = today();

  const rows = g.rows.filter((r) => r.reading_date > addDays(t, -range));
  const daily = useMemo(() => [...groupBy(rows, (r) => r.reading_date)].map(([d, rs]) => ({
    d: d.slice(5), energy: +sum(rs, (r) => r.energy_mwh).toFixed(1), contract: +sum(rs, (r) => r.contract_energy_mwh).toFixed(1), q: +(sum(rs, (r) => r.discharge_m3s) / rs.length).toFixed(2),
  })), [rows]);
  const monthly = useMemo(() => [...groupBy(g.rows, (r) => r.reading_date.slice(0, 7))].slice(-12).map(([m, rs]) => ({
    m, energy: +(sum(rs, (r) => r.energy_mwh) / 1000).toFixed(2), contract: +(sum(rs, (r) => r.contract_energy_mwh) / 1000).toFixed(2),
  })), [g.rows]);

  const e = sum(rows, (r) => r.energy_mwh), c = sum(rows, (r) => r.contract_energy_mwh);
  const days = new Set(rows.map((r) => r.reading_date)).size;
  const pf = cap && days ? (e / (cap * 24 * days)) * 100 : 0;
  const hours = sum(rows, (r) => (r.running_hours ?? 0) + (r.forced_outage_hours ?? 0) + (r.planned_outage_hours ?? 0));
  const avail = hours ? ((hours - sum(rows, (r) => (r.forced_outage_hours ?? 0) + (r.planned_outage_hours ?? 0))) / hours) * 100 : 0;
  const revenue = project.ppa_rate ? (e * 1000 * Number(project.ppa_rate)) / 1e6 : null;

  return (
    <div>
      <PageHeader title="Generation & performance" sub="Daily energy, contract energy, plant factor, availability and outages after COD."
        actions={<>
          <select className="input w-auto" value={range} onChange={(e) => setRange(Number(e.target.value))}>{[[30, "30 days"], [90, "90 days"], [180, "180 days"], [365, "12 months"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <button className="btn" onClick={() => downloadText(`generation-${t}.csv`, toCSV(rows, FIELDS))}>Export CSV</button>
          {canWrite ? <button className="btn btn-primary" onClick={() => setEdit("new")}>+ Daily reading</button> : null}
        </>} />
      <ErrorNote msg={g.error || err} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Energy" value={`${fmt(e / 1000, 2)} GWh`} sub={`${days} days`} tone="green" />
        <Kpi label="vs contract energy" value={c ? pct((e / c) * 100, 0) : "–"} sub={c ? `${fmt((e - c) / 1000, 2)} GWh ${e >= c ? "above" : "short"}` : ""} tone={c && e < c * 0.95 ? "amber" : "green"} />
        <Kpi label="Plant factor" value={cap ? pct(pf) : "–"} sub={cap ? `${cap} MW installed` : "Set capacity in settings"} />
        <Kpi label="Availability" value={hours ? pct(avail) : "–"} sub={`${fmt(sum(rows, (r) => r.forced_outage_hours))} h forced outage`} tone={avail && avail < 95 ? "amber" : undefined} />
        <Kpi label="Est. revenue" value={revenue !== null ? fmt(revenue, 1) : "–"} sub={project.ppa_rate ? `at ${project.ppa_rate}/kWh, millions` : "Set PPA rate in settings"} />
      </div>
      {g.loading ? <Empty>Loading…</Empty> : g.rows.length === 0 ? (
        <div className="card"><Empty>No generation recorded yet. Readings start after synchronisation / COD.
          {canWrite ? <div className="mt-3"><button className="btn" disabled={busy} onClick={async () => { setBusy(true); try { await seedGeneration(project.id, cap || 50); await g.reload(); } catch (x: any) { setErr(x.message); } setBusy(false); }}>Load 180 days of sample readings</button></div> : null}
        </Empty></div>
      ) : (
        <>
          <div className="mb-5 grid gap-5 xl:grid-cols-2">
            <div className="card"><div className="card-h"><span className="card-t">Daily energy vs contract (MWh)</span></div>
              <div className="h-72 p-3"><ResponsiveContainer><ComposedChart data={daily} margin={{ left: -5, right: 5 }}>
                <CartesianGrid stroke="#eef2f6" /><XAxis dataKey="d" tick={{ fontSize: 10 }} interval="preserveStartEnd" /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                <RBar dataKey="energy" name="Energy" fill="#1d7fa8" />
                <Line dataKey="contract" name="Contract" stroke="#e07b39" dot={false} strokeWidth={2} />
              </ComposedChart></ResponsiveContainer></div></div>
            <div className="card"><div className="card-h"><span className="card-t">Monthly energy (GWh)</span></div>
              <div className="h-72 p-3"><ResponsiveContainer><BarChart data={monthly} margin={{ left: -5, right: 5 }}>
                <CartesianGrid stroke="#eef2f6" /><XAxis dataKey="m" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
                <RBar dataKey="energy" name="Actual" fill="#1d7fa8" /><RBar dataKey="contract" name="Contract" fill="#cbd5e1" />
              </BarChart></ResponsiveContainer></div></div>
          </div>
          <div className="card overflow-hidden"><div className="card-h"><span className="card-t">Readings</span><span className="muted">{rows.length}</span></div>
            <div className="max-h-[480px] overflow-auto"><table className="tbl"><thead><tr><th>Date</th><th>Unit</th><th>Energy MWh</th><th>Contract MWh</th><th>Peak MW</th><th>Q m³/s</th><th>Running h</th><th>Forced outage h</th><th>Remarks</th><th /></tr></thead><tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.id} className={r.forced_outage_hours > 0 ? "bg-amber-50/50" : ""}><td className="whitespace-nowrap">{fdate(r.reading_date)}</td><td>{r.unit}</td><td className="tabular-nums">{fmt(r.energy_mwh, 1)}</td><td className="tabular-nums">{fmt(r.contract_energy_mwh, 1)}</td>
                  <td className="tabular-nums">{fmt(r.peak_mw, 2)}</td><td className="tabular-nums">{fmt(r.discharge_m3s, 2)}</td><td>{fmt(r.running_hours, 1)}</td><td>{fmt(r.forced_outage_hours, 1)}</td><td className="text-xs">{r.remarks}</td>
                  <td>{canWrite ? <button className="btn btn-sm" onClick={() => setEdit(r)}>Edit</button> : null}</td></tr>
              ))}
            </tbody></table></div></div>
        </>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Daily generation reading" : "Edit reading"} wide>
        {edit !== null ? <RecordForm fields={FIELDS} row={edit === "new" ? null : edit} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await g.insert(v); else await g.update(edit.id, v); setEdit(null); }} /> : null}
      </Modal>
    </div>
  );
}
