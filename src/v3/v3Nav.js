// Version 3.0 menu, grouped by job (docs/V3_ROLE_NAVIGATION_PLAN.md section 10): every page once, with the access key the backend's /api/v3/me
// answers for (controllers/v3/access.js pageRoles). The layout shows only the
// pages the user may open; the home page shows them as tiles; the page guard
// maps any /v3 address (detail pages too) to its key by the longest prefix.
import { Home, MapPin, ArrowRightLeft, Radar, Building2, Ruler, Network, MonitorSmartphone, Bug, Landmark, Palette, SlidersHorizontal, Tags, Package, ClipboardList, Layers, Shirt, Route, ClipboardCheck, FileText, Calculator, Settings2, Boxes, ShoppingCart, FileCheck, Gauge, Warehouse, CalendarDays, Truck, ShoppingBag, PackageCheck, PackageOpen, BadgeCheck, Wrench, PackageMinus, ListRestart, ClipboardPlus, PackageX, Receipt, BarChart3, Forklift, Scissors, ScanLine, RotateCcw, Container, UserCog, Inbox, Activity, LifeBuoy, LayoutDashboard, Ban, KeyRound, Scale, Undo2, Map as MapIcon, FileMinus, Timer, Cog, Users, IdCard, PhoneCall, UserPlus, UserX, CalendarCheck, Contact, Clock3, Upload, CalendarClock, ListChecks, Percent, ShieldCheck, Link2 } from 'lucide-react';

