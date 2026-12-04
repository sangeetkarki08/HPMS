"use client";
import { useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { groupBy, fdate, today } from "@/lib/util";
import { seedLifecycle } from "@/lib/seed";
import { RecordForm } from "@/components/record-form";
import { Badge, Bar, Empty, ErrorNote, Modal, PageHeader, statusTone } from "@/components/ui";
import type { Field } from "@/lib/registers";

const FIELDS: Field[] = [
  { key: "stage_no", label: "Stage no. (1–15)", type: "number", required: true },
  { key: "stage", label: "Stage name", required: true },
  { key: "title", label: "Step", required: true },
  { key: "authority", label: "Authority" },
  { key: "status", label: "Status", type: "select", options: ["Not started", "In progress", "Done", "Blocked", "N/A"], def: "Not started" },
  { key: "responsible", label: "Responsible" },
  { key: "target_date", label: "Target date", type: "date" },
  { key: "done_date", label: "Completed", type: "date" },
  { key: "reference", label: "Letter / reference no." },
  { key: "is_gate", label: "Gate item (must be done to pass the stage)", type: "checkbox" },
  { key: "notes", label: "Latest update / notes", type: "textarea" },
];

export default function LifecyclePage() {
  const { project, canWrite } = useProject();
  const t = useTable("lifecycle_steps", project.id, { order: "stage_no", ascending: true });
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stages = [...groupBy([...t.rows].sort((a, b) => a.stage_no - b.stage_no || a.sort - b.sort), (r) => `${r.stage_no}|${r.stage}`)];

  const quick = async (r: Row, status: string) => {
    try { await t.update(r.id, { status, done_date: status === "Done" ? r.done_date ?? today() : null }); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div>
      <PageHeader title="Project lifecycle & approvals" sub="Every employer-side step in 15 gated stages, from company registration through licences, studies, PPA, land, financing, construction, COD, IPO and operation. ◆ marks a gate item."
        actions={canWrite ? <>
          {t.rows.length === 0 ? <button className="btn" disabled={busy} onClick={async () => { setBusy(true); try { await seedLifecycle(project.id); await t.reload(); } catch (e: any) { setErr(e.message); } setBusy(false); }}>Add standard steps</button> : null}
          <button className="btn btn-primary" onClick={() => setEdit("new")}>+ Add step</button>
        </> : null} />
      <ErrorNote msg={t.error || err} />
      {t.loading ? <Empty>Loading…</Empty> : stages.length === 0 ? <div className="card"><Empty>No lifecycle steps yet.</Empty></div> : (
        <>
          <div className="mb-5 flex flex-wrap gap-1.5">
            {stages.map(([k, rows]) => {
              const app = rows.filter((r) => r.status !== "N/A");
              const done = app.filter((r) => r.status === "Done").length;
              const gate = rows.filter((r) => r.is_gate && r.status !== "N/A").every((r) => r.status === "Done");
              const [no, name] = k.split("|");
              return (
                <a key={k} href={`#s${no}`} className={`rounded-lg border px-2.5 py-1.5 text-xs ${gate && done === app.length ? "border-emerald-300 bg-emerald-50 text-emerald-800" : done > 0 ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600"}`}>
                  <b>{no}</b> {name} <span className="opacity-70">{done}/{app.length}</span>
                </a>
              );
            })}
          </div>
          <div className="space-y-4">
            {stages.map(([k, rows]) => {
              const [no, name] = k.split("|");
              const app = rows.filter((r) => r.status !== "N/A");
              const done = app.filter((r) => r.status === "Done").length;
              const gatePassed = rows.filter((r) => r.is_gate && r.status !== "N/A").every((r) => r.status === "Done");
              return (
                <div key={k} id={`s${no}`} className="card scroll-mt-20">
                  <div className="card-h">
                    <span className="card-t">{no}. {name}</span>
                    <span className="flex items-center gap-3"><span className="w-32"><Bar value={app.length ? (done / app.length) * 100 : 0} /></span>{gatePassed ? <Badge tone="green">Gate passed</Badge> : <Badge>{done}/{app.length}</Badge>}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="tbl"><thead><tr><th>Step</th><th>Authority</th><th>Responsible</th><th>Target</th><th>Status</th><th>Reference</th><th /></tr></thead><tbody>
                      {rows.map((r) => {
                        const late = r.status !== "Done" && r.status !== "N/A" && r.target_date && r.target_date < today();
                        return (
                          <tr key={r.id} className={r.status === "N/A" ? "opacity-50" : ""}>
                            <td className="max-w-md">{r.is_gate ? <span className="mr-1 text-brand-600" title="Gate item">◆</span> : null}{r.title}{r.notes ? <div className="text-xs text-slate-500">{r.notes}</div> : null}</td>
                            <td className="text-slate-600">{r.authority}</td>
                            <td>{r.responsible ?? "–"}</td>
                            <td className={late ? "font-medium text-red-600" : ""}>{fdate(r.target_date)}{late ? " (late)" : ""}</td>
                            <td>{canWrite ? (
                              <select className="rounded border border-slate-200 bg-transparent px-1 py-0.5 text-xs" value={r.status} onChange={(e) => quick(r, e.target.value)}>
                                {["Not started", "In progress", "Done", "Blocked", "N/A"].map((o) => <option key={o}>{o}</option>)}
                              </select>) : <Badge tone={statusTone(r.status)}>{r.status}</Badge>}
                              {r.done_date ? <div className="text-xs text-slate-500">{fdate(r.done_date)}</div> : null}</td>
                            <td className="text-xs">{r.reference ?? ""}</td>
                            <td>{canWrite ? <button className="btn btn-sm" onClick={() => setEdit(r)}>Edit</button> : null}</td>
                          </tr>
                        );
                      })}
                    </tbody></table>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Add lifecycle step" : "Edit lifecycle step"} wide>
        {edit !== null ? <RecordForm fields={FIELDS} row={edit === "new" ? null : edit} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await t.insert(v); else await t.update(edit.id, v); setEdit(null); }} /> : null}
      </Modal>
    </div>
  );
}
