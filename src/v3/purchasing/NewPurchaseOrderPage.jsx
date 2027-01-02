// New purchase order — a PO builder (8 Dec 2026, owner: "we must improve ui ux on this page" → "build phase 1 and 2").
//   1  Supplier & delivery — the supplier searched by name, the ones who supplied these items before suggested first (with how
//      many of the items and when); delivery date, deliver to, notes.
//   2  Lines on this PO — only what is going on it: the requisition lines ticked on To order (or added here) and items with no
//      requisition. Per item: quantity (usage unit) → purchase units as the PO rounds them, rate (₹ a purchase unit — prefilled
//      from this supplier's last PO of the item, a similar item's, or the trim's standard rate, with the source and other
//      suppliers' last rates), GST %, value with GST; a DTM trim's supplier code and garment colour on its own row. Problems show on
//      the row. "+ Add requisition lines" and "+ Item with no requisition" fold out.
//   3  The bar at the bottom — lines, value before GST, GST, total, the approval check (above the limit the factory admin approves
//      before issue), what still blocks the PO, and (phase 3, 8 Dec 2026) one step to finish it: Create & issue PO (within the limit,
//      or the factory admin) or Create & send for approval — the server issues / sends in the same transaction, so a PO that can't be
//      finished is not left as a draft; Save as draft stays for later.
// The server keeps every rule (rounding to purchase units, the approval limit, DTM codes before issue).
// Order qty (14 Dec 2026, owner: "why save and then edit order why not direct enter quantity and if more than requisition ask for
// reason"): an item from requisitions has one Order qty in purchase units, starting at what its requisition lines need. Above it:
// the requisition lines are covered in full and the rest goes on the same PO line as quantity with no requisition — the reason is
// asked on the row. Below it: the requisition lines with the earliest needed-by are covered first; the rest stays open for another
// PO. Sent as before (requisition takes + items with no requisition) — the server merges them into one PO line.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, X, Search, AlertTriangle, CheckCircle2, ChevronDown } from 'lucide-react';
import { purchasingApi } from '../api/purchasingApi';
import { settingsApi } from '../api/settingsApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, ErrorBox, Loading } from '../components/ui';
import { RequisitionChanges, ChangedChip } from './RequisitionChanges';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import RequisitionLinePicker from './RequisitionLinePicker';
import DirectItemsEditor, { directProblem, directPayload } from './DirectItemsEditor';
import DtmCodeField from './DtmCodeField';
import GstSelect from '../components/GstSelect';
import { EXTRA_REASONS, todayIst } from './poShared';
import { orderableLines, BomDropChip } from './bomDrop';   // (16 Dec 2026) only what the orders' BOMs still need

const fmt = (v, uom) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 3 });
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const r3 = (n) => Math.round(Number(n || 0) * 1000) / 1000;
const unitsFor = (usage, factor) => (usage <= 0 ? 0 : Math.ceil(r3(usage / (factor || 1)) - 1e-9));   // as the server rounds
const SOURCE = { LAST_PO: 'last PO', SIMILAR: 'similar item, this supplier', STANDARD: 'standard rate' };
const th = 'px-3 py-2', td = 'px-3 py-2 align-top';

