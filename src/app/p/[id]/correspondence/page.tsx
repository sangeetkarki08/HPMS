"use client";
import { useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable } from "@/lib/hooks";
import { registerByKey } from "@/lib/registers";
import { RegisterView } from "@/components/register-view";
import { fdate, today } from "@/lib/util";
import { Badge, Empty } from "@/components/ui";

const pending = (r: Record<string, any>) => r.reply_required && !["Replied", "Closed"].includes(r.status);

export default function CorrespondencePage() {
  const reg = registerByKey("correspondence")!;
  const { project } = useProject();
  const t = useTable("correspondence", project.id, { order: "letter_date" });
  const [by, setBy] = useState<"party" | "party_type" | "category">("party");

  const groups = useMemo(() => {
    const m = new Map<string, typeof t.rows>();
    for (const r of t.rows) { const k = (r[by] as string) || "Not set"; if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [t.rows, by]);
  const due = t.rows.filter(pending).sort((a, b) => ((a.reply_due ?? "9999") < (b.reply_due ?? "9999") ? -1 : 1));

  const extra = (
    <div className="mb-5 grid gap-5 lg:grid-cols-2">
      <div className="card overflow-hidden">
        <div className="card-h">
          <span className="card-t">Letters by {by === "party" ? "organisation" : by === "party_type" ? "party type" : "category"}</span>
          <select className="input w-auto py-1 text-xs" value={by} onChange={(e) => setBy(e.target.value as typeof by)} aria-label="Group by">
            <option value="party">By organisation</option><option value="party_type">By party type</option><option value="category">By category</option>
          </select>
        </div>
        {groups.length === 0 ? <Empty>No letters logged yet.</Empty> : (
          <div className="max-h-80 overflow-y-auto">
            <table className="tbl"><thead><tr><th>{by === "party" ? "Organisation" : by === "party_type" ? "Party type" : "Category"}</th><th>In</th><th>Out</th><th>Awaiting reply</th><th>Latest</th></tr></thead><tbody>
              {groups.map(([k, rs]) => (
                <tr key={k}><td className="font-medium">{k}</td>
                  <td className="tabular-nums">{rs.filter((r) => r.direction === "Incoming").length}</td>
                  <td className="tabular-nums">{rs.filter((r) => r.direction === "Outgoing").length}</td>
                  <td>{rs.filter(pending).length ? <Badge tone={rs.some((r) => pending(r) && r.reply_due && r.reply_due < today()) ? "red" : "amber"}>{rs.filter(pending).length}</Badge> : "–"}</td>
                  <td className="whitespace-nowrap text-xs">{fdate(rs.reduce((m, r) => (r.letter_date > m ? r.letter_date : m), ""))}</td></tr>
              ))}
            </tbody></table>
          </div>
        )}
      </div>
      <div className="card overflow-hidden">
        <div className="card-h"><span className="card-t">Replies due</span><span className="muted">{due.length}</span></div>
        {due.length === 0 ? <Empty>No letters waiting for a reply.</Empty> : (
          <div className="max-h-80 overflow-y-auto">
            <table className="tbl"><thead><tr><th>Due</th><th>From / to</th><th>Subject</th><th>Ref.</th></tr></thead><tbody>
              {due.map((r) => (
                <tr key={r.id} className={r.reply_due && r.reply_due < today() ? "bg-red-50/50" : ""}>
                  <td className="whitespace-nowrap text-xs">{r.reply_due ? fdate(r.reply_due) : "No date"}</td>
                  <td className="text-xs">{r.party}</td><td className="text-xs">{r.subject}</td><td className="text-xs">{r.ref_no}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        )}
      </div>
    </div>
  );
  return <RegisterView reg={reg} extra={extra} />;
}
