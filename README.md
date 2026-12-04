# HydroWatch: hydropower project monitoring

HydroWatch lets an owner or developer monitor a hydropower project at every stage, from feasibility to operation, in real time. The owner, contractors, consultants, lenders and government each get a role that controls what they can see and change.

Stack: **Next.js 16** (App Router) · **Supabase** (Postgres, Auth, Row-Level Security, Realtime, Storage) · **Tailwind CSS 4** · **Recharts** · deployed on **Vercel**.

## What it covers

| Stage | Modules |
|---|---|
| **Overview** | Live dashboard showing overall and per-phase progress, SPI, forecast completion against the PPA's RCOD, the S-curve, a "needs attention" list, the underground summary, today's site reports and the latest changes. Also messages (channels with presence and attachments), tasks and instructions (acknowledge → update → submit → verify, or send back), and decisions (approve, approve with changes, reject, or ask for more information). |
| **Pre-construction** | Lifecycle with 15 gated stages and about 75 standard Nepal steps (company, survey licence, studies, IEE/EIA, connection agreement & PPA, generation licence, land & forest, financial closure, procurement, mobilisation). Also the permits register with expiry alerts and land acquisition (kitta, compensation, registration). |
| **Construction** | Progress for every measurable activity by discipline: civil headworks, underground, powerhouse, hydro-mechanical, electromechanical and transmission. Each activity has planned against actual quantities, photo evidence and CSV export. **Tunnel, shafts & penstock** has front-wise faces, a linear chainage diagram (excavation, rock bolt, shotcrete and lining lanes), advance rates, breakthrough forecasts and the daily log. Also stoppages and delays (cause, responsibility, open items), daily site reports, health and safety, and the risk register. |
| **Testing & commissioning** | Tests per system from dry tests to the reliability run, with witness, result and punch items. |
| **Operation** | Daily generation against contract energy, plant factor, availability, outages, estimated revenue and charts. Also maintenance work orders. |
| **Commercial** (finance access only) | Contracts and variations, payment certificates, budget against committed and spent, funding and drawdowns. |
| **Governance** | Documents (private storage with signed links), team and access, an audit log that the database writes itself with before and after values, and project settings. |

Every list updates live for everyone through Supabase Realtime.

## Roles and access (enforced in Postgres by RLS)

| Role | Can do |
|---|---|
| Owner | Everything, including deleting the project and transferring ownership |
| Owner's PM / admin | Everything except deleting the project; decides; manages the team |
| Consultant, contractor | Record progress, reports, stoppages, tests and documents; raise decisions; work on tasks |
| Lender | Read everything including finance; send messages; raise tasks |
| Government / regulator | Read progress, permits and reports; send messages; raise tasks |
| Viewer | Read only |

Finance registers are visible only to owners, admins, lenders and members given "finance access". Decisions can be decided only by an owner or admin, and a database trigger enforces this.

## Set up

### 1. Database (once)
1. Open your Supabase project, then **SQL Editor**, then **New query**.
2. Paste all of [`supabase/migrations/0001_schema.sql`](supabase/migrations/0001_schema.sql) and click **Run**. You can run it again safely.
3. Go to **Authentication → URL Configuration**. Set **Site URL** to your Vercel URL and add `https://<your-app>.vercel.app/auth/callback` (and `http://localhost:3000/auth/callback`) to **Redirect URLs**.

The script only adds new tables. It doesn't touch any existing tables, such as the legacy `workspace_state`.

### 2. Run locally
```powershell
copy .env.example .env.local   # then fill in the two values
npm install
npm run dev
```
Open http://localhost:3000, create an account, then click **Create demo project** to see every module filled with realistic sample data.

### 3. Deploy to Vercel
Import this GitHub repo at https://vercel.com/new. Add the environment variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the anon or publishable key), then deploy.

Both variables are safe to put in the browser. Never put the `service_role` key in this app or in Git.

## Project layout
```
supabase/migrations/0001_schema.sql   tables, RLS policies, triggers (audit, decision guard), RPCs, storage bucket
src/proxy.ts                          session refresh + auth gate
src/lib/catalog.ts                    lifecycle stages, WBS templates, roles, stoppage causes
src/lib/registers.ts                  config-driven registers (permits, land, HSE, contracts …)
src/lib/progress.ts                   progress roll-up, SPI, S-curve, tunnel face state
src/lib/seed.ts                       standard steps + demo project data
src/app/p/[id]/…                      project modules
legacy/                               the earlier single-page HPMS app (kept for reference)
```

## Notes
- Amounts are in the unit you choose in Project settings (the default is NPR million).
- Planned % assumes linear progress between an activity's planned start and finish. SPI is the weighted actual % divided by the planned %. The forecast completion is the planned duration divided by the SPI.
- Regulations change, so check the lifecycle steps against the current Electricity Act and Regulation, EPA 2076 / EPR 2077, Forest Act 2076 and the SEBON directives, then edit them to match.
