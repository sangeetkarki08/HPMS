"use client";
import { FormEvent, useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fdate, ftime, today } from "@/lib/util";
import { Badge, Bar, Empty, ErrorNote, Kpi, Modal, PageHeader, statusTone } from "@/components/ui";

const MODULES = ["General", "Lifecycle & approvals", "Land", "Design", "Civil works", "Underground", "Hydromechanical", "Electromechanical", "Transmission", "Commissioning", "Operation", "Finance", "HSE"];

export default function TasksPage() {
  const { project, userId, canManage, members, memberName, role } = useProject();
  const tasks = useTable("tasks", project.id);
  const updates = useTable("task_updates", project.id, { order: "created_at", ascending: true });
  const [filter, setFilter] = useState<"mine" | "issued" | "open" | "all">("open");
  const [open, setOpen] = useState<Row | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = today();
  const canIssue = role !== "viewer";

  const list = useMemo(() => tasks.rows.filter((x) =>
    filter === "mine" ? x.assignee === userId && x.status !== "Closed" :
    filter === "issued" ? x.created_by === userId :
    filter === "open" ? x.status !== "Closed" : true), [tasks.rows, filter, userId]);
  const overdue = tasks.rows.filter((x) => x.status !== "Closed" && x.due_date && x.due_date < t);

  return (
    <div>
      <PageHeader title="Tasks & instructions" sub="Issue an instruction to anyone on the project. They acknowledge it, post updates, and submit it with evidence; the issuer verifies and closes it or sends it back. Every step is time-stamped."
        actions={canIssue ? <button className="btn btn-primary" onClick={() => setCreating(true)}>+ New instruction</button> : null} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Open" value={tasks.rows.filter((x) => x.status !== "Closed").length} />
        <Kpi label="Assigned to me" value={tasks.rows.filter((x) => x.assignee === userId && x.status !== "Closed").length} />
        <Kpi label="Overdue" value={overdue.length} tone={overdue.length ? "red" : "green"} />
        <Kpi label="Awaiting verification" value={tasks.rows.filter((x) => x.status === "Submitted").length} tone="amber" />
      </div>
      <ErrorNote msg={tasks.error || err} />
      <div className="card overflow-hidden">
        <div className="card-h">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
            {([["open", "All open"], ["mine", "Assigned to me"], ["issued", "Issued by me"], ["all", "Everything"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={`rounded-md px-3 py-1 ${filter === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{l}</button>
            ))}
          </div>
          <span className="muted">{list.length}</span>
        </div>
        {tasks.loading ? <Empty>Loading…</Empty> : list.length === 0 ? <Empty>No tasks here.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Instruction</th><th>Assigned to</th><th>Issued by</th><th>Due</th><th>Priority</th><th className="w-32">Progress</th><th>Status</th></tr></thead><tbody>
            {list.map((x) => {
              const late = x.status !== "Closed" && x.due_date && x.due_date < t;
              return (
                <tr key={x.id} className="cursor-pointer" onClick={() => setOpen(x)}>
                  <td><div className="font-medium">{x.title}</div><div className="text-xs text-slate-500">{x.module}</div></td>
                  <td>{memberName(x.assignee)}</td><td>{memberName(x.created_by)}</td>
                  <td className={late ? "font-medium text-red-600" : ""}>{fdate(x.due_date)}</td>
                  <td><Badge tone={x.priority === "Urgent" ? "red" : x.priority === "High" ? "amber" : "gray"}>{x.priority}</Badge></td>
                  <td><Bar value={x.percent} /></td>
                  <td><Badge tone={late ? "red" : statusTone(x.status)}>{late ? `${x.status} · overdue` : x.status}</Badge></td>
                </tr>
              );
            })}
          </tbody></table></div>
        )}
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="New instruction">
        <NewTask members={members} onCancel={() => setCreating(false)} onSave={async (v) => { await tasks.insert(v); setCreating(false); }} />
      </Modal>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""} wide>
        {open ? <TaskDetail task={tasks.rows.find((x) => x.id === open.id) ?? open} updates={updates.rows.filter((u) => u.task_id === open.id)}
          canVerify={open.created_by === userId || canManage} isAssignee={open.assignee === userId} onError={setErr}
          reload={async () => { await tasks.reload(); await updates.reload(); }} /> : null}
      </Modal>
    </div>
  );
}

function NewTask({ members, onSave, onCancel }: { members: { user_id: string; name: string; organization: string | null }[]; onSave: (v: any) => Promise<void>; onCancel: () => void }) {
  const [v, setV] = useState({ title: "", details: "", assignee: "", due_date: "", priority: "Normal", module: "General" });
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await onSave({ ...v, assignee: v.assignee || null, due_date: v.due_date || null }); } catch (x: any) { setErr(x.message); }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block"><span className="label">Instruction *</span><input className="input" required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
      <label className="block"><span className="label">Details</span><textarea className="input min-h-20" value={v.details} onChange={(e) => setV({ ...v, details: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Assign to *</span><select className="input" required value={v.assignee} onChange={(e) => setV({ ...v, assignee: e.target.value })}>
          <option value="">—</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}{m.organization ? ` (${m.organization})` : ""}</option>)}</select></label>
        <label><span className="label">Due</span><input className="input" type="date" value={v.due_date} onChange={(e) => setV({ ...v, due_date: e.target.value })} /></label>
        <label><span className="label">Priority</span><select className="input" value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value })}>{["Low", "Normal", "High", "Urgent"].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label><span className="label">Module</span><select className="input" value={v.module} onChange={(e) => setV({ ...v, module: e.target.value })}>{MODULES.map((o) => <option key={o}>{o}</option>)}</select></label>
      </div>
      {err ? <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div> : null}
      <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onCancel}>Cancel</button><button className="btn btn-primary">Issue instruction</button></div>
    </form>
  );
}

function TaskDetail({ task, updates, canVerify, isAssignee, reload, onError }: { task: Row; updates: Row[]; canVerify: boolean; isAssignee: boolean; reload: () => Promise<void>; onError: (s: string) => void }) {
  const { project, memberName } = useProject();
  const [body, setBody] = useState("");
  const [percent, setPercent] = useState<number>(task.percent ?? 0);
  const [evidence, setEvidence] = useState(task.evidence ?? "");
  const [busy, setBusy] = useState(false);

  const act = async (status: string | null, note: string, extra: Record<string, any> = {}) => {
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      const patch: Record<string, any> = { ...extra };
      if (status) patch.status = status;
      if (Object.keys(patch).length) { const { error } = await sb.from("tasks").update(patch).eq("id", task.id); if (error) throw error; }
      const { error } = await sb.from("task_updates").insert({ project_id: project.id, task_id: task.id, body: note || status || "Update", status, percent: extra.percent ?? null });
      if (error) throw error;
      setBody("");
      await reload();
    } catch (x: any) { onError(x.message); } finally { setBusy(false); }
  };

  const closed = task.status === "Closed";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div><div className="label">Assigned to</div>{memberName(task.assignee)}</div>
        <div><div className="label">Issued by</div>{memberName(task.created_by)}</div>
        <div><div className="label">Due</div>{fdate(task.due_date)}</div>
        <div><div className="label">Status</div><Badge tone={statusTone(task.status)}>{task.status}</Badge></div>
      </div>
      {task.details ? <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{task.details}</p> : null}
      {task.evidence ? <p className="text-sm"><b>Evidence:</b> {task.evidence}</p> : null}

      {!closed ? (
        <div className="rounded-lg border border-slate-200 p-3">
          <textarea className="input mb-2 min-h-16" placeholder="Add an update or comment…" value={body} onChange={(e) => setBody(e.target.value)} />
          {isAssignee ? (
            <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-sm"><span className="label">% complete: {percent}%</span><input type="range" min={0} max={100} step={5} value={percent} onChange={(e) => setPercent(Number(e.target.value))} className="w-full" /></label>
              <label className="text-sm"><span className="label">Evidence (link / reference no.)</span><input className="input" value={evidence} onChange={(e) => setEvidence(e.target.value)} /></label>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" disabled={busy || !body.trim()} onClick={() => act(null, body, isAssignee ? { percent } : {})}>Post update</button>
            {isAssignee && ["Open", "Sent back"].includes(task.status) ? <button className="btn btn-sm" disabled={busy} onClick={() => act("Acknowledged", body || "Acknowledged")}>Acknowledge</button> : null}
            {isAssignee ? <button className="btn btn-sm" disabled={busy} onClick={() => act("In progress", body || `Progress ${percent}%`, { percent })}>Mark in progress</button> : null}
            {isAssignee ? <button className="btn btn-sm btn-danger" disabled={busy || !body.trim()} onClick={() => act("Blocked", `Blocked: ${body}`, { percent })} title="Describe the help you need first">Blocked — need help</button> : null}
            {isAssignee ? <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => act("Submitted", body || "Submitted for verification", { percent: 100, evidence: evidence || null })}>Submit as done</button> : null}
            {canVerify && task.status === "Submitted" ? <>
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => act("Closed", body || "Verified and closed")}>Verify & close</button>
              <button className="btn btn-sm btn-danger" disabled={busy || !body.trim()} onClick={() => act("Sent back", `Sent back: ${body}`)} title="Say what is missing first">Send back</button>
            </> : null}
          </div>
        </div>
      ) : null}

      <div>
        <div className="label">History</div>
        <ol className="space-y-2 border-l-2 border-slate-200 pl-4">
          <li className="text-sm"><span className="text-slate-500">{ftime(task.created_at)}</span> · <b>{memberName(task.created_by)}</b> issued the instruction</li>
          {updates.map((u) => (
            <li key={u.id} className="text-sm"><span className="text-slate-500">{ftime(u.created_at)}</span> · <b>{memberName(u.created_by)}</b>{u.status ? <> → <Badge tone={statusTone(u.status)}>{u.status}</Badge></> : null}{u.percent !== null && u.percent !== undefined ? <span className="text-slate-500"> ({u.percent}%)</span> : null}
              <div className="whitespace-pre-wrap text-slate-700">{u.body}</div></li>
          ))}
        </ol>
      </div>
    </div>
  );
}
