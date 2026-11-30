// Trims by sales order (1 Dec 2026; owner: "back to trims reconcilation there is no price or cost" → "BUILD ALL 3"): every
// trim kit of the order added up per item — each batch from its latest trim report, or, with something handed and no report
// yet, worked out now (marked live, nothing saved) — with each batch's row under the item, and the order's trim money: kit,
// handed, used, net, lost / saved, the trim cost a garment planned and actual. Quantities for everyone who sees reconciliations;
// rates and values for the price roles only (the API leaves them out for the stores). Excel: items, batches, item × batch.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { ChevronRight, Download } from 'lucide-react';
import { reconciliationsApi } from '../api/reconciliationsApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useSeesPrices } from '../V3Access';
import { StatusChip, fmt, money } from './recShared';

const SOURCE = { REPORT: 'report', LIVE: 'live (no report yet)', NOT_HANDED: 'nothing handed yet' };
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

export default function OrderTrimsPage() {
    const prices = useSeesPrices();
    const [params, setParams] = useSearchParams();
    const orderId = params.get('order') || '';
    const [orders, setOrders] = useState(null);
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [open, setOpen] = useState(new Set());
    const [q, setQ] = useState('');
    useEffect(() => { reconciliationsApi.trimOrders().then(r => setOrders(r.data)).catch(err => setError(apiError(err, 'Failed to load the orders.'))); }, []);
    useEffect(() => {
        if (!orderId) { setData(null); return; }
        setData(null); setError('');
        reconciliationsApi.orderTrims(orderId).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
    }, [orderId]);
    const items = useMemo(() => (data?.items || []).filter(i => !q || i.label.toLowerCase().includes(q.toLowerCase())), [data, q]);
    const m = data?.money;
    const flip = (id) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const download = () => {
        const wb = XLSX.utils.book_new();
        const val = (x) => (prices ? { Rate: x.rate, 'Rate from': x.rate_source_label || (x.rate == null ? 'no rate' : ''), 'Kit value': x.kit_value, 'Handed value': x.handed_value, 'Used value': x.used_value, 'Net value': x.net_value, 'Over / under value': x.variance_value } : {});
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.items.map(x => ({ Item: x.label, Unit: x.uom, Kit: x.kit_qty, Handed: x.handed, 'Not handed': x.not_handed, Returned: x.returned, Net: x.net, Used: x.used, 'Over (+) / under (−)': x.variance, ...val(x) })),
            ...(prices ? [{ Item: 'Total (priced items)', 'Kit value': m.kit_value, 'Handed value': m.handed_value, 'Used value': m.used_value, 'Net value': m.net_value, 'Over / under value': r2(m.lost_value - m.saved_value) }] : [])]), 'Items');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.batches.map(b => ({ Kit: b.trim_order_no, Batch: b.floor_no ? `#${b.floor_no}` : '', 'Batch code': b.batch_code || '', From: SOURCE[b.source], Report: b.report ? `run ${b.report.run_no} ${b.report.status.toLowerCase()}` : '',
            'Garments cut': b.garments_cut, Rejected: b.garments_rejected, ...(prices && b.money ? { 'Kit value': b.money.kit_value, 'Net value': b.money.net_value, 'Used value': b.money.used_value, Lost: b.money.lost_value, 'Under (used more than handed)': b.money.saved_value, 'Cost a garment (actual)': b.money.cost_per_garment_actual, 'Cost a garment (planned)': b.money.cost_per_garment_planned } : {}) }))), 'Batches');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.items.flatMap(x => x.batches.map(b => ({ Item: x.label, Unit: x.uom, Kit: b.trim_order_no, Batch: b.floor_no ? `#${b.floor_no}` : '', From: SOURCE[b.source], 'Kit qty': b.kit_qty, Handed: b.handed, Returned: b.returned, Net: b.net, Used: b.used, 'Over / under': b.variance,
            ...(prices ? { Rate: b.rate, 'Net value': b.net_value, 'Over / under value': b.variance_value } : {}) })))), 'Item by batch');
        XLSX.writeFile(wb, `trims-${data.order.order_no.replace(/\//g, '-')}.xlsx`);
    };
    return (
        <div>
            <PageHeader title="Trims by sales order" subtitle="Every trim kit of the order added up per item — each batch from its trim reconciliation, or worked out now where there is none yet." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[320px]" value={orderId} onChange={e => setParams(e.target.value ? { order: e.target.value } : {})} aria-label="Sales order">
                    <option value="">{orders ? '— pick a sales order —' : 'Loading…'}</option>
                    {(orders || []).map(o => <option key={o.id} value={o.id}>{o.order_no} · {o.customer} · {o.kits} kit(s), {o.reported} reported</option>)}
                </select>
                <Link to="/v3/reconciliations?kind=TRIM" className="text-sm font-bold text-indigo-700 hover:underline">Trim reports by batch</Link>
                {data && <button type="button" onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel</button>}
            </div>
            <ErrorBox text={error} />
            {!orderId ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-8 text-center">Pick a sales order.</p> : !data ? (!error && <Loading />) : (<>
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
                    <Kpi label="Kits" value={data.counts.kits} sub={`${data.counts.reported} reported · ${data.counts.live} live · ${data.counts.not_handed} nothing handed`} />
                    <Kpi label="Garments" value={data.garments_cut} sub={`${m.garments_good} good (kits with trims handed)`} />
                    {prices && <>
                        <Kpi label="Kit value" value={money(m.kit_value)} sub="planned, at the item rates" />
                        <Kpi label="Net handed" value={money(m.net_value)} sub={`handed ${money(m.handed_value)} − returned`} />
                        <Kpi label="Lost / unaccounted" value={money(m.lost_value)} sub={`handed, not used or returned · under ${money(m.saved_value)} (used more than handed — still owed)`} tone={m.lost_value > 0 ? 'rose' : null} />
                        <Kpi label="Trim cost a garment" value={m.cost_per_garment_actual == null ? '—' : `₹${fmt(m.cost_per_garment_actual, 2)}`} sub={`actual · planned ${m.cost_per_garment_planned == null ? '—' : `₹${fmt(m.cost_per_garment_planned, 2)}`}`} />
                    </>}
                </div>
                {prices && m.unpriced_items > 0 && <p className="mb-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{m.unpriced_items} item(s) have no rate — counted, not valued. <Link to="/v3/masters/trim-rates" className="font-bold underline">Give them a standard rate</Link>.</p>}

                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
                    <p className="px-4 pt-3 text-xs font-black uppercase tracking-widest text-slate-500">Batches</p>
                    <table className="w-full text-sm">
                        <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Kit</th><th className="px-3 py-2 text-left">Batch</th><th className="px-3 py-2 text-left">From</th><th className="px-3 py-2 text-right">Garments</th>
                            {prices && <><th className="px-3 py-2 text-right">Kit value</th><th className="px-3 py-2 text-right">Net value</th><th className="px-3 py-2 text-right">Lost</th><th className="px-3 py-2 text-right">Under</th><th className="px-3 py-2 text-right">Cost a garment</th></>}</tr></thead>
                        <tbody>{data.batches.map(b => (
                            <tr key={b.kit_id} className="border-t border-slate-100">
                                <td className="px-3 py-1.5 font-semibold">{b.trim_order_no}</td>
                                <td className="px-3 py-1.5">{b.floor_no ? `#${b.floor_no}` : '—'} <span className="text-xs text-slate-400">{b.batch_code}</span></td>
                                <td className="px-3 py-1.5 text-xs">{b.report ? <Link to={`/v3/reconciliations/${b.report.id}`} className="inline-flex items-center gap-1 text-indigo-700 hover:underline">run {b.report.run_no} <StatusChip status={b.report.status} />{b.report.outdated && <span className="text-rose-700"> outdated</span>}</Link>
                                    : <span className={b.source === 'LIVE' ? 'text-amber-700 font-semibold' : 'text-slate-400'}>{SOURCE[b.source]}</span>}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums">{b.garments_cut ?? '—'}</td>
                                {prices && <><td className="px-3 py-1.5 text-right tabular-nums">{money(b.money?.kit_value)}</td><td className="px-3 py-1.5 text-right tabular-nums">{money(b.money?.net_value)}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums text-rose-700">{b.money?.lost_value ? money(b.money.lost_value) : '—'}</td><td className="px-3 py-1.5 text-right tabular-nums text-amber-700">{b.money?.saved_value ? money(b.money.saved_value) : '—'}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums">{b.money?.cost_per_garment_actual == null ? '—' : `₹${fmt(b.money.cost_per_garment_actual, 2)}`}</td></>}
                            </tr>))}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={3}>{data.batches.length} kit(s)</td><td className="px-3 py-2 text-right tabular-nums">{data.garments_cut}</td>
                            {prices && <><td className="px-3 py-2 text-right tabular-nums">{money(m.kit_value)}</td><td className="px-3 py-2 text-right tabular-nums">{money(m.net_value)}</td><td className="px-3 py-2 text-right tabular-nums">{money(m.lost_value)}</td><td className="px-3 py-2 text-right tabular-nums">{money(m.saved_value)}</td><td className="px-3 py-2 text-right tabular-nums">{m.cost_per_garment_actual == null ? '—' : `₹${fmt(m.cost_per_garment_actual, 2)}`}</td></>}</tr></tfoot>
                    </table>
                </div>

                <div className="flex items-center gap-2 mb-2"><p className="text-xs font-black uppercase tracking-widest text-slate-500">Items</p>
                    <input className="ml-auto px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-64" value={q} onChange={e => setQ(e.target.value)} placeholder="Search an item" /></div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[980px]">
                        <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2">Kit</th><th className="px-3 py-2">Handed</th><th className="px-3 py-2">Returned</th><th className="px-3 py-2">Net</th><th className="px-3 py-2">Used</th><th className="px-3 py-2">Over / under</th>
                            {prices && <><th className="px-3 py-2">Kit value</th><th className="px-3 py-2">Net value</th><th className="px-3 py-2">Over / under value</th></>}</tr></thead>
                        <tbody>{items.map(x => (<FragmentRows key={x.item_id} x={x} prices={prices} open={open.has(x.item_id)} onFlip={() => flip(x.item_id)} />))}
                            {!items.length && <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">{data.items.length ? 'No item matches.' : 'No trims handed on this order yet.'}</td></tr>}</tbody>
                        {prices && <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700 text-right tabular-nums"><tr><td className="px-3 py-2 text-left" colSpan={7}>{items.length} item(s){m.unpriced_items ? ` · ${m.unpriced_items} without a rate` : ''}</td>
                            <td className="px-3 py-2">{money(r2(items.reduce((s, i) => s + (i.kit_value || 0), 0)))}</td><td className="px-3 py-2">{money(r2(items.reduce((s, i) => s + (i.net_value || 0), 0)))}</td><td className="px-3 py-2">{money(r2(items.reduce((s, i) => s + (i.variance_value || 0), 0)))}</td></tr></tfoot>}
                    </table>
                </div>
                <p className="mt-2 text-xs text-slate-500">Over (+) = handed and not used or returned: lost / unaccounted. Under (−) = used more than handed. Click an item for its batches.</p>
            </>)}
        </div>
    );
}

