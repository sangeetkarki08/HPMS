"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "./supabase/client";

export type Row = Record<string, any> & { id: string };

type Opts = { order?: string; ascending?: boolean; filter?: [string, string]; limit?: number; enabled?: boolean };

/** Load a project's rows from a table and keep them live via Supabase Realtime. */
export function useTable<T extends Row = Row>(table: string, projectId: string, opts: Opts = {}) {
  const { order = "created_at", ascending = false, filter, limit = 2000, enabled = true } = opts;
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fkey = filter ? filter.join("=") : "";
  const reloadRef = useRef<() => void>(() => {});

  const load = useCallback(async () => {
    if (!enabled) { setLoading(false); return; }
    const sb = supabaseBrowser();
    let q = sb.from(table).select("*").eq("project_id", projectId).order(order, { ascending }).limit(limit);
    if (filter) q = q.eq(filter[0], filter[1]);
    const { data, error } = await q;
    if (error) setError(error.message);
    else { setError(null); setRows((data ?? []) as T[]); }
    setLoading(false);
  }, [table, projectId, order, ascending, fkey, limit, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  reloadRef.current = load;

  useEffect(() => {
    load();
    if (!enabled) return;
    const sb = supabaseBrowser();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ch = sb
      .channel(`rt:${table}:${projectId}:${fkey}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table, filter: `project_id=eq.${projectId}` }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => reloadRef.current(), 250);
      })
      .subscribe();
    return () => { if (timer) clearTimeout(timer); sb.removeChannel(ch); };
  }, [load, table, projectId, fkey, enabled]);

  const insert = async (values: Partial<T> | Partial<T>[]) => {
    const list = (Array.isArray(values) ? values : [values]).map((v) => ({ ...v, project_id: projectId }));
    const { data, error } = await supabaseBrowser().from(table).insert(list).select();
    if (error) throw new Error(error.message);
    await load();
    return data as T[];
  };
  const update = async (id: string, values: Partial<T>) => {
    const { error } = await supabaseBrowser().from(table).update(values as Record<string, unknown>).eq("id", id);
    if (error) throw new Error(error.message);
    await load();
  };
  const remove = async (id: string) => {
    const { error } = await supabaseBrowser().from(table).delete().eq("id", id);
    if (error) throw new Error(error.message);
    await load();
  };
  return { rows, loading, error, reload: load, insert, update, remove };
}
