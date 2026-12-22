// Trims by sales order (1 Dec 2026; owner: "back to trims reconcilation there is no price or cost" → "BUILD ALL 3"): every
// trim kit of the order added up per item — each batch from its latest trim report, or, with something handed and no report
// yet, worked out now (marked live, nothing saved) — with each batch's row under the item, and the order's trim money: kit,
// handed, used, net, lost / saved, the trim cost a garment planned and actual. Quantities for everyone who sees reconciliations;
// rates and values for the price roles only (the API leaves them out for the stores). Excel: items, batches, item × batch.
// 2 Dec 2026 (owner: "can we take all trims in order as issued trims for old order or atleast give me report here for so 0001"):
// "Count kits not handed in 3.0 as handed in full" — report only, nothing saved, no stock moves; those batches show as assumed.
// 2 Dec 2026 (owner: "combine both fabric and trims reco report in 1 page"): the page moved to OrderReconciliationPage
// (/v3/reconciliations/order); this file keeps the trims section and its Excel sheets, and sends the old link there.
import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { ChevronRight } from 'lucide-react';
import { StatusChip, fmt, money } from './recShared';
import { Drill } from './DrillDown';

const SOURCE = { REPORT: 'report', LIVE: 'live (no report yet)', ASSUMED: 'assumed handed in full', NOT_HANDED: 'nothing handed yet' };
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

export default function OrderTrimsPage() {
    const { search } = useLocation();
    return <Navigate to={`/v3/reconciliations/order${search}`} replace />;
}

// The trims' Excel sheets, added to the order's workbook.
export function addTrimSheets(wb, data, prices) {
    const m = data.money;
    const val = (x) => (prices ? { Rate: x.rate, 'Rate from': x.rate_source_label || (x.rate == null ? 'no rate' : ''), 'Kit value': x.kit_value, 'Handed value': x.handed_value, 'Used value': x.used_value, 'Net value': x.net_value, 'Over / under value': x.variance_value } : {});
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.items.map(x => ({ Item: x.label, Unit: x.uom, Kit: x.kit_qty, Handed: x.handed, 'Not handed': x.not_handed, Returned: x.returned, Net: x.net, Used: x.used, 'Over (+) / under (−)': x.variance, ...val(x) })),
        ...(prices ? [{ Item: 'Total (priced items)', 'Kit value': m.kit_value, 'Handed value': m.handed_value, 'Used value': m.used_value, 'Net value': m.net_value, 'Over / under value': r2(m.lost_value - m.saved_value) }] : [])]), 'Trim items');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.batches.map(b => ({ Kit: b.trim_order_no, Batch: b.floor_no ? `#${b.floor_no}` : '', 'Batch code': b.batch_code || '', From: SOURCE[b.source], Report: b.report ? `run ${b.report.run_no} ${b.report.status.toLowerCase()}` : '',
        'Garments cut': b.garments_cut, Rejected: b.garments_rejected, ...(prices && b.money ? { 'Kit value': b.money.kit_value, 'Net value': b.money.net_value, 'Used value': b.money.used_value, Lost: b.money.lost_value, 'Under (used more than handed)': b.money.saved_value, 'Cost a garment (actual)': b.money.cost_per_garment_actual, 'Cost a garment (planned)': b.money.cost_per_garment_planned } : {}) }))), 'Trim kits');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.items.flatMap(x => x.batches.map(b => ({ Item: x.label, Unit: x.uom, Kit: b.trim_order_no, Batch: b.floor_no ? `#${b.floor_no}` : '', From: SOURCE[b.source], 'Kit qty': b.kit_qty, Handed: b.handed, Returned: b.returned, Net: b.net, Used: b.used, 'Over / under': b.variance,
        ...(prices ? { Rate: b.rate, 'Net value': b.net_value, 'Over / under value': b.variance_value } : {}) })))), 'Trim item by kit');
}

