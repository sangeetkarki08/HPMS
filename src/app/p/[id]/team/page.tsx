"use client";
import { FormEvent, useEffect, useState } from "react";
import { useProject } from "@/components/project-context";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/catalog";
import { Badge, ErrorNote, PageHeader } from "@/components/ui";

const ROLE_HELP: Record<Role, string> = {
  owner: "Full control, decides, manages team and finance.",
  admin: "Owner's project manager: same as owner except deleting the project.",
  consultant: "Records progress, reports, tests; raises decisions.",
  contractor: "Records progress, daily reports, stoppages; works on tasks.",
  lender: "Reads everything incl. finance; messages and raises tasks.",
  government: "Reads progress, permits and reports; messages and raises tasks.",
  viewer: "Read-only.",
};

export default function TeamPage() {
  const { project, members, canManage, role: myRole, userId, reloadMembers } = useProject();
  const [invites, setInvites] = useState<any[]>([]);
  const [f, setF] = useState({ email: "", role: "contractor" as Role, org: "", finance: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const sb = supabaseBrowser();

  const loadInvites = async () => {
    if (!canManage) return;
    const { data } = await sb.from("project_invites").select("*").eq("project_id", project.id).order("created_at");
    setInvites(data ?? []);
  };
  useEffect(() => { loadInvites(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setMsg(null);
    const { data, error } = await sb.rpc("add_member", { p_project: project.id, p_email: f.email, p_role: f.role, p_org: f.org || null, p_finance: f.finance });
    if (error) { setErr(error.message); return; }
    setMsg(data === "added" ? `${f.email} has been added and can open the project now.` : `${f.email} doesn't have an account yet. Ask them to sign up at ${window.location.origin} with this email; they'll join automatically.`);
    setF({ ...f, email: "", org: "" });
    await reloadMembers(); await loadInvites();
  };
  const change = async (uid: string, patch: Record<string, any>) => {
    const { error } = await sb.from("project_members").update(patch).eq("project_id", project.id).eq("user_id", uid);
    if (error) setErr(error.message); else await reloadMembers();
  };
  const remove = async (uid: string, name: string) => {
    if (!confirm(`Remove ${name} from the project?`)) return;
    const { error } = await sb.from("project_members").delete().eq("project_id", project.id).eq("user_id", uid);
    if (error) setErr(error.message); else await reloadMembers();
  };
  const transfer = async (uid: string, name: string) => {
    if (!confirm(`Make ${name} the owner? You will become admin.`)) return;
    const { error } = await sb.rpc("transfer_ownership", { p_project: project.id, p_user: uid });
    if (error) setErr(error.message); else window.location.reload();
  };

  return (
    <div>
      <PageHeader title="Team & access" sub="Everyone involved — owner, contractors, consultants, lenders and government — with a role that controls what they can see and change. Access is enforced in the database, not just the screen." />
      <ErrorNote msg={err} />
      {msg ? <div className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</div> : null}
      {canManage ? (
        <form onSubmit={add} className="card mb-5 grid gap-3 p-4 md:grid-cols-[2fr_1.3fr_1.5fr_auto_auto] md:items-end">
          <label><span className="label">Email</span><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label><span className="label">Role</span><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{ROLES.filter((r) => r !== "owner").map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
          <label><span className="label">Organisation</span><input className="input" value={f.org} onChange={(e) => setF({ ...f, org: e.target.value })} placeholder="e.g. NEA, Lead bank" /></label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={f.finance} onChange={(e) => setF({ ...f, finance: e.target.checked })} /> Finance access</label>
          <button className="btn btn-primary">Add member</button>
          <p className="text-xs text-slate-500 md:col-span-5">{ROLE_HELP[f.role]}</p>
        </form>
      ) : null}
      <div className="card overflow-hidden">
        <div className="card-h"><span className="card-t">Members ({members.length})</span></div>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Name</th><th>Organisation</th><th>Role</th><th>Finance</th><th /></tr></thead><tbody>
          {members.map((m) => (
            <tr key={m.user_id}>
              <td><div className="font-medium">{m.name}{m.user_id === userId ? " (you)" : ""}</div><div className="text-xs text-slate-500">{m.email}</div></td>
              <td>{canManage && m.role !== "owner" ? <input className="input" defaultValue={m.organization ?? ""} onBlur={(e) => e.target.value !== (m.organization ?? "") && change(m.user_id, { organization: e.target.value || null })} /> : m.organization ?? "–"}</td>
              <td>{canManage && m.role !== "owner" && m.user_id !== userId ? (
                <select className="input" value={m.role} onChange={(e) => change(m.user_id, { role: e.target.value })}>{ROLES.filter((r) => r !== "owner").map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
              ) : <Badge tone={m.role === "owner" ? "blue" : "gray"}>{ROLE_LABEL[m.role]}</Badge>}</td>
              <td>{canManage && m.role !== "owner" && !["admin", "lender"].includes(m.role) ? <input type="checkbox" checked={m.finance_access} onChange={(e) => change(m.user_id, { finance_access: e.target.checked })} /> : ["owner", "admin", "lender"].includes(m.role) || m.finance_access ? "Yes" : "No"}</td>
              <td className="whitespace-nowrap text-right">
                {myRole === "owner" && m.user_id !== userId ? <button className="btn btn-sm" onClick={() => transfer(m.user_id, m.name)}>Make owner</button> : null}
                {canManage && m.role !== "owner" && m.user_id !== userId ? <button className="btn btn-sm btn-danger ml-1" onClick={() => remove(m.user_id, m.name)}>Remove</button> : null}
              </td>
            </tr>
          ))}
        </tbody></table></div>
      </div>
      {canManage && invites.length ? (
        <div className="card mt-5 overflow-hidden">
          <div className="card-h"><span className="card-t">Waiting to sign up ({invites.length})</span></div>
          <table className="tbl"><tbody>{invites.map((i) => (
            <tr key={i.id}><td>{i.email}</td><td>{ROLE_LABEL[i.role as Role]}</td><td>{i.organization}</td>
              <td className="text-right"><button className="btn btn-sm btn-danger" onClick={async () => { await sb.from("project_invites").delete().eq("id", i.id); loadInvites(); }}>Cancel</button></td></tr>
          ))}</tbody></table>
        </div>
      ) : null}
      <div className="card mt-5 p-4">
        <div className="card-t mb-2">What each role can do</div>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">{ROLES.map((r) => <li key={r}><b>{ROLE_LABEL[r]}:</b> <span className="text-slate-600">{ROLE_HELP[r]}</span></li>)}</ul>
      </div>
    </div>
  );
}
