import { clamp, groupBy, plannedPct, sum, today } from "./util";
import type { Row } from "./hooks";

export type ItemProgress = Row & { done: number; actual: number; planned: number; last?: string; slip: number };

/** Per-activity actual vs planned %. */
export function itemProgress(items: Row[], entries: Row[], at = today()): ItemProgress[] {
  const byItem = groupBy(entries, (e) => e.wbs_item_id);
  return items.map((it) => {
    const es = byItem.get(it.id) ?? [];
    const done = sum(es, (e) => e.qty);
    const actual = it.planned_qty > 0 ? clamp((done / Number(it.planned_qty)) * 100) : 0;
    const planned = plannedPct(it.planned_start, it.planned_finish, at);
    const last = es.reduce<string | undefined>((m, e) => (!m || e.entry_date > m ? e.entry_date : m), undefined);
    return { ...it, done, actual, planned, last, slip: actual - planned } as ItemProgress;
  });
}

/** Weighted roll-up of activity progress. */
export function rollup(items: ItemProgress[]) {
  const w = sum(items, (i) => i.weight || 1);
  if (!w) return { actual: 0, planned: 0, spi: 0 };
  const actual = sum(items, (i) => (i.weight || 1) * i.actual) / w;
  const planned = sum(items, (i) => (i.weight || 1) * i.planned) / w;
  return { actual, planned, spi: planned > 0 ? actual / planned : actual > 0 ? 1 : 0 };
}

export const status = (slip: number, actual: number) =>
  actual >= 100 ? { label: "Complete", tone: "green" } :
  slip >= -2 ? { label: "On track", tone: "green" } :
  slip >= -10 ? { label: "Minor delay", tone: "amber" } : { label: "Delayed", tone: "red" };

/** Cumulative weighted S-curve by month: planned vs actual. */
export function sCurve(items: Row[], entries: Row[]) {
  const dates = items.flatMap((i) => [i.planned_start, i.planned_finish]).filter(Boolean).sort();
  if (!dates.length) return [];
  const start = new Date(dates[0]); start.setDate(1);
  const end = new Date(dates[dates.length - 1]);
  const t = today();
  const out: { month: string; planned: number; actual?: number }[] = [];
  const d = new Date(start);
  while (d <= end && out.length < 120) {
    const eom = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
    const ip = itemProgress(items, entries.filter((e) => e.entry_date <= eom), eom);
    const r = rollup(ip);
    out.push({
      month: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
      planned: +r.planned.toFixed(1),
      actual: eom.slice(0, 7) <= t.slice(0, 7) ? +r.actual.toFixed(1) : undefined,
    });
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}

/** Underground face state from its entries. */
export function faceState(face: Row, entries: Row[]) {
  const es = entries.filter((e) => e.face_id === face.id);
  const len = Math.abs(Number(face.end_ch) - Number(face.start_ch));
  const dir = Number(face.end_ch) >= Number(face.start_ch) ? 1 : -1;
  const exc = Math.min(len, sum(es, (e) => e.excavation_m));
  const bolt = Math.min(len, sum(es, (e) => e.rockbolt_m));
  const shot = Math.min(len, sum(es, (e) => e.shotcrete_m));
  const lin = Math.min(len, sum(es, (e) => e.lining_m));
  const since = (n: number) => {
    const from = new Date(); from.setDate(from.getDate() - n);
    const f = from.toISOString().slice(0, 10);
    return sum(es.filter((e) => e.entry_date > f), (e) => e.excavation_m);
  };
  const r7 = since(7) / 7, r30 = since(30) / 30;
  const remaining = len - exc;
  const rate = r30 || r7;
  const forecast = rate > 0 && remaining > 0 ? (() => { const x = new Date(); x.setDate(x.getDate() + Math.ceil(remaining / rate)); return x.toISOString().slice(0, 10); })() : remaining <= 0 ? "Done" : null;
  return { len, exc, bolt, shot, lin, r7, r30, remaining, forecast, current: Number(face.start_ch) + dir * exc, dir };
}