function FragmentRows({ x, prices, open, onFlip }) {
    const tone = (v) => (v > 0.0005 ? 'text-rose-700' : v < -0.0005 ? 'text-amber-700' : 'text-emerald-700');
    return (<>
        <tr className="border-t border-slate-100 text-right tabular-nums cursor-pointer hover:bg-slate-50" onClick={onFlip}>
            <td className="px-3 py-1.5 text-left font-semibold text-slate-800"><ChevronRight size={13} className={`inline -mt-0.5 mr-1 transition-transform ${open ? 'rotate-90' : ''}`} />{x.label}
                <span className="block text-xs font-normal text-slate-500 ml-4">{x.uom} · {x.batches.length} batch(es){prices ? (x.rate != null ? ` · ₹${fmt(x.rate, 4)} a ${x.uom} (${x.rate_source_label})` : ' · no rate') : ''}</span></td>
            <td className="px-3 py-1.5">{fmt(x.kit_qty)}</td><td className="px-3 py-1.5">{fmt(x.handed)}</td><td className="px-3 py-1.5">{fmt(x.returned)}</td><td className="px-3 py-1.5 font-semibold">{fmt(x.net)}</td><td className="px-3 py-1.5">{fmt(x.used)}</td>
            <td className={`px-3 py-1.5 font-bold ${tone(x.variance)}`}>{x.variance > 0 ? '+' : ''}{fmt(x.variance)}</td>
            {prices && <><td className="px-3 py-1.5">{money(x.kit_value)}</td><td className="px-3 py-1.5 font-semibold">{money(x.net_value)}</td><td className={`px-3 py-1.5 font-bold ${tone(x.variance_value || 0)}`}>{x.variance_value == null ? '—' : money(x.variance_value)}</td></>}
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

function Kpi({ label, value, sub, tone }) {
    return <div className={`border rounded-xl px-3 py-2 ${tone === 'rose' ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-lg font-black text-slate-900 tabular-nums">{value}</p><p className="text-[11px] text-slate-500 truncate">{sub}</p></div>;
}
