"use client";
import { useRouter } from "next/navigation";
import { useProject } from "@/components/project-context";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PHASES } from "@/lib/catalog";
import { RecordForm } from "@/components/record-form";
import { PageHeader } from "@/components/ui";
import type { Field } from "@/lib/registers";
import { useState } from "react";

const FIELDS: Field[] = [
  { key: "name", label: "Project name", required: true },
  { key: "code", label: "Project code" },
  { key: "current_phase", label: "Current phase", type: "select", options: PHASES.map((p) => p.key), required: true },
  { key: "scheme_type", label: "Scheme", type: "select", options: ["Run-of-river", "Peaking run-of-river", "Storage", "Pumped storage", "Small / micro hydro"] },
  { key: "capacity_mw", label: "Installed capacity (MW)", type: "number" },
  { key: "design_discharge_m3s", label: "Design discharge (m³/s)", type: "number" },
  { key: "gross_head_m", label: "Gross head (m)", type: "number" },
  { key: "annual_energy_gwh", label: "Annual energy (GWh)", type: "number" },
  { key: "river", label: "River" },
  { key: "location", label: "Location" },
  { key: "construction_start", label: "Construction start", type: "date" },
  { key: "rcod", label: "Required COD (PPA)", type: "date" },
  { key: "ppa_rate", label: "PPA rate (per kWh)", type: "number" },
  { key: "penalty_per_day", label: "PPA delay penalty per day", type: "number" },
  { key: "project_cost", label: "Project cost", type: "number" },
  { key: "currency", label: "Amounts in", def: "NPR million" },
  { key: "description", label: "Description", type: "textarea" },
];

export default function SettingsPage() {
  const { project, setProject, canManage, role } = useProject();
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Project settings" sub="Key project data used across dashboards: capacity for plant factor, RCOD for the COD forecast, PPA rate for revenue." />
      <div className="card p-4">
        {canManage ? (
          <RecordForm fields={FIELDS} row={project} submitLabel={saved ? "Saved ✓" : "Save settings"} onCancel={() => router.back()}
            onSubmit={async (v) => {
              const { data, error } = await supabaseBrowser().from("projects").update(v).eq("id", project.id).select().single();
              if (error) throw error;
              setProject(data); setSaved(true); setTimeout(() => setSaved(false), 2000); router.refresh();
            }} />
        ) : <p className="muted">Only the owner or project manager can change settings.</p>}
      </div>
      {role === "owner" ? (
        <div className="card mt-6 border-red-200 p-4">
          <div className="card-t text-red-700">Delete project</div>
          <p className="muted mb-3">Deletes the project and every record in it for all members. This can&apos;t be undone.</p>
          <button className="btn btn-danger" onClick={async () => {
            if (prompt(`Type the project name to delete it:\n${project.name}`) !== project.name) return;
            const { error } = await supabaseBrowser().from("projects").delete().eq("id", project.id);
            if (error) alert(error.message); else router.push("/projects");
          }}>Delete this project</button>
        </div>
      ) : null}
    </div>
  );
}
