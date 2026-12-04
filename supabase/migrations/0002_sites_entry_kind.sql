-- Site fronts and opening-balance entries.
-- entry_kind: 'daily' entries count towards advance rates, period charts and forecasts;
-- 'opening' (progress done before records start) and 'adjustment' (catch-up to a till-date figure)
-- count towards totals only, so a lump sum never shows up as one day's or one week's advance.

alter table public.ug_entries add column if not exists entry_kind text not null default 'daily';
do $$ begin
  alter table public.ug_entries add constraint ug_entries_kind_chk check (entry_kind in ('daily', 'opening', 'adjustment'));
exception when duplicate_object then null; end $$;

-- Site / front a face or activity belongs to (e.g. "Outlet portal", "Adit 1", "Headworks", "Powerhouse").
alter table public.ug_faces add column if not exists site text;
alter table public.wbs_items add column if not exists site text;