export default function NewPurchaseOrderPage() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [lines, setLines] = useState(null);
    const [suppliers, setSuppliers] = useState([]);
    const [picks, setPicks] = useState(new Map());           // requisition line id → quantity (usage unit)
    const [form, setForm] = useState({ supplier_id: '', delivery_date: '', notes: '', delivery_address_id: '' });
    const [addresses, setAddresses] = useState([]);
    const [direct, setDirect] = useState([]);                 // items with no requisition (qty in purchase units)
    const [orderQty, setOrderQty] = useState({});             // item key → { v: typed order qty (purchase units), sig: its requisition lines }
    const [extraWhy, setExtraWhy] = useState({});             // item key → { extra_reason, extra_note } for the order qty above the requisitions
    const [details, setDetails] = useState({});               // trim item → supplier code / garment colour (DTM)
    const [pricing, setPricing] = useState({ items: [], suppliers: [], approval_limit: 0 });
    const [prices, setPrices] = useState({});                 // item key → { rate, gst, rateTyped, gstTyped }
    const [showAdd, setShowAdd] = useState(false);
    const [showDirect, setShowDirect] = useState(false);
    const [addKind, setAddKind] = useState('');
    const [busy, setBusy] = useState('');                    // '' | 'DRAFT' | 'FINISH'
    const [canApprove, setCanApprove] = useState(false);     // factory admin: issues above the limit, approving as it issues
    const [canNote, setCanNote] = useState(false);           // purchasing marks requisition changes noted (15 Dec 2026)
    const [error, setError] = useState('');

    useEffect(() => {
        purchasingApi.openRequisitionLines().then(res => {
            // (16 Dec 2026) only what the orders' BOMs still need: lines no longer needed are left out, partly dropped ones capped
            const usable = orderableLines(res.data);
            setLines(usable);
            const wanted = (params.get('lines') || '').split(',').filter(Boolean);
            const left = res.data.filter(l => wanted.includes(String(l.id)) && !usable.some(u => u.id === l.id));
            if (left.length) setError(`${left.length} line(s) left off: no longer on the order's BOM (${left.map(l => `${l.pr_no} line ${l.line_no}`).join(', ')}) — close them on To order.`);
            const got = usable.filter(l => wanted.includes(String(l.id)));
            if (got.length) { setPicks(new Map(got.map(l => [l.id, String(l.remaining)]))); setAddKind(got[0].kind); }
            else setShowAdd(true);   // nothing picked yet: start with the open lines
        }).catch(err => setError(apiError(err, 'Failed to load requisition lines.')));
        purchasingApi.suppliers().then(res => setSuppliers(res.data.filter(s => s.is_active))).catch(() => {});
        purchasingApi.permissions().then(res => setCanApprove(Boolean(res.data?.approve))).catch(() => {});
        purchasingApi.requisitionNotices().then(res => setCanNote(Boolean(res.data?.can_note))).catch(() => {});
        settingsApi.addresses().then(res => { setAddresses(res.data); const d = res.data.find(a => a.is_default_delivery); if (d) setForm(f => ({ ...f, delivery_address_id: f.delivery_address_id || d.id })); }).catch(() => {});
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const picked = useMemo(() => (lines || []).filter(l => picks.has(l.id)), [lines, picks]);
    const notPicked = useMemo(() => (lines || []).filter(l => !picks.has(l.id) && (!addKind || l.kind === addKind)), [lines, picks, addKind]);
    const keyOf = (kind, itemId) => `${kind}:${itemId}`;
    // Rows of the PO, grouped by item (the server makes one PO line an item): requisition lines and items with no requisition.
    const groups = useMemo(() => {
        const m = new Map();
        for (const l of picked) {
            const k = keyOf(l.kind, l.item_id);
            if (!m.has(k)) m.set(k, { key: k, kind: l.kind, item_id: String(l.item_id), label: l.label, type_name: l.type_name, uom: l.uom, purchase_uom: l.purchase_uom, factor: Number(l.factor) || 1, hsn_code: l.hsn_code, gst_pct: l.gst_pct, pr: [], direct: [] });
            m.get(k).pr.push(l);
        }
        for (const d of direct) {
            const k = keyOf(d.kind, d.item_id);
            if (!m.has(k)) m.set(k, { key: k, kind: d.kind, item_id: String(d.item_id), label: d.label, type_name: d.type_name, uom: d.uom, purchase_uom: d.purchase_uom, factor: Number(d.factor) || 1, hsn_code: d.hsn_code, gst_pct: d.gst_pct, pr: [], direct: [] });
            m.get(k).direct.push(d);
        }
        return [...m.values()].map(g => {
            const directUnits = g.direct.reduce((t, d) => t + (Number(d.qty) || 0), 0);
            if (!g.pr.length) return { ...g, usage: 0, units: directUnits, takes: new Map(), extra: 0, need: 0 };
            // Order qty → what each requisition line gives this PO, and what goes on top with no requisition.
            const open = r3(g.pr.reduce((t, l) => t + Number(l.remaining || 0), 0));
            const need = unitsFor(open, g.factor);
            const sig = g.pr.map(l => l.id).sort().join(',');
            const typed = orderQty[g.key]?.sig === sig ? orderQty[g.key].v : null;
            const want = typed == null ? need : Number(typed);
            const takes = new Map(); let extra = 0;
            if (Number.isFinite(want) && want > 0) {
                if (want >= need) { g.pr.forEach(l => takes.set(l.id, r3(l.remaining))); extra = r3(want - need); }
                else {   // less than the requisitions need: the earliest needed-by first
                    let left = r3(want * g.factor);
                    const order = [...g.pr].sort((a, b) => String(a.needed_by || '9999').localeCompare(String(b.needed_by || '9999')) || String(a.pr_no).localeCompare(String(b.pr_no)) || a.line_no - b.line_no);
                    for (const l of order) { const t = r3(Math.min(Number(l.remaining), left)); takes.set(l.id, t); left = r3(left - t); }
                }
            }
            const usage = r3([...takes.values()].reduce((t, x) => t + x, 0));
            return { ...g, usage, takes, extra, need, open, sig, typed, want, units: unitsFor(usage, g.factor) + extra + directUnits };
        });
    }, [picked, direct, orderQty]);
    const itemKeys = groups.map(g => g.key).join(',');

    // prices for the supplier: refetched when the items or the supplier change; what was typed stays
    useEffect(() => {
        if (!itemKeys) { setPricing(p => ({ ...p, items: [], suppliers: [] })); return; }
        purchasingApi.poPricing({ items: itemKeys, supplier_id: form.supplier_id || undefined }).then(res => {
            setPricing(res.data);
            setPrices(cur => {
                const nx = { ...cur };
                for (const it of res.data.items) {
                    const had = cur[it.key] || {};
                    nx[it.key] = { ...had, rate: had.rateTyped ? had.rate : (it.rate != null ? String(it.rate) : ''), gst: had.gstTyped ? had.gst : (it.gst_suggested != null ? String(it.gst_suggested) : (had.gst || '')) };   // the suggestion (Setup → GST): item, its quality, last bill, last PO, its group
                }
                return nx;
            });
        }).catch(err => setError(apiError(err, 'Failed to load the rates.')));
    }, [itemKeys, form.supplier_id]);
    const priceInfo = (k) => pricing.items.find(x => x.key === k) || {};
    const setPrice = (k, patch) => setPrices(cur => ({ ...cur, [k]: { ...(cur[k] || {}), ...patch } }));

    // DTM trims: last supplier code and garment colours (as before)
    const pickedTrimLines = picked.filter(l => l.kind === 'TRIM');
    const trimItemIds = [...new Set([...pickedTrimLines.map(l => String(l.item_id)), ...direct.filter(d => d.kind === 'TRIM').map(d => String(d.item_id))])];
    const trimKey = `${form.supplier_id}|${trimItemIds.join()}|${pickedTrimLines.map(l => l.id).join()}`;
    useEffect(() => {
        if (!trimItemIds.length) { setDetails({}); return; }
        purchasingApi.trimDetails({ supplier_id: form.supplier_id || undefined, item_ids: trimItemIds.join(), pr_line_ids: pickedTrimLines.map(l => l.id).join() })
            .then(res => setDetails(cur => Object.fromEntries(res.data.map(d => {
                const had = cur[d.item_id];
                return [d.item_id, { ...d, supplier_code: had?.typed ? had.supplier_code : (d.supplier_code || ''), garment_colour: had?.typed_colour ? had.garment_colour : (d.garment_colour || ''), typed: had?.typed, typed_colour: had?.typed_colour }];
            }))))
            .catch(err => setError(apiError(err, 'Failed to load the supplier codes.')));
    }, [trimKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const detailRows = Object.values(details);
    const setDetail = (itemId, patch) => setDetails(cur => ({ ...cur, [itemId]: { ...cur[itemId], ...patch } }));

    // money and problems
    const money = useMemo(() => {
        let base = 0; let gst = 0; let unpriced = 0; let noGst = 0;
        for (const g of groups) {
            const p = prices[g.key] || {};
            const rate = Number(p.rate); const pct = Number(p.gst);
            if (!(rate > 0)) { unpriced += 1; continue; }
            if (p.gst === '' || p.gst == null || !Number.isFinite(pct)) noGst += 1;
            const v = g.units * rate; base += v; gst += v * (Number.isFinite(pct) ? pct : 0) / 100;
        }
        return { base, gst, total: base + gst, unpriced, noGst };
    }, [groups, prices]);
    const supplier = suppliers.find(s => String(s.id) === form.supplier_id);
    const blockers = [
        ...(!form.supplier_id ? ['Pick the supplier'] : []),
        ...(!groups.length ? ['Add at least one line'] : []),
        ...groups.filter(g => g.pr.length && !(g.want > 0)).map(g => `${g.label}: enter the order quantity`),
        ...groups.filter(g => g.extra > 0 && !extraWhy[g.key]?.extra_reason).map(g => `${g.label}: ${fmt(g.extra, 'x')} ${g.purchase_uom} more than the requisitions — pick why`),
        ...groups.filter(g => g.extra > 0 && extraWhy[g.key]?.extra_reason === 'OTHER' && !String(extraWhy[g.key]?.extra_note || '').trim()).map(g => `${g.label}: reason "Other" — describe it`),
        ...(direct.length && directProblem(direct) ? [directProblem(direct)] : []),
        ...groups.filter(g => { const p = prices[g.key] || {}; return p.rate !== '' && p.rate != null && !(Number(p.rate) >= 0); }).map(g => `${g.label}: the rate is not a number`),
    ];
    const dtmMissing = detailRows.filter(d => d.dtm && !String(d.supplier_code || '').trim() && !d.matched_item_id);
    const warnings = [
        ...(money.unpriced ? [`${money.unpriced} item(s) without a rate — the total is short; rates are needed before the PO is issued`] : []),
        ...(money.noGst ? [`${money.noGst} item(s) without GST %`] : []),
        ...(dtmMissing.length ? [`${dtmMissing.length} DTM trim(s) without the supplier's code — needed before issue`] : []),
    ];
    const lim = Number(pricing.approval_limit) || 0;
    const needsApproval = groups.length > 0 && (lim <= 0 || money.total > lim + 0.005);
    const approval = !groups.length ? null : !needsApproval ? { tone: 'green', text: `Within the ${inr(lim)} limit — you can issue it yourself` }
        : canApprove ? { tone: 'amber', text: lim <= 0 ? 'No approval limit set — you approve it as you issue (factory admin)' : `Above the ${inr(lim)} limit — you approve it as you issue (factory admin)` }
            : { tone: 'amber', text: lim <= 0 ? 'Every PO is approved by the factory admin before issue (no approval limit set)' : `Above the ${inr(lim)} limit — the factory admin approves before issue` };
    const sends = needsApproval && !canApprove;   // the finish button sends for approval rather than issuing
    // what the server checks before it issues / sends (readiness): rates, a delivery date, DTM codes — the draft can be saved without them
    // 1 Jan 2027: never ask the supplier for goods on a day that has passed
    const today = todayIst();
    const neededPassed = form.delivery_date ? [] : picked.filter(l => l.needed_by && l.needed_by < today);
    const datePassed = form.delivery_date && form.delivery_date < today;
    const finishBlockers = [
        ...(datePassed ? ['The delivery date has passed — give a new one'] : []),
        ...(neededPassed.length ? [`Give a delivery date: the needed-by date of ${neededPassed.length} line(s) has passed`] : []),
        ...(money.unpriced ? [`${money.unpriced} item(s) without a rate`] : []),
        ...(!form.delivery_date && (direct.length || picked.some(l => !l.needed_by)) ? ['Set the delivery date (a line has no needed-by date)'] : []),
        ...dtmMissing.map(d => `${d.label}: the supplier's DTM code`),
    ];

    // Requisition takes, and the order qty above them as quantity with no requisition — merged with a no-requisition row of the same
    // item (the server takes one entry an item and puts it on the item's PO line).
    const payloadLines = () => groups.flatMap(g => [...g.takes].filter(([, q]) => q > 0).map(([pr_line_id, qty]) => ({ pr_line_id, qty })));
    const payloadDirect = () => {
        const m = new Map();
        for (const d of directPayload(direct)) { const k = keyOf(d.kind, String(d.item_id)); const had = m.get(k); m.set(k, had ? { ...had, qty: r3(had.qty + d.qty) } : d); }
        for (const g of groups.filter(x => x.extra > 0)) {
            const why = extraWhy[g.key] || {}; const had = m.get(g.key);
            m.set(g.key, { kind: g.kind, item_id: g.item_id, qty: r3((had?.qty || 0) + g.extra), extra_reason: why.extra_reason || had?.extra_reason, extra_note: why.extra_note || had?.extra_note || null });
        }
        return [...m.values()];
    };

    const create = async (finish) => {
        setBusy(finish ? 'FINISH' : 'DRAFT'); setError('');
        try {
            const res = await purchasingApi.createOrder({
                ...form, delivery_address_id: form.delivery_address_id || null,
                lines: payloadLines(),
                trim_details: detailRows.map(d => ({ item_id: d.item_id, supplier_code: d.supplier_code || null, matched_item_id: d.matched_item_id || null, garment_colour: d.garment_colour || null })),
                direct: payloadDirect(),
                prices: groups.map(g => { const p = prices[g.key] || {}; return { kind: g.kind, item_id: g.item_id, rate: p.rate === '' ? null : p.rate, gst_pct: p.gst === '' ? null : p.gst }; }),
                ...(finish ? { finish: 'AUTO' } : {}),   // the server issues if it may, else sends — the same rule as the label
            });
            navigate(`/v3/purchasing/orders/${res.data.id}`);
        } catch (err) { setError(apiError(err, finish ? 'The purchase order was not made.' : 'Failed to create the purchase order.')); setBusy(''); }
    };

    return (
        <div>
            <PageHeader title="New purchase order" subtitle="Supplier, the lines and their rates — then create the draft PO." />
            {/* 15 Dec 2026 (migration 125): a picked line a DTM match changed after it reached purchasing — not blocking, noted here */}
            <RequisitionChanges notices={picked.flatMap(l => l.notices || [])} canNote={canNote} title="Lines on this PO changed since the requisition reached you"
                hint="A DTM match changed these requisition lines (item, merge or split). Check the item and quantity below, then mark noted."
                onNoted={() => purchasingApi.openRequisitionLines().then(res => setLines(orderableLines(res.data))).catch(() => {})} />

            {/* 1 · supplier and delivery */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4">
                <p className="mb-3 text-xs font-black uppercase tracking-widest text-slate-500">1 · Supplier and delivery</p>
                <div className="grid lg:grid-cols-[minmax(320px,1.4fr)_1fr_1fr_1fr] gap-3">
                    {/* Not <Field>: that is a <label>, and a click inside a label goes on to its input — picking a supplier re-opened the list. */}
                    <div>
                        <span className="block text-xs font-bold text-slate-600 mb-1">Supplier *</span>
                        <SupplierPicker suppliers={suppliers} suggested={pricing.suppliers} value={form.supplier_id} onChange={id => setForm(f => ({ ...f, supplier_id: id }))} />
                        <span className="block text-[11px] text-slate-400 mt-1">{supplier ? `${supplier.state_name}${supplier.gstin ? ` · GSTIN ${supplier.gstin}` : ' · unregistered'} — CGST + SGST in the company's state, otherwise IGST` : 'Type to search. Suppliers of these items come first.'}</span>
                    </div>
                    <Field label={neededPassed.length ? 'Delivery date *' : 'Delivery date'} hint={datePassed ? <span className="text-rose-700 font-semibold">This date has passed.</span> : neededPassed.length ? <span className="text-rose-700 font-semibold">{`The needed-by date of ${neededPassed.length} line(s) has passed (${fmtDate(neededPassed.map(l => l.needed_by).sort()[0])}) — give the date agreed with the supplier.`}</span> : "Empty: each line's needed-by date."}><input className={`${inputCls} ${datePassed || neededPassed.length ? 'border-rose-400' : ''}`} type="date" value={form.delivery_date} onChange={e => setForm({ ...form, delivery_date: e.target.value })} /></Field>
                    {addresses.length > 0 ? (
                        <Field label="Deliver to" hint={(() => { const a = addresses.find(x => x.id === form.delivery_address_id); return a ? `${[a.address_line1, a.city].filter(Boolean).join(', ')}${a.gstin ? ` · GSTIN ${a.gstin}` : ''}` : 'The registered address.'; })()}>
                            <select className={inputCls} value={form.delivery_address_id} onChange={e => setForm({ ...form, delivery_address_id: e.target.value })}>
                                <option value="">Registered address</option>
                                {addresses.map(a => <option key={a.id} value={a.id}>{a.name}{a.is_default_delivery ? ' (default)' : ''}</option>)}
                            </select>
                        </Field>
                    ) : <div />}
                    <Field label="Notes"><input className={inputCls} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="optional" /></Field>
                </div>
            </div>

            {/* 2 · the lines */}
            <div className="bg-white border border-slate-200 rounded-xl mb-4">
                <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-2">
                    <p className="text-xs font-black uppercase tracking-widest text-slate-500">2 · Lines on this PO</p>
                    <span className="text-sm text-slate-500">{groups.length} item(s){picked.length ? ` · ${picked.length} requisition line(s)` : ''}{direct.length ? ` · ${direct.length} with no requisition` : ''}</span>
                    <div className="ml-auto flex gap-2">
                        <button type="button" onClick={() => setShowAdd(v => !v)} className={`inline-flex items-center gap-1 px-3 h-9 rounded-lg border text-sm font-bold ${showAdd ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 text-slate-700'}`}><Plus size={14} /> Add requisition lines{lines ? ` (${(lines || []).length - picked.length} open)` : ''}<ChevronDown size={14} className={showAdd ? 'rotate-180' : ''} /></button>
                        <button type="button" onClick={() => setShowDirect(v => !v)} className={`inline-flex items-center gap-1 px-3 h-9 rounded-lg border text-sm font-bold ${showDirect ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-300 text-slate-700'}`}><Plus size={14} /> Item with no requisition<ChevronDown size={14} className={showDirect ? 'rotate-180' : ''} /></button>
                    </div>
                </div>
                {!lines ? <Loading /> : groups.length === 0 ? (
                    <p className="px-4 py-6 text-sm text-slate-400">Nothing on this PO yet — add requisition lines below{showDirect ? '' : ', or an item with no requisition'}.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[1100px]">
                            <thead className="text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50">
                                <tr><th className={th}>Item</th><th className={th}>From</th><th className={`${th} text-right w-64`}>Order qty</th><th className={`${th} w-56`}>Rate (₹ a purchase unit)</th><th className={`${th} w-40`}>GST %</th><th className={`${th} text-right`}>Value with GST</th><th className="w-10" /></tr>
                            </thead>
                            <tbody>{groups.map(g => {
                                const p = prices[g.key] || {}; const info = priceInfo(g.key); const det = g.kind === 'TRIM' ? details[g.item_id] : null;
                                const rate = Number(p.rate); const pct = Number(p.gst);
                                const value = rate > 0 ? g.units * rate * (1 + (Number.isFinite(pct) ? pct : 0) / 100) : null;
                                const others = (info.history || []).filter(h => h.supplier_id !== form.supplier_id);
                                const rows = [...g.pr.map(l => ({ type: 'PR', l })), ...g.direct.map(d => ({ type: 'DIRECT', d }))];
                                return rows.map((row, ri) => (
                                    <tr key={`${g.key}-${ri}`} className={`${ri === 0 ? 'border-t border-slate-200' : ''}`}>
                                        {ri === 0 && <td className={td} rowSpan={rows.length}>
                                            <p className="font-semibold text-slate-900">{g.label}</p>
                                            <p className="text-xs text-slate-500">{g.type_name || (g.kind === 'FABRIC' ? 'Fabric' : '')}{g.hsn_code ? ` · HSN ${g.hsn_code}` : ''}</p>
                                            {det && (det.dtm || det.needs_colour) && (
                                                <div className="mt-2 grid gap-1.5 max-w-sm">
                                                    {det.dtm && <div><span className="text-[11px] font-bold text-violet-800">DTM — supplier's code {!String(det.supplier_code || '').trim() && !det.matched_item_id && <span className="text-rose-700">(needed before issue)</span>}</span>
                                                        <DtmCodeField itemId={det.item_id} value={det.supplier_code} matchedId={det.matched_item_id} matchedLabel={det.matched_label} label={`Supplier code for ${det.label}`} onChange={(code, matched, name) => setDetail(det.item_id, { supplier_code: code, matched_item_id: matched, matched_label: name, typed: true })} /></div>}
                                                    {!det.dtm && <div><span className="text-[11px] font-bold text-slate-500">Supplier code</span><input className={inputCls} maxLength={60} value={det.supplier_code || ''} onChange={e => setDetail(det.item_id, { supplier_code: e.target.value, typed: true })} placeholder="optional" /></div>}
                                                    {det.needs_colour && <div><span className="text-[11px] font-bold text-slate-500">Garment colour (ours, not printed)</span><input className={inputCls} maxLength={200} value={det.garment_colour || ''} onChange={e => setDetail(det.item_id, { garment_colour: e.target.value, typed_colour: true })} /></div>}
                                                </div>
                                            )}
                                        </td>}
                                        <td className={`${td} text-xs`}>
                                            {row.type === 'PR' ? <>
                                                <Link to={`/v3/planning/purchase-requisitions/${row.l.pr_id}`} className="font-semibold text-indigo-700 hover:underline whitespace-nowrap">{row.l.pr_no} · line {row.l.line_no}</Link>
                                                <span className="block text-slate-500 whitespace-nowrap">needed {fmtDate(row.l.needed_by)}{row.l.orders.length ? ` · ${row.l.orders.join(', ')}` : ''}</span>
                                                <ChangedChip notices={row.l.notices} />
                                                <BomDropChip drop={row.l.bom_drop} uom={row.l.uom} />
                                                {(() => {   // what this requisition line gives the PO, from the order qty
                                                    const t = g.takes.get(row.l.id) || 0; const rem = Number(row.l.remaining);
                                                    return t + 1e-9 >= rem ? <span className="block text-slate-600 whitespace-nowrap">{fmt(rem, g.uom)} {g.uom} — all of it</span>
                                                        : t > 0 ? <span className="block font-semibold text-amber-800 whitespace-nowrap">{fmt(t, g.uom)} of {fmt(rem, g.uom)} {g.uom} — {fmt(r3(rem - t), g.uom)} stays open</span>
                                                            : <span className="block font-semibold text-slate-400 whitespace-nowrap">not on this PO — {fmt(rem, g.uom)} {g.uom} stays open</span>;
                                                })()}
                                            </> : <>
                                                <span className="font-semibold text-amber-800">No requisition</span>
                                                <select className="mt-1 block w-48 px-2 py-1 text-xs border border-slate-300 rounded" value={row.d.extra_reason} onChange={e => setDirect(direct.map(x => (x === row.d ? { ...x, extra_reason: e.target.value } : x)))} aria-label={`Why ${row.d.label} is ordered`}>
                                                    <option value="">— why? —</option>{EXTRA_REASONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                                                </select>
                                                {(row.d.extra_reason === 'OTHER' || row.d.extra_reason === 'ADVANCE') && <input className="mt-1 block w-48 px-2 py-1 text-xs border border-slate-300 rounded" value={row.d.extra_note || ''} onChange={e => setDirect(direct.map(x => (x === row.d ? { ...x, extra_note: e.target.value } : x)))} placeholder={row.d.extra_reason === 'ADVANCE' ? 'Which buyer / order? (optional)' : 'Describe the reason'} />}
                                            </>}
                                        </td>
                                        {row.type === 'PR' ? (ri === 0 && <OrderQtyCell g={g} why={extraWhy[g.key] || {}} rowSpan={g.pr.length}
                                            onQty={v => setOrderQty(cur => ({ ...cur, [g.key]: { v, sig: g.sig } }))}
                                            onReset={() => setOrderQty(cur => { const nx = { ...cur }; delete nx[g.key]; return nx; })}
                                            onWhy={patch => setExtraWhy(cur => ({ ...cur, [g.key]: { ...(cur[g.key] || {}), ...patch } }))} />) : (
                                            <td className={`${td} text-right whitespace-nowrap`}>
                                                <input className="w-24 px-2 py-1.5 text-sm text-right border border-slate-300 rounded" type="number" min="0" step="any" value={row.d.qty} onChange={e => setDirect(direct.map(x => (x === row.d ? { ...x, qty: e.target.value } : x)))} aria-label={`Quantity of ${g.label}`} />
                                                <span className="ml-1 text-xs text-slate-500">{g.purchase_uom}</span>
                                                {ri === rows.length - 1 && (g.factor !== 1 || g.pr.length > 0) && <span className="block text-xs font-bold text-slate-700">PO line = {fmt(g.units, 'x')} {g.purchase_uom}</span>}
                                            </td>
                                        )}
                                        {ri === 0 && <td className={td} rowSpan={rows.length}>
                                            <div className="flex items-center gap-1"><span className="text-slate-400">₹</span>
                                                <input className={`w-28 px-2 py-1.5 text-sm text-right border rounded ${!(rate > 0) ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`} type="number" min="0" step="any" value={p.rate ?? ''} onChange={e => setPrice(g.key, { rate: e.target.value, rateTyped: true })} aria-label={`Rate of ${g.label}`} />
                                                <span className="text-xs text-slate-500">/ {g.purchase_uom}</span></div>
                                            <p className="mt-0.5 text-[11px] text-slate-500">{p.rateTyped ? 'typed' : info.rate_source ? `${SOURCE[info.rate_source]}${info.rate_from ? ` ${info.rate_from.po_no} · ${fmtDate(info.rate_from.po_date)}` : ''}` : form.supplier_id ? 'no earlier rate — type it' : 'pick the supplier for its last rate'}</p>
                                            {others.length > 0 && <p className="text-[11px] text-slate-400">{others.map(h => `${h.supplier} ₹${h.rate} (${fmtDate(h.po_date)})`).join(' · ')}</p>}
                                        </td>}
                                        {ri === 0 && <td className={td} rowSpan={rows.length}>
                                            <GstSelect className={`w-24 px-1 py-1.5 text-sm border rounded ${p.gst === '' || p.gst == null ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`} value={p.gst ?? ''} emptyLabel="Pick" onChange={v => setPrice(g.key, { gst: v === '' ? '' : String(v), gstTyped: true })} aria-label={`GST % of ${g.label}`} />
                                            {(p.gst === '' || p.gst == null) ? <p className="mt-0.5 text-[11px] text-amber-800">{info.gst_stale ? `the item says ${info.gst_pct}% — no longer in use; pick one` : 'nothing to go on — pick it'}</p>
                                                : p.gstTyped ? <p className="mt-0.5 text-[11px] text-slate-500">picked</p>
                                                : info.gst_source && info.gst_source !== 'ITEM' ? <p className="mt-0.5 text-[11px] text-indigo-700" title="Suggested — not set on the item. Accounts can fill it on Setup → GST.">suggested: {info.gst_ref}</p>
                                                : <p className="mt-0.5 text-[11px] text-slate-500">from the item</p>}
                                            {info.gst_conflict && <p className="mt-0.5 text-[11px] text-amber-800">{info.gst_conflict}</p>}
                                        </td>}
                                        {ri === 0 && <td className={`${td} text-right tabular-nums font-semibold whitespace-nowrap`} rowSpan={rows.length}>{value == null ? <span className="text-slate-400 font-normal">—</span> : inr(value)}
                                            {value != null && <span className="block text-[11px] font-normal text-slate-500">{fmt(g.units, 'pcs')} × ₹{fmt(rate, 'x')}{Number.isFinite(pct) && pct ? ` + ${pct}%` : ''}</span>}</td>}
                                        <td className={`${td} text-right`}>
                                            <button type="button" onClick={() => (row.type === 'PR' ? setPicks(cur => { const nx = new Map(cur); nx.delete(row.l.id); return nx; }) : setDirect(direct.filter(x => x !== row.d)))} className="p-1.5 rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Take ${g.label} off the PO`}><X size={15} /></button>
                                        </td>
                                    </tr>
                                ));
                            })}</tbody>
                            <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-700">
                                <td className={td} colSpan={5}>Total · {groups.length} item(s){money.unpriced ? ` · ${money.unpriced} without a rate` : ''}</td>
                                <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{inr(money.total)}</td><td />
                            </tr></tfoot>
                        </table>
                    </div>
                )}

                {showAdd && (
                    <div className="border-t border-slate-200 bg-slate-50/60 px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                            <p className="text-sm font-bold text-slate-700">Open requisition lines — tick to add</p>
                            <select className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={addKind} onChange={e => setAddKind(e.target.value)} aria-label="Fabric or trims">
                                <option value="">All items</option><option value="FABRIC">Fabric</option><option value="TRIM">Trims</option><option value="STORE">Store (spares / general)</option>
                            </select>
                            <span className="text-xs text-slate-500">{notPicked.length} line(s)</span>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-lg max-h-[420px] overflow-y-auto">
                            <RequisitionLinePicker lines={notPicked} picks={picks} setPicks={setPicks} />
                        </div>
                    </div>
                )}
                {showDirect && (
                    <div className="border-t border-slate-200 bg-amber-50/30 px-4 py-3">
                        <p className="text-sm font-bold text-slate-700">Item with no requisition</p>
                        <p className="text-xs text-slate-500 mb-2">Buying ahead — an expected order, a supplier minimum, a better rate, samples, store stock. It goes on the lines above with a reason; planning counts it as on order.</p>
                        <DirectItemsEditor items={direct} setItems={setDirect} supplierId={form.supplier_id} hideList />
                    </div>
                )}
            </div>
            <ErrorBox text={error} />

            {/* 3 · the bar */}
            <div className="sticky bottom-0 z-30 -mx-1 rounded-t-xl border border-slate-200 bg-white/95 backdrop-blur px-5 py-3 shadow-[0_-6px_16px_rgba(15,23,42,0.08)]">   {/* sticks to the bottom of the screen while the page scrolls */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <div className="tabular-nums">
                        <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">{groups.length} item(s){supplier ? ` · ${supplier.name}` : ''}</p>
                        <p className="text-lg font-black text-slate-900">{inr(money.total)} <span className="text-xs font-semibold text-slate-500">= {inr(money.base)} + GST {inr(money.gst)}</span></p>
                    </div>
                    {approval && <p className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg ${approval.tone === 'green' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>{approval.tone === 'green' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}{approval.text}</p>}
                    <div className="min-w-[280px] flex-1 text-xs">
                        {blockers.length > 0 ? <p className="text-rose-700 font-bold"><AlertTriangle size={13} className="inline -mt-0.5" /> {blockers[0]}{blockers.length > 1 ? ` (+${blockers.length - 1} more)` : ''}</p>
                            : finishBlockers.length > 0 ? <><p className="font-bold text-amber-900">To {sends ? 'send it' : 'issue it'} now:</p><ul className="text-amber-800 space-y-0.5">{finishBlockers.map(w => <li key={w}>• {w}</li>)}</ul><p className="text-slate-500">— or save it as a draft and finish later.</p></>
                                : warnings.length > 0 ? <ul className="text-amber-800 space-y-0.5">{warnings.map(w => <li key={w}>• {w}</li>)}</ul> : <p className="text-emerald-700 font-semibold">Ready to {sends ? 'send for approval' : 'issue'}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => create(false)} disabled={!!busy || blockers.length > 0} className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 disabled:opacity-50">{busy === 'DRAFT' ? 'Saving…' : 'Save as draft'}</button>
                        <PrimaryButton onClick={() => create(true)} busy={busy === 'FINISH'} disabled={!!busy || blockers.length > 0 || finishBlockers.length > 0}>{sends ? 'Create & send for approval' : 'Create & issue PO'}</PrimaryButton>
                    </div>
                </div>
            </div>
        </div>
    );
}

// An item from requisitions: one Order qty (purchase units) for its requisition lines. Above what they need asks why on the spot;
// below it covers the earliest needed-by first and the rest stays open (14 Dec 2026).
function OrderQtyCell({ g, why, rowSpan, onQty, onReset, onWhy }) {
    const value = g.typed == null ? String(g.need) : g.typed;
    const bad = !(g.want > 0);
    const less = !bad && g.want < g.need;
    return (
        <td className={`${td} text-right whitespace-nowrap`} rowSpan={rowSpan}>
            <input className={`w-28 px-2 py-1.5 text-sm text-right border rounded ${bad ? 'border-rose-400 bg-rose-50' : g.extra > 0 ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`}
                type="number" min="0" step="any" value={value} onChange={e => onQty(e.target.value)} aria-label={`Order quantity of ${g.label}`} />
            <span className="ml-1 text-xs text-slate-500">{g.purchase_uom}</span>
            <span className="block text-[11px] text-slate-500">requisitions need {fmt(g.need, 'x')} {g.purchase_uom}{g.factor !== 1 ? ` (${fmt(g.open, g.uom)} ${g.uom})` : ''}</span>
            {g.typed != null && Number(g.typed) !== g.need && <button type="button" onClick={onReset} className="text-[11px] font-semibold text-indigo-700 hover:underline">back to {fmt(g.need, 'x')}</button>}
            {g.extra > 0 && (
                <div className="mt-1.5 ml-auto w-56 text-left rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 whitespace-normal">
                    <p className="text-[11px] font-bold text-amber-900">+{fmt(g.extra, 'x')} {g.purchase_uom} more than the requisitions — why? *</p>
                    <select className={`mt-1 block w-full px-2 py-1 text-xs border rounded bg-white ${why.extra_reason ? 'border-slate-300' : 'border-rose-400'}`} value={why.extra_reason || ''} onChange={e => onWhy({ extra_reason: e.target.value })} aria-label={`Why more ${g.label} than the requisitions`}>
                        <option value="">— pick the reason —</option>{EXTRA_REASONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                    {(why.extra_reason === 'OTHER' || why.extra_reason === 'ADVANCE') && <input className="mt-1 block w-full px-2 py-1 text-xs border border-slate-300 rounded" value={why.extra_note || ''} onChange={e => onWhy({ extra_note: e.target.value })} placeholder={why.extra_reason === 'ADVANCE' ? 'Which buyer / order? (optional)' : 'Describe the reason *'} aria-label={`Reason note for ${g.label}`} />}
                    <p className="mt-1 text-[10px] text-amber-800">Planning counts it as on order, free for the next requisition.</p>
                </div>
            )}
            {less && <span className="block text-[11px] font-semibold text-amber-800">less than the requisitions — the rest stays open</span>}
            {!g.direct.length && !bad && g.units !== g.want && <span className="block text-xs font-bold text-slate-700">PO line = {fmt(g.units, 'x')} {g.purchase_uom} (whole units)</span>}
        </td>
    );
}

// The supplier, searched by name; those who supplied these items before first
function SupplierPicker({ suppliers, suggested, value, onChange }) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState('');
    const box = useRef(null);
    const field = useRef(null);
    useEffect(() => { const h = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
    const chosen = suppliers.find(s => String(s.id) === String(value));
    const words = q.trim().toLowerCase();
    const sugIds = new Set((suggested || []).map(s => String(s.id)));
    const sug = (suggested || []).filter(s => !words || s.name.toLowerCase().includes(words));
    const rest = suppliers.filter(s => !sugIds.has(String(s.id)) && (!words || `${s.name} ${s.state_name || ''} ${s.gstin || ''}`.toLowerCase().includes(words))).slice(0, 60);
    // The click must not reach the search box (its onClick opens the list again) and the field gives up focus.
    const pick = (e, id) => { e.stopPropagation(); onChange(String(id)); setOpen(false); setQ(''); field.current?.blur(); };
    return (
        <div ref={box} className="relative">
            <div className={`${inputCls} flex items-center gap-2 cursor-text`} onClick={() => setOpen(true)}>
                <Search size={15} className="text-slate-400 shrink-0" />
                <input ref={field} onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); e.currentTarget.blur(); } }} className="flex-1 min-w-0 bg-transparent focus:outline-none" value={open ? q : (chosen ? chosen.name : '')} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={chosen ? chosen.name : 'Search a supplier'} aria-label="Supplier" />
                {chosen && !open && <button type="button" onClick={(e) => { e.stopPropagation(); onChange(''); }} className="text-slate-400 hover:text-rose-600" aria-label="Clear the supplier"><X size={14} /></button>}
            </div>
            {open && (
                <div className="absolute z-40 mt-1 w-full min-w-[360px] max-h-80 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg">
                    {sug.length > 0 && <p className="px-3 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-emerald-700">Supplied these items before</p>}
                    {sug.map(s => <button key={s.id} type="button" onClick={(e) => pick(e, s.id)} className="w-full text-left px-3 py-2 hover:bg-indigo-50"><span className="font-semibold text-slate-800">{s.name}</span><span className="block text-xs text-slate-500">{s.items} of {s.of} item(s) · last PO {fmtDate(s.last_po_date)}</span></button>)}
                    {rest.length > 0 && <p className="px-3 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">{sug.length ? 'Other suppliers' : 'Suppliers'}</p>}
                    {rest.map(s => <button key={s.id} type="button" onClick={(e) => pick(e, s.id)} className="w-full text-left px-3 py-2 hover:bg-indigo-50"><span className="font-semibold text-slate-800">{s.name}</span><span className="block text-xs text-slate-500">{s.state_name}{s.gstin ? ` · ${s.gstin}` : ' · unregistered'}</span></button>)}
                    {!sug.length && !rest.length && <p className="px-3 py-3 text-sm text-slate-400">No supplier matches. Add suppliers under Purchasing → Suppliers.</p>}
                </div>
            )}
        </div>
    );
}
