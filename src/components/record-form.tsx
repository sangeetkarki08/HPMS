"use client";
import { FormEvent, useState } from "react";
import type { Field } from "@/lib/registers";
import { today } from "@/lib/util";

export type RefOptions = Record<string, { value: string; label: string }[]>;

export function initialValues(fields: Field[], row?: Record<string, any> | null) {
  const v: Record<string, any> = {};
  for (const f of fields) {
    if (row && row[f.key] !== undefined) v[f.key] = row[f.key] ?? "";
    else v[f.key] = f.def === "today" ? today() : f.def ?? (f.type === "checkbox" ? false : "");
  }
  return v;
}

/** Turn form strings into DB values: "" → null, numbers parsed. */
export function cleanValues(fields: Field[], v: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const f of fields) {
    let x = v[f.key];
    if (f.type === "checkbox") x = !!x;
    else if (f.type === "file") x = x instanceof File ? x : x || null;
    else if (x === "" || x === undefined) x = null;
    else if (f.type === "number") x = Number(x);
    out[f.key] = x;
  }
  return out;
}

export function RecordForm({ fields, row, refs = {}, onSubmit, onCancel, submitLabel = "Save" }: {
  fields: Field[]; row?: Record<string, any> | null; refs?: RefOptions;
  onSubmit: (values: Record<string, any>) => Promise<void>; onCancel: () => void; submitLabel?: string;
}) {
  const [v, setV] = useState(() => initialValues(fields, row));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await onSubmit(cleanValues(fields, v)); }
    catch (x: any) { setErr(x.message ?? String(x)); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((f) => {
          const set = (x: any) => setV((p) => ({ ...p, [f.key]: x }));
          const wide = f.type === "textarea";
          return (
            <label key={f.key} className={wide ? "sm:col-span-2" : f.type === "checkbox" ? "flex items-center gap-2 pt-5" : ""}>
              {f.type === "checkbox" ? (
                <>
                  <input type="checkbox" checked={!!v[f.key]} onChange={(e) => set(e.target.checked)} />
                  <span className="text-sm text-slate-700">{f.label}</span>
                </>
              ) : (
                <>
                  <span className="label">{f.label}{f.required ? " *" : ""}</span>
                  {f.type === "textarea" ? (
                    <textarea className="input min-h-20" value={v[f.key] ?? ""} onChange={(e) => set(e.target.value)} required={f.required} />
                  ) : f.type === "select" ? (
                    <select className="input" value={v[f.key] ?? ""} onChange={(e) => set(e.target.value)} required={f.required}>
                      <option value="">—</option>
                      {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : f.type === "file" ? (
                    <span className="block">
                      <input className="input" type="file" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.dwg,.zip" onChange={(e) => set(e.target.files?.[0] ?? (row?.[f.key] ?? ""))} />
                      {typeof v[f.key] === "string" && v[f.key] ? <span className="mt-1 block text-xs text-slate-500">Current: {String(v[f.key]).split("/").pop()} (choose a file to replace)</span> : null}
                    </span>
                  ) : f.type === "ref" ? (
                    <select className="input" value={v[f.key] ?? ""} onChange={(e) => set(e.target.value)} required={f.required}>
                      <option value="">—</option>
                      {(refs[f.key] ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : (
                    <input className="input" type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                      step={f.type === "number" ? "any" : undefined}
                      value={v[f.key] ?? ""} onChange={(e) => set(e.target.value)} required={f.required} />
                  )}
                </>
              )}
            </label>
          );
        })}
      </div>
      {err ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div> : null}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
      </div>
    </form>
  );
}
