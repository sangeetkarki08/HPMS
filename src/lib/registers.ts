import { STOP_CATEGORIES } from "./catalog";
import { daysBetween, today } from "./util";
import type { Row } from "./hooks";

export type FieldType = "text" | "textarea" | "number" | "date" | "select" | "checkbox" | "ref";
export type Field = {
  key: string;
  label: string;
  type?: FieldType;
  options?: string[];
  required?: boolean;
  table?: boolean;       // show as a column (default true for non-textarea)
  ref?: { table: string; label: string }; // for type "ref"
  def?: unknown;
};

export type Register = {
  key: string;
  table: string;
  title: string;
  group: string;
  blurb: string;
  finance?: boolean;
  order?: string;
  ascending?: boolean;
  fields: Field[];
  /** tone for a row: highlight overdue/expiring etc. */
  flag?: (r: Row) => "red" | "amber" | null;
  kpis?: (rows: Row[]) => { label: string; value: string; tone?: string }[];
};

const expiring = (d?: string | null) => (d ? daysBetween(today(), d) : null);
const n = (rows: Row[], f: (r: Row) => boolean) => String(rows.filter(f).length);
const s = (rows: Row[], k: string) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
const money = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 });

export const REGISTERS: Register[] = [
  {
    key: "permits", table: "permits", title: "Permits & approvals", group: "Pre-construction",
    blurb: "Licences, approvals and their validity. Rows turn amber 60 days before expiry and red once expired.",
    order: "expires_on", ascending: true,
    fields: [
      { key: "name", label: "Permit / approval", required: true },
      { key: "authority", label: "Authority" },
      { key: "number", label: "Reference no." },
      { key: "issued_on", label: "Issued", type: "date" },
      { key: "expires_on", label: "Expires", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Pending", "Applied", "Granted", "Renewal due", "Expired"], def: "Pending" },
      { key: "conditions", label: "Conditions / obligations", type: "textarea" },
    ],
    flag: (r) => { const d = expiring(r.expires_on); return d === null ? null : d < 0 ? "red" : d <= 60 ? "amber" : null; },
    kpis: (rows) => [
      { label: "Granted", value: n(rows, (r) => r.status === "Granted"), tone: "green" },
      { label: "Pending / applied", value: n(rows, (r) => ["Pending", "Applied"].includes(r.status)) },
      { label: "Expiring ≤ 60 days", value: n(rows, (r) => { const d = expiring(r.expires_on); return d !== null && d >= 0 && d <= 60; }), tone: "amber" },
      { label: "Expired", value: n(rows, (r) => { const d = expiring(r.expires_on); return d !== null && d < 0; }), tone: "red" },
    ],
  },
  {
    key: "land", table: "land_parcels", title: "Land acquisition", group: "Pre-construction",
    blurb: "Parcels (kitta) required for the project, compensation and registration status.",
    order: "kitta_no", ascending: true,
    fields: [
      { key: "kitta_no", label: "Kitta no.", required: true },
      { key: "owner_name", label: "Owner" },
      { key: "location", label: "Location" },
      { key: "use_for", label: "Used for" },
      { key: "land_type", label: "Type", type: "select", options: ["Private", "Government", "Community forest", "Guthi"], def: "Private" },
      { key: "area_ropani", label: "Area (ropani)", type: "number" },
      { key: "compensation_agreed", label: "Compensation agreed", type: "number" },
      { key: "compensation_paid", label: "Paid", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Identified", "Valued", "Agreed", "Paid", "Registered", "Leased"], def: "Identified" },
    ],
    kpis: (rows) => {
      const area = s(rows, "area_ropani"), got = s(rows.filter((r) => ["Registered", "Leased"].includes(r.status)), "area_ropani");
      return [
        { label: "Parcels", value: String(rows.length) },
        { label: "Area secured", value: `${money(got)} / ${money(area)} ropani`, tone: "green" },
        { label: "Compensation paid", value: `${money(s(rows, "compensation_paid"))} / ${money(s(rows, "compensation_agreed"))}` },
      ];
    },
  },
  {
    key: "reports", table: "daily_reports", title: "Daily site reports", group: "Construction",
    blurb: "One report per team per day: work done, resources, safety, hours lost and help needed from the owner.",
    order: "report_date",
    fields: [
      { key: "report_date", label: "Date", type: "date", required: true, def: "today" },
      { key: "team", label: "Team / site", required: true },
      { key: "weather", label: "Weather", type: "select", options: ["Fair", "Cloudy", "Rain", "Heavy rain", "Snow"] },
      { key: "staff", label: "Staff", type: "number" },
      { key: "labour", label: "Labour", type: "number" },
      { key: "hours_lost", label: "Hours lost", type: "number" },
      { key: "work_done", label: "Work done (with quantities)", type: "textarea" },
      { key: "plan_tomorrow", label: "Plan for tomorrow", type: "textarea" },
      { key: "equipment", label: "Equipment", type: "textarea" },
      { key: "safety", label: "Safety (incidents, near misses)", type: "textarea" },
      { key: "issues", label: "Issues", type: "textarea" },
      { key: "help_needed", label: "Help needed from owner", type: "textarea" },
      { key: "owner_remarks", label: "Owner's remarks", type: "textarea" },
    ],
    flag: (r) => (r.help_needed && !r.owner_remarks ? "amber" : null),
    kpis: (rows) => {
      const t = rows.filter((r) => r.report_date === today());
      return [
        { label: "Reports today", value: String(t.length) },
        { label: "Labour on site today", value: String(s(t, "labour")) },
        { label: "Help requests unanswered", value: n(rows, (r) => !!r.help_needed && !r.owner_remarks), tone: "amber" },
      ];
    },
  },
  {
    key: "hse", table: "hse_incidents", title: "Health, safety & environment", group: "Construction",
    blurb: "Incidents, near misses and environmental events with corrective actions.",
    order: "incident_date",
    fields: [
      { key: "incident_date", label: "Date", type: "date", required: true, def: "today" },
      { key: "site", label: "Site" },
      { key: "kind", label: "Type", type: "select", required: true, options: ["Near miss", "First aid", "Lost time injury", "Fatality", "Environmental", "Property damage"] },
      { key: "persons_affected", label: "Persons", type: "number" },
      { key: "lost_days", label: "Days lost", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Open", "Investigating", "Closed"], def: "Open" },
      { key: "description", label: "What happened", type: "textarea" },
      { key: "corrective_action", label: "Corrective action", type: "textarea" },
    ],
    flag: (r) => (["Lost time injury", "Fatality"].includes(r.kind) ? "red" : r.status !== "Closed" ? "amber" : null),
    kpis: (rows) => {
      const lti = rows.filter((r) => ["Lost time injury", "Fatality"].includes(r.kind)).map((r) => r.incident_date).sort().pop();
      return [
        { label: "Days since last LTI", value: lti ? String(daysBetween(lti, today())) : "No LTI", tone: "green" },
        { label: "Near misses", value: n(rows, (r) => r.kind === "Near miss") },
        { label: "Open", value: n(rows, (r) => r.status !== "Closed"), tone: "amber" },
      ];
    },
  },
  {
    key: "risks", table: "risks", title: "Risk register", group: "Construction",
    blurb: "Project risks scored by likelihood × impact (1–5 each).",
    order: "created_at",
    fields: [
      { key: "title", label: "Risk", required: true },
      { key: "category", label: "Category", type: "select", options: ["Geology", "Hydrology", "Land & social", "Permits", "Finance", "Contractor", "Grid / PPA", "Safety", "Other"] },
      { key: "likelihood", label: "Likelihood (1–5)", type: "number", def: 3 },
      { key: "impact", label: "Impact (1–5)", type: "number", def: 3 },
      { key: "owner_name", label: "Risk owner" },
      { key: "status", label: "Status", type: "select", options: ["Open", "Mitigating", "Closed"], def: "Open" },
      { key: "mitigation", label: "Mitigation", type: "textarea" },
    ],
    flag: (r) => { const sc = (r.likelihood || 0) * (r.impact || 0); return r.status === "Closed" ? null : sc >= 15 ? "red" : sc >= 8 ? "amber" : null; },
    kpis: (rows) => [
      { label: "Open risks", value: n(rows, (r) => r.status !== "Closed") },
      { label: "High (score ≥ 15)", value: n(rows, (r) => r.status !== "Closed" && r.likelihood * r.impact >= 15), tone: "red" },
    ],
  },
  {
    key: "commissioning", table: "commissioning_tests", title: "Testing & commissioning", group: "Commissioning",
    blurb: "Every test per system from dry tests to the reliability run, with witness, result and punch items.",
    order: "planned_date", ascending: true,
    fields: [
      { key: "system", label: "System", required: true },
      { key: "test_name", label: "Test", required: true },
      { key: "test_type", label: "Stage", type: "select", options: ["Pre-commissioning (dry)", "Wet test", "Synchronisation", "Load test", "Reliability run"] },
      { key: "planned_date", label: "Planned", type: "date" },
      { key: "done_date", label: "Done", type: "date" },
      { key: "witness", label: "Witness" },
      { key: "result", label: "Result", type: "select", options: ["Pending", "Passed", "Failed", "Re-test"], def: "Pending" },
      { key: "punch_items", label: "Punch items", type: "number" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
    flag: (r) => (r.result === "Failed" ? "red" : r.result === "Pending" && r.planned_date && r.planned_date < today() ? "amber" : null),
    kpis: (rows) => [
      { label: "Passed", value: `${n(rows, (r) => r.result === "Passed")} / ${rows.length}`, tone: "green" },
      { label: "Failed / re-test", value: n(rows, (r) => ["Failed", "Re-test"].includes(r.result)), tone: "red" },
      { label: "Open punch items", value: String(s(rows.filter((r) => r.result !== "Passed"), "punch_items")), tone: "amber" },
    ],
  },
  {
    key: "maintenance", table: "maintenance_orders", title: "Maintenance", group: "Operation",
    blurb: "Preventive and corrective work orders for the plant, with downtime and cost.",
    order: "due_date", ascending: true,
    fields: [
      { key: "equipment", label: "Equipment", required: true },
      { key: "kind", label: "Type", type: "select", options: ["Preventive", "Corrective", "Breakdown", "Inspection"], def: "Preventive" },
      { key: "due_date", label: "Due", type: "date" },
      { key: "done_date", label: "Done", type: "date" },
      { key: "downtime_hours", label: "Downtime (h)", type: "number" },
      { key: "cost", label: "Cost", type: "number" },
      { key: "assigned_to", label: "Assigned to" },
      { key: "status", label: "Status", type: "select", options: ["Open", "In progress", "Done", "Deferred"], def: "Open" },
      { key: "description", label: "Description", type: "textarea" },
    ],
    flag: (r) => (r.status !== "Done" && r.due_date && r.due_date < today() ? "red" : null),
    kpis: (rows) => [
      { label: "Open", value: n(rows, (r) => r.status !== "Done") },
      { label: "Overdue", value: n(rows, (r) => r.status !== "Done" && r.due_date && r.due_date < today()), tone: "red" },
      { label: "Downtime (h)", value: money(s(rows, "downtime_hours")) },
    ],
  },
  {
    key: "contracts", table: "contracts", title: "Contracts", group: "Commercial", finance: true,
    blurb: "Contract packages, values, variations and extensions of time.",
    order: "package", ascending: true,
    fields: [
      { key: "package", label: "Package", required: true },
      { key: "contractor", label: "Contractor", required: true },
      { key: "contract_no", label: "Contract no." },
      { key: "original_value", label: "Original value", type: "number" },
      { key: "variations", label: "Approved variations", type: "number" },
      { key: "signed_on", label: "Signed", type: "date" },
      { key: "completion_date", label: "Completion", type: "date" },
      { key: "eot_days", label: "EoT (days)", type: "number" },
      { key: "retention_pct", label: "Retention %", type: "number", def: 5 },
      { key: "status", label: "Status", type: "select", options: ["Active", "Completed", "Suspended", "Terminated"], def: "Active" },
    ],
    kpis: (rows) => [
      { label: "Packages", value: String(rows.length) },
      { label: "Revised contract value", value: money(s(rows, "original_value") + s(rows, "variations")) },
      { label: "Variations", value: money(s(rows, "variations")), tone: "amber" },
    ],
  },
  {
    key: "payments", table: "payment_certificates", title: "Payment certificates (IPC)", group: "Commercial", finance: true,
    blurb: "Interim payment certificates per contract, certified and paid.",
    order: "period_to",
    fields: [
      { key: "contract_id", label: "Contract", type: "ref", ref: { table: "contracts", label: "package" } },
      { key: "ipc_no", label: "IPC no.", required: true },
      { key: "period_to", label: "Period to", type: "date" },
      { key: "gross_amount", label: "Gross", type: "number" },
      { key: "retention", label: "Retention", type: "number" },
      { key: "advance_recovery", label: "Advance recovery", type: "number" },
      { key: "net_payable", label: "Net payable", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Submitted", "Certified", "Paid", "Rejected"], def: "Submitted" },
      { key: "paid_on", label: "Paid on", type: "date" },
    ],
    flag: (r) => (r.status === "Certified" && r.period_to && daysBetween(r.period_to, today()) > 56 ? "amber" : null),
    kpis: (rows) => [
      { label: "Certified (gross)", value: money(s(rows.filter((r) => ["Certified", "Paid"].includes(r.status)), "gross_amount")) },
      { label: "Paid (net)", value: money(s(rows.filter((r) => r.status === "Paid"), "net_payable")), tone: "green" },
      { label: "Awaiting payment", value: money(s(rows.filter((r) => r.status === "Certified"), "net_payable")), tone: "amber" },
    ],
  },
  {
    key: "budget", table: "budget_lines", title: "Budget & cost", group: "Commercial", finance: true,
    blurb: "Budget against commitments and actual spend by cost head.",
    order: "cost_head", ascending: true,
    fields: [
      { key: "cost_head", label: "Cost head", required: true },
      { key: "budget", label: "Budget", type: "number" },
      { key: "committed", label: "Committed", type: "number" },
      { key: "spent", label: "Spent", type: "number" },
    ],
    flag: (r) => (Number(r.committed) > Number(r.budget) ? "red" : null),
    kpis: (rows) => [
      { label: "Budget", value: money(s(rows, "budget")) },
      { label: "Committed", value: money(s(rows, "committed")) },
      { label: "Spent", value: money(s(rows, "spent")), tone: "green" },
      { label: "Over budget heads", value: n(rows, (r) => Number(r.committed) > Number(r.budget)), tone: "red" },
    ],
  },
  {
    key: "funding", table: "funding_sources", title: "Funding & drawdowns", group: "Commercial", finance: true,
    blurb: "Equity and debt sources, committed and drawn.",
    order: "source", ascending: true,
    fields: [
      { key: "source", label: "Source", required: true },
      { key: "kind", label: "Type", type: "select", options: ["Equity", "Debt", "IPO", "Grant"], def: "Debt" },
      { key: "committed", label: "Committed", type: "number" },
      { key: "drawn", label: "Drawn", type: "number" },
      { key: "interest_pct", label: "Interest %", type: "number" },
    ],
    kpis: (rows) => {
      const debt = s(rows.filter((r) => r.kind === "Debt"), "committed"), eq = s(rows.filter((r) => r.kind !== "Debt"), "committed");
      return [
        { label: "Committed", value: money(debt + eq) },
        { label: "Drawn", value: money(s(rows, "drawn")), tone: "green" },
        { label: "Debt : equity", value: debt + eq ? `${Math.round((debt / (debt + eq)) * 100)} : ${Math.round((eq / (debt + eq)) * 100)}` : "–" },
      ];
    },
  },
  {
    key: "stoppages", table: "ug_stoppages", title: "Stoppages & delays", group: "Construction",
    blurb: "Work stoppages per site with cause, hours lost and responsibility (supports extension-of-time claims).",
    order: "stop_date",
    fields: [
      { key: "stop_date", label: "Date", type: "date", required: true, def: "today" },
      { key: "face_id", label: "Face", type: "ref", ref: { table: "ug_faces", label: "name" } },
      { key: "site", label: "Site (if not a face)" },
      { key: "category", label: "Category", type: "select", required: true, options: Object.keys(STOP_CATEGORIES) },
      { key: "cause", label: "Cause", type: "select", options: Object.values(STOP_CATEGORIES).flat() },
      { key: "hours", label: "Hours lost", type: "number", required: true },
      { key: "responsibility", label: "Responsibility", type: "select", options: ["Contractor", "Employer", "Third party", "Force majeure"] },
      { key: "is_open", label: "Still open", type: "checkbox" },
      { key: "action_taken", label: "Action taken", type: "textarea" },
    ],
    flag: (r) => (r.is_open ? "amber" : null),
    kpis: (rows) => [
      { label: "Hours lost", value: money(s(rows, "hours")) },
      { label: "Employer / force majeure hours", value: money(s(rows.filter((r) => ["Employer", "Force majeure"].includes(r.responsibility)), "hours")), tone: "amber" },
      { label: "Open", value: n(rows, (r) => r.is_open), tone: "red" },
    ],
  },
];

export const registerByKey = (k: string) => REGISTERS.find((r) => r.key === k);
