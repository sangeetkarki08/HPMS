"use client";
import { supabaseBrowser } from "./supabase/client";
import { LIFECYCLE, WBS_TEMPLATE, type Phase } from "./catalog";
import { addDays, today } from "./util";

const sb = () => supabaseBrowser();
async function ins(table: string, rows: Record<string, any>[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb().from(table).insert(rows.slice(i, i + 500));
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}
async function insReturn(table: string, rows: Record<string, any>[]) {
  const { data, error } = await sb().from(table).insert(rows).select();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as any[];
}

export async function seedLifecycle(pid: string) {
  const rows = LIFECYCLE.flatMap((s) => s.steps.map(([title, authority, gate], i) => ({
    project_id: pid, stage_no: s.no, stage: s.stage, title, authority, is_gate: !!gate, sort: i,
  })));
  await ins("lifecycle_steps", rows);
}

/** Add template activities for a phase, spreading planned dates from `start`. */
export async function seedWbs(pid: string, phase: Phase, start: string, months = 36, only?: (discipline: string, name: string) => boolean) {
  const list = WBS_TEMPLATE[phase];
  const span = months * 30;
  const rows = list.flatMap(([discipline, name, unit, qty, weight], i) => {
    if (only && !only(discipline, name)) return [];
    const s = Math.round((i / list.length) * span * 0.45);
    const len = Math.round(span * 0.35 + (i % 5) * span * 0.08);
    return [{ project_id: pid, phase, discipline, name, unit, planned_qty: qty, weight, code: `${phase.slice(0, 2).toUpperCase()}-${String(i + 1).padStart(2, "0")}`,
      planned_start: addDays(start, s), planned_finish: addDays(start, Math.min(span, s + len)) }];
  });
  return insReturn("wbs_items", rows);
}

/** A realistic sample project under construction, for demos and training. */
export async function seedDemo(pid: string) {
  const t = today();
  const conStart = addDays(t, -540);
  await sb().from("projects").update({
    code: "DEMO-HEP", river: "Tamor Khola", location: "Taplejung, Koshi Province", design_discharge_m3s: 24.6, gross_head_m: 286,
    annual_energy_gwh: 312, project_cost: 9850, current_phase: "construction", construction_start: conStart,
    rcod: addDays(t, 420), ppa_rate: 8.4, penalty_per_day: 1.2,
    description: "Sample run-of-river project to explore HydroWatch. Delete it any time.",
  }).eq("id", pid);

  await seedLifecycle(pid);
  const { data: steps } = await sb().from("lifecycle_steps").select("id,stage_no").eq("project_id", pid);
  for (const s of steps ?? []) {
    const st = s.stage_no <= 10 ? "Done" : s.stage_no === 11 ? "In progress" : "Not started";
    await sb().from("lifecycle_steps").update({ status: st, done_date: st === "Done" ? addDays(conStart, -30 * (11 - s.stage_no)) : null }).eq("id", s.id);
  }

  // Pre-construction finished, construction ~45%.
  const pre = await seedWbs(pid, "pre_construction", addDays(conStart, -900), 30);
  const con = await seedWbs(pid, "construction", conStart, 34);
  await seedWbs(pid, "commissioning", addDays(conStart, 34 * 30), 4);
  const entries: any[] = [];
  for (const it of pre) entries.push({ project_id: pid, wbs_item_id: it.id, entry_date: it.planned_finish, qty: it.planned_qty, remarks: "Completed" });
  con.forEach((it, i) => {
    if (it.planned_start > t) return;
    const factor = [0.92, 1.05, 0.78, 0.86, 0.6, 1, 0.7, 1.1, 0.95, 0.5][i % 10];
    const days = Math.min(540, Math.max(0, (new Date(t).getTime() - new Date(it.planned_start).getTime()) / 864e5));
    const span = (new Date(it.planned_finish).getTime() - new Date(it.planned_start).getTime()) / 864e5;
    const target = Math.min(1, days / span) * factor * Number(it.planned_qty);
    const n = Math.max(1, Math.min(18, Math.round(days / 30)));
    for (let k = 1; k <= n; k++) {
      entries.push({ project_id: pid, wbs_item_id: it.id, entry_date: addDays(it.planned_start, Math.round((days * k) / n)), qty: +(target / n).toFixed(2), remarks: k === n ? "Latest monthly measurement" : null });
    }
  });
  await ins("progress_entries", entries);

  // Underground works
  const [hrt, ss, pen] = await insReturn("ug_structures", [
    { project_id: pid, kind: "Headrace tunnel", name: "Headrace tunnel", start_ch: 0, end_ch: 5240, excavation_dia_m: 4.2 },
    { project_id: pid, kind: "Surge shaft", name: "Surge shaft", start_ch: 0, end_ch: 95, excavation_dia_m: 10 },
    { project_id: pid, kind: "Penstock", name: "Surface penstock", start_ch: 0, end_ch: 640 },
  ]);
  const faces = await insReturn("ug_faces", [
    { project_id: pid, structure_id: hrt.id, name: "Inlet – D/S", start_ch: 0, end_ch: 1850, planned_finish: addDays(t, 120), contractor: "Civil contractor" },
    { project_id: pid, structure_id: hrt.id, name: "Adit 1 – U/S", start_ch: 1850, end_ch: 0, planned_finish: addDays(t, 120) },
    { project_id: pid, structure_id: hrt.id, name: "Adit 1 – D/S", start_ch: 1850, end_ch: 3700, planned_finish: addDays(t, 160) },
    { project_id: pid, structure_id: hrt.id, name: "Outlet – U/S", start_ch: 5240, end_ch: 3700, planned_finish: addDays(t, 200) },
    { project_id: pid, structure_id: ss.id, name: "Surge shaft – top down", start_ch: 0, end_ch: 95, planned_finish: addDays(t, 90) },
    { project_id: pid, structure_id: pen.id, name: "Penstock AB1 → AB9", start_ch: 0, end_ch: 640, planned_finish: addDays(t, 240) },
  ]);
  const rates = [3.1, 2.6, 2.9, 3.4, 0.45, 1.2];
  const ug: any[] = [];
  const classes = ["II", "III", "III", "IV", "III", "V"];
  faces.forEach((f, fi) => {
    for (let d = 300; d >= 1; d--) {
      if ((d + fi) % 9 === 0) continue; // rest days / stoppages
      const exc = +(rates[fi] * (0.6 + ((d * 7 + fi * 13) % 10) / 12)).toFixed(1);
      ug.push({ project_id: pid, face_id: f.id, entry_date: addDays(t, -d), excavation_m: exc,
        rockbolt_m: d > 20 ? exc : 0, shotcrete_m: d > 30 ? exc : 0, lining_m: d > 120 && fi < 4 ? +(exc * 0.6).toFixed(1) : 0,
        rockbolts_nos: Math.round(exc * 4), shotcrete_m3: +(exc * 1.6).toFixed(1), rounds: 2, rock_class: classes[(d + fi) % 6],
        shift: d % 2 ? "Day" : "Night", manpower: 22 + (d % 7) });
    }
  });
  await ins("ug_entries", ug);
  const causes: [string, string, string][] = [["Equipment", "Jumbo breakdown", "Contractor"], ["Material", "Explosives not available", "Employer"], ["Manpower", "Strike / bandh", "Force majeure"], ["Equipment", "Power cut / DG failure", "Third party"], ["Geology", "Water ingress", "Employer"], ["Weather", "Monsoon / landslide", "Force majeure"]];
  await ins("ug_stoppages", Array.from({ length: 28 }, (_, i) => {
    const c = causes[i % causes.length];
    return { project_id: pid, face_id: faces[i % 4].id, stop_date: addDays(t, -i * 6 - 1), category: c[0], cause: c[1], responsibility: c[2],
      hours: [6, 12, 24, 4, 18, 36][i % 6], is_open: i < 2, action_taken: i < 2 ? null : "Resolved" };
  }));

  await ins("permits", [
    { project_id: pid, name: "Survey licence", authority: "DoED", number: "SL-071", issued_on: addDays(t, -2400), expires_on: addDays(t, -600), status: "Expired", conditions: "Superseded by generation licence" },
    { project_id: pid, name: "Generation licence", authority: "DoED", number: "GL-2079-114", issued_on: addDays(t, -700), expires_on: addDays(t, 12000), status: "Granted" },
    { project_id: pid, name: "EIA approval", authority: "MoFE", number: "EIA-332", issued_on: addDays(t, -900), status: "Granted", conditions: "Quarterly EMP monitoring report" },
    { project_id: pid, name: "Explosives storage licence", authority: "CDO Taplejung", number: "EXP-22", issued_on: addDays(t, -320), expires_on: addDays(t, 40), status: "Renewal due" },
    { project_id: pid, name: "Forest land use approval", authority: "MoFE", number: "FL-81", issued_on: addDays(t, -650), expires_on: addDays(t, 9000), status: "Granted" },
    { project_id: pid, name: "Work permits — foreign staff", authority: "Department of Labour", issued_on: addDays(t, -340), expires_on: addDays(t, 25), status: "Renewal due" },
  ]);
  await ins("land_parcels", Array.from({ length: 14 }, (_, i) => ({
    project_id: pid, kitta_no: String(410 + i * 7), owner_name: ["Ram B. Limbu", "Sita Rai", "Hari Tamang", "Community forest", "Dil K. Gurung"][i % 5],
    location: ["Headworks", "Adit 1", "Surge shaft", "Powerhouse", "Camp"][i % 5], use_for: ["Weir & intake", "Adit portal", "Surge shaft", "Powerhouse", "Camp"][i % 5],
    land_type: i % 5 === 3 ? "Community forest" : "Private", area_ropani: 4 + (i % 4) * 2.5,
    compensation_agreed: 1.2 + (i % 4) * 0.6, compensation_paid: i < 11 ? 1.2 + (i % 4) * 0.6 : 0,
    status: i < 10 ? "Registered" : i < 11 ? "Paid" : i < 13 ? "Agreed" : "Valued",
  })));
  await ins("risks", [
    { project_id: pid, title: "Poor rock in HRT between Ch 2+400 and 2+900", category: "Geology", likelihood: 4, impact: 4, owner_name: "Design consultant", status: "Mitigating", mitigation: "Probe drilling, steel ribs and forepoling on standby" },
    { project_id: pid, title: "Explosives supply interruption", category: "Permits", likelihood: 3, impact: 4, owner_name: "Owner", status: "Open", mitigation: "Renew storage licence 60 days ahead; second magazine" },
    { project_id: pid, title: "Monsoon landslides on access road", category: "Hydrology", likelihood: 4, impact: 3, status: "Open", mitigation: "Standby excavator at km 12; stockpile 30 days of cement" },
    { project_id: pid, title: "Delay to NEA substation bay", category: "Grid / PPA", likelihood: 3, impact: 5, owner_name: "Owner", status: "Open", mitigation: "Monthly coordination with NEA; escalate via DoED" },
  ]);
  await ins("daily_reports", [0, 1, 2].flatMap((d) => ["Headworks", "Adit 1", "Powerhouse"].map((team, i) => ({
    project_id: pid, report_date: addDays(t, -d), team, weather: d === 1 ? "Rain" : "Fair", staff: 6 + i, labour: 40 + i * 12, hours_lost: d === 1 && i === 0 ? 3 : 0,
    work_done: ["Weir concrete lift 7: 86 m³", "Adit 1 D/S: 2 rounds, 6.2 m, rock class III", "Unit 2 draft tube embedment concrete 42 m³"][i],
    plan_tomorrow: "Continue as per weekly plan", help_needed: d === 0 && i === 1 ? "Approval of revised support class for poor rock zone" : null,
  }))));
  await ins("hse_incidents", [
    { project_id: pid, incident_date: addDays(t, -12), site: "Adit 1", kind: "Near miss", description: "Loose rock fell after scaling", corrective_action: "Additional scaling round mandated", status: "Closed" },
    { project_id: pid, incident_date: addDays(t, -95), site: "Powerhouse", kind: "First aid", persons_affected: 1, description: "Hand cut from rebar", status: "Closed" },
    { project_id: pid, incident_date: addDays(t, -3), site: "Headworks", kind: "Environmental", description: "Turbid water released downstream", corrective_action: "Silt fence repaired", status: "Open" },
  ]);
  await ins("commissioning_tests", [
    ["Unit 1", "Insulation resistance — stator", "Pre-commissioning (dry)", 380], ["Unit 1", "Governor dry test", "Pre-commissioning (dry)", 385],
    ["Unit 1", "Spinning at rated speed", "Wet test", 400], ["Unit 1", "Synchronisation with NEA grid", "Synchronisation", 405],
    ["Unit 1", "Load rejection 25/50/75/100%", "Load test", 410], ["Plant", "72-hour reliability run", "Reliability run", 418],
    ["Penstock", "Hydrostatic pressure test", "Pre-commissioning (dry)", 350], ["132 kV line", "Line energisation", "Wet test", 360],
  ].map(([system, test_name, test_type, d]) => ({ project_id: pid, system, test_name, test_type, planned_date: addDays(t, d as number) })));
  const [civ, em, tl] = await insReturn("contracts", [
    { project_id: pid, package: "Civil & hydro-mechanical", contractor: "Himal Civil JV", contract_no: "CW-01", original_value: 4850, variations: 212, signed_on: addDays(conStart, -60), completion_date: addDays(t, 330), eot_days: 45 },
    { project_id: pid, package: "Electromechanical", contractor: "Andritz-type EM supplier", contract_no: "EM-01", original_value: 2100, variations: 0, signed_on: addDays(conStart, 30), completion_date: addDays(t, 400) },
    { project_id: pid, package: "132 kV transmission line", contractor: "Koshi TL Builders", contract_no: "TL-01", original_value: 640, variations: 35, signed_on: addDays(conStart, 120), completion_date: addDays(t, 300) },
  ]);
  await ins("payment_certificates", Array.from({ length: 12 }, (_, i) => {
    const c = [civ, civ, em, tl][i % 4]; const g = [210, 185, 160, 45][i % 4];
    return { project_id: pid, contract_id: c.id, ipc_no: `IPC-${String(Math.floor(i / 4) + 1).padStart(2, "0")}-${c.contract_no}`, period_to: addDays(t, -30 * (12 - i)),
      gross_amount: g, retention: +(g * 0.05).toFixed(1), advance_recovery: +(g * 0.1).toFixed(1), net_payable: +(g * 0.85).toFixed(1), status: i < 9 ? "Paid" : i < 11 ? "Certified" : "Submitted" };
  }));
  await ins("budget_lines", [
    ["Civil works", 4600, 5062, 2410], ["Hydro-mechanical", 900, 0, 0], ["Electromechanical", 2150, 2100, 640], ["Transmission line", 700, 675, 190],
    ["Land & compensation", 260, 241, 236], ["Engineering & supervision", 380, 360, 205], ["Interest during construction", 610, 0, 280], ["Contingency", 250, 0, 0],
  ].map(([cost_head, budget, committed, spent]) => ({ project_id: pid, cost_head, budget, committed, spent })));
  await ins("funding_sources", [
    { project_id: pid, source: "Promoter equity", kind: "Equity", committed: 2462, drawn: 1950 },
    { project_id: pid, source: "Consortium loan — lead bank", kind: "Debt", committed: 6400, drawn: 2380, interest_pct: 9.5 },
    { project_id: pid, source: "IPO (locals + public)", kind: "IPO", committed: 985, drawn: 0 },
  ]);
}

/** Sample daily generation for the operation page. */
export async function seedGeneration(pid: string, capacityMw = 50) {
  const t = today();
  const rows = Array.from({ length: 180 }, (_, i) => {
    const d = addDays(t, -180 + i);
    const m = new Date(d).getMonth();
    const wet = m >= 5 && m <= 9;
    const cf = wet ? 0.96 : 0.35 + 0.25 * Math.cos(((m - 7) / 12) * 2 * Math.PI) ** 2;
    const fo = i % 37 === 0 ? 6 : 0;
    const peak = +(capacityMw * Math.min(1.02, cf + 0.05)).toFixed(2);
    return { project_id: pid, reading_date: d, unit: "Plant", energy_mwh: +(capacityMw * 24 * cf * (1 - fo / 24)).toFixed(1),
      contract_energy_mwh: +(capacityMw * 24 * (wet ? 0.9 : 0.42)).toFixed(1), peak_mw: peak,
      discharge_m3s: +(24.6 * Math.min(1, cf + 0.08)).toFixed(2), net_head_m: 276, running_hours: 24 - fo, forced_outage_hours: fo, spill: wet };
  });
  await ins("generation_readings", rows);
}
