"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useState } from "react";
import { useProject } from "./project-context";
import { ROLE_LABEL } from "@/lib/catalog";
import { phaseLabel } from "@/lib/catalog";
import { supabaseBrowser } from "@/lib/supabase/client";

type Item = { href: string; label: string; finance?: boolean };
const NAV: { group: string; items: Item[] }[] = [
  { group: "Overview", items: [
    { href: "", label: "Dashboard" },
    { href: "/reporting", label: "Bank & progress reporting" },
    { href: "/messages", label: "Messages" },
    { href: "/correspondence", label: "Correspondence (letters)" },
    { href: "/tasks", label: "Tasks & instructions" },
    { href: "/decisions", label: "Decisions" },
  ]},
  { group: "Pre-construction", items: [
    { href: "/lifecycle", label: "Lifecycle & approvals" },
    { href: "/r/permits", label: "Permits & approvals" },
    { href: "/r/land", label: "Land acquisition" },
  ]},
  { group: "Construction", items: [
    { href: "/progress", label: "Progress (all works)" },
    { href: "/schedule", label: "Schedule & milestones" },
    { href: "/drawings", label: "IFC drawings" },
    { href: "/underground", label: "Tunnel, shafts & penstock" },
    { href: "/stoppages", label: "Stoppages & delays" },
    { href: "/r/reports", label: "Daily site reports" },
    { href: "/r/hse", label: "Health & safety" },
    { href: "/r/risks", label: "Risk register" },
  ]},
  { group: "Commissioning", items: [{ href: "/r/commissioning", label: "Testing & commissioning" }] },
  { group: "Operation", items: [
    { href: "/operation", label: "Generation & performance" },
    { href: "/r/maintenance", label: "Maintenance" },
  ]},
  { group: "Commercial", items: [
    { href: "/r/contracts", label: "Contracts", finance: true },
    { href: "/r/payments", label: "Payment certificates", finance: true },
    { href: "/r/budget", label: "Budget & cost", finance: true },
    { href: "/r/funding", label: "Funding", finance: true },
    { href: "/r/finsnap", label: "Expenditure history", finance: true },
  ]},
  { group: "Governance", items: [
    { href: "/documents", label: "Documents" },
    { href: "/team", label: "Team & access" },
    { href: "/activity", label: "Activity log" },
    { href: "/settings", label: "Project settings" },
  ]},
];

export function Shell({ children }: { children: ReactNode }) {
  const { project, role, canFinance } = useProject();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const base = `/p/${project.id}`;

  const signOut = async () => {
    await supabaseBrowser().auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const nav = (
    <nav className="space-y-4 px-3 py-4 text-sm">
      {NAV.map((g) => (
        <div key={g.group}>
          <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-100/60">{g.group}</div>
          {g.items.filter((i) => !i.finance || canFinance).map((i) => {
            const href = base + i.href;
            const active = i.href === "" ? path === base : path.startsWith(href);
            return (
              <Link key={i.href} href={href} onClick={() => setOpen(false)}
                className={`block rounded-md px-2 py-1.5 ${active ? "bg-white/15 font-medium text-white" : "text-brand-50/80 hover:bg-white/10 hover:text-white"}`}>
                {i.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 transform overflow-y-auto bg-brand-900 transition lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="border-b border-white/10 px-5 py-4">
          <Link href="/projects" className="text-xs text-brand-100/70 hover:text-white">← All projects</Link>
          <div className="mt-1 font-semibold leading-tight text-white">{project.name}</div>
          <div className="mt-1 text-xs text-brand-100/70">
            {project.capacity_mw ? `${project.capacity_mw} MW · ` : ""}{phaseLabel(project.current_phase)}
          </div>
        </div>
        {nav}
      </aside>
      {open ? <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} /> : null}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <button className="btn btn-sm lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">☰</button>
          <span className="flex items-center gap-2 text-sm font-semibold text-brand-700">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" title="Live" /> HydroWatch
          </span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-slate-500 sm:inline">{ROLE_LABEL[role]}</span>
          <button className="btn btn-sm" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
