-- HydroWatch: hydropower project monitoring, feasibility to operation.
-- Run once in Supabase → SQL Editor (or `supabase db push`). Idempotent where practical.

create extension if not exists pgcrypto;

-- ───────────────────────── Enums ─────────────────────────
do $$ begin
  create type member_role as enum ('owner','admin','consultant','contractor','lender','government','viewer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type project_phase as enum ('pre_construction','construction','commissioning','operation');
exception when duplicate_object then null; end $$;

-- ───────────────────────── Profiles ─────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  organization text,
  phone text,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Projects & membership ─────────────────────────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  capacity_mw numeric,
  scheme_type text default 'Run-of-river',
  river text,
  location text,
  design_discharge_m3s numeric,
  gross_head_m numeric,
  annual_energy_gwh numeric,
  project_cost numeric,
  currency text default 'NPR million',
  current_phase project_phase not null default 'pre_construction',
  construction_start date,
  rcod date,
  ppa_rate numeric,
  penalty_per_day numeric,
  description text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role member_role not null default 'viewer',
  organization text,
  finance_access boolean not null default false,
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists public.project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  email text not null,
  role member_role not null default 'viewer',
  organization text,
  finance_access boolean not null default false,
  invited_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (project_id, email)
);

-- ───────────────────────── Access helpers ─────────────────────────
create or replace function public.member_role_of(pid uuid)
returns member_role language sql stable security definer set search_path = public as $$
  select role from project_members where project_id = pid and user_id = auth.uid()
$$;

create or replace function public.is_member(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from project_members where project_id = pid and user_id = auth.uid())
$$;

