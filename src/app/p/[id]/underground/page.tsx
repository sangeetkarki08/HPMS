"use client";
import { useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { faceState } from "@/lib/progress";
import { UG_KINDS } from "@/lib/catalog";
import { addDays, daysBetween, downloadText, fdate, fmt, pct, sum, toCSV, today } from "@/lib/util";
import { RecordForm } from "@/components/record-form";
import { Badge, Bar, Empty, ErrorNote, Kpi, Modal, PageHeader } from "@/components/ui";
import type { Field } from "@/lib/registers";

const COLORS = ["#1d7fa8", "#e07b39", "#2f9e6e", "#8e5cc7", "#c9483d", "#b5912b", "#3d6fd1"];
const LANES: [keyof ReturnType<typeof faceState>, string][] = [["exc", "Excavation"], ["bolt", "Rock bolt"], ["shot", "Shotcrete"], ["lin", "Lining"]];

const STRUCT_FIELDS: Field[] = [
  { key: "kind", label: "Type", type: "select", options: UG_KINDS, required: true },
  { key: "name", label: "Name", required: true },
  { key: "start_ch", label: "Start chainage / top (m)", type: "number", required: true, def: 0 },
  { key: "end_ch", label: "End chainage / bottom (m)", type: "number", required: true },
  { key: "excavation_dia_m", label: "Excavation size (m)", type: "number" },
  { key: "notes", label: "Notes", type: "textarea" },
];
const ENTRY_FIELDS: Field[] = [
  { key: "entry_date", label: "Date", type: "date", required: true, def: "today" },
  { key: "shift", label: "Shift", type: "select", options: ["Day", "Night", "Both"] },
  { key: "excavation_m", label: "Excavation (m)", type: "number", def: 0 },
  { key: "rockbolt_m", label: "Rock bolt (m of tunnel)", type: "number", def: 0 },
  { key: "shotcrete_m", label: "Shotcrete (m of tunnel)", type: "number", def: 0 },
  { key: "lining_m", label: "Lining (m)", type: "number", def: 0 },
  { key: "rounds", label: "Rounds", type: "number" },
  { key: "rock_class", label: "Rock class", type: "select", options: ["I", "II", "III", "IV", "V"] },
  { key: "rockbolts_nos", label: "Rock bolts (nos)", type: "number" },
  { key: "shotcrete_m3", label: "Shotcrete (m³)", type: "number" },
  { key: "concrete_m3", label: "Concrete (m³)", type: "number" },
  { key: "manpower", label: "Manpower", type: "number" },
  { key: "remarks", label: "Remarks", type: "textarea" },
];

export default function UndergroundPage() {
  const { project, canWrite } = useProject();
  const structs = useTable("ug_structures", project.id, { ascending: true });
  const faces = useTable("ug_faces", project.id, { ascending: true });
  const entries = useTable("ug_entries", project.id, { order: "entry_date" });
  const [editS, setEditS] = useState<Row | "new" | null>(null);
  const [editF, setEditF] = useState<{ row: Row | null; structure: Row } | null>(null);
  const [entryFace, setEntryFace] = useState<Row | null>(null);
  const [period, setPeriod] = useState(7);
  const [err, setErr] = useState<string | null>(null);

  const states = useMemo(() => new Map(faces.rows.map((f) => [f.id, faceState(f, entries.rows)])), [faces.rows, entries.rows]);
  const from = addDays(today(), -period);
  const recent = entries.rows.filter((e) => e.entry_date > from);
  const totalLen = sum(structs.rows, (s) => Math.abs(s.end_ch - s.start_ch));
  const totalExc = sum(faces.rows, (f) => states.get(f.id)?.exc ?? 0);

  const faceFields = (s: Row): Field[] => [
    { key: "name", label: "Face name (e.g. Adit 1 – D/S)", required: true },
    { key: "start_ch", label: "Starts at chainage (m)", type: "number", required: true, def: s.start_ch },
    { key: "end_ch", label: "Advances towards chainage (m)", type: "number", required: true, def: s.end_ch },
    { key: "planned_finish", label: "Planned finish", type: "date" },
    { key: "contractor", label: "Contractor" },
  ];

  return (
    <div>
      <PageHeader title="Tunnel, shafts & penstock" sub="Front-wise progress for every working face with a linear chainage diagram, advance rates, breakthrough forecasts and the daily log."
        actions={canWrite ? <button className="btn btn-primary" onClick={() => setEditS("new")}>+ Structure</button> : null} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Excavated (all structures)" value={`${fmt(totalExc)} m`} sub={totalLen ? `${pct((totalExc / totalLen) * 100)} of ${fmt(totalLen)} m` : ""} tone="green" />
        <Kpi label={`Advance, last ${period} days`} value={`${fmt(sum(recent, (e) => e.excavation_m), 1)} m`} />
        <Kpi label="Lining done" value={`${fmt(sum(faces.rows, (f) => states.get(f.id)?.lin ?? 0))} m`} />
        <Kpi label="Active faces" value={faces.rows.filter((f) => (states.get(f.id)?.remaining ?? 0) > 0).length} />
      </div>
      <ErrorNote msg={structs.error || faces.error || entries.error || err} />

      {structs.loading ? <Empty>Loading…</Empty> : structs.rows.length === 0 ? <div className="card"><Empty>Add the headrace tunnel, adits, surge shaft, pressure shaft or penstock, then add a working face for each front.</Empty></div> : (
        <div className="space-y-5">
          {structs.rows.map((s) => {
            const fs = faces.rows.filter((f) => f.structure_id === s.id);
            const lo = Math.min(s.start_ch, s.end_ch), hi = Math.max(s.start_ch, s.end_ch), L = hi - lo || 1;
            const x = (ch: number) => 120 + ((ch - lo) / L) * 860;
            // Breakthrough pairs: faces meeting at the same chainage
            const pairs: [Row, Row][] = [];
            fs.forEach((a, i) => fs.slice(i + 1).forEach((b) => { if (Number(a.end_ch) === Number(b.end_ch) && Math.sign(a.end_ch - a.start_ch) !== Math.sign(b.end_ch - b.start_ch)) pairs.push([a, b]); }));
            const vertical = /shaft/i.test(s.kind);
            return (
              <div key={s.id} className="card">
                <div className="card-h">
                  <span className="card-t">{s.name} <span className="font-normal text-slate-500">· {s.kind} · {vertical ? "depth" : "Ch"} {fmt(lo)}–{fmt(hi)} m</span></span>
                  {canWrite ? <span className="flex gap-2"><button className="btn btn-sm" onClick={() => setEditF({ row: null, structure: s })}>+ Face</button><button className="btn btn-sm" onClick={() => setEditS(s)}>Edit</button></span> : null}
                </div>
                {fs.length === 0 ? <Empty>No working faces yet.</Empty> : (
                  <>
                    <div className="overflow-x-auto px-2 pt-2">
                      <svg viewBox="0 0 1000 200" className="min-w-[700px]" role="img" aria-label={`Chainage diagram for ${s.name}`}>
                        {LANES.map(([k, label], li) => (
                          <g key={k}>
                            <text x={8} y={38 + li * 36} fontSize="12" fill="#475569">{label}</text>
                            <rect x={120} y={26 + li * 36} width={860} height={16} rx={3} fill="#eef2f6" />
                            {fs.map((f, fi) => {
                              const st = states.get(f.id)!;
                              const done = st[k] as number;
                              const a = Number(f.start_ch), b = a + st.dir * done;
                              return <rect key={f.id} x={x(Math.min(a, b))} y={26 + li * 36} width={Math.max(0, x(Math.max(a, b)) - x(Math.min(a, b)))} height={16} fill={COLORS[fi % COLORS.length]} opacity={0.85}><title>{`${f.name}: ${fmt(done, 1)} m`}</title></rect>;
                            })}
                          </g>
                        ))}
                        {fs.map((f, fi) => {
                          const st = states.get(f.id)!;
                          return <g key={f.id}>
                            <line x1={x(f.start_ch)} x2={x(f.start_ch)} y1={20} y2={170} stroke="#94a3b8" strokeDasharray="2 3" />
                            <polygon points={`${x(st.current)},172 ${x(st.current) - 6},184 ${x(st.current) + 6},184`} fill={COLORS[fi % COLORS.length]} />
                          </g>;
                        })}
                        <text x={120} y={198} fontSize="11" fill="#64748b">{fmt(lo)}</text>
                        <text x={980} y={198} fontSize="11" fill="#64748b" textAnchor="end">{fmt(hi)}</text>
                        {pairs.map(([a, b]) => {
                          const sa = states.get(a.id)!, sb = states.get(b.id)!;
                          const gap = Math.abs(sa.current - sb.current);
                          return gap > 0 ? <text key={a.id + b.id} x={(x(sa.current) + x(sb.current)) / 2} y={194} fontSize="11" fill="#c2410c" textAnchor="middle">gap {fmt(gap)} m</text> : null;
                        })}
                      </svg>
                    </div>
                    <div className="flex flex-wrap gap-3 px-4 pb-2 text-xs">{fs.map((f, fi) => <span key={f.id} className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[fi % COLORS.length] }} />{f.name}</span>)}</div>
                    <div className="overflow-x-auto">
                      <table className="tbl"><thead><tr><th>Face</th><th>Chainage</th><th className="w-40">Excavation</th><th>Support / lining</th><th>Face at</th><th>Rate 7d / 30d</th><th>Forecast vs plan</th><th /></tr></thead><tbody>
                        {fs.map((f) => {
                          const st = states.get(f.id)!;
                          const late = f.planned_finish && st.forecast && st.forecast !== "Done" && st.forecast > f.planned_finish;
                          return (
                            <tr key={f.id}>
                              <td className="font-medium">{f.name}{f.contractor ? <div className="text-xs font-normal text-slate-500">{f.contractor}</div> : null}</td>
                              <td className="whitespace-nowrap text-xs">{fmt(f.start_ch)} → {fmt(f.end_ch)} ({fmt(st.len)} m)</td>
                              <td><Bar value={(st.exc / (st.len || 1)) * 100} /><div className="text-xs text-slate-500">{fmt(st.exc, 1)} m · {pct((st.exc / (st.len || 1)) * 100)}</div></td>
                              <td className="text-xs">Bolt {fmt(st.bolt)} · Shot {fmt(st.shot)} · Lining {fmt(st.lin)} m</td>
                              <td className="tabular-nums">{fmt(st.current, 1)}</td>
                              <td className="tabular-nums text-xs">{fmt(st.r7, 2)} / {fmt(st.r30, 2)} m/day</td>
                              <td className="text-xs">{st.forecast === "Done" ? <Badge tone="green">Complete</Badge> : st.forecast ? <span className={late ? "font-medium text-red-600" : ""}>{fdate(st.forecast)}</span> : "–"}{f.planned_finish ? <div className="text-slate-500">plan {fdate(f.planned_finish)}</div> : null}</td>
                              <td className="whitespace-nowrap text-right">{canWrite ? <><button className="btn btn-sm btn-primary" onClick={() => setEntryFace(f)}>Log day</button> <button className="btn btn-sm" onClick={() => setEditF({ row: f, structure: s })}>Edit</button></> : null}</td>
                            </tr>
                          );
                        })}
                      </tbody></table>
                    </div>
                    {pairs.length ? (
                      <div className="border-t border-slate-100 px-4 py-3 text-sm">
                        <b>Breakthrough:</b>{" "}
                        {pairs.map(([a, b]) => {
                          const sa = states.get(a.id)!, sb = states.get(b.id)!;
                          const gap = Math.max(0, Math.abs(sa.current - sb.current)), rate = (sa.r30 || sa.r7) + (sb.r30 || sb.r7);
                          return <span key={a.id + b.id} className="mr-4">{a.name} ↔ {b.name}: {gap <= 0 ? "achieved" : `${fmt(gap)} m remaining, ${rate ? `expected ${fdate(addDays(today(), Math.ceil(gap / rate)))}` : "no recent advance"}`}</span>;
                        })}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            );
          })}

          <div className="card">
            <div className="card-h">
              <span className="card-t">Front-wise daily works</span>
              <span className="flex items-center gap-2">
                <select className="input w-auto" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
                  {[[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "12 months"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button className="btn btn-sm" onClick={() => downloadText(`underground-log-${today()}.csv`, toCSV(recent.map((e) => ({ ...e, face: faces.rows.find((f) => f.id === e.face_id)?.name })), [
                  { key: "entry_date", label: "Date" }, { key: "face", label: "Face" }, { key: "excavation_m", label: "Excavation m" }, { key: "rockbolt_m", label: "Rock bolt m" },
                  { key: "shotcrete_m", label: "Shotcrete m" }, { key: "lining_m", label: "Lining m" }, { key: "rockbolts_nos", label: "Bolts nos" }, { key: "shotcrete_m3", label: "Shotcrete m3" },
                  { key: "concrete_m3", label: "Concrete m3" }, { key: "rounds", label: "Rounds" }, { key: "rock_class", label: "Rock class" }, { key: "manpower", label: "Manpower" }, { key: "remarks", label: "Remarks" },
                ]))}>Export CSV</button>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl"><thead><tr><th>Face</th><th>Excavation m</th><th>Bolt m</th><th>Shotcrete m</th><th>Lining m</th><th>Bolts nos</th><th>Shotcrete m³</th><th>Rounds</th><th>Avg manpower</th><th>Days logged</th></tr></thead><tbody>
                {faces.rows.map((f) => {
                  const es = recent.filter((e) => e.face_id === f.id);
                  if (!es.length) return null;
                  return <tr key={f.id}><td>{f.name}</td>{["excavation_m", "rockbolt_m", "shotcrete_m", "lining_m", "rockbolts_nos", "shotcrete_m3", "rounds"].map((k) => <td key={k} className="tabular-nums">{fmt(sum(es, (e) => e[k]), 1)}</td>)}
                    <td className="tabular-nums">{fmt(sum(es, (e) => e.manpower) / es.length)}</td><td>{es.length}</td></tr>;
                })}
              </tbody></table>
              {recent.length === 0 ? <Empty>No entries in this period.</Empty> : null}
            </div>
            <details className="border-t border-slate-100">
              <summary className="cursor-pointer px-4 py-2 text-sm text-brand-600">Day-by-day log ({recent.length})</summary>
              <div className="max-h-96 overflow-y-auto">
                <table className="tbl"><thead><tr><th>Date</th><th>Face</th><th>Exc</th><th>Bolt</th><th>Shot</th><th>Lining</th><th>Class</th><th>Shift</th><th>Remarks</th><th /></tr></thead><tbody>
                  {recent.slice(0, 400).map((e) => (
                    <tr key={e.id}><td className="whitespace-nowrap">{fdate(e.entry_date)}</td><td>{faces.rows.find((f) => f.id === e.face_id)?.name}</td>
                      <td>{fmt(e.excavation_m, 1)}</td><td>{fmt(e.rockbolt_m, 1)}</td><td>{fmt(e.shotcrete_m, 1)}</td><td>{fmt(e.lining_m, 1)}</td><td>{e.rock_class}</td><td>{e.shift}</td><td className="text-xs">{e.remarks}</td>
                      <td>{canWrite ? <button className="text-xs text-red-600" onClick={async () => { if (confirm("Delete entry?")) { try { await entries.remove(e.id); } catch (x: any) { setErr(x.message); } } }}>✕</button> : null}</td></tr>
                  ))}
                </tbody></table>
              </div>
            </details>
          </div>
        </div>
      )}

      <Modal open={editS !== null} onClose={() => setEditS(null)} title={editS === "new" ? "Add structure" : "Edit structure"}>
        {editS !== null ? <RecordForm fields={STRUCT_FIELDS} row={editS === "new" ? null : editS} onCancel={() => setEditS(null)}
          onSubmit={async (v) => { if (editS === "new") await structs.insert(v); else await structs.update(editS.id, v); setEditS(null); }} /> : null}
      </Modal>
      <Modal open={editF !== null} onClose={() => setEditF(null)} title={editF?.row ? "Edit face" : `Add face — ${editF?.structure.name ?? ""}`}>
        {editF ? <RecordForm fields={faceFields(editF.structure)} row={editF.row} onCancel={() => setEditF(null)}
          onSubmit={async (v) => { if (editF.row) await faces.update(editF.row.id, v); else await faces.insert({ ...v, structure_id: editF.structure.id }); setEditF(null); }} /> : null}
      </Modal>
      <Modal open={entryFace !== null} onClose={() => setEntryFace(null)} title={`Daily entry — ${entryFace?.name ?? ""}`} wide>
        {entryFace ? <RecordForm fields={ENTRY_FIELDS} onCancel={() => setEntryFace(null)} submitLabel="Save entry"
          onSubmit={async (v) => {
            if (v.entry_date > today()) throw new Error("Date can't be in the future.");
            const st = states.get(entryFace.id)!;
            if (Number(v.excavation_m) > st.remaining + 0.01) throw new Error(`Only ${fmt(st.remaining, 1)} m of excavation remains on this face.`);
            if (daysBetween(v.entry_date, today()) > 400) throw new Error("Date is more than a year ago; check it.");
            await entries.insert({ ...v, face_id: entryFace.id }); setEntryFace(null);
          }} /> : null}
      </Modal>
    </div>
  );
}
