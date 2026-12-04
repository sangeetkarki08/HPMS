"use client";
import { FormEvent, useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { itemProgress, rollup, status } from "@/lib/progress";
import { PHASES, type Phase } from "@/lib/catalog";
import { seedWbs } from "@/lib/seed";
import { downloadText, fdate, fmt, groupBy, pct, toCSV, today } from "@/lib/util";
import { supabaseBrowser } from "@/lib/supabase/client";
import { RecordForm } from "@/components/record-form";
import { Badge, Bar, Empty, ErrorNote, Kpi, Modal, PageHeader } from "@/components/ui";
import type { Field } from "@/lib/registers";

const DISCIPLINES = ["Feasibility", "Permits", "Land", "Design", "Civil – Access & ropeway", "Civil – Headworks", "Underground", "Civil – Powerhouse", "Hydromechanical", "Electromechanical", "Transmission", "Testing", "Other"];
const ITEM_FIELDS: Field[] = [
  { key: "phase", label: "Phase", type: "select", options: PHASES.map((p) => p.key), required: true },
  { key: "discipline", label: "Discipline", type: "select", options: DISCIPLINES, required: true },
  { key: "code", label: "Code" },
  { key: "name", label: "Activity", required: true },
  { key: "unit", label: "Unit", def: "%" },
  { key: "planned_qty", label: "Planned quantity", type: "number", required: true, def: 100 },
  { key: "weight", label: "Weight (share of project)", type: "number", def: 1 },
  { key: "contractor", label: "Contractor / responsible" },
  { key: "planned_start", label: "Planned start", type: "date" },
  { key: "planned_finish", label: "Planned finish", type: "date" },
  { key: "actual_start", label: "Actual start", type: "date" },
  { key: "actual_finish", label: "Actual finish", type: "date" },
];

export default function ProgressPage() {
  const { project, canWrite } = useProject();
  const items = useTable("wbs_items", project.id, { order: "planned_start", ascending: true });
  const entries = useTable("progress_entries", project.id, { order: "entry_date" });
  const [phase, setPhase] = useState<Phase>((project.current_phase as Phase) === "operation" ? "construction" : project.current_phase);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [log, setLog] = useState<Row | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ip = useMemo(() => itemProgress(items.rows, entries.rows), [items.rows, entries.rows]);
  const list = ip.filter((i) => i.phase === phase);
  const r = rollup(list);
  const groups = [...groupBy(list, (i) => i.discipline)];
  const delayed = list.filter((i) => status(i.slip, i.actual).tone === "red").length;

  const exportCsv = () => downloadText(`progress-${phase}-${today()}.csv`, toCSV(list.map((i) => ({ ...i, actual: i.actual.toFixed(1), planned: i.planned.toFixed(1) })), [
    { key: "code", label: "Code" }, { key: "discipline", label: "Discipline" }, { key: "name", label: "Activity" }, { key: "unit", label: "Unit" },
    { key: "planned_qty", label: "Planned qty" }, { key: "done", label: "Done qty" }, { key: "planned", label: "Planned %" }, { key: "actual", label: "Actual %" },
    { key: "planned_start", label: "Planned start" }, { key: "planned_finish", label: "Planned finish" }, { key: "contractor", label: "Contractor" },
  ]));

  return (
    <div>
      <PageHeader title="Progress — all works" sub="Every measurable activity by phase and discipline. Log quantities as work is done; progress, planned-vs-actual and the S-curve update live for everyone."
        actions={<>
          <button className="btn" onClick={exportCsv}>Export CSV</button>
          {canWrite ? <button className="btn btn-primary" onClick={() => setEdit("new")}>+ Activity</button> : null}
        </>} />
      <div className="mb-4 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {PHASES.filter((p) => p.key !== "operation").map((p) => (
          <button key={p.key} onClick={() => setPhase(p.key)} className={`rounded-md px-3 py-1.5 ${phase === p.key ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{p.label}</button>
        ))}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Actual progress" value={pct(r.actual)} tone="green" />
        <Kpi label="Planned to date" value={pct(r.planned)} />
        <Kpi label="SPI" value={r.spi ? r.spi.toFixed(2) : "–"} tone={r.spi && r.spi < 0.9 ? "red" : undefined} />
        <Kpi label="Delayed activities" value={delayed} tone={delayed ? "red" : "green"} />
      </div>
      <ErrorNote msg={items.error || entries.error || err} />
      {items.loading ? <Empty>Loading…</Empty> : list.length === 0 ? (
        <div className="card"><Empty>No activities in this phase yet.
          {canWrite ? <div className="mt-3"><button className="btn" disabled={busy} onClick={async () => {
            setBusy(true); setErr(null);
            try { await seedWbs(project.id, phase, project.construction_start ?? today(), phase === "commissioning" ? 6 : phase === "pre_construction" ? 24 : 36); await items.reload(); }
            catch (e: any) { setErr(e.message); } setBusy(false);
          }}>Add standard {PHASES.find((p) => p.key === phase)?.label.toLowerCase()} activities</button></div> : null}
        </Empty></div>
      ) : (
        <div className="space-y-4">
          {groups.map(([d, rows]) => {
            const g = rollup(rows);
            return (
              <div key={d} className="card overflow-hidden">
                <div className="card-h"><span className="card-t">{d}</span><span className="flex items-center gap-3 text-sm"><span className="w-40"><Bar value={g.actual} planned={g.planned} /></span><span className="tabular-nums">{pct(g.actual)}</span></span></div>
                <div className="overflow-x-auto">
                  <table className="tbl"><thead><tr><th>Activity</th><th>Done / planned</th><th className="w-48">Progress (| = planned)</th><th>Planned dates</th><th>Last entry</th><th>Status</th><th /></tr></thead><tbody>
                    {rows.map((i) => {
                      const s = status(i.slip, i.actual);
                      return (
                        <tr key={i.id}>
                          <td><span className="text-xs text-slate-400">{i.code} </span>{i.name}{i.contractor ? <div className="text-xs text-slate-500">{i.contractor}</div> : null}</td>
                          <td className="whitespace-nowrap tabular-nums">{fmt(i.done, 1)} / {fmt(i.planned_qty)} {i.unit}</td>
                          <td><Bar value={i.actual} planned={i.planned} tone={s.tone === "green" ? undefined : s.tone} /><div className="mt-0.5 text-xs text-slate-500">{pct(i.actual)} vs {pct(i.planned)}</div></td>
                          <td className="whitespace-nowrap text-xs">{fdate(i.planned_start)} → {fdate(i.planned_finish)}</td>
                          <td className="whitespace-nowrap text-xs">{fdate(i.last)}</td>
                          <td><Badge tone={s.tone}>{s.label}</Badge></td>
                          <td className="whitespace-nowrap text-right">
                            {canWrite ? <><button className="btn btn-sm btn-primary" onClick={() => setLog(i)}>Log</button> <button className="btn btn-sm" onClick={() => setEdit(i)}>Edit</button></> : <button className="btn btn-sm" onClick={() => setLog(i)}>History</button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody></table>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Add activity" : "Edit activity"} wide>
        {edit !== null ? <RecordForm fields={ITEM_FIELDS} row={edit === "new" ? { phase } : edit} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await items.insert(v); else await items.update(edit.id, v); setEdit(null); }} /> : null}
        {edit !== null && edit !== "new" ? <div className="mt-4 border-t pt-3 text-right"><button className="btn btn-sm btn-danger" onClick={async () => {
          if (!confirm("Delete this activity and all its progress entries?")) return;
          try { await items.remove(edit.id); setEdit(null); } catch (e: any) { setErr(e.message); }
        }}>Delete activity</button></div> : null}
      </Modal>
      <Modal open={log !== null} onClose={() => setLog(null)} title={log ? `Progress — ${log.name}` : ""} wide>
        {log ? <LogProgress item={log} entries={entries.rows.filter((e) => e.wbs_item_id === log.id)} onSaved={entries.reload} canWrite={canWrite} /> : null}
      </Modal>
    </div>
  );
}

function LogProgress({ item, entries, onSaved, canWrite }: { item: Row; entries: Row[]; onSaved: () => Promise<void> | void; canWrite: boolean }) {
  const { project, memberName } = useProject();
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState("");
  const [remarks, setRemarks] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sorted = [...entries].sort((a, b) => (a.entry_date < b.entry_date ? 1 : -1));

  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const sb = supabaseBrowser();
      let photo_path: string | null = null;
      if (file) {
        photo_path = `${project.id}/progress/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error } = await sb.storage.from("project-files").upload(photo_path, file);
        if (error) throw error;
      }
      const { error } = await sb.from("progress_entries").insert({ project_id: project.id, wbs_item_id: item.id, entry_date: date, qty: Number(qty), remarks: remarks || null, photo_path });
      if (error) throw error;
      setQty(""); setRemarks(""); setFile(null);
      await onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const openPhoto = async (path: string) => {
    const { data } = await supabaseBrowser().storage.from("project-files").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  };
  const del = async (id: string) => {
    if (!confirm("Delete this entry?")) return;
    const { error } = await supabaseBrowser().from("progress_entries").delete().eq("id", id);
    if (error) setErr(error.message); else await onSaved();
  };

  return (
    <div>
      {canWrite ? (
        <form onSubmit={save} className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label><span className="label">Date</span><input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></label>
          <label><span className="label">Quantity done ({item.unit})</span><input className="input" type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required /></label>
          <label className="col-span-2"><span className="label">Remarks</span><input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
          <label className="col-span-2"><span className="label">Photo (optional)</span><input className="input" type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <div className="col-span-2 flex items-end justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save entry"}</button></div>
        </form>
      ) : null}
      {err ? <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div> : null}
      <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
        <table className="tbl"><thead><tr><th>Date</th><th>Qty</th><th>Remarks</th><th>By</th><th /></tr></thead><tbody>
          {sorted.length === 0 ? <tr><td colSpan={5} className="text-center text-slate-500">No entries yet.</td></tr> : sorted.map((e) => (
            <tr key={e.id}><td className="whitespace-nowrap">{fdate(e.entry_date)}</td><td className="tabular-nums">{fmt(e.qty, 2)}</td>
              <td>{e.remarks}{e.photo_path ? <button className="ml-2 text-xs text-brand-600 underline" onClick={() => openPhoto(e.photo_path)}>photo</button> : null}</td>
              <td className="text-xs">{memberName(e.created_by)}</td>
              <td>{canWrite ? <button className="text-xs text-red-600" onClick={() => del(e.id)}>✕</button> : null}</td></tr>
          ))}
        </tbody></table>
      </div>
    </div>
  );
}
