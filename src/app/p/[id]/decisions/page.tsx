"use client";
import { useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { fdate, fmt, ftime, today } from "@/lib/util";
import { RecordForm } from "@/components/record-form";
import { Badge, Empty, ErrorNote, Kpi, Modal, PageHeader, statusTone } from "@/components/ui";
import type { Field } from "@/lib/registers";

const FIELDS: Field[] = [
  { key: "title", label: "Decision needed", required: true },
  { key: "needed_by", label: "Needed by", type: "date" },
  { key: "cost_impact", label: "Cost impact", type: "number" },
  { key: "time_impact_days", label: "Time impact (days)", type: "number" },
  { key: "background", label: "Background", type: "textarea" },
  { key: "options", label: "Options considered", type: "textarea" },
  { key: "recommendation", label: "Recommendation", type: "textarea" },
];
const OUTCOMES = ["Approved", "Approved with changes", "Rejected", "More information needed"];

export default function DecisionsPage() {
  const { project, canWrite, canManage, memberName, userId } = useProject();
  const d = useTable("decisions", project.id);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [view, setView] = useState<Row | null>(null);
  const [comment, setComment] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const pending = d.rows.filter((x) => ["Pending", "More information needed"].includes(x.status));
  const t = today();

  const decide = async (x: Row, status: string) => {
    if (status !== "Approved" && !comment.trim()) { setErr("Add a comment explaining the decision."); return; }
    try { await d.update(x.id, { status, decision_comment: comment || null }); setView(null); setComment(""); setErr(null); }
    catch (e: any) { setErr(e.message); }
  };

  return (
    <div>
      <PageHeader title="Decisions" sub="The team asks the owner for a decision with background, options, a recommendation and the cost and time impact. The owner or project manager records the outcome; everyone is notified live."
        actions={canWrite ? <button className="btn btn-primary" onClick={() => setEdit("new")}>+ Request a decision</button> : null} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Waiting" value={pending.length} tone={pending.length ? "amber" : "green"} />
        <Kpi label="Past needed-by date" value={pending.filter((x) => x.needed_by && x.needed_by < t).length} tone="red" />
        <Kpi label="Approved" value={d.rows.filter((x) => x.status.startsWith("Approved")).length} tone="green" />
        <Kpi label="Cost impact pending" value={fmt(pending.reduce((s, x) => s + (Number(x.cost_impact) || 0), 0), 1)} />
      </div>
      <ErrorNote msg={d.error || err} />
      <div className="card overflow-hidden">
        {d.loading ? <Empty>Loading…</Empty> : d.rows.length === 0 ? <Empty>No decisions requested yet.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Decision</th><th>Raised by</th><th>Needed by</th><th>Cost / time impact</th><th>Status</th><th>Decided</th></tr></thead><tbody>
            {d.rows.map((x) => (
              <tr key={x.id} className="cursor-pointer" onClick={() => { setView(x); setComment(x.decision_comment ?? ""); }}>
                <td className="font-medium">{x.title}</td><td>{memberName(x.created_by)}</td>
                <td className={x.status === "Pending" && x.needed_by && x.needed_by < t ? "font-medium text-red-600" : ""}>{fdate(x.needed_by)}</td>
                <td className="tabular-nums">{fmt(x.cost_impact, 1)} / {x.time_impact_days ?? "–"} d</td>
                <td><Badge tone={statusTone(x.status)}>{x.status}</Badge></td>
                <td className="text-xs">{x.decided_at ? `${memberName(x.decided_by)}, ${ftime(x.decided_at)}` : "–"}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Request a decision" : "Edit request"} wide>
        {edit !== null ? <RecordForm fields={FIELDS} row={edit === "new" ? null : edit} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await d.insert(v); else await d.update(edit.id, v); setEdit(null); }} /> : null}
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title={view?.title ?? ""} wide>
        {view ? (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-4"><span><span className="label">Status</span><Badge tone={statusTone(view.status)}>{view.status}</Badge></span>
              <span><span className="label">Needed by</span>{fdate(view.needed_by)}</span><span><span className="label">Cost impact</span>{fmt(view.cost_impact, 1)}</span><span><span className="label">Time impact</span>{view.time_impact_days ?? "–"} days</span></div>
            {[["Background", view.background], ["Options", view.options], ["Recommendation", view.recommendation]].map(([l, v]) => v ? <div key={l}><div className="label">{l}</div><p className="whitespace-pre-wrap">{v}</p></div> : null)}
            {view.decision_comment && !canManage ? <div><div className="label">Decision comment</div><p>{view.decision_comment}</p></div> : null}
            {canManage ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <textarea className="input mb-2 min-h-16" placeholder="Comment / conditions" value={comment} onChange={(e) => setComment(e.target.value)} />
                <div className="flex flex-wrap gap-2">{OUTCOMES.map((o) => <button key={o} className={`btn btn-sm ${o === "Approved" ? "btn-primary" : o === "Rejected" ? "btn-danger" : ""}`} onClick={() => decide(view, o)}>{o}</button>)}</div>
              </div>
            ) : null}
            {view.created_by === userId && view.status === "Pending" ? <button className="btn btn-sm" onClick={() => { setEdit(view); setView(null); }}>Edit request</button> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
