"use client";
import { FormEvent, useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable } from "@/lib/hooks";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PHASES, phaseLabel } from "@/lib/catalog";
import { fmt, ftime } from "@/lib/util";
import { Badge, Empty, ErrorNote, Modal, PageHeader } from "@/components/ui";

const CATS = ["Drawing", "Report", "Letter", "Permit", "Contract", "Minutes", "Photo", "Survey", "Other"];

export default function DocumentsPage() {
  const { project, role, canManage, userId, memberName } = useProject();
  const docs = useTable("documents", project.id);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canUpload = role !== "viewer" && role !== "lender" && role !== "government";

  const list = useMemo(() => docs.rows.filter((d) => (!cat || d.category === cat) && (!q || `${d.title} ${d.revision ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [docs.rows, q, cat]);

  const openDoc = async (path: string) => {
    const { data, error } = await supabaseBrowser().storage.from("project-files").createSignedUrl(path, 300);
    if (error) setErr(error.message); else window.open(data.signedUrl, "_blank", "noopener");
  };
  const del = async (d: any) => {
    if (!confirm(`Delete “${d.title}”?`)) return;
    const sb = supabaseBrowser();
    await sb.storage.from("project-files").remove([d.storage_path]);
    try { await docs.remove(d.id); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div>
      <PageHeader title="Documents" sub="Drawings, reports, letters, permits, contracts and photos in one place. Files are private to project members and open through short-lived secure links."
        actions={canUpload ? <button className="btn btn-primary" onClick={() => setOpen(true)}>+ Upload</button> : null} />
      <ErrorNote msg={docs.error || err} />
      <div className="card overflow-hidden">
        <div className="card-h">
          <div className="flex gap-2"><input className="input max-w-xs" placeholder="Search title…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{CATS.map((c) => <option key={c}>{c}</option>)}</select></div>
          <span className="muted">{list.length} files</span>
        </div>
        {docs.loading ? <Empty>Loading…</Empty> : list.length === 0 ? <Empty>No documents yet.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Title</th><th>Category</th><th>Phase</th><th>Rev.</th><th>Size</th><th>Uploaded</th><th /></tr></thead><tbody>
            {list.map((d) => (
              <tr key={d.id}>
                <td><button className="text-left font-medium text-brand-700 hover:underline" onClick={() => openDoc(d.storage_path)}>{d.title}</button></td>
                <td><Badge>{d.category ?? "–"}</Badge></td><td className="text-xs">{d.phase ? phaseLabel(d.phase) : "–"}</td><td>{d.revision ?? ""}</td>
                <td className="text-xs tabular-nums">{d.size_bytes ? `${fmt(d.size_bytes / 1024 / 1024, 2)} MB` : ""}</td>
                <td className="text-xs">{memberName(d.created_by)}<br />{ftime(d.created_at)}</td>
                <td className="text-right">{canManage || d.created_by === userId ? <button className="btn btn-sm btn-danger" onClick={() => del(d)}>✕</button> : null}</td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Upload document">
        <Upload onDone={async () => { setOpen(false); await docs.reload(); }} onCancel={() => setOpen(false)} />
      </Modal>
    </div>
  );
}

function Upload({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  const { project } = useProject();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Report");
  const [phase, setPhase] = useState(project.current_phase);
  const [revision, setRevision] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) { setErr("Files up to 50 MB."); return; }
    setBusy(true); setErr(null);
    try {
      const sb = supabaseBrowser();
      const path = `${project.id}/documents/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const up = await sb.storage.from("project-files").upload(path, file, { contentType: file.type || undefined });
      if (up.error) throw up.error;
      const { error } = await sb.from("documents").insert({ project_id: project.id, title: title || file.name, category, phase, revision: revision || null, storage_path: path, size_bytes: file.size, mime_type: file.type });
      if (error) { await sb.storage.from("project-files").remove([path]); throw error; }
      await onDone();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block"><span className="label">File *</span><input className="input" type="file" required onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, "")); }} /></label>
      <label className="block"><span className="label">Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="grid grid-cols-3 gap-3">
        <label><span className="label">Category</span><select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label><span className="label">Phase</span><select className="input" value={phase} onChange={(e) => setPhase(e.target.value)}>{PHASES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <label><span className="label">Revision</span><input className="input" value={revision} onChange={(e) => setRevision(e.target.value)} placeholder="R0" /></label>
      </div>
      {err ? <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div> : null}
      <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onCancel}>Cancel</button><button className="btn btn-primary" disabled={busy || !file}>{busy ? "Uploading…" : "Upload"}</button></div>
    </form>
  );
}
