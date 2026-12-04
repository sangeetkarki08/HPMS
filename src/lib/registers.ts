import { STOP_CATEGORIES } from "./catalog";
import { daysBetween, today } from "./util";
import type { Row } from "./hooks";

export type FieldType = "text" | "textarea" | "number" | "date" | "select" | "checkbox" | "ref" | "file";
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
  /** select fields offered as quick filters above the table */
  filters?: string[];
  /** storage folder for file fields; a function can route confidential rows elsewhere */
  fileFolder?: (r: Record<string, any>) => string;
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
      { key: "category", label: "Group (bank head)" },
      { key: "cost_head", label: "Cost head", required: true },
      { key: "budget", label: "Budget", type: "number" },
      { key: "committed", label: "Committed (contract value)", type: "number" },
      { key: "spent", label: "Spent (expenses)", type: "number" },
      { key: "advance", label: "Advances paid", type: "number" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
    filters: ["category"],
    flag: (r) => (Number(r.committed) > Number(r.budget) || Number(r.spent) + Number(r.advance) > Number(r.budget) ? "red" : null),
    kpis: (rows) => {
      const b = s(rows, "budget"), used = s(rows, "spent") + s(rows, "advance");
      return [
        { label: "Budget", value: money(b) },
        { label: "Spent + advances", value: money(used), tone: "green" },
        { label: "Financial progress", value: b ? `${((used / b) * 100).toFixed(2)}%` : "–" },
        { label: "Over budget heads", value: n(rows, (r) => Number(r.spent) + Number(r.advance) > Number(r.budget)), tone: "red" },
      ];
    },
  },
  {
    key: "funding", table: "funding_sources", title: "Funding & drawdowns", group: "Commercial", finance: true,
    blurb: "Equity and debt sources, committed and drawn.",
    order: "source", ascending: true,
    fields: [
      { key: "source", label: "Source", required: true },
      { key: "kind", label: "Type", type: "select", options: ["Equity", "Debt", "IPO", "Grant"], def: "Debt" },
      { key: "lender", label: "Bank / lender(s)" },
      { key: "committed", label: "Committed / sanctioned", type: "number" },
      { key: "drawn", label: "Drawn to date", type: "number" },
      { key: "as_of", label: "As of", type: "date" },
      { key: "interest_pct", label: "Interest %", type: "number" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
    kpis: (rows) => {
      const dd = s(rows.filter((r) => r.kind === "Debt"), "drawn"), de = s(rows.filter((r) => r.kind !== "Debt"), "drawn");
      return [
        { label: "Committed", value: money(s(rows, "committed")) },
        { label: "Drawn", value: money(dd + de), tone: "green" },
        { label: "Drawn debt : equity", value: dd + de ? `${((dd / (dd + de)) * 100).toFixed(1)} : ${((de / (dd + de)) * 100).toFixed(1)}` : "–" },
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

export const CORR_CATEGORIES = ["Claim / EoT", "Instruction / site order", "Payment / IPC", "Approval request", "Approval / consent", "Notice", "Variation", "Force majeure", "Drawing / design", "Meeting / minutes", "Loan / disbursement", "Insurance", "Permit / licence", "General"];
export const PARTY_TYPES = ["Contractor", "Consultant", "Bank / lender", "Government / regulator", "NEA / grid", "Supplier", "Insurance", "Community / local", "Other"];
export const DRAWING_AREAS = ["General layout", "Headworks", "Waterways – HRT", "Waterways – Adits", "Waterways – Pressure shaft / penstock", "Waterways – Anchor blocks", "Surge shaft", "Powerhouse & switchyard", "Temporary works", "Access & ropeway", "Hydromechanical", "Electromechanical", "Transmission line", "Standard details", "Other"];

REGISTERS.push(
  {
    key: "correspondence", table: "correspondence", title: "Correspondence", group: "Communication",
    blurb: "Letters in and out with contractors, consultant, banks, government and others: reference, dates, reply due and the scanned letter.",
    order: "letter_date",
    filters: ["direction", "party_type", "category", "status"],
    fileFolder: (r) => (r.confidential ? "confidential/letters" : "letters"),
    fields: [
      { key: "letter_date", label: "Letter date", type: "date", required: true, def: "today" },
      { key: "direction", label: "In / out", type: "select", options: ["Incoming", "Outgoing"], required: true, def: "Incoming" },
      { key: "party_type", label: "Party type", type: "select", options: PARTY_TYPES },
      { key: "party", label: "From / to (organisation)", required: true },
      { key: "ref_no", label: "Reference no." },
      { key: "subject", label: "Subject", required: true },
      { key: "category", label: "Category", type: "select", options: CORR_CATEGORIES },
      { key: "received_on", label: "Received / sent on", type: "date", table: false },
      { key: "reply_required", label: "Reply required", type: "checkbox", table: false },
      { key: "reply_due", label: "Reply due", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Open", "Awaiting reply", "Replied", "Closed", "For information"], def: "Open" },
      { key: "replied_on", label: "Replied on", type: "date", table: false },
      { key: "reply_ref", label: "Reply reference", table: false },
      { key: "confidential", label: "Confidential (owner & finance only)", type: "checkbox", table: false },
      { key: "attachment", label: "Scanned letter", type: "file" },
      { key: "summary", label: "Summary", type: "textarea" },
      { key: "action_taken", label: "Action / response", type: "textarea" },
    ],
    flag: (r) => (r.reply_required && !["Replied", "Closed"].includes(r.status) && r.reply_due ? (r.reply_due < today() ? "red" : daysBetween(today(), r.reply_due) <= 3 ? "amber" : null) : null),
    kpis: (rows) => [
      { label: "Incoming", value: n(rows, (r) => r.direction === "Incoming") },
      { label: "Outgoing", value: n(rows, (r) => r.direction === "Outgoing") },
      { label: "Awaiting reply", value: n(rows, (r) => r.reply_required && !["Replied", "Closed"].includes(r.status)), tone: "amber" },
      { label: "Reply overdue", value: n(rows, (r) => r.reply_required && !["Replied", "Closed"].includes(r.status) && r.reply_due && r.reply_due < today()), tone: "red" },
    ],
  },
  {
    key: "drawings", table: "drawings", title: "IFC drawings", group: "Design",
    blurb: "Issued-for-construction drawings and transmittals received from the design consultant, by area, with revision and status.",
    order: "issued_on",
    filters: ["area", "discipline", "stage"],
    fileFolder: () => "drawings",
    fields: [
      { key: "transmittal_no", label: "IFC / transmittal no.", required: true },
      { key: "title", label: "Title", required: true },
      { key: "area", label: "Area", type: "select", options: DRAWING_AREAS },
      { key: "discipline", label: "Discipline", type: "select", options: ["Civil", "Hydromechanical", "Electromechanical", "Transmission", "Temporary works"] },
      { key: "drawing_nos", label: "Drawing nos.", table: false },
      { key: "revision", label: "Rev." },
      { key: "stage", label: "Status", type: "select", options: ["Issued for construction", "For information", "For approval", "Approved", "Comments issued", "Superseded", "As-built"], def: "Issued for construction" },
      { key: "issued_by", label: "Issued by", table: false },
      { key: "issued_on", label: "Issued on", type: "date" },
      { key: "received_on", label: "Received at site", type: "date", table: false },
      { key: "attachment", label: "Drawing / transmittal file", type: "file" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
    flag: (r) => (r.stage === "Superseded" ? "amber" : null),
    kpis: (rows) => [
      { label: "IFC packages", value: String(rows.length) },
      { label: "Issued last 90 days", value: n(rows, (r) => r.issued_on && daysBetween(r.issued_on, today()) <= 90), tone: "green" },
      { label: "Superseded", value: n(rows, (r) => r.stage === "Superseded"), tone: "amber" },
      { label: "Awaiting approval", value: n(rows, (r) => ["For approval", "Comments issued"].includes(r.stage)), tone: "amber" },
    ],
  },
  {
    key: "milestones", table: "schedule_milestones", title: "Key dates & milestones", group: "Schedule",
    blurb: "Contract, approval, financing and construction milestones with baseline, forecast and actual dates (RCOD tracking included).",
    order: "baseline_date", ascending: true,
    filters: ["category", "status"],
    fields: [
      { key: "name", label: "Milestone", required: true },
      { key: "category", label: "Category", type: "select", options: ["Approval", "Contract", "Financial", "Construction", "RCOD / COD", "Commissioning", "Other"] },
      { key: "site", label: "Site / package" },
      { key: "baseline_date", label: "Baseline / original", type: "date" },
      { key: "forecast_date", label: "Forecast", type: "date" },
      { key: "actual_date", label: "Actual", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Planned", "On track", "At risk", "Delayed", "Achieved"], def: "Planned" },
      { key: "responsible", label: "Responsible" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
    flag: (r) => (r.actual_date ? null : (r.forecast_date ?? r.baseline_date) && (r.forecast_date ?? r.baseline_date) < today() ? "red" : r.status === "At risk" || r.status === "Delayed" ? "amber" : null),
    kpis: (rows) => [
      { label: "Achieved", value: n(rows, (r) => !!r.actual_date), tone: "green" },
      { label: "Next 90 days", value: n(rows, (r) => !r.actual_date && !!(r.forecast_date ?? r.baseline_date) && daysBetween(today(), r.forecast_date ?? r.baseline_date) >= 0 && daysBetween(today(), r.forecast_date ?? r.baseline_date) <= 90) },
      { label: "Overdue / delayed", value: n(rows, (r) => !r.actual_date && (((r.forecast_date ?? r.baseline_date) ?? "9999") < today() || r.status === "Delayed")), tone: "red" },
    ],
  },
  {
    key: "reported", table: "progress_reports", title: "Reported progress", group: "Reporting",
    blurb: "Official workstream percentages as reported to the bank, board or NEA in each period's report.",
    order: "as_of",
    filters: ["basis", "workstream"],
    fields: [
      { key: "as_of", label: "As of", type: "date", required: true },
      { key: "period_label", label: "Period (e.g. Mangsir 2083)" },
      { key: "basis", label: "Report", type: "select", options: ["Bank presentation", "Monthly review", "NEA / DoED"], def: "Bank presentation", required: true },
      { key: "workstream", label: "Workstream", type: "select", options: ["Overall", "Infrastructure", "Civil", "Hydro-mechanical", "Electro-mechanical", "Transmission line"], required: true },
      { key: "physical_pct", label: "Physical %", type: "number" },
      { key: "financial_pct", label: "Financial %", type: "number" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
  },
  {
    key: "finsnap", table: "financial_snapshots", title: "Expenditure & drawdown history", group: "Commercial", finance: true,
    blurb: "Cumulative expenditure (incl. advances), loan and equity drawn at each reporting date.",
    order: "as_of",
    fields: [
      { key: "as_of", label: "As of", type: "date", required: true },
      { key: "period_label", label: "Period" },
      { key: "spent", label: "Cumulative spent + advances", type: "number", required: true },
      { key: "loan_drawn", label: "Loan drawn", type: "number" },
      { key: "equity_drawn", label: "Equity drawn", type: "number" },
      { key: "remarks", label: "Remarks", type: "textarea" },
    ],
  },
);

export const registerByKey = (k: string) => REGISTERS.find((r) => r.key === k);
