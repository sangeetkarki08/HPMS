"use client";
import { FormEvent, useMemo, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { DISC_GROUPS, discGroup, faceState, isDaily, itemProgress, rollup, status, type ItemProgress } from "@/lib/progress";
import { PHASES, WBS_TEMPLATE, type Phase } from "@/lib/catalog";
import { seedWbs } from "@/lib/seed";
import { downloadText, fdate, fmt, groupBy, pct, sum, toCSV, today } from "@/lib/util";
import { PeriodChart } from "@/components/period-chart";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { RecordForm } from "@/components/record-form";
import { Badge, Bar, Empty, ErrorNote, Kpi, Modal, PageHeader } from "@/components/ui";
import type { Field } from "@/lib/registers";

const DISCIPLINES = ["Feasibility", "Permits", "Land", "Design", "Infrastructure", "Civil – Access & ropeway", "Civil – Waterways", "Civil – Headworks", "Underground", "Civil – Powerhouse", "Hydromechanical", "Electromechanical", "Transmission", "Testing", "Other"];
const CORE_GROUPS = ["Infrastructure", "Civil", "Underground civil", "Hydromechanical (HM)", "Electromechanical (EM)", "Transmission line (TL)"];
const TUNNEL_WEIGHT = 10;
const ITEM_FIELDS: Field[] = [
  { key: "phase", label: "Phase", type: "select", options: PHASES.map((p) => p.key), required: true },
  { key: "discipline", label: "Discipline", type: "select", options: DISCIPLINES, required: true },
  { key: "site", label: "Site / front (e.g. Headworks, Powerhouse, Adit 1)" },
  { key: "code", label: "Code" },
  { key: "name", label: "Activity", required: true },
  { key: "unit", label: "Unit", def: "%" },
  { key: "planned_qty", label: "Planned quantity", type: "number", required: true, def: 100 },
  { key: "weight", label: "Weight (share of project)", type: "number", def: 1 },
  { key: "contractor", label: "Contractor / responsible" },
  { key: "planned_start", label: "Planned start", type: "date" },
  { key: "planned_finish", label: "Planned finish", type: "date" },
  { key: "actual_start", label: "Actual start", type: "date" },
  { key: "actual_finish", label: "Actual finish", type: "date" },
];

export default function ProgressPage() {
  const { project, canWrite } = useProject();
  const items = useTable("wbs_items", project.id, { order: "planned_start", ascending: true });
  const entries = useTable("progress_entries", project.id, { order: "entry_date" });
  const [phase, setPhase] = useState<Phase>((project.current_phase as Phase) === "operation" ? "construction" : project.current_phase);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [log, setLog] = useState<Row | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"family" | "site">("family");
  const [site, setSite] = useState("");
  const faces = useTable("ug_faces", project.id, { ascending: true });
  const ugEntries = useTable("ug_entries", project.id, { order: "entry_date" });

  const ip = useMemo(() => itemProgress(items.rows, entries.rows), [items.rows, entries.rows]);
  // Tunnel & shaft excavation from the Tunnel page, rolled in as one underground activity.
  const tunnel = useMemo<ItemProgress | null>(() => {
    if (!faces.rows.length) return null;
    const len = sum(faces.rows, (f) => Math.abs(f.end_ch - f.start_ch));
    const exc = sum(faces.rows, (f) => faceState(f, ugEntries.rows).exc);
    const last = ugEntries.rows.find((e) => isDaily(e) && Number(e.excavation_m) > 0)?.entry_date;
    const actual = len ? (exc / len) * 100 : 0;
    return { id: "__tunnel", phase: "construction", discipline: "Underground", site: "Tunnels & shafts", code: "UG-EXC", name: "Tunnel & shaft excavation (live from the Tunnel page)",
      unit: "m", planned_qty: len, weight: TUNNEL_WEIGHT, done: exc, actual, planned: 0, last, slip: 0, virtual: true } as ItemProgress;
  }, [faces.rows, ugEntries.rows]);
  const ugInWbs = ip.some((i) => i.phase === "construction" && discGroup(i.discipline) === "Underground civil");
  const phaseList = [...ip.filter((i) => i.phase === phase), ...(phase === "construction" && tunnel && !ugInWbs ? [tunnel] : [])];
  const sites = [...new Set(phaseList.map((i) => i.site || "Unassigned"))].sort();
  const list = site ? phaseList.filter((i) => (i.site || "Unassigned") === site) : phaseList;
  const r = rollup(list);
  const groups = [...groupBy(list, (i) => i.discipline)];
  const delayed = list.filter((i) => status(i.slip, i.actual).tone === "red").length;

  const overview = (() => {
    const by = groupBy(list, (i) => (view === "family" ? discGroup(i.discipline) : i.site || "Unassigned"));
    const keys = view === "family"
      ? [...(phase === "construction" ? CORE_GROUPS : []), ...DISC_GROUPS.filter((g) => by.has(g) && !(phase === "construction" && CORE_GROUPS.includes(g)))]
      : [...by.keys()].sort();
    return keys.map((k) => ({ k, rows: by.get(k) ?? [] }));
  })();

  // Progress gained per period, in weighted %-points of the phase, from every logged quantity.
  const W = sum(phaseList, (i) => i.weight || 1);
  const itemById = new Map(phaseList.map((i) => [i.id, i]));
  const gains = useMemo(() => {
    const out: Row[] = [];
    if (!W) return out;
    for (const e of entries.rows) {
      const it = itemById.get(e.wbs_item_id);
      if (!it || !(Number(it.planned_qty) > 0)) continue;
      out.push({ id: e.id, d: e.entry_date, v: (Number(e.qty) / Number(it.planned_qty)) * 100 * (it.weight || 1) / W, fam: discGroup(it.discipline), site: it.site || "Unassigned", disc: it.discipline, daily: true });
    }
    if (tunnel && !ugInWbs && phase === "construction" && tunnel.planned_qty > 0) {
      for (const e of ugEntries.rows) out.push({ id: e.id, d: e.entry_date, v: (Number(e.excavation_m) / tunnel.planned_qty) * 100 * TUNNEL_WEIGHT / W, fam: "Underground civil", site: "Tunnels & shafts", disc: "Underground", daily: isDaily(e) });
    }
    return site ? out.filter((g) => g.site === site) : out;
  }, [entries.rows, ugEntries.rows, phase, site, W, tunnel, ugInWbs]); // eslint-disable-line react-hooks/exhaustive-deps

  const addStandard = async (family: string) => {
    setBusy(true); setErr(null);
    try {
      const have = new Set(items.rows.filter((i) => i.phase === phase).map((i) => i.name));
      const todo = WBS_TEMPLATE[phase].filter(([d, n]) => discGroup(d) === family && !have.has(n));
      if (!todo.length) throw new Error("All standard activities for this discipline are already in the list.");
      await seedWbs(project.id, phase, project.construction_start ?? today(), 36, (d, n) => discGroup(d) === family && !have.has(n));
      await items.reload();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const exportCsv = () => downloadText(`progress-${phase}-${today()}.csv`, toCSV(list.map((i) => ({ ...i, actual: i.actual.toFixed(1), planned: i.planned.toFixed(1) })), [
    { key: "code", label: "Code" }, { key: "discipline", label: "Discipline" }, { key: "name", label: "Activity" }, { key: "unit", label: "Unit" },
    { key: "planned_qty", label: "Planned qty" }, { key: "done", label: "Done qty" }, { key: "planned", label: "Planned %" }, { key: "actual", label: "Actual %" },
    { key: "planned_start", label: "Planned start" }, { key: "planned_finish", label: "Planned finish" }, { key: "site", label: "Site" }, { key: "contractor", label: "Contractor" },
  ]));

  return (
    <div>
      <PageHeader title="Progress — all works" sub="Every measurable activity by phase and discipline. Log quantities as work is done; progress, planned-vs-actual and the S-curve update live for everyone."
        actions={<>
          <button className="btn" onClick={exportCsv}>Export CSV</button>
          {canWrite ? <button className="btn btn-primary" onClick={() => setEdit("new")}>+ Activity</button> : null}
        </>} />
      <div className="mb-4 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {PHASES.filter((p) => p.key !== "operation").map((p) => (
          <button key={p.key} onClick={() => setPhase(p.key)} className={`rounded-md px-3 py-1.5 ${phase === p.key ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{p.label}</button>
        ))}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Actual progress" value={pct(r.actual)} tone="green" />
        <Kpi label="Planned to date" value={pct(r.planned)} />
        <Kpi label="SPI" value={r.spi ? r.spi.toFixed(2) : "–"} tone={r.spi && r.spi < 0.9 ? "red" : undefined} />
        <Kpi label="Delayed activities" value={delayed} tone={delayed ? "red" : "green"} />
      </div>
      <ErrorNote msg={items.error || entries.error || err} />
      {phaseList.length ? (
        <div className="mb-5 space-y-5">
          <div className="card overflow-hidden">
            <div className="card-h flex-wrap gap-2">
              <span className="card-t">Progress by {view === "family" ? "discipline" : "site front"}{site ? <span className="font-normal text-slate-500"> · {site}</span> : null}</span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
                  {([["family", "Discipline"], ["site", "Site front"]] as const).map(([k, l]) => (
                    <button key={k} onClick={() => setView(k)} className={`rounded-md px-2.5 py-1 ${view === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{l}</button>
                  ))}
                </span>
                <select className="input w-auto py-1 text-xs" value={site} onChange={(e) => setSite(e.target.value)} aria-label="Site filter">
                  <option value="">All sites</option>{sites.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl"><thead><tr><th>{view === "family" ? "Discipline" : "Site front"}</th><th>Activities</th><th className="w-56">Progress (| = planned)</th><th>Actual</th><th>Planned</th><th>Status</th><th>Last entry</th><th /></tr></thead><tbody>
                {overview.map(({ k, rows }) => {
                  const g = rollup(rows), st = status(g.actual - g.planned, g.actual);
                  const last = rows.reduce<string | undefined>((m, i) => (i.last && (!m || i.last > m) ? i.last : m), undefined);
                  const extra = view === "family" ? [...new Set(rows.map((i) => i.site).filter(Boolean))].join(", ") : [...new Set(rows.map((i) => discGroup(i.discipline)))].join(", ");
                  return (
                    <tr key={k}>
                      <td className="font-medium">{k}{extra ? <div className="text-xs font-normal text-slate-500">{extra}</div> : null}</td>
                      <td className="tabular-nums">{rows.length}</td>
                      <td>{rows.length ? <Bar value={g.actual} planned={g.planned} tone={st.tone === "green" ? undefined : st.tone} /> : <span className="text-xs text-slate-400">No activities yet</span>}</td>
                      <td className="tabular-nums">{rows.length ? pct(g.actual) : "–"}</td>
                      <td className="tabular-nums">{rows.length ? pct(g.planned) : "–"}</td>
                      <td>{rows.length ? <Badge tone={st.tone}>{st.label}</Badge> : null}</td>
                      <td className="whitespace-nowrap text-xs">{fdate(last)}</td>
                      <td className="text-right">{!rows.length && canWrite && view === "family" && WBS_TEMPLATE[phase].some(([d]) => discGroup(d) === k) ? <button className="btn btn-sm" disabled={busy} onClick={() => addStandard(k)}>Add standard activities</button> : null}</td>
                    </tr>
                  );
                })}
                <tr className="font-medium"><td>Overall ({PHASES.find((p) => p.key === phase)?.label.toLowerCase()}{site ? `, ${site}` : ""})</td><td className="tabular-nums">{list.length}</td><td><Bar value={r.actual} planned={r.planned} /></td><td className="tabular-nums">{pct(r.actual)}</td><td className="tabular-nums">{pct(r.planned)}</td><td /><td /><td /></tr>
              </tbody></table>
            </div>
            <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Weighted by each activity's weight. Planned % assumes steady progress between planned start and finish; activities without planned dates count as 0% planned.{tunnel && phase === "construction" ? (ugInWbs ? ` Tunnel metres are tracked live on the Tunnel page; here underground activities count by their logged %.` : ` Tunnel & shaft excavation comes live from the Tunnel page (weight ${TUNNEL_WEIGHT}).`) : ""}</div>
          </div>
          <PeriodChart title="Progress gained" unit="%-pts" decimals={2} rows={gains} counts={(g) => g.daily} date={(g) => g.d} value={(g) => g.v} cumulativeLabel={`${PHASES.find((p) => p.key === phase)?.label} progress (%)`}
            groupings={[{ key: "fam", label: "Discipline", fn: (g) => g.fam }, { key: "site", label: "Site front", fn: (g) => g.site }, { key: "disc", label: "Sub-discipline", fn: (g) => g.disc }]}
            note="Each bar is the share of the whole phase completed in that day, week or month (weighted). The line is cumulative phase progress." />
        </div>
      ) : null}
      {items.loading ? <Empty>Loading…</Empty> : list.length === 0 ? (
        <div className="card"><Empty>No activities in this phase yet.
          {canWrite ? <div className="mt-3"><button className="btn" disabled={busy} onClick={async () => {
            setBusy(true); setErr(null);
            try { await seedWbs(project.id, phase, project.construction_start ?? today(), phase === "commissioning" ? 6 : phase === "pre_construction" ? 24 : 36); await items.reload(); }
            catch (e: any) { setErr(e.message); } setBusy(false);
          }}>Add standard {PHASES.find((p) => p.key === phase)?.label.toLowerCase()} activities</button></div> : null}
        </Empty></div>
      ) : (
        <div className="space-y-4">
          {groups.map(([d, rows]) => {
            const g = rollup(rows);
            return (
              <div key={d} className="card overflow-hidden">
                <div className="card-h"><span className="card-t">{d}</span><span className="flex items-center gap-3 text-sm"><span className="w-40"><Bar value={g.actual} planned={g.planned} /></span><span className="tabular-nums">{pct(g.actual)}</span></span></div>
                <div className="overflow-x-auto">
                  <table className="tbl"><thead><tr><th>Activity</th><th>Done / planned</th><th className="w-48">Progress (| = planned)</th><th>Planned dates</th><th>Last entry</th><th>Status</th><th /></tr></thead><tbody>
                    {rows.map((i) => {
                      const s = status(i.slip, i.actual);
                      return (
                        <tr key={i.id}>
                          <td><span className="text-xs text-slate-400">{i.code} </span>{i.name}{i.site || i.contractor ? <div className="text-xs text-slate-500">{[i.site, i.contractor].filter(Boolean).join(" · ")}</div> : null}</td>
                          <td className="whitespace-nowrap tabular-nums">{fmt(i.done, 1)} / {fmt(i.planned_qty)} {i.unit}</td>
                          <td><Bar value={i.actual} planned={i.planned} tone={s.tone === "green" ? undefined : s.tone} /><div className="mt-0.5 text-xs text-slate-500">{pct(i.actual)} vs {pct(i.planned)}</div></td>
                          <td className="whitespace-nowrap text-xs">{fdate(i.planned_start)} → {fdate(i.planned_finish)}</td>
                          <td className="whitespace-nowrap text-xs">{fdate(i.last)}</td>
                          <td><Badge tone={s.tone}>{s.label}</Badge></td>
                          <td className="whitespace-nowrap text-right">
                            {i.virtual ? <Link className="btn btn-sm" href={`/p/${project.id}/underground`}>Open</Link> : canWrite ? <><button className="btn btn-sm btn-primary" onClick={() => setLog(i)}>Log</button> <button className="btn btn-sm" onClick={() => setEdit(i)}>Edit</button></> : <button className="btn btn-sm" onClick={() => setLog(i)}>History</button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody></table>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Add activity" : "Edit activity"} wide>
        {edit !== null ? <RecordForm fields={ITEM_FIELDS} row={edit === "new" ? { phase } : edit} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await items.insert(v); else await items.update(edit.id, v); setEdit(null); }} /> : null}
        {edit !== null && edit !== "new" ? <div className="mt-4 border-t pt-3 text-right"><button className="btn btn-sm btn-danger" onClick={async () => {
          if (!confirm("Delete this activity and all its progress entries?")) return;
          try { await items.remove(edit.id); setEdit(null); } catch (e: any) { setErr(e.message); }
        }}>Delete activity</button></div> : null}
      </Modal>
      <Modal open={log !== null} onClose={() => setLog(null)} title={log ? `Progress — ${log.name}` : ""} wide>
        {log ? <LogProgress item={log} entries={entries.rows.filter((e) => e.wbs_item_id === log.id)} onSaved={entries.reload} canWrite={canWrite} /> : null}
      </Modal>
    </div>
  );
}

function LogProgress({ item, entries, onSaved, canWrite }: { item: Row; entries: Row[]; onSaved: () => Promise<void> | void; canWrite: boolean }) {
  const { project, memberName } = useProject();
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState("");
  const [remarks, setRemarks] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sorted = [...entries].sort((a, b) => (a.entry_date < b.entry_date ? 1 : -1));

  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const sb = supabaseBrowser();
      let photo_path: string | null = null;
      if (file) {
        photo_path = `${project.id}/progress/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error } = await sb.storage.from("project-files").upload(photo_path, file);
        if (error) throw error;
      }
      const { error } = await sb.from("progress_entries").insert({ project_id: project.id, wbs_item_id: item.id, entry_date: date, qty: Number(qty), remarks: remarks || null, photo_path });
      if (error) throw error;
      setQty(""); setRemarks(""); setFile(null);
      await onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const openPhoto = async (path: string) => {
    const { data } = await supabaseBrowser().storage.from("project-files").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  };
  const del = async (id: string) => {
    if (!confirm("Delete this entry?")) return;
    const { error } = await supabaseBrowser().from("progress_entries").delete().eq("id", id);
    if (error) setErr(error.message); else await onSaved();
  };

  return (
    <div>
      {canWrite ? (
        <form onSubmit={save} className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label><span className="label">Date</span><input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></label>
          <label><span className="label">Quantity done ({item.unit})</span><input className="input" type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required /></label>
          <label className="col-span-2"><span className="label">Remarks</span><input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
          <label className="col-span-2"><span className="label">Photo (optional)</span><input className="input" type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <div className="col-span-2 flex items-end justify-end"><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save entry"}</button></div>
        </form>
      ) : null}
      {err ? <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div> : null}
      <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200">
        <table className="tbl"><thead><tr><th>Date</th><th>Qty</th><th>Remarks</th><th>By</th><th /></tr></thead><tbody>
          {sorted.length === 0 ? <tr><td colSpan={5} className="text-center text-slate-500">No entries yet.</td></tr> : sorted.map((e) => (
            <tr key={e.id}><td className="whitespace-nowrap">{fdate(e.entry_date)}</td><td className="tabular-nums">{fmt(e.qty, 2)}</td>
              <td>{e.remarks}{e.photo_path ? <button className="ml-2 text-xs text-brand-600 underline" onClick={() => openPhoto(e.photo_path)}>photo</button> : null}</td>
              <td className="text-xs">{memberName(e.created_by)}</td>
              <td>{canWrite ? <button className="text-xs text-red-600" onClick={() => del(e.id)}>✕</button> : null}</td></tr>
          ))}
        </tbody></table>
      </div>
    </div>
  );
}
