-- Correspondence register, IFC / drawing register, schedule milestones, reported progress and
-- financial snapshots for bank reporting. Budget lines gain advances; funding sources gain lender details.

create table if not exists public.correspondence (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  direction text not null default 'Incoming',      -- Incoming | Outgoing
  party_type text,                                  -- Contractor | Consultant | Bank / lender | Government | Supplier | Insurance | Community | Other
  party text not null,                              -- e.g. High Himal Jade Infra JV, Laxmi Sunrise Bank, DoED
  ref_no text,
  letter_date date not null default current_date,
  received_on date,
  subject text not null,
  category text,                                    -- Claim / EoT, Instruction / site order, Payment / IPC, Approval, Notice, Variation, Force majeure, Drawing / design, General
  reply_required boolean not null default false,
  reply_due date,
  replied_on date,
  reply_ref text,
  status text not null default 'Open',              -- Open | Awaiting reply | Replied | Closed | For information
  confidential boolean not null default false,      -- visible only to owner/admin and members with finance access
  attachment text,                                  -- storage path in project-files
  summary text,
  action_taken text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.drawings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  transmittal_no text not null,                     -- e.g. IFC-043 / DTF no.
  title text not null,
  area text,                                        -- Headworks, Waterways – HRT, Powerhouse & switchyard …
  discipline text,                                  -- Civil | Hydromechanical | Electromechanical | Transmission | Temporary works
  drawing_nos text,
  revision text,
  stage text not null default 'Issued for construction', -- Issued for construction | For approval | Approved | Comments issued | Superseded | As-built
  issued_by text,
  issued_on date,
  received_on date,
  attachment text,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.schedule_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  category text,                                    -- Approval | Contract | Financial | Construction | RCOD / COD | Commissioning | Other
  site text,
  baseline_date date,
  forecast_date date,
  actual_date date,
  status text not null default 'Planned',           -- Planned | On track | At risk | Delayed | Achieved
  responsible text,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Progress as reported to the bank / board (official workstream percentages per report).
create table if not exists public.progress_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  as_of date not null,
  period_label text,                                -- e.g. Mangsir 2083
  basis text not null default 'Bank presentation',  -- Bank presentation | Monthly review | NEA / DoED
  workstream text not null,                         -- Overall | Infrastructure | Civil | Hydro-mechanical | Electro-mechanical | Transmission line
  physical_pct numeric,
  financial_pct numeric,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Cumulative money position at a date (finance access only).
create table if not exists public.financial_snapshots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  as_of date not null,
  period_label text,
  spent numeric not null default 0,                 -- cumulative expenditure incl. advances
  loan_drawn numeric,
  equity_drawn numeric,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

alter table public.budget_lines add column if not exists advance numeric not null default 0;
alter table public.budget_lines add column if not exists category text;
alter table public.budget_lines add column if not exists remarks text;
alter table public.funding_sources add column if not exists lender text;
alter table public.funding_sources add column if not exists as_of date;
alter table public.funding_sources add column if not exists remarks text;

create index if not exists idx_corr_proj on public.correspondence(project_id, letter_date desc);
create index if not exists idx_drawings_proj on public.drawings(project_id, issued_on desc);
create index if not exists idx_progress_reports on public.progress_reports(project_id, as_of);

do $$
declare
  t text;
  ops text[] := array['correspondence','drawings','schedule_milestones','progress_reports'];
  fin text[] := array['financial_snapshots'];
begin
  foreach t in array ops || fin loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop trigger if exists trg_touch on public.%I', t);
    execute format('create trigger trg_touch before update on public.%I for each row execute function public.touch_updated_at()', t);
    execute format('drop trigger if exists trg_audit on public.%I', t);
    execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.write_audit()', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t); exception when others then null; end;
    execute format('drop policy if exists sel on public.%I', t);
    execute format('drop policy if exists ins on public.%I', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('drop policy if exists del on public.%I', t);
  end loop;
  foreach t in array ops loop
    execute format('create policy sel on public.%I for select using (public.is_member(project_id))', t);
    execute format('create policy ins on public.%I for insert with check (public.can_write(project_id))', t);
    execute format('create policy upd on public.%I for update using (public.can_write(project_id)) with check (public.can_write(project_id))', t);
    execute format('create policy del on public.%I for delete using (public.can_manage(project_id) or (public.can_write(project_id) and created_by = auth.uid()))', t);
  end loop;
  foreach t in array fin loop
    execute format('create policy sel on public.%I for select using (public.can_finance(project_id))', t);
    execute format('create policy ins on public.%I for insert with check (public.can_finance(project_id) and public.can_write(project_id))', t);
    execute format('create policy upd on public.%I for update using (public.can_finance(project_id) and public.can_write(project_id))', t);
    execute format('create policy del on public.%I for delete using (public.can_manage(project_id))', t);
  end loop;
end $$;

-- Confidential letters (e.g. with the bank) are hidden from contractors, consultants and viewers.
drop policy if exists sel on public.correspondence;
create policy sel on public.correspondence for select
  using (public.is_member(project_id) and (not confidential or public.can_finance(project_id) or public.can_manage(project_id)));
drop policy if exists upd on public.correspondence;
create policy upd on public.correspondence for update
  using (public.can_write(project_id) and (not confidential or public.can_finance(project_id) or public.can_manage(project_id)))
  with check (public.can_write(project_id));

-- Files under <project>/confidential/… follow the same rule.
drop policy if exists "pf read" on storage.objects;
create policy "pf read" on storage.objects for select
  using (bucket_id = 'project-files' and public.is_member(public.path_project(name))
         and (split_part(name, '/', 2) <> 'confidential' or public.can_finance(public.path_project(name)) or public.can_manage(public.path_project(name))));
