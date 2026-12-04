// Standard employer-side catalogue for a Nepal hydropower project, carried forward from HydroWatch v3.
// Rules change: check the current Electricity Act/Regulation, EPA 2076 / EPR 2077, Forest Act 2076 and SEBON directives.

export type Phase = "pre_construction" | "construction" | "commissioning" | "operation";

export const PHASES: { key: Phase; label: string; short: string }[] = [
  { key: "pre_construction", label: "Pre-construction", short: "Pre-con" },
  { key: "construction", label: "Construction", short: "Construction" },
  { key: "commissioning", label: "Testing & commissioning", short: "T&C" },
  { key: "operation", label: "Operation", short: "Operation" },
];

export const phaseLabel = (p: string) => PHASES.find((x) => x.key === p)?.label ?? p;

type Step = [title: string, authority: string, gate?: boolean];

export const LIFECYCLE: { no: number; stage: string; phase: Phase; steps: Step[] }[] = [
  { no: 1, stage: "Company & identification", phase: "pre_construction", steps: [
    ["Register the project company (OCR)", "Office of Company Registrar", true],
    ["PAN/VAT registration", "Inland Revenue Office"],
    ["Desk study and site reconnaissance", "Developer"],
    ["Board resolution to pursue the project", "Board", true],
  ]},
  { no: 2, stage: "Survey licence", phase: "pre_construction", steps: [
    ["Apply for survey licence", "DoED"],
    ["Survey licence issued", "DoED", true],
    ["Submit quarterly progress reports to DoED", "DoED"],
    ["Survey licence extension (if needed)", "DoED"],
  ]},
  { no: 3, stage: "Studies & design", phase: "pre_construction", steps: [
    ["Topographic survey of headworks, waterway and powerhouse", "Consultant"],
    ["Hydrological study and flow measurement", "Consultant / DHM"],
    ["Geological and geotechnical investigation (drilling, ERT, seismic)", "Consultant"],
    ["Sediment study", "Consultant"],
    ["Feasibility study report", "Consultant", true],
    ["Feasibility report approval", "DoED", true],
    ["Detailed engineering design and tender drawings", "Consultant"],
    ["Independent design review (lenders' engineer)", "Lenders' engineer"],
  ]},
  { no: 4, stage: "Environment & social", phase: "pre_construction", steps: [
    ["Scoping document and ToR approval", "MoEWRI / MoFE"],
    ["Public hearing", "Developer"],
    ["IEE / EIA report", "Consultant"],
    ["IEE / EIA approval", "MoEWRI / MoFE", true],
    ["Environmental management plan in place", "Developer"],
  ]},
  { no: 5, stage: "Grid connection & PPA", phase: "pre_construction", steps: [
    ["Connection agreement application", "NEA"],
    ["Grid impact study", "NEA / Consultant"],
    ["Connection agreement signed", "NEA", true],
    ["PPA application", "NEA"],
    ["Power purchase agreement signed (RCOD fixed)", "NEA", true],
  ]},
  { no: 6, stage: "Generation licence", phase: "pre_construction", steps: [
    ["Apply for generation licence", "DoED"],
    ["Generation licence issued", "DoED", true],
    ["Licence conditions logged as obligations", "Developer"],
  ]},
  { no: 7, stage: "Land & forest", phase: "pre_construction", steps: [
    ["Land requirement and kitta survey", "Developer / Survey office"],
    ["Compensation determination committee", "CDO / District"],
    ["Private land purchase and registration", "Land Revenue Office", true],
    ["Government land lease", "MoEWRI / Cabinet"],
    ["Forest land use approval", "MoFE / Division Forest Office", true],
    ["Tree enumeration and felling", "Division Forest Office"],
    ["Compensatory plantation", "Developer"],
  ]},
  { no: 8, stage: "Financing & financial closure", phase: "pre_construction", steps: [
    ["Financial model and bankable DPR", "Developer"],
    ["Promoter equity arranged", "Promoters"],
    ["Consortium loan term sheet", "Lead bank"],
    ["Loan agreement signed — financial closure", "Lead bank", true],
    ["Insurance (CAR/EAR) placed", "Insurer"],
  ]},
  { no: 9, stage: "Procurement & contracts", phase: "pre_construction", steps: [
    ["Procurement plan and packaging", "Developer"],
    ["Civil & hydro-mechanical contract awarded", "Developer", true],
    ["Electromechanical contract awarded", "Developer", true],
    ["Transmission line contract awarded", "Developer"],
    ["Construction supervision consultant appointed", "Developer"],
  ]},
  { no: 10, stage: "Pre-construction & mobilisation", phase: "pre_construction", steps: [
    ["Access road construction", "Contractor"],
    ["Camp and construction power", "Contractor"],
    ["Explosives approvals (DoED, MoHA, Army, CDO)", "MoHA / Nepal Army", true],
    ["Work permits and labour approvals", "Department of Labour"],
    ["Notice to proceed issued", "Developer", true],
  ]},
  { no: 11, stage: "Construction", phase: "construction", steps: [
    ["Headworks (weir, intake, desander)", "Civil contractor"],
    ["Headrace tunnel / canal", "Civil contractor"],
    ["Surge shaft and pressure shaft / penstock", "Civil & HM contractor"],
    ["Powerhouse and tailrace", "Civil contractor"],
    ["Electromechanical installation", "EM contractor"],
    ["Transmission line and substation", "TL contractor"],
    ["Monthly progress reports to DoED and lenders", "Developer"],
  ]},
  { no: 12, stage: "Testing & commissioning", phase: "commissioning", steps: [
    ["Dry (pre-commissioning) tests", "EM contractor"],
    ["Waterway filling and wet tests", "Developer / Consultant"],
    ["Synchronisation with grid", "NEA", true],
    ["Load rejection and reliability run", "EM contractor / NEA"],
    ["Taking-over certificates", "Consultant"],
  ]},
  { no: 13, stage: "Commercial operation (COD)", phase: "commissioning", steps: [
    ["COD declaration agreed with NEA", "NEA", true],
    ["Project completion report", "DoED"],
    ["Insurance switched to operational cover", "Insurer"],
  ]},
  { no: 14, stage: "IPO & listing", phase: "operation", steps: [
    ["Conversion to public limited company", "OCR"],
    ["Credit rating", "Rating agency"],
    ["Prospectus approval", "SEBON", true],
    ["IPO for project-affected locals", "Issue manager"],
    ["General public IPO and allotment", "Issue manager"],
    ["Listing on NEPSE", "NEPSE", true],
  ]},
  { no: 15, stage: "Operation & compliance", phase: "operation", steps: [
    ["Monthly energy invoice to NEA", "NEA"],
    ["Royalty payment", "DoED / IRD"],
    ["Debt service and DSCR reporting", "Lead bank"],
    ["Environmental monitoring reports", "MoFE"],
    ["AGM and SEBON disclosures", "SEBON"],
  ]},
];

