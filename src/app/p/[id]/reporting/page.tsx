"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useProject } from "@/components/project-context";
import { useTable, type Row } from "@/lib/hooks";
import { faceState } from "@/lib/progress";
import { CHART_COLORS } from "@/components/period-chart";
import { fdate, fmt, pct, sum } from "@/lib/util";
import { Bar, Empty, ErrorNote, Kpi, PageHeader } from "@/components/ui";

const WS = ["Overall", "Infrastructure", "Civil", "Hydro-mechanical", "Electro-mechanical", "Transmission line"];
const crore = (v: number) => `NPR ${fmt(v / 1e7, 2)} Cr`;
const million = (v: number) => fmt(v / 1e6, 2);

export default function ReportingPage() {
  const { project, canFinance } = useProject();
  const reps = useTable("progress_reports", project.id, { order: "as_of", ascending: true });
  const faces = useTable("ug_faces", project.id, { ascending: true });
  const structs = useTable("ug_structures", project.id, { ascending: true });
  const ug = useTable("ug_entries", project.id, { order: "entry_date" });
  const budget = useTable("budget_lines", project.id, { order: "cost_head", ascending: true, enabled: canFinance });
  const funding = useTable("funding_sources", project.id, { order: "source", ascending: true, enabled: canFinance });
  const snaps = useTable("financial_snapshots", project.id, { order: "as_of", ascending: true, enabled: canFinance });
  const bases = [...new Set(reps.rows.map((r) => r.basis))];
  const [basis, setBasis] = useState("Bank presentation");
  const rows = reps.rows.filter((r) => r.basis === basis);
  const latestDate = rows.reduce((m, r) => (r.as_of > m ? r.as_of : m), "");
  const latest = rows.filter((r) => r.as_of === latestDate);
  const prevDate = rows.filter((r) => r.as_of < latestDate).reduce((m, r) => (r.as_of > m ? r.as_of : m), "");
  const val = (ws: string, d: string, k: "physical_pct" | "financial_pct") => rows.find((r) => r.as_of === d && r.workstream === ws)?.[k];
  const overall = latest.find((r) => r.workstream === "Overall");

  const trend = useMemo(() => {
    const dates = [...new Set(rows.map((r) => r.as_of))].sort();
    return dates.map((d) => {
      const o: Record<string, any> = { d, label: rows.find((r) => r.as_of === d)?.period_label || fdate(d) };
      for (const r of rows.filter((x) => x.as_of === d)) {
        if (r.physical_pct != null) o[r.workstream] = Number(r.physical_pct);
        if (r.workstream === "Overall" && r.financial_pct != null) o["Financial (overall)"] = Number(r.financial_pct);
      }
      return o;
    });
  }, [rows]);
  const series = [...WS.filter((w) => trend.some((t) => t[w] != null)), ...(trend.some((t) => t["Financial (overall)"] != null) ? ["Financial (overall)"] : [])];

  // Live tunnelling status, same layout as the bank deck's tunnel table.
  const tunnel = faces.rows.map((f) => ({ f, st: faceState(f, ug.rows), s: structs.rows.find((s) => s.id === f.structure_id) }));
  const tLen = sum(tunnel, (x) => x.st.len), tExc = sum(tunnel, (x) => x.st.exc);

  const cats = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const b of budget.rows) { const k = b.category || b.cost_head; if (!m.has(k)) m.set(k, []); m.get(k)!.push(b); }
    return [...m.entries()];
  }, [budget.rows]);
  const B = sum(budget.rows, (b) => b.budget), U = sum(budget.rows, (b) => Number(b.spent) + Number(b.advance));
  const loan = sum(funding.rows.filter((f) => f.kind === "Debt"), (f) => f.drawn), eq = sum(funding.rows.filter((f) => f.kind !== "Debt"), (f) => f.drawn);

  return (
    <div>
      <PageHeader title="Bank & progress reporting" sub="Headline physical and financial progress as reported to the bank, the trend across reports, live tunnelling status and the cost and funding position. Everything here can be presented straight from the app."
        actions={<span className="flex gap-2"><Link className="btn" href={`/p/${project.id}/r/reported`}>Edit reported %</Link>{canFinance ? <Link className="btn" href={`/p/${project.id}/r/budget`}>Edit cost heads</Link> : null}</span>} />
      <ErrorNote msg={reps.error || budget.error || funding.error} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Report basis</span>
        {(bases.length ? bases : ["Bank presentation"]).map((b) => (
          <button key={b} onClick={() => setBasis(b)} className={`rounded-md px-3 py-1 ${basis === b ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>{b}</button>
        ))}
        {latestDate ? <span className="text-slate-500">· latest {rows.find((r) => r.as_of === latestDate)?.period_label} ({fdate(latestDate)})</span> : null}
      </div>
      {!rows.length ? <div className="card mb-5"><Empty>No reported progress yet. Add each report's workstream percentages under “Edit reported %”.</Empty></div> : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Overall physical progress" value={overall?.physical_pct != null ? pct(Number(overall.physical_pct), 2) : "–"} tone="green"
              sub={prevDate && val("Overall", prevDate, "physical_pct") != null ? `${fmt(Number(overall?.physical_pct) - Number(val("Overall", prevDate, "physical_pct")), 2)} pts since ${rows.find((r) => r.as_of === prevDate)?.period_label ?? fdate(prevDate)}` : undefined} />
            <Kpi label="Financial progress" value={overall?.financial_pct != null ? pct(Number(overall.financial_pct), 2) : "–"}
              sub={canFinance && B ? `${crore(U)} of ${crore(B)}` : undefined} />
            <Kpi label="Tunnelling (live)" value={pct(tLen ? (tExc / tLen) * 100 : 0, 2)} sub={`${fmt(tExc, 1)} of ${fmt(tLen, 1)} m`} />
            {canFinance ? <Kpi label="Funds drawn" value={crore(loan + eq)} sub={loan + eq ? `Loan ${pct((loan / (loan + eq)) * 100)} · equity ${pct((eq / (loan + eq)) * 100)}` : undefined} /> : <Kpi label="Workstreams reported" value={latest.length} />}
          </div>
          <div className="mb-5 grid gap-5 lg:grid-cols-2">
            <div className="card overflow-hidden">
              <div className="card-h"><span className="card-t">Progress by workstream</span></div>
              <table className="tbl"><thead><tr><th>Workstream</th><th className="w-48">Physical</th><th>%</th><th>Change</th><th>Financial %</th></tr></thead><tbody>
                {WS.map((w) => {
                  const p = val(w, latestDate, "physical_pct"), q = prevDate ? val(w, prevDate, "physical_pct") : undefined, f = val(w, latestDate, "financial_pct");
                  if (p == null && f == null) return null;
                  return <tr key={w} className={w === "Overall" ? "font-medium" : ""}><td>{w}</td><td>{p != null ? <Bar value={Number(p)} /> : null}</td><td className="tabular-nums">{p != null ? pct(Number(p), 2) : "–"}</td>
                    <td className="tabular-nums text-xs">{p != null && q != null ? `${Number(p) - Number(q) >= 0 ? "+" : ""}${fmt(Number(p) - Number(q), 2)}` : "–"}</td><td className="tabular-nums">{f != null ? pct(Number(f), 2) : "–"}</td></tr>;
                })}
              </tbody></table>
              {latest.some((r) => r.remarks) ? <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{latest.filter((r) => r.remarks).map((r) => `${r.workstream}: ${r.remarks}`).join(" · ")}</div> : null}
            </div>
            <div className="card">
              <div className="card-h"><span className="card-t">Trend across reports</span></div>
              <div className="h-72 px-2 pb-2 pt-3">
                <ResponsiveContainer>
                  <LineChart data={trend} margin={{ left: -10, right: 10, top: 5 }}>
                    <CartesianGrid stroke="#eef2f6" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip formatter={(v) => `${fmt(v, 2)}%`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {series.map((s, i) => <Line key={s} type="monotone" dataKey={s} stroke={s === "Overall" ? "#0f172a" : s.startsWith("Financial") ? "#c9483d" : CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={s === "Overall" || s.startsWith("Financial") ? 2.5 : 1.5} strokeDasharray={s.startsWith("Financial") ? "5 4" : undefined} dot connectNulls />)}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}

      <div className="card mb-5 overflow-hidden">
        <div className="card-h"><span className="card-t">Tunnel excavation status (live)</span><Link href={`/p/${project.id}/underground`} className="text-xs text-brand-600 underline">Tunnel page →</Link></div>
        {tunnel.length === 0 ? <Empty>No tunnel faces yet.</Empty> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Tunnel / face</th><th>Total length (m)</th><th>Till date (m)</th><th>Remaining (m)</th><th className="w-40">Progress</th></tr></thead><tbody>
            {tunnel.map(({ f, st, s }) => <tr key={f.id}><td>{f.name}<div className="text-xs text-slate-500">{s?.name}</div></td><td className="tabular-nums">{fmt(st.len, 3)}</td><td className="tabular-nums">{fmt(st.exc, 3)}</td><td className="tabular-nums">{fmt(st.remaining, 3)}</td><td><Bar value={(st.exc / (st.len || 1)) * 100} /><div className="text-xs text-slate-500">{pct((st.exc / (st.len || 1)) * 100, 2)}</div></td></tr>)}
            <tr className="font-medium"><td>Grand total</td><td className="tabular-nums">{fmt(tLen, 3)}</td><td className="tabular-nums">{fmt(tExc, 3)}</td><td className="tabular-nums">{fmt(tLen - tExc, 3)}</td><td>{pct(tLen ? (tExc / tLen) * 100 : 0, 2)}</td></tr>
          </tbody></table></div>
        )}
      </div>

      {canFinance ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="card overflow-hidden lg:col-span-2">
            <div className="card-h"><span className="card-t">Financial progress by cost head <span className="font-normal text-slate-500">· NPR million</span></span><Link href={`/p/${project.id}/r/budget`} className="text-xs text-brand-600 underline">Edit →</Link></div>
            {budget.rows.length === 0 ? <Empty>No cost heads yet.</Empty> : (
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Cost head</th><th>Budget</th><th>Contract value</th><th>Expenses</th><th>Advances</th><th>Spent + adv.</th><th className="w-40">% complete</th></tr></thead><tbody>
                {cats.map(([k, ls]) => {
                  const b = sum(ls, (x) => x.budget), e = sum(ls, (x) => x.spent), a = sum(ls, (x) => x.advance), c = sum(ls, (x) => x.committed);
                  return <tr key={k} title={ls.map((x) => `${x.cost_head}: ${million(Number(x.spent) + Number(x.advance))} of ${million(x.budget)}`).join("\n")}>
                    <td className="font-medium">{k}{ls.length > 1 ? <div className="text-xs font-normal text-slate-500">{ls.length} lines</div> : null}</td>
                    <td className="tabular-nums">{million(b)}</td><td className="tabular-nums">{c ? million(c) : "–"}</td><td className="tabular-nums">{million(e)}</td><td className="tabular-nums">{million(a)}</td><td className="tabular-nums">{million(e + a)}</td>
                    <td><Bar value={b ? ((e + a) / b) * 100 : 0} /><div className="text-xs text-slate-500">{pct(b ? ((e + a) / b) * 100 : 0, 2)}</div></td></tr>;
                })}
                <tr className="font-medium"><td>Total project cost</td><td className="tabular-nums">{million(B)}</td><td className="tabular-nums">{million(sum(budget.rows, (x) => x.committed))}</td><td className="tabular-nums">{million(sum(budget.rows, (x) => x.spent))}</td><td className="tabular-nums">{million(sum(budget.rows, (x) => x.advance))}</td><td className="tabular-nums">{million(U)}</td><td>{pct(B ? (U / B) * 100 : 0, 2)}</td></tr>
              </tbody></table></div>
            )}
          </div>
          <div className="card overflow-hidden">
            <div className="card-h"><span className="card-t">Funding of expenses</span><Link href={`/p/${project.id}/r/funding`} className="text-xs text-brand-600 underline">Edit →</Link></div>
            {funding.rows.length === 0 ? <Empty>No funding sources yet.</Empty> : (
              <table className="tbl"><thead><tr><th>Source</th><th>Drawn</th><th>Share</th><th>As of</th></tr></thead><tbody>
                {funding.rows.map((f) => <tr key={f.id}><td className="font-medium">{f.source}<div className="text-xs font-normal text-slate-500">{f.lender}</div></td><td className="tabular-nums">{crore(Number(f.drawn))}</td><td className="tabular-nums">{pct(loan + eq ? (Number(f.drawn) / (loan + eq)) * 100 : 0)}</td><td className="text-xs">{fdate(f.as_of)}</td></tr>)}
                <tr className="font-medium"><td>Total drawn</td><td className="tabular-nums">{crore(loan + eq)}</td><td /><td /></tr>
              </tbody></table>
            )}
            {funding.rows.length && U ? <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Drawn {crore(loan + eq)} against spent + advances {crore(U)}; difference {crore(loan + eq - U)} (bank balance / timing).</div> : null}
          </div>
          <div className="card">
            <div className="card-h"><span className="card-t">Cumulative expenditure</span><Link href={`/p/${project.id}/r/finsnap`} className="text-xs text-brand-600 underline">Edit →</Link></div>
            {snaps.rows.length === 0 ? <Empty>No history yet.</Empty> : (
              <div className="h-64 px-2 pb-2 pt-3">
                <ResponsiveContainer>
                  <LineChart data={snaps.rows.map((s) => ({ label: s.period_label || fdate(s.as_of), spent: +(Number(s.spent) / 1e7).toFixed(2), pctv: B ? +((Number(s.spent) / B) * 100).toFixed(2) : undefined }))} margin={{ left: -10, right: 10, top: 5 }}>
                    <CartesianGrid stroke="#eef2f6" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 11 }} unit=" Cr" width={60} />
                    <Tooltip formatter={(v, n) => (n === "spent" ? `NPR ${v} Cr` : `${v}%`)} />
                    <Line type="monotone" dataKey="spent" name="spent" stroke="#1d7fa8" strokeWidth={2} dot />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      ) : <div className="card"><Empty>Cost and funding figures are limited to the owner and members with finance access.</Empty></div>}
    </div>
  );
}
