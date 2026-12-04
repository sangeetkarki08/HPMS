"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useProject } from "./project-context";
import { useTable, type Row } from "@/lib/hooks";
import type { Register } from "@/lib/registers";
import { supabaseBrowser } from "@/lib/supabase/client";
import { downloadText, fdate, fmt, toCSV } from "@/lib/util";
import { Badge, Empty, ErrorNote, Kpi, Modal, PageHeader, statusTone } from "./ui";
import { RecordForm, type RefOptions } from "./record-form";

/** `extra` renders between the KPI row and the records table (e.g. an analysis panel). */
export function RegisterView({ reg, extra }: { reg: Register; extra?: ReactNode }) {
  const { project, canWrite, canManage, canFinance, userId } = useProject();
  const t = useTable(reg.table, project.id, { order: reg.order, ascending: reg.ascending, enabled: !reg.finance || canFinance });
  const [edit, setEdit] = useState<Row | null | "new">(null);
  const [q, setQ] = useState("");
  const [fv, setFv] = useState<Record<string, string>>({});
  const [refs, setRefs] = useState<RefOptions>({});
  const [err, setErr] = useState<string | null>(null);

  const refFields = reg.fields.filter((f) => f.type === "ref");
  useEffect(() => {
    (async () => {
      const out: RefOptions = {};
      for (const f of refFields) {
        const { data } = await supabaseBrowser().from(f.ref!.table).select(`id,${f.ref!.label}`).eq("project_id", project.id);
        out[f.key] = (data ?? []).map((r: any) => ({ value: r.id, label: r[f.ref!.label] }));
      }
      setRefs(out);
    })();
  }, [reg.key, project.id, edit]); // eslint-disable-line react-hooks/exhaustive-deps

  const cols = reg.fields.filter((f) => f.table ?? f.type !== "textarea");
  const longs = reg.fields.filter((f) => f.type === "textarea");
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return t.rows.filter((r) => (!s || JSON.stringify(r).toLowerCase().includes(s)) && Object.entries(fv).every(([k, v]) => !v || (r[k] ?? "") === v));
  }, [t.rows, q, fv]);
  const filterFields = (reg.filters ?? []).map((k) => reg.fields.find((f) => f.key === k)).filter(Boolean) as Register["fields"];

  const openFile = async (path: string) => {
    const { data, error } = await supabaseBrowser().storage.from("project-files").createSignedUrl(path, 300);
    if (error) setErr(error.message); else if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  };
  /** Upload any chosen files, then return values ready to save. */
  const withUploads = async (v: Record<string, any>) => {
    const out = { ...v };
    for (const f of reg.fields.filter((x) => x.type === "file")) {
      const file = out[f.key];
      if (!(file instanceof File)) continue;
      const folder = reg.fileFolder?.(out) ?? reg.key;
      const path = `${project.id}/${folder}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const { error } = await supabaseBrowser().storage.from("project-files").upload(path, file);
      if (error) throw new Error(error.message);
      out[f.key] = path;
    }
    return out;
  };

  if (reg.finance && !canFinance) {
    return <div className="card"><Empty>This register is limited to members with finance access. Ask the project owner for access.</Empty></div>;
  }

  const display = (f: (typeof cols)[number], r: Row) => {
    const v = r[f.key];
    if (f.type === "date") return fdate(v);
    if (f.type === "number") return <span className="tabular-nums">{fmt(v, 2)}</span>;
    if (f.type === "checkbox") return v ? "Yes" : "";
    if (f.type === "ref") return refs[f.key]?.find((o) => o.value === v)?.label ?? "–";
    if (f.type === "file") return v ? <button className="text-xs text-brand-600 underline" onClick={() => openFile(v)}>Open</button> : "–";
    if (f.key === "status" || f.key === "result") return <Badge tone={statusTone(v)}>{v}</Badge>;
    return v ?? "–";
  };

  const exportCsv = () =>
    downloadText(`${reg.key}-${new Date().toISOString().slice(0, 10)}.csv`,
      toCSV(rows.map((r) => Object.fromEntries(reg.fields.map((f) => [f.key, f.type === "ref" ? refs[f.key]?.find((o) => o.value === r[f.key])?.label : r[f.key]]))), reg.fields));

  return (
    <div>
      <PageHeader title={reg.title} sub={reg.blurb} actions={<>
        <button className="btn" onClick={exportCsv}>Export CSV</button>
        {canWrite ? <button className="btn btn-primary" onClick={() => setEdit("new")}>+ Add</button> : null}
      </>} />
      {reg.kpis ? (
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {reg.kpis(t.rows).map((k) => <Kpi key={k.label} label={k.label} value={k.value} tone={k.tone} />)}
        </div>
      ) : null}
      <ErrorNote msg={t.error || err} />
      {extra}
      <div className="card overflow-hidden">
        <div className="card-h">
          <span className="flex flex-wrap items-center gap-2">
            <input className="input max-w-xs" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
            {filterFields.map((f) => {
              const opts = [...new Set([...(f.options ?? []), ...t.rows.map((r) => r[f.key]).filter(Boolean)])];
              return (
                <select key={f.key} className="input w-auto py-1 text-xs" value={fv[f.key] ?? ""} onChange={(e) => setFv((p) => ({ ...p, [f.key]: e.target.value }))} aria-label={f.label}>
                  <option value="">All {f.label.toLowerCase()}</option>
                  {opts.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              );
            })}
          </span>
          <span className="muted">{rows.length} records</span>
        </div>
        {t.loading ? <Empty>Loading…</Empty> : rows.length === 0 ? <Empty>No records yet.{canWrite ? " Click “+ Add” to create the first one." : ""}</Empty> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}<th /></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const flag = reg.flag?.(r);
                  return (
                    <tr key={r.id} className={flag === "red" ? "bg-red-50/50" : flag === "amber" ? "bg-amber-50/50" : ""}>
                      {cols.map((c) => <td key={c.key}>{display(c, r)}</td>)}
                      <td className="whitespace-nowrap text-right">
                        {longs.some((l) => r[l.key]) ? <details className="inline-block text-left"><summary className="cursor-pointer text-xs text-brand-600">Notes</summary>
                          <div className="mt-1 max-w-md space-y-1 text-xs text-slate-600">{longs.filter((l) => r[l.key]).map((l) => <p key={l.key}><b>{l.label}:</b> {r[l.key]}</p>)}</div>
                        </details> : null}
                        {canWrite ? <button className="btn btn-sm ml-2" onClick={() => setEdit(r)}>Edit</button> : null}
                        {canManage || (canWrite && r.created_by === userId) ? (
                          <button className="btn btn-sm btn-danger ml-1" onClick={async () => {
                            if (!confirm("Delete this record?")) return;
                            try { await t.remove(r.id); } catch (e: any) { setErr(e.message); }
                          }}>✕</button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? `Add — ${reg.title}` : `Edit — ${reg.title}`} wide={longs.length > 1}>
        {edit !== null ? (
          <RecordForm fields={reg.fields} row={edit === "new" ? null : edit} refs={refs} onCancel={() => setEdit(null)}
            onSubmit={async (raw) => { const v = await withUploads(raw); if (edit === "new") await t.insert(v); else await t.update(edit.id, v); setEdit(null); }} />
        ) : null}
      </Modal>
    </div>
  );
}