-- can edit operational records (progress, registers, reports)
create or replace function public.can_write(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(member_role_of(pid) in ('owner','admin','consultant','contractor'), false)
$$;

-- owner / owner's project manager
create or replace function public.can_manage(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(member_role_of(pid) in ('owner','admin'), false)
$$;

create or replace function public.can_finance(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from project_members where project_id = pid and user_id = auth.uid()
    and (role in ('owner','admin','lender') or finance_access))
$$;

-- ───────────────────────── Generic record columns ─────────────────────────
-- Every project record table has: id, project_id, created_by, created_at, updated_at.

-- Lifecycle: 15 gated stages from identification to operation (from HydroWatch v3)
create table if not exists public.lifecycle_steps (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage_no int not null,
  stage text not null,
  title text not null,
  authority text,
  is_gate boolean not null default false,
  status text not null default 'Not started',  -- Not started | In progress | Done | Blocked | N/A
  responsible text,
  target_date date,
  done_date date,
  reference text,
  notes text,
  sort int default 0,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Work breakdown: every measurable activity in every phase/discipline
create table if not exists public.wbs_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  phase project_phase not null,
  discipline text not null,       -- Feasibility, Permits, Land, Design, Civil – Headworks, Underground, Electromechanical, Hydromechanical, Transmission, Testing, …
  code text,
  name text not null,
  unit text default '%',
  planned_qty numeric not null default 100,
  weight numeric not null default 1,  -- weight within the project for overall % progress
  planned_start date,
  planned_finish date,
  actual_start date,
  actual_finish date,
  contractor text,
  status text not null default 'Not started',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.progress_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  wbs_item_id uuid not null references public.wbs_items(id) on delete cascade,
  entry_date date not null default current_date,
  qty numeric not null,
  remarks text,
  photo_path text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Underground works (tunnels, shafts, penstock)
create table if not exists public.ug_structures (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null,             -- Headrace tunnel | Tailrace tunnel | Adit | Surge shaft | Pressure shaft | Penstock
  name text not null,
  start_ch numeric not null default 0,
  end_ch numeric not null,
  excavation_dia_m numeric,
  notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.ug_faces (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  structure_id uuid not null references public.ug_structures(id) on delete cascade,
  name text not null,             -- e.g. "Adit 1 – D/S"
  start_ch numeric not null,
  end_ch numeric not null,        -- face advances from start_ch towards end_ch
  planned_finish date,
  contractor text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.ug_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  face_id uuid not null references public.ug_faces(id) on delete cascade,
  entry_date date not null default current_date,
  excavation_m numeric default 0,
  rockbolt_m numeric default 0,
  shotcrete_m numeric default 0,
  lining_m numeric default 0,
  rockbolts_nos numeric default 0,
  shotcrete_m3 numeric default 0,
  concrete_m3 numeric default 0,
  rounds int default 0,
  rock_class text,
  shift text,
  manpower int,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.ug_stoppages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  face_id uuid references public.ug_faces(id) on delete set null,
  site text,
  stop_date date not null default current_date,
  category text not null,         -- Manpower | Material | Equipment | Geology | Weather | Other
  cause text,
  hours numeric not null default 0,
  responsibility text,            -- Contractor | Employer | Third party | Force majeure
  action_taken text,
  is_open boolean not null default false,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Approvals, land, risk, safety
create table if not exists public.permits (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  authority text,
  number text,
  issued_on date,
  expires_on date,
  status text not null default 'Pending',  -- Pending | Applied | Granted | Expired | Renewal due
  conditions text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.land_parcels (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kitta_no text not null,
  owner_name text,
  location text,
  area_ropani numeric,
  use_for text,
  land_type text default 'Private',  -- Private | Government | Community forest | Guthi
  compensation_agreed numeric,
  compensation_paid numeric,
  status text not null default 'Identified',  -- Identified | Valued | Agreed | Paid | Registered | Leased
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.risks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  category text,
  likelihood int default 3,
  impact int default 3,
  owner_name text,
  mitigation text,
  status text not null default 'Open',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.hse_incidents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  incident_date date not null default current_date,
  site text,
  kind text not null,             -- Near miss | First aid | Lost time injury | Fatality | Environmental | Property damage
  description text,
  persons_affected int default 0,
  lost_days numeric default 0,
  corrective_action text,
  status text not null default 'Open',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Testing & commissioning
create table if not exists public.commissioning_tests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  system text not null,           -- Unit 1 turbine, Unit 1 generator, Penstock, 132 kV line, Switchyard …
  test_name text not null,
  test_type text,                 -- Pre-commissioning (dry) | Wet test | Synchronisation | Load test | Reliability run
  planned_date date,
  done_date date,
  witness text,
  result text not null default 'Pending',  -- Pending | Passed | Failed | Re-test
  punch_items int default 0,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Operation
create table if not exists public.generation_readings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  reading_date date not null default current_date,
  unit text not null default 'Plant',
  energy_mwh numeric not null default 0,
  contract_energy_mwh numeric,
  peak_mw numeric,
  discharge_m3s numeric,
  net_head_m numeric,
  running_hours numeric,
  forced_outage_hours numeric default 0,
  planned_outage_hours numeric default 0,
  spill boolean default false,
  remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (project_id, reading_date, unit)
);

create table if not exists public.maintenance_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  equipment text not null,
  kind text not null default 'Preventive',  -- Preventive | Corrective | Breakdown | Inspection
  description text,
  due_date date,
  done_date date,
  downtime_hours numeric default 0,
  cost numeric,
  status text not null default 'Open',
  assigned_to text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Daily site reports
create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  report_date date not null default current_date,
  team text not null,
  weather text,
  work_done text,
  plan_tomorrow text,
  staff int, labour int,
  equipment text,
  safety text,
  hours_lost numeric default 0,
  issues text,
  help_needed text,
  owner_remarks text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Commercial (finance-restricted)
create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  package text not null,          -- Civil & HM, EM, Transmission line, Consultancy …
  contractor text not null,
  contract_no text,
  original_value numeric not null default 0,
  variations numeric not null default 0,
  signed_on date,
  completion_date date,
  eot_days int default 0,
  retention_pct numeric default 5,
  status text not null default 'Active',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.payment_certificates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  contract_id uuid references public.contracts(id) on delete cascade,
  ipc_no text not null,
  period_to date,
  gross_amount numeric not null default 0,
  retention numeric default 0,
  advance_recovery numeric default 0,
  net_payable numeric default 0,
  status text not null default 'Submitted',  -- Submitted | Certified | Paid | Rejected
  paid_on date,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.budget_lines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  cost_head text not null,
  budget numeric not null default 0,
  committed numeric not null default 0,
  spent numeric not null default 0,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.funding_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source text not null,           -- Promoter equity, Consortium loan (lead bank), IPO …
  kind text not null default 'Debt',
  committed numeric not null default 0,
  drawn numeric not null default 0,
  interest_pct numeric,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- Collaboration
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  details text,
  module text,
  priority text not null default 'Normal',   -- Low | Normal | High | Urgent
  assignee uuid references auth.users(id) on delete set null,
  due_date date,
  status text not null default 'Open',       -- Open | Acknowledged | In progress | Blocked | Submitted | Closed | Sent back
  percent int not null default 0,
  evidence text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.task_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  body text not null,
  status text,
  percent int,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  background text,
  options text,
  recommendation text,
  cost_impact numeric,
  time_impact_days int,
  needed_by date,
  status text not null default 'Pending',  -- Pending | Approved | Approved with changes | Rejected | More information needed
  decision_comment text,
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  channel text not null default 'general',
  body text not null check (length(body) between 1 and 8000),
  attachment_path text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  category text,                 -- Drawing, Report, Letter, Permit, Contract, Photo, Minutes, Other
  phase project_phase,
  storage_path text not null,
  size_bytes bigint,
  mime_type text,
  revision text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id bigserial primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  table_name text not null,
  record_id uuid,
  action text not null,
  actor uuid,
  summary text,
  changed jsonb,
  at timestamptz not null default now()
);

-- ───────────────────────── Indexes ─────────────────────────
create index if not exists idx_members_user on public.project_members(user_id);
create index if not exists idx_progress_item on public.progress_entries(wbs_item_id, entry_date);
create index if not exists idx_ug_entries_face on public.ug_entries(face_id, entry_date);
create index if not exists idx_gen_date on public.generation_readings(project_id, reading_date);
create index if not exists idx_messages_chan on public.messages(project_id, channel, created_at);
create index if not exists idx_audit_proj on public.audit_log(project_id, at desc);
create index if not exists idx_tasks_assignee on public.tasks(assignee, status);

-- ───────────────────────── Triggers: updated_at + audit ─────────────────────────
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create or replace function public.write_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb; old_rec jsonb; diff jsonb := '{}'::jsonb; k text; pid uuid; label text;
begin
  if tg_op = 'DELETE' then rec := to_jsonb(old); else rec := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    old_rec := to_jsonb(old);
    for k in select jsonb_object_keys(rec) loop
      if k not in ('updated_at') and (rec -> k) is distinct from (old_rec -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_object('from', old_rec -> k, 'to', rec -> k));
      end if;
    end loop;
    if diff = '{}'::jsonb then return new; end if;
  end if;
  pid := case when tg_table_name = 'projects' then (rec->>'id')::uuid else (rec->>'project_id')::uuid end;
  label := coalesce(rec->>'title', rec->>'name', rec->>'test_name', rec->>'kitta_no', rec->>'ipc_no',
                    rec->>'package', rec->>'equipment', rec->>'team', rec->>'source', rec->>'cost_head', left(rec->>'body', 80), '');
  -- skip audit rows for a project that is being deleted
  if tg_op = 'DELETE' and not exists(select 1 from projects where id = pid) then return old; end if;
  insert into audit_log(project_id, table_name, record_id, action, actor, summary, changed)
  values (pid, tg_table_name, (rec->>'id')::uuid, lower(tg_op), auth.uid(), label,
          case when tg_op = 'UPDATE' then diff else null end);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Apply common policies, triggers and realtime to all record tables.
do $$
declare
  t text;
  ops_tables text[] := array['lifecycle_steps','wbs_items','progress_entries','ug_structures','ug_faces','ug_entries',
    'ug_stoppages','permits','land_parcels','risks','hse_incidents','commissioning_tests','generation_readings',
    'maintenance_orders','daily_reports','documents'];
  fin_tables text[] := array['contracts','payment_certificates','budget_lines','funding_sources'];
  all_tables text[] := ops_tables || fin_tables || array['tasks','task_updates','decisions','messages'];
begin
  foreach t in array all_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop trigger if exists trg_touch on public.%I', t);
    execute format('create trigger trg_touch before update on public.%I for each row execute function public.touch_updated_at()', t);
    if t not in ('messages','task_updates') then
      execute format('drop trigger if exists trg_audit on public.%I', t);
      execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function public.write_audit()', t);
    end if;
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null; end;
  end loop;

  foreach t in array ops_tables loop
    execute format('drop policy if exists sel on public.%I', t);
    execute format('drop policy if exists ins on public.%I', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy sel on public.%I for select using (public.is_member(project_id))', t);
    execute format('create policy ins on public.%I for insert with check (public.can_write(project_id))', t);
    execute format('create policy upd on public.%I for update using (public.can_write(project_id)) with check (public.can_write(project_id))', t);
    execute format('create policy del on public.%I for delete using (public.can_manage(project_id) or (public.can_write(project_id) and created_by = auth.uid()))', t);
  end loop;

  foreach t in array fin_tables loop
    execute format('drop policy if exists sel on public.%I', t);
    execute format('drop policy if exists ins on public.%I', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy sel on public.%I for select using (public.can_finance(project_id))', t);
    execute format('create policy ins on public.%I for insert with check (public.can_finance(project_id) and public.can_write(project_id))', t);
    execute format('create policy upd on public.%I for update using (public.can_finance(project_id) and public.can_write(project_id))', t);
    execute format('create policy del on public.%I for delete using (public.can_manage(project_id))', t);
  end loop;
end $$;

-- Owner's lender/government role can still comment on daily reports? They use messages instead.
-- Daily report owner remarks: managers may edit any report (covered by can_write).

-- Tasks: anyone who can write may issue; the assignee may always update their own task.
drop policy if exists sel on public.tasks; drop policy if exists ins on public.tasks;
drop policy if exists upd on public.tasks; drop policy if exists del on public.tasks;
create policy sel on public.tasks for select using (public.is_member(project_id));
create policy ins on public.tasks for insert with check (public.can_write(project_id) or public.member_role_of(project_id) in ('lender','government'));
create policy upd on public.tasks for update using (public.is_member(project_id) and (assignee = auth.uid() or created_by = auth.uid() or public.can_manage(project_id)));
create policy del on public.tasks for delete using (public.can_manage(project_id) or created_by = auth.uid());

drop policy if exists sel on public.task_updates; drop policy if exists ins on public.task_updates;
create policy sel on public.task_updates for select using (public.is_member(project_id));
create policy ins on public.task_updates for insert with check (public.is_member(project_id) and created_by = auth.uid());

-- Decisions: the team raises them; only owner/admin decide (enforced by trigger below).
drop policy if exists sel on public.decisions; drop policy if exists ins on public.decisions;
drop policy if exists upd on public.decisions; drop policy if exists del on public.decisions;
create policy sel on public.decisions for select using (public.is_member(project_id));
create policy ins on public.decisions for insert with check (public.can_write(project_id));
create policy upd on public.decisions for update using (public.can_manage(project_id) or (created_by = auth.uid() and status = 'Pending'));
create policy del on public.decisions for delete using (public.can_manage(project_id));

create or replace function public.guard_decision() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if not can_manage(new.project_id) then
      raise exception 'Only the owner or the owner''s project manager can decide.';
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_decision on public.decisions;
create trigger trg_guard_decision before update on public.decisions for each row execute function public.guard_decision();

-- Messages: every stakeholder (incl. lenders & government) can talk.
drop policy if exists sel on public.messages; drop policy if exists ins on public.messages;
drop policy if exists upd on public.messages; drop policy if exists del on public.messages;
create policy sel on public.messages for select using (public.is_member(project_id));
create policy ins on public.messages for insert with check (public.is_member(project_id) and created_by = auth.uid());
create policy upd on public.messages for update using (created_by = auth.uid());
create policy del on public.messages for delete using (created_by = auth.uid() or public.can_manage(project_id));

-- Profiles, projects, members, invites, audit
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_invites enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists sel on public.profiles; drop policy if exists upd on public.profiles;
create policy sel on public.profiles for select using (
  id = auth.uid() or exists(
    select 1 from project_members a join project_members b on a.project_id = b.project_id
    where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy upd on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists sel on public.projects; drop policy if exists upd on public.projects; drop policy if exists del on public.projects;
create policy sel on public.projects for select using (public.is_member(id));
create policy upd on public.projects for update using (public.can_manage(id));
create policy del on public.projects for delete using (public.member_role_of(id) = 'owner');
drop trigger if exists trg_touch on public.projects;
create trigger trg_touch before update on public.projects for each row execute function public.touch_updated_at();
drop trigger if exists trg_audit on public.projects;
create trigger trg_audit after update on public.projects for each row execute function public.write_audit();

drop policy if exists sel on public.project_members; drop policy if exists upd on public.project_members; drop policy if exists del on public.project_members;
create policy sel on public.project_members for select using (public.is_member(project_id));
create policy upd on public.project_members for update using (public.can_manage(project_id) and role <> 'owner');
create policy del on public.project_members for delete using ((public.can_manage(project_id) and role <> 'owner') or user_id = auth.uid());

drop policy if exists sel on public.project_invites; drop policy if exists del on public.project_invites;
create policy sel on public.project_invites for select using (public.can_manage(project_id));
create policy del on public.project_invites for delete using (public.can_manage(project_id));

drop policy if exists sel on public.audit_log;
create policy sel on public.audit_log for select using (public.is_member(project_id));

do $$ begin
  alter publication supabase_realtime add table public.project_members;
exception when others then null; end $$;

-- ───────────────────────── RPCs ─────────────────────────
create or replace function public.create_project(p_name text, p_capacity numeric, p_scheme text, p_river text, p_location text)
returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  insert into projects(name, capacity_mw, scheme_type, river, location, created_by)
  values (p_name, p_capacity, coalesce(p_scheme, 'Run-of-river'), p_river, p_location, auth.uid())
  returning id into pid;
  insert into project_members(project_id, user_id, role, finance_access) values (pid, auth.uid(), 'owner', true);
  return pid;
end $$;

-- Add a stakeholder by email. Existing users join at once; others join when they sign up.
create or replace function public.add_member(p_project uuid, p_email text, p_role member_role, p_org text, p_finance boolean)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not can_manage(p_project) then raise exception 'Only the owner or project manager can add members.'; end if;
  if p_role = 'owner' then raise exception 'Use transfer ownership instead.'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is not null then
    insert into project_members(project_id, user_id, role, organization, finance_access)
    values (p_project, uid, p_role, p_org, coalesce(p_finance,false))
    on conflict (project_id, user_id) do update set role = excluded.role, organization = excluded.organization, finance_access = excluded.finance_access;
    return 'added';
  end if;
  insert into project_invites(project_id, email, role, organization, finance_access)
  values (p_project, lower(trim(p_email)), p_role, p_org, coalesce(p_finance,false))
  on conflict (project_id, email) do update set role = excluded.role, organization = excluded.organization, finance_access = excluded.finance_access;
  return 'invited';
end $$;

create or replace function public.transfer_ownership(p_project uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if member_role_of(p_project) <> 'owner' then raise exception 'Only the owner can transfer ownership.'; end if;
  if not exists(select 1 from project_members where project_id = p_project and user_id = p_user) then
    raise exception 'That person is not a member.'; end if;
  update project_members set role = 'admin' where project_id = p_project and user_id = auth.uid();
  update project_members set role = 'owner', finance_access = true where project_id = p_project and user_id = p_user;
end $$;

-- New user: create profile and accept any pending invites.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, email, full_name, organization)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
          new.raw_user_meta_data->>'organization')
  on conflict (id) do nothing;
  insert into project_members(project_id, user_id, role, organization, finance_access)
  select project_id, new.id, role, organization, finance_access from project_invites where lower(email) = lower(new.email)
  on conflict do nothing;
  delete from project_invites where lower(email) = lower(new.email);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ───────────────────────── Storage ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-files', 'project-files', false, 52428800)
on conflict (id) do nothing;

-- Object path: <project_id>/<folder>/<file>
create or replace function public.path_project(p_name text)
returns uuid language sql immutable as $$
  select case when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end
$$;
drop policy if exists "pf read" on storage.objects;
drop policy if exists "pf write" on storage.objects;
drop policy if exists "pf delete" on storage.objects;
create policy "pf read" on storage.objects for select
  using (bucket_id = 'project-files' and public.is_member(public.path_project(name)));
create policy "pf write" on storage.objects for insert
  with check (bucket_id = 'project-files' and public.is_member(public.path_project(name))
              and public.member_role_of(public.path_project(name)) <> 'viewer');
create policy "pf delete" on storage.objects for delete
  using (bucket_id = 'project-files' and (owner = auth.uid() or public.can_manage(public.path_project(name))));
