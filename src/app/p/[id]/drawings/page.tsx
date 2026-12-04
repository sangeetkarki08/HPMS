"use client";
import { useMemo } from "react";
import { useProject } from "@/components/project-context";
import { useTable } from "@/lib/hooks";
import { registerByKey } from "@/lib/registers";
import { RegisterView } from "@/components/register-view";
import { PeriodChart } from "@/components/period-chart";
import { fdate } from "@/lib/util";
import { Empty } from "@/components/ui";

export default function DrawingsPage() {
  const reg = registerByKey("drawings")!;
  const { project } = useProject();
  const t = useTable("drawings", project.id, { order: "issued_on" });
  const areas = useMemo(() => {
    const m = new Map<string, typeof t.rows>();
    for (const r of t.rows) { const k = r.area || "Not set"; if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [t.rows]);

  const extra = (
    <div className="mb-5 grid gap-5 lg:grid-cols-2">
      <div className="card overflow-hidden">
        <div className="card-h"><span className="card-t">IFC by area</span></div>
        {areas.length === 0 ? <Empty>No drawings logged yet.</Empty> : (
          <div className="max-h-80 overflow-y-auto">
            <table className="tbl"><thead><tr><th>Area</th><th>Packages</th><th>Latest</th><th>Issued</th></tr></thead><tbody>
              {areas.map(([k, rs]) => {
                const last = rs.reduce((m, r) => ((r.issued_on ?? "") > (m.issued_on ?? "") ? r : m), rs[0]);
                return <tr key={k}><td className="font-medium">{k}</td><td className="tabular-nums">{rs.length}</td><td className="text-xs">{last.transmittal_no}</td><td className="whitespace-nowrap text-xs">{fdate(last.issued_on)}</td></tr>;
              })}
            </tbody></table>
          </div>
        )}
      </div>
      <PeriodChart title="IFC issued" unit="packages" decimals={0} rows={t.rows} date={(r) => r.issued_on} value={() => 1} cumulativeLabel="Total IFC issued" defaultGran="month"
        groupings={[{ key: "area", label: "Area", fn: (r) => r.area || "Not set" }, { key: "disc", label: "Discipline", fn: (r) => r.discipline || "Not set" }]} />
    </div>
  );
  return <RegisterView reg={reg} extra={extra} />;
}
