"use client";
import { ReactNode, useEffect } from "react";

const TONES: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-brand-50 text-brand-700 ring-brand-100",
  gray: "bg-slate-100 text-slate-600 ring-slate-200",
};

export function Badge({ tone = "gray", children }: { tone?: string; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone] ?? TONES.gray}`}>{children}</span>;
}

export function statusTone(s?: string | null) {
  if (!s) return "gray";
  if (/^(done|granted|passed|paid|closed|registered|complete|approved|leased|active)/i.test(s)) return "green";
  if (/(fail|reject|expired|blocked|delayed|overdue|fatal|sent back)/i.test(s)) return "red";
  if (/(progress|pending|applied|submitted|due|open|minor|re-test|certified|acknowledged|more information|mitigating|investigating)/i.test(s)) return "amber";
  return "gray";
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  const color = tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : tone === "green" ? "text-emerald-600" : "text-slate-900";
  return (
    <div className="card px-4 py-3">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-slate-500">{sub}</div> : null}
    </div>
  );
}

export function Bar({ value, planned, tone }: { value: number; planned?: number; tone?: string }) {
  const c = tone === "red" ? "bg-red-500" : tone === "amber" ? "bg-amber-500" : "bg-brand-500";
  return (
    <div className="relative h-2 w-full min-w-16 rounded-full bg-slate-100">
      <div className={`h-2 rounded-full ${c}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      {planned !== undefined ? (
        <div className="absolute -top-0.5 h-3 w-0.5 bg-slate-700" style={{ left: `${Math.max(0, Math.min(100, planned))}%` }} title={`Planned ${planned.toFixed(1)}%`} />
      ) : null}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-12" onMouseDown={onClose}>
      <div className={`card w-full ${wide ? "max-w-3xl" : "max-w-xl"}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="card-h">
          <h3 className="card-t">{title}</h3>
          <button className="text-slate-400 hover:text-slate-700" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-slate-500">{children}</div>;
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub ? <p className="muted mt-1 max-w-3xl">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function ErrorNote({ msg }: { msg?: string | null }) {
  if (!msg) return null;
  return <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>;
}
