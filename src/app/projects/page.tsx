"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { phaseLabel, ROLE_LABEL, type Role } from "@/lib/catalog";
import { seedDemo, seedLifecycle } from "@/lib/seed";
import { Badge, Empty, Modal } from "@/components/ui";

type P = { id: string; name: string; capacity_mw: number | null; current_phase: string; location: string | null; river: string | null; role: Role };

export default function ProjectsPage() {
  const router = useRouter();
  const [list, setList] = useState<P[] | null>(null);
  const [email, setEmail] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", capacity: "", scheme: "Run-of-river", river: "", location: "" });

  const load = async () => {
    const sb = supabaseBrowser();
    const { data: u } = await sb.auth.getUser();
    setEmail(u.user?.email ?? "");
    const { data: ms, error } = await sb.from("project_members").select("role, projects(id,name,capacity_mw,current_phase,location,river)").eq("user_id", u.user?.id ?? "");
    if (error) { setErr(error.message.includes("does not exist") ? "The database isn't set up yet. Run supabase/migrations/0001_schema.sql in the Supabase SQL Editor." : error.message); setList([]); return; }
    setList((ms ?? []).filter((m: any) => m.projects).map((m: any) => ({ ...m.projects, role: m.role })));
  };
  useEffect(() => { load(); }, []);

  const create = async (e: FormEvent, demo = false) => {
    e.preventDefault();
    setBusy(demo ? "demo" : "new"); setErr(null);
    try {
      const sb = supabaseBrowser();
      const { data: pid, error } = await sb.rpc("create_project", demo
        ? { p_name: "Demo — Tamor 50 MW HEP", p_capacity: 50, p_scheme: "Run-of-river", p_river: "Tamor Khola", p_location: "Taplejung" }
        : { p_name: f.name, p_capacity: f.capacity ? Number(f.capacity) : null, p_scheme: f.scheme, p_river: f.river || null, p_location: f.location || null });
      if (error) throw error;
      if (demo) await seedDemo(pid as string);
      else await seedLifecycle(pid as string);
      router.push(`/p/${pid}`);
    } catch (x: any) { setErr(x.message); setBusy(null); }
  };

  const signOut = async () => { await supabaseBrowser().auth.signOut(); router.push("/login"); };

  return (
    <div className="min-h-screen">
      <header className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div><div className="text-lg font-semibold">HydroWatch</div><div className="text-xs text-brand-100/70">Hydropower project monitoring</div></div>
          <div className="flex items-center gap-3 text-sm"><Link href="/account" className="hidden text-brand-100/80 hover:text-white sm:inline">{email}</Link><button className="btn btn-sm" onClick={signOut}>Sign out</button></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="page-title">Your projects</h1>
          <div className="flex gap-2">
            <button className="btn" disabled={!!busy} onClick={(e) => create(e as any, true)}>{busy === "demo" ? "Building demo…" : "Create demo project"}</button>
            <button className="btn btn-primary" onClick={() => setOpen(true)}>+ New project</button>
          </div>
        </div>
        {err ? <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div> : null}
        {list === null ? <Empty>Loading…</Empty> : list.length === 0 ? (
          <div className="card"><Empty>No projects yet. Create one, or build a demo project with sample data to explore every module. If someone invited you, ask them to check they used this email: <b>{email}</b>.</Empty></div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {list.map((p) => (
              <Link key={p.id} href={`/p/${p.id}`} className="card block p-5 transition hover:border-brand-500 hover:shadow">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <Badge tone="blue">{ROLE_LABEL[p.role]}</Badge>
                </div>
                <div className="muted mt-1">{[p.capacity_mw ? `${p.capacity_mw} MW` : null, p.river, p.location].filter(Boolean).join(" · ") || "—"}</div>
                <div className="mt-3"><Badge tone="gray">{phaseLabel(p.current_phase)}</Badge></div>
              </Link>
            ))}
          </div>
        )}
      </main>
      <Modal open={open} onClose={() => setOpen(false)} title="New project">
        <form onSubmit={create} className="space-y-3">
          <label className="block"><span className="label">Project name *</span><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label><span className="label">Capacity (MW)</span><input className="input" type="number" step="any" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></label>
            <label><span className="label">Scheme</span>
              <select className="input" value={f.scheme} onChange={(e) => setF({ ...f, scheme: e.target.value })}>
                {["Run-of-river", "Peaking run-of-river", "Storage", "Pumped storage", "Small / micro hydro"].map((o) => <option key={o}>{o}</option>)}
              </select></label>
            <label><span className="label">River</span><input className="input" value={f.river} onChange={(e) => setF({ ...f, river: e.target.value })} /></label>
            <label><span className="label">Location</span><input className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></label>
          </div>
          <p className="muted">The 15-stage lifecycle checklist (licences, studies, PPA, land, financing, construction, COD, IPO, operation) is added automatically.</p>
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={!!busy}>{busy === "new" ? "Creating…" : "Create project"}</button></div>
        </form>
      </Modal>
    </div>
  );
}
