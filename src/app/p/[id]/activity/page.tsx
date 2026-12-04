"use client";
import { useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable } from "@/lib/hooks";
import { ftime } from "@/lib/util";
import { Badge, Empty, ErrorNote, PageHeader } from "@/components/ui";

const short = (v: unknown) => { const s = v === null || v === undefined ? "–" : typeof v === "object" ? JSON.stringify(v) : String(v); return s.length > 60 ? s.slice(0, 60) + "…" : s; };

export default function ActivityPage() {
  const { project, memberName, members } = useProject();
  const [who, setWho] = useState("");
  const log = useTable("audit_log", project.id, { order: "at", limit: 500, filter: who ? ["actor", who] : undefined });
  return (
    <div>
      <PageHeader title="Activity log" sub="Every change made by anyone, with before-and-after values. Written by the database itself, so it can't be skipped or edited."
        actions={<select className="input w-auto" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</select>} />
      <ErrorNote msg={log.error} />
      <div className="card overflow-hidden">
        {log.loading ? <Empty>Loading…</Empty> : log.rows.length === 0 ? <Empty>No activity yet.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Changes</th></tr></thead><tbody>
            {log.rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-xs">{ftime(a.at)}</td><td>{memberName(a.actor)}</td>
                <td><Badge tone={a.action === "insert" ? "green" : a.action === "delete" ? "red" : "amber"}>{a.action}</Badge></td>
                <td><span className="text-xs text-slate-500">{a.table_name.replace(/_/g, " ")}</span><div>{a.summary}</div></td>
                <td className="text-xs">{a.changed ? Object.entries(a.changed).slice(0, 6).map(([k, v]: [string, any]) => <div key={k}><b>{k}</b>: {short(v.from)} → {short(v.to)}</div>) : ""}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>
    </div>
  );
}
