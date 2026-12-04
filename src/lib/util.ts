export const today = () => new Date().toISOString().slice(0, 10);

export const addDays = (d: string | Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0, 10);
};

export const daysBetween = (a: string | Date, b: string | Date) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

export const fmt = (n: unknown, d = 0) => {
  const v = Number(n);
  if (n === null || n === undefined || n === "" || Number.isNaN(v)) return "–";
  return v.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: 0 });
};

export const pct = (n: number, d = 1) => `${Number.isFinite(n) ? n.toFixed(d) : "0"}%`;

export const fdate = (s?: string | null) =>
  s ? new Date(s.length === 10 ? s + "T00:00:00" : s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "–";

export const ftime = (s?: string | null) =>
  s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "–";

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const sum = <T,>(arr: T[], f: (x: T) => unknown) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);

export function groupBy<T>(arr: T[], f: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of arr) {
    const k = f(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(x);
  }
  return m;
}

/** Planned % for an activity at a date, assuming linear progress between planned start and finish. */
export function plannedPct(start?: string | null, finish?: string | null, at = today()) {
  if (!start || !finish) return 0;
  const total = daysBetween(start, finish);
  if (total <= 0) return at >= finish ? 100 : 0;
  return clamp((daysBetween(start, at) / total) * 100);
}

export function toCSV(rows: Record<string, unknown>[], cols: { key: string; label: string }[]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(r[c.key])).join(","))].join("\n");
}

export function downloadText(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