// Trims of the order: KPIs, kits (batches), items with each kit under them.
export function TrimsSection({ data, prices, assume, detail = null, onOpen = () => {} }) {
    const [open, setOpen] = useState(new Set());
    const [q, setQ] = useState('');
    const items = useMemo(() => (data?.items || []).filter(i => !q || i.label.toLowerCase().includes(q.toLowerCase())), [data, q]);
    const m = data.money || {};   // left out for the stores (22 Dec 2026: the store view crashed on m.garments_good)
    const flip = (id) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    return (<>
            {data.counts.not_handed > 0 && !assume && <p className="mb-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{data.counts.not_handed} of {data.counts.kits} kit(s) were never handed in 3.0 — nothing to measure. Tick <b>Count kits not handed in 3.0 as handed in full</b> to see the order's trims on that basis.</p>}
            {data.counts.assumed > 0 && <p className="mb-3 text-sm text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2"><b>{data.counts.assumed} kit(s) assumed handed in full</b> (never handed in 3.0): handed = the kit, set against what the good garments should use. A report only — nothing is saved and no stock moves.</p>}
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
                    <Kpi label="Kits" value={data.counts.kits} sub={`${data.counts.reported} reported · ${data.counts.live} live · ${data.counts.assumed ? `${data.counts.assumed} assumed · ` : ''}${data.counts.not_handed} nothing handed`} />
                    <Kpi label="Garments" value={data.garments_cut} sub={`${m.garments_good} good (kits with trims handed)`} />
                    {prices && <>
                        <Kpi label="Kit value" value={money(m.kit_value)} sub="planned, at the item rates" />
                        <Kpi label="Net handed" value={money(m.net_value)} sub={`handed ${money(m.handed_value)} − returned`} />
                        <Kpi label="Lost / unaccounted" value={money(m.lost_value)} sub={`handed, not used or returned · under ${money(m.saved_value)} (used more than handed — still owed)`} tone={m.lost_value > 0 ? 'rose' : null} />
                        <Kpi label="Trim cost a garment" value={m.cost_per_garment_actual == null ? '—' : `₹${fmt(m.cost_per_garment_actual, 2)}`} sub={`actual · planned ${m.cost_per_garment_planned == null ? '—' : `₹${fmt(m.cost_per_garment_planned, 2)}`}`} />
                    </>}
                </div>
                {prices && m.unpriced_items > 0 && <p className="mb-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{m.unpriced_items} trim item(s) have no rate — counted, not valued. <Link to="/v3/masters/trim-rates" className="font-bold underline">Give them a standard rate</Link>.</p>}
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
                    <p className="px-4 pt-3 text-xs font-black uppercase tracking-widest text-slate-500">Kits (one a batch)</p>
                    <table className="w-full text-sm">
                        <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Kit</th><th className="px-3 py-2 text-left">Batch</th><th className="px-3 py-2 text-left">From</th><th className="px-3 py-2 text-right">Garments</th>
                            {prices && <><th className="px-3 py-2 text-right">Kit value</th><th className="px-3 py-2 text-right">Net value</th><th className="px-3 py-2 text-right">Lost</th><th className="px-3 py-2 text-right">Under</th><th className="px-3 py-2 text-right">Cost a garment</th></>}</tr></thead>
                        <tbody>{data.batches.map(b => (
                            <tr key={b.kit_id} className="border-t border-slate-100">
                                <td className="px-3 py-1.5 font-semibold">{b.trim_order_no}</td>
                                <td className="px-3 py-1.5">{b.floor_no ? `#${b.floor_no}` : '—'} <span className="text-xs text-slate-400">{b.batch_code}</span></td>
                                <td className="px-3 py-1.5 text-xs">{b.report ? <Link to={`/v3/reconciliations/${b.report.id}`} className="inline-flex items-center gap-1 text-indigo-700 hover:underline">run {b.report.run_no} <StatusChip status={b.report.status} />{b.report.outdated && <span className="text-rose-700"> outdated</span>}</Link>
                                    : <span className={b.source === 'LIVE' ? 'text-amber-700 font-semibold' : b.source === 'ASSUMED' ? 'text-indigo-700 font-semibold' : 'text-slate-400'}>{SOURCE[b.source]}</span>}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums">{b.garments_cut ?? '—'}</td>
                                {prices && <><td className="px-3 py-1.5 text-right tabular-nums">{money(b.money?.kit_value)}</td><td className="px-3 py-1.5 text-right tabular-nums">{money(b.money?.net_value)}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums text-rose-700">{b.money?.lost_value ? money(b.money.lost_value) : '—'}</td><td className="px-3 py-1.5 text-right tabular-nums text-amber-700">{b.money?.saved_value ? money(b.money.saved_value) : '—'}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums">{b.money?.cost_per_garment_actual == null ? '—' : `₹${fmt(b.money.cost_per_garment_actual, 2)}`}</td></>}
                            </tr>))}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={3}>{data.batches.length} kit(s)</td><td className="px-3 py-2 text-right tabular-nums">{data.garments_cut}</td>
                            {prices && <><td className="px-3 py-2 text-right tabular-nums">{money(m.kit_value)}</td><td className="px-3 py-2 text-right tabular-nums">{money(m.net_value)}</td><td className="px-3 py-2 text-right tabular-nums">{money(m.lost_value)}</td><td className="px-3 py-2 text-right tabular-nums">{money(m.saved_value)}</td><td className="px-3 py-2 text-right tabular-nums">{m.cost_per_garment_actual == null ? '—' : `₹${fmt(m.cost_per_garment_actual, 2)}`}</td></>}</tr></tfoot>
                    </table>
                </div>

                <div className="flex items-center gap-2 mb-2"><p className="text-xs font-black uppercase tracking-widest text-slate-500">Trim items</p>
                    <input className="ml-auto px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-64" value={q} onChange={e => setQ(e.target.value)} placeholder="Search an item" /></div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[980px]">
                        <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2">Kit</th><th className="px-3 py-2">Handed</th><th className="px-3 py-2">Returned</th><th className="px-3 py-2">Net</th><th className="px-3 py-2">Used</th><th className="px-3 py-2">Over / under</th>
                            {prices && <><th className="px-3 py-2">Kit value</th><th className="px-3 py-2">Net value</th><th className="px-3 py-2">Over / under value</th></>}</tr></thead>
                        <tbody>{items.map(x => (<FragmentRows key={x.item_id} x={x} prices={prices} open={open.has(x.item_id)} onFlip={() => flip(x.item_id)} detail={detail} onOpen={onOpen} />))}
                            {!items.length && <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">{data.items.length ? 'No item matches.' : 'No trims handed on this order yet.'}</td></tr>}</tbody>
                        {prices && <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700 text-right tabular-nums"><tr><td className="px-3 py-2 text-left" colSpan={7}>{items.length} item(s){m.unpriced_items ? ` · ${m.unpriced_items} without a rate` : ''}</td>
                            <td className="px-3 py-2">{money(r2(items.reduce((s, i) => s + (i.kit_value || 0), 0)))}</td><td className="px-3 py-2">{money(r2(items.reduce((s, i) => s + (i.net_value || 0), 0)))}</td><td className="px-3 py-2">{money(r2(items.reduce((s, i) => s + (i.variance_value || 0), 0)))}</td></tr></tfoot>}
                    </table>
                </div>
                <p className="mt-2 text-xs text-slate-500">Over (+) = handed and not used or returned: lost / unaccounted. Under (−) = used more than handed. Click an item for its batches.</p>
    </>);
}

function FragmentRows({ x, prices, open, onFlip, detail, onOpen }) {
    const tone = (v) => (v > 0.0005 ? 'text-rose-700' : v < -0.0005 ? 'text-amber-700' : 'text-emerald-700');
    // a figure opens the rows behind it (every kit's) — the click mustn't also fold the row
    const D = ({ col, title, children }) => <span onClick={e => e.stopPropagation()}><Drill detail={detail} section={x.item_id} col={col} onOpen={(s, c) => onOpen(s, c, title)}>{children}</Drill></span>;
    return (<>
        <tr className="border-t border-slate-100 text-right tabular-nums cursor-pointer hover:bg-slate-50" onClick={onFlip}>
            <td className="px-3 py-1.5 text-left font-semibold text-slate-800"><ChevronRight size={13} className={`inline -mt-0.5 mr-1 transition-transform ${open ? 'rotate-90' : ''}`} />{x.label}
                <span className="block text-xs font-normal text-slate-500 ml-4">{x.uom} · {x.batches.length} batch(es){prices ? <> · <D col="rate" title="Rate">{x.rate != null ? `₹${fmt(x.rate, 4)} a ${x.uom} (${x.rate_source_label})` : 'no rate'}</D></> : ''}</span></td>
            <td className="px-3 py-1.5"><D col="kit_qty" title="Kit">{fmt(x.kit_qty)}</D></td><td className="px-3 py-1.5"><D col="handed" title="Handed">{fmt(x.handed)}</D></td><td className="px-3 py-1.5"><D col="returned" title="Returned">{fmt(x.returned)}</D></td>
            <td className="px-3 py-1.5 font-semibold"><D col="net" title="Net">{fmt(x.net)}</D></td><td className="px-3 py-1.5"><D col="used" title="Used">{fmt(x.used)}</D></td>
            <td className={`px-3 py-1.5 font-bold ${tone(x.variance)}`}><D col="variance" title="Over / under">{x.variance > 0 ? '+' : ''}{fmt(x.variance)}</D></td>
            {prices && <><td className="px-3 py-1.5"><D col="kit_value" title="Kit value">{money(x.kit_value)}</D></td><td className="px-3 py-1.5 font-semibold"><D col="net_value" title="Net value">{money(x.net_value)}</D></td>
                <td className={`px-3 py-1.5 font-bold ${tone(x.variance_value || 0)}`}><D col="variance_value" title="Over / under value">{x.variance_value == null ? '—' : money(x.variance_value)}</D></td></>}
        </tr>
        {open && x.batches.map((b, i) => (
            <tr key={i} className="bg-slate-50/70 text-right tabular-nums text-xs text-slate-600">
                <td className="px-3 py-1 text-left pl-10">{b.trim_order_no} · {b.floor_no ? `#${b.floor_no}` : '—'} <span className="text-slate-400">{SOURCE[b.source]}</span></td>
                <td className="px-3 py-1">{fmt(b.kit_qty)}</td><td className="px-3 py-1">{fmt(b.handed)}</td><td className="px-3 py-1">{fmt(b.returned)}</td><td className="px-3 py-1">{fmt(b.net)}</td><td className="px-3 py-1">{fmt(b.used)}</td>
                <td className={`px-3 py-1 ${tone(b.variance)}`}>{b.variance > 0 ? '+' : ''}{fmt(b.variance)}</td>
                {prices && <><td className="px-3 py-1">{money(b.kit_value)}</td><td className="px-3 py-1">{money(b.net_value)}</td><td className="px-3 py-1">{b.variance_value == null ? '—' : money(b.variance_value)}</td></>}
            </tr>))}
    </>);
}

export function Kpi({ label, value, sub, tone }) {
    return <div className={`border rounded-xl px-3 py-2 ${tone === 'rose' ? 'border-rose-200 bg-rose-50' : tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-lg font-black text-slate-900 tabular-nums">{value}</p><p className="text-[11px] text-slate-500 truncate" title={typeof sub === 'string' ? sub : undefined}>{sub}</p></div>;
}