// Work breakdown template: measurable activities per phase and discipline.
type W = [discipline: string, name: string, unit: string, qty: number, weight: number];
export const WBS_TEMPLATE: Record<Phase, W[]> = {
  pre_construction: [
    ["Feasibility", "Topographic survey", "%", 100, 1],
    ["Feasibility", "Hydrology & sediment study", "%", 100, 1],
    ["Feasibility", "Geotechnical investigation", "m drilled", 600, 1.5],
    ["Feasibility", "Feasibility study report", "%", 100, 1],
    ["Permits", "Environmental approval (IEE/EIA)", "%", 100, 1],
    ["Permits", "Generation licence & PPA", "%", 100, 1],
    ["Land", "Private land acquisition", "ropani", 120, 1.5],
    ["Land", "Forest clearance & tree felling", "trees", 1800, 1],
    ["Design", "Detailed design & tender drawings", "%", 100, 1.5],
    ["Design", "Construction drawings issued", "nos", 450, 1],
  ],
  construction: [
    ["Civil – Headworks", "Diversion weir concrete", "m³", 9500, 4],
    ["Civil – Headworks", "Intake & gravel trap", "m³", 3200, 2],
    ["Civil – Headworks", "Settling basin", "m³", 6800, 3],
    ["Underground", "Headrace tunnel excavation", "m", 5240, 10],
    ["Underground", "Headrace tunnel support & lining", "m", 5240, 6],
    ["Underground", "Surge shaft", "m", 95, 3],
    ["Underground", "Pressure shaft / penstock", "m", 640, 5],
    ["Civil – Powerhouse", "Powerhouse excavation", "m³", 42000, 2],
    ["Civil – Powerhouse", "Powerhouse concrete", "m³", 12500, 5],
    ["Civil – Powerhouse", "Tailrace", "m", 180, 1],
    ["Hydromechanical", "Gates & stoplogs", "t", 320, 2],
    ["Hydromechanical", "Penstock pipe fabrication", "t", 2100, 4],
    ["Hydromechanical", "Penstock pipe erection", "t", 2100, 4],
    ["Electromechanical", "Turbines (manufacture & delivery)", "%", 100, 6],
    ["Electromechanical", "Turbine & generator erection", "units", 3, 6],
    ["Electromechanical", "Control, protection & SCADA", "%", 100, 2],
    ["Transmission", "Tower foundations", "nos", 86, 2],
    ["Transmission", "Tower erection", "nos", 86, 2],
    ["Transmission", "Conductor stringing", "km", 24, 2],
    ["Transmission", "Switchyard / substation", "%", 100, 2],
  ],
  commissioning: [
    ["Testing", "Dry tests (all units)", "%", 100, 1],
    ["Testing", "Waterway filling & wet tests", "%", 100, 1],
    ["Testing", "Synchronisation & load tests", "units", 3, 1.5],
    ["Testing", "72-hour reliability run", "units", 3, 1],
    ["Testing", "Punch list closure", "%", 100, 0.5],
  ],
  operation: [],
};

export const UG_KINDS = ["Headrace tunnel", "Tailrace tunnel", "Adit", "Surge shaft", "Pressure shaft", "Penstock"];
export const STOP_CATEGORIES: Record<string, string[]> = {
  Manpower: ["Labour shortage", "Strike / bandh", "Festival leave", "Skilled operator absent"],
  Material: ["Explosives not available", "Detonators (ED) not available", "Diesel not available", "Cement shortage", "Steel ribs not available", "Shotcrete material"],
  Equipment: ["Jumbo breakdown", "Loader/mucker breakdown", "Ventilation failure", "Power cut / DG failure", "Pump failure"],
  Geology: ["Poor rock / collapse", "Water ingress", "Squeezing ground"],
  Weather: ["Monsoon / landslide", "Road blocked"],
  Other: ["Contractor delay", "Festival holiday", "Local obstruction", "Design awaited", "Other"],
};
export const ROLES = ["owner", "admin", "consultant", "contractor", "lender", "government", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Owner's PM / admin",
  consultant: "Consultant / engineer",
  contractor: "Contractor",
  lender: "Lender",
  government: "Government / regulator",
  viewer: "Viewer",
};