export const NAV = [
    { section: 'Home' },
    // Top of the menu, highlighted (owner 22 Dec 2026: "for admin, merchandiser, production add link to production
    // dashboard on top before mywork and highlight") — the Detailed Scorecard, 2.0 + 3.0 output, inside 3.0.
    { to: '/v3/production/scorecard', label: 'Production dashboard', icon: LayoutDashboard, key: 'production.scorecard', highlight: true, text: 'Output, DHU and defects per stage and line — 2.0 + 3.0, BF in garments' },
    { to: '/v3', label: 'My work', icon: Home, end: true, key: 'home', text: 'What is waiting for you' },
    { to: '/v3/problems', label: 'Problems & ideas', icon: LifeBuoy, key: 'problems', text: 'Report a problem or an idea; answers from the factory admin' },
    { to: '/v3/approvals', label: 'Approvals', icon: Inbox, key: 'approvals', text: 'Style BOMs, orders, requisitions and receipts waiting for your approval' },
    { section: 'Orders' },
    { to: '/v3/sales-orders', label: 'Sales orders', icon: FileText, key: 'sales.orders', text: 'Orders with colour × size quantities, PPM, documents' },
    { to: '/v3/tracker', label: 'Order tracker', icon: Radar, key: 'tracker.orders', text: 'Every order from style BOM to production, worst first' },
    { to: '/v3/planning/milestones', label: 'Order milestones', icon: CalendarDays, key: 'planning.milestones', text: 'Planned vs actual dates' },
    { to: '/v3/samples', label: 'Samples', icon: Scissors, key: 'orders.samples', text: 'Proto, fit, PP, size set … — fabric and trims handed to sampling' },
    { to: '/v3/sales-order-approvals', label: 'Order approvals', icon: ClipboardCheck, key: 'sales.approvals', hidden: true },
    { section: 'Styles & BOMs' },   // Style BOM = per garment; Order BOM = quantities for an order (decided 13 Oct 2026)
    { to: '/v3/styles', label: 'Styles', icon: Shirt, key: 'styles.styles', text: 'Sizes, parts, route and style BOMs' },
    { to: '/v3/boms', label: 'Style BOMs', icon: ClipboardList, key: 'styles.boms', text: 'Fabric and trims per garment, by colour — versions, approval, trim cards' },
    { to: '/v3/bom-approvals', label: 'Style BOM approvals', icon: ClipboardCheck, key: 'styles.bomApprovals', hidden: true },
    { section: 'Industrial engineering' },   // Operation Bulletins per style (28 Nov 2026, migration 96); line layout, scanning, pay come in later phases
    { to: '/v3/ie/bulletins', label: 'Operation bulletins', icon: Timer, key: 'ie.bulletins', text: 'Operations, SAM, grade, machine and workstations per style — targets, balance, piece rates' },
    { to: '/v3/ie/machine-types', label: 'Machine types', icon: Cog, key: 'ie.machineTypes', text: 'SNUBT, SNEC, 3T O/L … and manual work (tables, press)' },
    { section: 'Materials' },
    { to: '/v3/planning', label: 'Order BOMs', icon: Calculator, end: true, key: 'planning.requirements', text: 'Quantities each order needs (order × style BOM), allocate, Order BOM PDF' },
    { to: '/v3/planning/readiness', label: 'Material readiness', icon: Gauge, key: 'planning.readiness', text: 'Ready / short per order, cutting gate' },
    { to: '/v3/planning/buy-list', label: 'Buy list', icon: ShoppingCart, key: 'planning.buyList', text: 'What to buy across orders' },
    { to: '/v3/planning/purchase-requisitions', label: 'Requisitions', icon: FileCheck, key: 'planning.requisitions', text: 'Requests to purchasing' },
    { to: '/v3/planning/position', label: 'Stock position', icon: Boxes, key: 'planning.position', text: 'Stock, allocated and on order per item' },
    { to: '/v3/planning/purchase-requisitions?status=SUBMITTED', label: 'Requisition approvals', icon: ClipboardCheck, key: 'planning.requisitionApprovals', hidden: true },
    { section: 'Purchasing' },
    { to: '/v3/purchasing/to-order', label: 'To order', icon: ClipboardCheck, key: 'purchasing.toOrder', text: 'Items on approved requisitions, not yet on a PO' },
    { to: '/v3/purchasing/orders', label: 'Purchase orders', icon: ShoppingBag, key: 'purchasing.orders', text: 'POs to suppliers' },
    { to: '/v3/purchasing/suppliers', label: 'Suppliers', icon: Truck, key: 'purchasing.suppliers', text: 'Supplier list' },
    { to: '/v3/purchasing/invoices', label: 'Supplier invoices', icon: Receipt, key: 'purchasing.invoices', text: 'Three-way match, approval' },
    { to: '/v3/purchasing/debit-notes', label: 'Debit notes', icon: FileMinus, key: 'purchasing.debitNotes', text: 'What we claim back from suppliers' },
    { to: '/v3/purchasing/reports', label: 'Purchasing reports', icon: BarChart3, key: 'purchasing.reports', text: 'Open, overdue, prices, suppliers' },
    // Stores split by job (29 Oct 2026 menu review): goods in, stock and issue to production, spares & general items;
    // the one-time opening counts moved to Setup.
    // Maintenance and needle policy (6 Dec 2026, migration 112): the maintenance store keeper's desk; supervisors report by QR; mechanics on their phones.
    { section: 'Maintenance' },
    { to: '/v3/maintenance', label: 'Job board', icon: Wrench, end: true, key: 'maintenance.board', text: 'Machines down, open jobs, mechanics, spares to issue' },
    { to: '/v3/maintenance/pm', label: 'Preventive maintenance', icon: CalendarClock, key: 'maintenance.pm', text: 'Machines due for servicing, the plan per slot and mechanic, services done' },
    { to: '/v3/maintenance/needles', label: 'Needle desk', icon: Scale, key: 'maintenance.needles', text: 'Needle exchange, broken needle, scrap box, daily / weekly count' },
    { to: '/v3/maintenance/broken-needles', label: 'Broken-needle register', icon: Ban, key: 'maintenance.brokenNeedles', text: 'Pieces found or not, work held, re-try, QM decision' },
    { to: '/v3/maintenance/machines', label: 'Machines', icon: Cog, key: 'maintenance.machines', text: 'Machine list: type, line, seat, needle, QR labels' },
    // Machine floor map (28 Dec 2026, migration 137): 2 floors, sewing lines with 2 sides; the floor walk seats each machine by its QR.
    { to: '/v3/maintenance/floor', label: 'Floor map', icon: MapIcon, end: true, key: 'maintenance.floorMap', text: 'Every machine in its seat on each floor — down, repaired, PM due, live' },
    { to: '/v3/maintenance/floor/place', label: 'Place machines', icon: MapPin, key: 'maintenance.place', text: 'Floor walk: pick the seat, scan the machine QR' },
    { to: '/v3/maintenance/pm-schedules', label: 'PM schedules', icon: ListChecks, key: 'maintenance.pmSettings', text: 'What to check on each machine type, how often, which slots' },
    { to: '/v3/maintenance/reports', label: 'Maintenance reports', icon: BarChart3, key: 'maintenance.reports', text: 'Downtime, repeat breakdowns, mechanics, spares, needles' },
    { to: '/v3/maintenance/report', label: 'Machine down', icon: ScanLine, key: 'maintenance.report', text: 'Scan a machine QR and report it to maintenance; confirm a repair' },
    { to: '/v3/maintenance/my-jobs', label: 'My jobs', icon: Wrench, key: 'maintenance.myJobs', text: 'Jobs the maintenance desk gave you' },
    { section: 'Goods in' },
    { to: '/v3/purchasing/deliveries', label: 'Deliveries', icon: Truck, key: 'purchasing.deliveries', text: 'What suppliers still owe, passed dates, new dates' },
    { to: '/v3/purchasing/receive', label: 'Receive goods', icon: PackageOpen, key: 'purchasing.receive', text: 'Goods in against a PO (GRN)' },
    { to: '/v3/purchasing/direct', label: 'Direct purchase', icon: ShoppingBag, key: 'purchasing.direct', text: 'Spares / general items bought on a bill — no PO beforehand' },
    { to: '/v3/purchasing/grns', label: 'Goods receipts', icon: PackageCheck, key: 'purchasing.grns', text: 'GRNs and their status' },
    { to: '/v3/purchasing/grns?status=PENDING_APPROVAL', label: 'GRN approvals', icon: BadgeCheck, key: 'purchasing.grnApprovals', hidden: true },
    { to: '/v3/purchasing/return-notes', label: 'Returns to supplier', icon: PackageX, key: 'purchasing.returns', text: 'Rejected goods going back' },
    { section: 'Stores' },
    { to: '/v3/masters/fabric-stock', label: 'Fabric stock', icon: Warehouse, key: 'masters.fabricStock', text: 'Rolls in stock: who holds them, dye lot, width, location' },
    // The trim store's stock page (the Trim items & stock master) — in its place for them, not twice in the menu.
    { to: '/v3/masters/trim-items?stock=1', label: 'Trim stock', icon: Package, key: 'store.trimStock', replaces: 'masters.trimItems', text: 'Trim items with stock on hand and each item\'s ledger' },
    { to: '/v3/store/trim-locations', label: 'Trim locations', icon: MapPin, key: 'store.trimLocations', text: 'Racks and bins of the trim store: what is kept where — search by location or by item; a type\'s home, split places' },
    { to: '/v3/store/trim-moves', label: 'Trim move list', icon: ArrowRightLeft, key: 'store.trimMoves', text: 'What to carry in the trim store — tick Moved when it is on its new shelf' },
    { to: '/v3/material-issue', label: 'Issue fabric', icon: Forklift, key: 'issue.materialIssue', text: 'Fabric to cutting: what to send, slips, what cutting has received' },
    { to: '/v3/roll-checks', label: 'Roll checks', icon: Ruler, key: 'issue.rollChecks', text: 'Width and shade band per roll — the cutting planner asks; the fabric store measures rolls in stock, the cutting manager rolls at cutting' },
    { to: '/v3/trim-orders', label: 'Trim orders & kits', icon: Package, key: 'store.trimKits', text: 'A trim order per cut batch; the store prepares it in kits, the line loader counts and signs each kit' },
    { to: '/v3/trim-shortages', label: 'Trim shortages', icon: PackageMinus, key: 'production.trimShortages', text: 'Trims lost, damaged or short after the kit was signed — the line reports it, the store or the merchandiser decides' },
    { to: '/v3/material-returns', label: 'Material returns', icon: Undo2, key: 'store.materialReturns', text: 'Fabric back from the cutting room, trims back from the lines — count and receive (partial allowed)' },
    { to: '/v3/replacement-fabric', label: 'Fabric for replacements', icon: PackageMinus, key: 'store.replacementFabric', text: 'Issue a whole roll when the cutting room has nothing for a replacement panel' },
    { section: 'Spares & general items' },
    { to: '/v3/store/items', label: 'Spares & general items', icon: Wrench, key: 'store.items', text: 'Store items and stock' },
    { to: '/v3/store/issues', label: 'Store issue slips', icon: PackageMinus, key: 'store.issues', text: 'Spares and general items issued and returned' },
    { to: '/v3/store/reorder', label: 'Reorder list', icon: ListRestart, key: 'store.reorder', text: 'Store items below minimum' },
    { to: '/v3/store/requisitions', label: 'Store requisitions', icon: ClipboardPlus, key: 'store.requisitions', text: 'Spares and general items to buy' },
    { section: 'People' },
    { to: '/v3/hr/attendance', label: 'Attendance', icon: CalendarCheck, key: 'hr.attendance', text: 'Everyone\'s day from the punches — shift, in, out, hours, overtime, late; department summary and cost' },
    { to: '/v3/hr/absentees', label: 'Absentees', icon: PhoneCall, key: 'hr.absentees', text: 'Who is absent today — call, visit, treat as left; missed punches put right and entered in the HR software' },
    { to: '/v3/hr/joiners', label: 'New joiners', icon: UserPlus, key: 'hr.joiners', text: 'Buddy and check-ins on day 3, 7, 15, 30, 60, 90; survival per month\'s intake' },
    { to: '/v3/hr/exits', label: 'Exits', icon: UserX, key: 'hr.exits', text: 'Every leaver\'s reason, exit call, full and final, rehire — and who still needs one' },
    { to: '/v3/hr/employees', label: 'Employees', icon: Contact, key: 'hr.employees', text: 'The employee directory — line, shift, grade, ID card, joining date, last punch' },
    { to: '/v3/hr/shifts', label: 'Shifts', icon: Clock3, key: 'hr.shifts', text: 'Shift times (paste from the HR software) and who is on which shift' },
    { to: '/v3/hr/production', label: 'Production dashboard', icon: BarChart3, key: 'hr.production', text: 'Pieces, earned minutes and piece rate per operator, line and day from the section tablets — drill to each bundle' },
    { to: '/v3/hr/imports', label: 'HR imports', icon: Upload, key: 'hr.imports', text: 'Employees, attendance and shift assignment files from the HR software — preview, then apply' },
    { section: 'Production' },
    { to: '/v3/floor', label: 'Floor', icon: LayoutDashboard, key: 'production.floor', text: 'WIP per line, waiting to load, rework, replacements, priorities' },
    { to: '/v3/production/line-layout', label: 'Line layout', icon: Users, key: 'production.lineLayout', text: 'Who works which operation on your line today — balance against the operation bulletin, the bottleneck' },
    { to: '/v3/production/scan', label: 'Scan station', icon: ScanLine, key: 'production.scan', text: 'The section tablet: workers scan their card and the bundles they finish' },
    { to: '/v3/production/claims', label: 'Operation claims', icon: ClipboardCheck, key: 'production.claims', text: 'What the workers recorded today — confirm held claims, void a wrong one' },
    { to: '/v3/production/dashboard', label: 'Production dashboard', icon: BarChart3, key: 'production.dashboard', text: 'Everything the section tablets recorded — any dates, every line; drill from line to order, batch, operation, operator and each bundle' },
    { to: '/v3/production/efficiency', label: 'Efficiency', icon: Gauge, key: 'production.efficiency', text: 'Hourly board against target, operators\' efficiency per hour, day and month, WIP and the bottleneck' },
    { to: '/v3/production/lost-time', label: 'Lost time', icon: Timer, key: 'production.lostTime', text: 'Machine breakdown, no work, power cut — START / STOP on the tablet; it comes off the minutes efficiency is measured on' },
    { to: '/v3/production/operators', label: 'Operators & ID cards', icon: IdCard, key: 'production.operators', text: 'Operators\' skill grade and the ID card they scan — issue, reissue, print' },
    { to: '/v3/production/floor-layout', label: 'Floor layout', icon: MapIcon, key: 'production.floorLayout', text: 'Lines, workstations in order, responsible supervisor and line loader' },
    { to: '/v3/floor/rework', label: 'Rework & replacement', icon: Ban, key: 'production.reworkStatus', text: 'Pieces and garments in rework or waiting for new material; floor in-charge reject' },
    { to: '/v3/reconciliations', label: 'Reconciliations', icon: Scale, key: 'production.reconciliations', text: 'Fabric per order, each stage per batch, trims per batch — approve and acknowledge' },
    { to: '/v3/reconciliations/order', label: 'Sales order reconciliation', icon: Scale, key: 'production.orderTrims', text: 'Fabric and trims of an order on one page — material cost a garment, investigation, the rows and working behind every figure (trims by sales order)' },
    { to: '/v3/supervisor', label: 'Override password', icon: KeyRound, key: 'production.supervisor', text: 'Your supervisor password for checkers\' screens' },
    { to: '/v3/cutting', label: 'Cutting', icon: Scissors, key: 'production.cutting', text: 'Cut batches, lays and pieces' },
    { to: '/v3/cutting/planner', label: 'Cut planner', icon: Layers, key: 'production.cutPlanner', text: 'Lay plans and markers per order line; the cutting manager approves' },
    { to: '/v3/material-issue?tab=receive', label: 'Fabric to receive', icon: PackageCheck, key: 'production.fabricReceive', text: 'Orders with fabric for cutting: pick rolls from the store\'s slips, what is still to come, ping the store' },
    { to: '/v3/cutting/end-bits', label: 'End bits', icon: Scissors, key: 'production.endBits', text: 'Reserve and lay pieces left at the end of rolls, per order' },
    { to: '/v3/material-returns?status=DRAFT', label: 'Return slips', icon: Undo2, key: 'production.materialReturns', text: 'Left-out fabric back to the fabric store — draft, submit, the store receives' },
    { to: '/v3/cutting/pocketing', label: 'Pocketing & lining', icon: Scissors, key: 'production.pocketing', text: 'Pocketing / lining lays per order, pocket stock per size, handed with each batch' },
    { to: '/v3/cutting/over-cuts', label: 'Over-cut', icon: Scissors, key: 'production.overCuts', text: 'Garments cut above the order — approve their trims or write them off' },
    { to: '/v3/production/loading', label: 'Line loading', icon: Container, key: 'production.loading', text: 'Load sizes onto lines' },
    { to: '/v3/production/check', label: 'Stage check', icon: ScanLine, key: 'production.check', text: 'Check pieces, bundles and garments' },
    { to: '/v3/production/recuts', label: 'Re-cuts', icon: RotateCcw, key: 'production.recuts', text: 'Replacements for rejected pieces' },
    { to: '/v3/packing', label: 'Dispatch', icon: PackageCheck, key: 'production.packing', text: 'Pick a line, take the garments it approved and make a dispatch receipt' },
    { to: '/v3/packing/dispatches', label: 'Dispatch notes', icon: PackageCheck, key: 'production.dispatch', hidden: true },
    { to: '/v3/insights', label: 'Production insights', icon: Activity, key: 'production.insights', text: 'WIP ageing, quality by stage and line, material cost per order' },
    { to: '/v3/insights/cost', label: 'Order material cost', icon: Activity, key: 'production.insightsCost', hidden: true },
    // The quality manager's portal (27 Dec 2026, migration 135): QM home, final audits (AQL), defect → operation, operator quality;
    // defect codes moved here from Admin (owner: "quality manager must also define and create defect type in 2.0 we had this").
    { section: 'Quality' },
    { to: '/v3/quality', label: 'Quality home', icon: ShieldCheck, end: true, key: 'quality.home', text: 'What waits on the QM, each line today (DHU, first pass, rework), defects by hour, rework not repaired' },
    { to: '/v3/quality/audits', label: 'Final audits', icon: ClipboardCheck, key: 'quality.audits', text: 'AQL audits of finished lots before dispatch — sample, findings, pass / fail, re-audit' },
    { to: '/v3/quality/defect-operations', label: 'Defect → operation', icon: Link2, key: 'quality.defectOperations', text: 'Per style bulletin: which operation causes each defect — so a defect traces to the operator' },
    { to: '/v3/quality/operators', label: 'Operator quality', icon: Users, key: 'quality.operators', text: 'Defects traced to the operators who did the operation — defects per 100 pieces (report only)' },
    { to: '/v3/admin/defect-codes', label: 'Defect codes', icon: Bug, key: 'admin.defects', text: 'Defect codes and codes per line type — shared with 2.0; the QM keeps them' },
    { section: 'Setup' },
    { to: '/v3/masters/garment-colours', label: 'Garment colours', icon: Palette, key: 'masters.colours', text: 'Buyer-facing colour names on orders and style BOMs' },
    { to: '/v3/masters/trim-settings', label: 'Colour tones', icon: SlidersHorizontal, key: 'masters.trimSettings', text: 'Tone groups (dark / light) and each colour\'s tone' },
    { to: '/v3/masters/trim-types', label: 'Trim types', icon: Tags, key: 'masters.trimTypes', text: 'Thread, button, zipper … and their fields' },
    { to: '/v3/masters/trim-items', label: 'Trim items & stock', icon: Package, key: 'masters.trimItems', text: 'Vendor items, units and stock' },
    { to: '/v3/masters/department-lines', label: 'Department lines', icon: Network, key: 'masters.departmentLines', text: 'Which line (and front / back) each HR department works on — so BF sewing people count on their line' },
    { to: '/v3/masters/trim-rates', label: 'Trim rates', icon: Package, key: 'masters.trimRates', text: 'The price of each trim: GRN, last PO or a standard rate — for kits, reconciliations and trim cost' },
    { to: '/v3/masters/gst', label: 'GST', icon: Percent, key: 'masters.gst', text: 'The GST rates every dropdown offers, and items still without GST — with a suggestion for each' },
    { to: '/v3/masters/fabric-items', label: 'Fabric items', icon: Layers, key: 'masters.fabricItems', text: 'Mill + quality + shade' },
    { to: '/v3/stage-types', label: 'Production stages', icon: Route, key: 'styles.stageTypes', text: 'Stages used in style routes' },
    { to: '/v3/masters/opening-stock', label: 'Trim opening stock', icon: ClipboardList, key: 'masters.openingStock', text: 'Physical count of trims, once per item — the factory admin posts' },
    { to: '/v3/store/opening-stock', label: 'Store opening stock', icon: ClipboardList, key: 'store.openingStock', text: 'Physical count of store items, once per item — the factory admin posts' },
    { to: '/v3/planning/settings', label: 'Planning settings', icon: Settings2, key: 'planning.settings', text: 'Cut allowance and lead times' },
    { section: 'Admin' },
    { to: '/v3/admin/access', label: 'Users & access', icon: UserCog, key: 'admin.access', text: 'Add / edit users (shared with 2.0) and extra 3.0 roles' },
    { to: '/v3/admin/users-online', label: 'Users online', icon: Activity, key: 'admin.presence', text: 'Who is using the app now, who left in the last hour, the day through quarter hours' },
    { to: '/v3/admin/customers', label: 'Customers', icon: Building2, key: 'admin.customers', text: 'Customer master, shared with 2.0' },
    { to: '/v3/admin/sizes', label: 'Sizes', icon: Ruler, key: 'admin.sizes', text: 'Sizes master, shared with 2.0' },
    { to: '/v3/admin/lines', label: 'Lines & line types', icon: Network, key: 'admin.lines', text: 'Production lines, their workstations, line types — shared with 2.0' },
    { to: '/v3/admin/workstations', label: 'Workstations', icon: MonitorSmartphone, key: 'admin.workstations', text: 'Workstations, operators, approval rights — shared with 2.0' },
    { to: '/v3/admin/company-profile', label: 'Company profile', icon: Landmark, key: 'admin.company', text: 'Legal details, bank, logos — shared with 2.0' },
    { to: '/v3/admin/settings', label: 'Settings', icon: SlidersHorizontal, key: 'admin.settings', text: 'Addresses, documents, purchasing, planning, calendar, production, stores, alerts, approvals' },
];

// Detail pages whose address doesn't start with their menu page's address.
const EXTRA = [
    { to: '/v3/planning/orders', key: 'planning.requirements' },
    { to: '/v3/orders', key: 'orders.hub' },
    { to: '/v3/trim-kits', key: 'store.trimKits' },   // the kits queue and old kit links (26 Nov 2026)
    { to: '/v3/maintenance/jobs', key: 'maintenance.board' },   // a job page (6 Dec 2026) — mechanics and supervisors open jobs from their own screens
];

const pathOf = (to) => to.split('?')[0];
const ROUTES = [...NAV.filter(n => !n.section && n.key !== 'home' && !n.to.includes('?')), ...EXTRA];

// The access key of a /v3 address (null = open to every 3.0 user, e.g. home).
export function keyForPath(pathname) {
    let best = null;
    for (const r of ROUTES) {
        const p = pathOf(r.to);
        if ((pathname === p || pathname.startsWith(p + '/')) && (!best || p.length > pathOf(best.to).length)) best = r;
    }
    return best ? best.key : null;
}

// Menu for the user: allowed pages, sections without pages dropped. With `work` (page key →
// own work or look only), pages the user may only look at are left out — they go under "More".
export function visibleNav(menu, work = null, { lookOnly = false } = {}) {
    const out = [];
    let section = null;
    const replaced = new Set(NAV.filter(n => n.replaces && menu?.[n.key]).map(n => n.replaces));   // menu only — the page stays open
    for (const n of NAV) {
        if (n.section) { section = n; continue; }
        if (n.hidden || !menu?.[n.key] || replaced.has(n.key)) continue;
        if (work && n.key !== 'home' && (work[n.key] === false) !== lookOnly) continue;
        if (work && lookOnly && n.key === 'home') continue;
        if (section) { out.push(section); section = null; }
        out.push(n);
    }
    return out;
}

// Section and page of an address (breadcrumb): { section, page } or null.
export function trailFor(pathname) {
    const key = keyForPath(pathname);
    if (!key) return null;
    let section = null;
    for (const n of NAV) {
        if (n.section) { section = n.section; continue; }
        if (n.key === key && !n.hidden) return { section, page: n };
    }
    return null;
}
