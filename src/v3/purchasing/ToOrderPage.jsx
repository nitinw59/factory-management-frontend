// To order (3 Nov 2026, owner: "there is no way for purchase manager to see line items to order"): one row per item on an approved
// requisition that is not yet fully on a purchase order, earliest need first. Tick lines and create the PO; a DTM need still waiting
// for its code gets it on the PO, or goes In-house from the order page.
// 8 Dec 2026 (owner: "add close line button where user select line items and can create purchase order or close line"): the ticked
// lines can also be closed with a reason (purchase manager / factory admin) — not needed, bought outside 3.0 … Each need goes back to
// the buy list and the raiser sees it in My work, as when one line is closed on the requisition.
// 16 Dec 2026 (owner: "once line change on bom alert purchase manager and do not let purchase manager order item line if it is no more
// order bom"): lines an order's BOM no longer needs are red, listed on top with Close these lines, and kept off Create purchase order
// (a partly dropped line is capped; the server refuses the rest). PO lines not delivered yet for such quantities are listed too.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag, XCircle } from 'lucide-react';
import { purchasingApi } from '../api/purchasingApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import Modal from '../../shared/Modal';
import { planningApi } from '../api/planningApi';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { useV3Live } from '../live';
import { RequisitionChanges, ChangedChip } from './RequisitionChanges';
import { BomDropChip, PoBomDrops } from './bomDrop';

const fmt = (v, uom) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 3 });
const th = 'px-3 py-2', td = 'px-3 py-2';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export default function ToOrderPage() {
    const navigate = useNavigate();
    const [lines, setLines] = useState(null);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [kind, setKind] = useState('');
    const [lateOnly, setLateOnly] = useState(false);
    const [type, setType] = useState('');
    const [brand, setBrand] = useState('');
    const [order, setOrder] = useState('');
    const [colour, setColour] = useState('');
    const [dtmOnly, setDtmOnly] = useState(false);
    const [picked, setPicked] = useState(() => new Set());
    const [canClose, setCanClose] = useState(false);
    const [canManage, setCanManage] = useState(false);   // decide on PO lines (1 Jan 2027)
    useEffect(() => { purchasingApi.permissions().then(r => setCanManage(Boolean(r.data?.manage))).catch(() => {}); }, []);
    const [closing, setClosing] = useState(false);   // the close dialog
    const [notice, setNotice] = useState('');
    useEffect(() => { planningApi.permissions().then(r => setCanClose(Boolean(r.data?.prApprove))).catch(() => {}); }, []);
    // requisition changes to note (15 Dec 2026, migration 125): all of them on top — also lines already on a draft PO
    const [changes, setChanges] = useState(null);
    const [poDrops, setPoDrops] = useState(null);   // PO lines no longer on the order's BOM (16 Dec 2026)
    const [closeSet, setCloseSet] = useState(null);   // lines the close dialog is for
    const load = useCallback(() => Promise.all([
        purchasingApi.openRequisitionLines().then(r => setLines(r.data)).catch(err => setError(apiError(err, 'Failed to load the lines to order.'))),
        purchasingApi.requisitionNotices().then(r => setChanges(r.data)).catch(() => setChanges(null)),
        purchasingApi.bomDrops().then(r => setPoDrops(r.data)).catch(() => setPoDrops(null)),
    ]), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const isLate = (l) => Boolean(l.needed_by) && l.needed_by < today();
    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (lines || []).filter(l => (!kind || l.kind === kind) && (!lateOnly || isLate(l)) && (!type || l.type_name === type) && (!brand || l.brand === brand)
            && (!order || l.orders.includes(order)) && (!colour || (l.colours || []).includes(colour)) && (!dtmOnly || l.dtm_pending)
            && (!q || `${l.label} ${l.type_name || ''} ${l.pr_no} ${l.orders.join(' ')} ${(l.colours || []).join(' ')}`.toLowerCase().includes(q)));
    }, [lines, search, kind, lateOnly, type, brand, order, colour, dtmOnly]);
    // Each list offers what the lines hold (of the chosen kind); a choice with nothing left is cleared.
    const ofKind = useMemo(() => (lines || []).filter(l => !kind || l.kind === kind), [lines, kind]);
    const sorted = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    const types = useMemo(() => sorted(ofKind.map(l => l.type_name)), [ofKind]);
    const brands = useMemo(() => sorted(ofKind.map(l => l.brand)), [ofKind]);
    const orders = useMemo(() => sorted(ofKind.flatMap(l => l.orders)), [ofKind]);
    const colours = useMemo(() => sorted(ofKind.flatMap(l => l.colours || [])), [ofKind]);
    useEffect(() => { if (type && !types.includes(type)) setType(''); if (brand && !brands.includes(brand)) setBrand(''); if (order && !orders.includes(order)) setOrder(''); if (colour && !colours.includes(colour)) setColour(''); }, [types, brands, orders, colours]); // eslint-disable-line react-hooks/exhaustive-deps
    const filtered = Boolean(search || kind || lateOnly || type || brand || order || colour || dtmOnly);
    const clearAll = () => { setSearch(''); setKind(''); setLateOnly(false); setType(''); setBrand(''); setOrder(''); setColour(''); setDtmOnly(false); };
    const pick = (label, value, set, list) => (
        <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg max-w-[190px]" value={value} onChange={e => set(e.target.value)} aria-label={label}>
            <option value="">{label}: all</option>
            {list.map(x => <option key={x} value={x}>{x}</option>)}
        </select>
    );
    const toggle = (id) => setPicked(cur => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const allOn = shown.length > 0 && shown.every(l => picked.has(l.id));
    const toggleAll = () => setPicked(cur => { const n = new Set(cur); shown.forEach(l => { if (allOn) n.delete(l.id); else n.add(l.id); }); return n; });
    const stillThere = [...picked].filter(id => (lines || []).some(l => l.id === id));
    const dropped = (lines || []).filter(l => l.bom_drop);
    const noOrder = new Set(dropped.filter(l => !(l.bom_drop.orderable > 1e-9)).map(l => l.id));   // can't go on a PO at all
    const toPo = stillThere.filter(id => !noOrder.has(id));
    const keptOff = stillThere.length - toPo.length;
    const units = [...new Set(shown.map(l => l.uom))];
    const late = (lines || []).filter(isLate).length;

    return (
        <div>
            <PageHeader title="To order" subtitle="Items on approved requisitions that are not yet on a purchase order, earliest need first. Tick the lines for one supplier and create the PO." />
            <ErrorBox text={error} />
            <RequisitionChanges id="changes" notices={changes?.notices} canNote={changes?.can_note} onNoted={load} />
            {dropped.length > 0 && (
                <div id="bom-drops" className="mb-4 bg-rose-50 border border-rose-300 rounded-xl p-3">
                    <div className="flex flex-wrap items-start gap-2">
                        <div className="flex-1 min-w-[320px]">
                            <p className="text-sm font-black text-rose-900">{dropped.length} requisition line(s) no longer on the order's BOM</p>
                            <p className="text-xs text-rose-900">The order changed after the requisition was raised (a Style BOM change, a cancelled line or order, a smaller quantity). What it no longer needs can't be put on a purchase order — close the line; if it is still wanted, the planner raises it again from the buy list.</p>
                        </div>
                        {canClose && <SecondaryButton onClick={() => { setNotice(''); setCloseSet(dropped.filter(l => noOrder.has(l.id)).map(l => l.id)); setClosing(true); }} disabled={!noOrder.size}><XCircle size={14} /> Close these lines ({noOrder.size})</SecondaryButton>}
                    </div>
                    <ul className="mt-2 space-y-1">{dropped.map(l => (
                        <li key={l.id} className="text-xs bg-white border border-rose-200 rounded-lg px-2 py-1.5">
                            <span className="font-semibold text-slate-800">{l.label}</span> · <Link to={`/v3/planning/purchase-requisitions/${l.pr_id}`} className="text-indigo-700 hover:underline">{l.pr_no}</Link> line {l.line_no}
                            <BomDropChip drop={l.bom_drop} uom={l.uom} className="mt-1" />
                        </li>
                    ))}</ul>
                </div>
            )}
            <PoBomDrops id="po-bom-drops" rows={poDrops} canManage={canManage} onChanged={load} />
            {notice && <p className="mb-3 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 whitespace-pre-line">{notice}</p>}
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="w-72"><SearchInput value={search} onChange={setSearch} placeholder="Item, type, colour, order, requisition" /></div>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={kind} onChange={e => setKind(e.target.value)} aria-label="Kind of item">
                    <option value="">All items</option><option value="TRIM">Trims</option><option value="FABRIC">Fabric</option><option value="STORE">Store (spares / general)</option>
                </select>
                {pick('Trim type', type, setType, types)}
                {pick('Brand', brand, setBrand, brands)}
                {pick('Order', order, setOrder, orders)}
                {pick('Colour', colour, setColour, colours)}
                <label className="inline-flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={lateOnly} onChange={e => setLateOnly(e.target.checked)} /> Late only{late > 0 ? ` (${late})` : ''}</label>
                <label className="inline-flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={dtmOnly} onChange={e => setDtmOnly(e.target.checked)} /> DTM code needed</label>
                {filtered && <button type="button" onClick={clearAll} className="text-sm font-bold text-slate-600 hover:underline">Clear filters</button>}
                <div className="ml-auto flex items-center gap-3">
                    {stillThere.length > 0 && <span className="text-sm text-slate-600">{stillThere.length} line(s) ticked</span>}
                    {keptOff > 0 && <span className="text-xs font-semibold text-rose-700">{keptOff} ticked line(s) no longer on the order's BOM — left off the PO</span>}
                    {canClose && <SecondaryButton disabled={!stillThere.length} onClick={() => { setNotice(''); setCloseSet(null); setClosing(true); }}><XCircle size={14} /> Close lines</SecondaryButton>}
                    <PrimaryButton disabled={!toPo.length} onClick={() => navigate(`/v3/purchasing/orders/new?lines=${toPo.join(',')}`)}><ShoppingBag size={14} /> Create purchase order</PrimaryButton>
                </div>
            </div>
            {!lines ? (!error && <Loading />) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[980px]">
                        <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50">
                            <tr>
                                <th className={`${th} w-8`}><input type="checkbox" checked={allOn} onChange={toggleAll} aria-label="Tick all lines shown" /></th>
                                <th className={th}>Item</th><th className={th}>Garment colour</th><th className={th}>Order</th><th className={th}>Requisition</th><th className={th}>Needed by</th>
                                <th className={`${th} text-right`}>To order</th><th className={`${th} text-right`}>In purchase unit</th>
                            </tr>
                        </thead>
                        <tbody>
                            {shown.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">Nothing to order{filtered ? ' with these filters' : ''}.</td></tr>}
                            {shown.map(l => (
                                <tr key={l.id} className={`border-t border-slate-100 align-top ${l.bom_drop ? 'bg-rose-50/50' : picked.has(l.id) ? 'bg-indigo-50/40' : ''}`}>
                                    <td className={td}><input type="checkbox" checked={picked.has(l.id)} onChange={() => toggle(l.id)} aria-label={`Tick ${l.label}`} /></td>
                                    <td className={td}>
                                        <span className="font-semibold text-slate-800">{l.label}</span>
                                        <ChangedChip notices={l.notices} />
                                        <span className="block text-xs text-slate-500">{l.type_name}{l.hsn_code ? ` · HSN ${l.hsn_code}` : ''}</span>
                                        {l.dtm_pending && <span className="mt-0.5 inline-block text-[11px] font-black px-1.5 py-0.5 rounded border bg-violet-50 text-violet-800 border-violet-300">DTM: code needed on the PO</span>}
                                        {l.not_needed_qty > 0 && <span className="block text-[11px] text-amber-800">{fmt(l.not_needed_qty, l.uom)} {l.uom} already covered by a firm PO</span>}
                                        <BomDropChip drop={l.bom_drop} uom={l.uom} />
                                    </td>
                                    <td className={`${td} text-xs text-slate-700`}>{(l.colours || []).join(', ') || '—'}</td>
                                    <td className={`${td} text-xs whitespace-nowrap`}>{(l.order_refs || []).length ? l.order_refs.map(o => <Link key={o.id} to={`/v3/planning/orders/${o.id}?tab=${l.kind === 'FABRIC' ? 'FABRIC' : 'TRIM'}`} className="block text-indigo-700 hover:underline">{o.order_no}</Link>) : '—'}</td>
                                    <td className={`${td} text-xs whitespace-nowrap`}><Link to={`/v3/planning/purchase-requisitions/${l.pr_id}`} className="text-indigo-700 hover:underline">{l.pr_no}</Link><span className="block text-slate-500">line {l.line_no}</span></td>
                                    <td className={`${td} whitespace-nowrap ${isLate(l) ? 'font-bold text-rose-700' : ''}`}>{l.needed_by ? fmtDate(l.needed_by) : '—'}{isLate(l) && <span className="block text-[11px]">late</span>}</td>
                                    <td className={`${td} text-right tabular-nums whitespace-nowrap font-semibold`}>{fmt(l.remaining, l.uom)} {l.uom}</td>
                                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{Number(l.factor) !== 1 && l.purchase_uom ? `${fmt(l.remaining_purchase_units, 'pcs')} ${l.purchase_uom}` : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                        {shown.length > 0 && (
                            <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                                <td className={td} colSpan={6}>Total · {shown.length} line(s)</td>
                                <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{units.map(u => `${fmt(shown.filter(l => l.uom === u).reduce((t, l) => t + l.remaining, 0), u)} ${u}`).join(' + ')}</td>
                                <td />
                            </tr></tfoot>
                        )}
                    </table>
                </div>
            )}
            {closing && <CloseLinesModal lines={(lines || []).filter(l => (closeSet || stillThere).includes(l.id))} onClose={() => setClosing(false)}
                defaultReason={closeSet ? "No longer on the order's BOM" : ''}
                onDone={(r) => {
                    if (!r.skipped.length) setClosing(false);   // something not closed: the popup stays and says why (1 Jan 2027)
                    setPicked(cur => { const n = new Set(cur); r.closed.forEach(x => n.delete(x.id)); return n; });
                    if (r.closed.length) setNotice(`${r.closed.length} line(s) closed. Anything an order still needs is back on the buy list; the raiser sees it in My work.${r.closed.filter(x => x.kept > 0).map(x => `\n${x.pr_no} line ${x.line_no}: ${fmt(x.left, x.uom)} ${x.uom} closed, ${fmt(x.kept, x.uom)} ${x.uom} stays on ${x.po_nos.join(', ')}`).join('')}`);
                    load();
                }} />}
        </div>
    );
}

// Close the ticked lines with a reason (8 Dec 2026). Of a line partly on a PO only the rest is closed (1 Jan 2027).
const REASONS = ["No longer on the order's BOM", 'Not needed any more', 'Bought outside 3.0', 'Order before SO3/2026-27/0011 — materials handled outside 3.0', 'Covered from stock'];
function CloseLinesModal({ lines, onClose, onDone, defaultReason = '' }) {
    const [reason, setReason] = useState(defaultReason);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const prs = [...new Set(lines.map(l => l.pr_no))];
    const orders = [...new Set(lines.flatMap(l => l.orders))];
    const partly = lines.filter(l => l.on_po > 0);
    const go = async () => {
        setBusy(true); setError('');
        try { const { data } = await planningApi.closePrLines(lines.map(l => l.id), reason.trim());
            if (data.skipped.length) setError(`Not closed:\n${data.skipped.map(x => `${x.pr_no || ''} line ${x.line_no || x.id} — ${x.why}`).join('\n')}`);
            onDone(data); }
        catch (err) { setError(apiError(err, 'Not closed.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={`Close ${lines.length} line(s)`} onClose={onClose}>
            <div className="space-y-3 max-w-2xl">
                <p className="text-sm text-slate-600">{lines.length} line(s) from {prs.length} requisition(s){orders.length ? ` · orders ${orders.join(', ')}` : ''}. They come off To order and stop counting as on order. Anything an order still needs goes back to the planner's buy list, and whoever raised the requisition sees it in My work.</p>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-500 font-bold uppercase"><tr><th className="px-2 py-1.5 text-left">Item</th><th className="px-2 py-1.5 text-left">Requisition</th><th className="px-2 py-1.5 text-left">Order</th><th className="px-2 py-1.5 text-right">To order</th></tr></thead>
                        <tbody>{lines.map(l => <tr key={l.id} className="border-t border-slate-100"><td className="px-2 py-1">{l.label}</td><td className="px-2 py-1 whitespace-nowrap">{l.pr_no} · {l.line_no}</td><td className="px-2 py-1">{l.orders.join(', ') || '—'}</td><td className="px-2 py-1 text-right tabular-nums whitespace-nowrap">{fmt(l.remaining, l.uom)} {l.uom}{l.on_po > 0 && <span className="block text-[11px] text-slate-500">{fmt(l.on_po, l.uom)} {l.uom} on a PO</span>}</td></tr>)}</tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-bold"><td className="px-2 py-1.5" colSpan={3}>{lines.length} line(s)</td><td /></tr></tfoot>
                    </table>
                </div>
                {partly.length > 0 && <p className="text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{partly.length} line(s) are partly on a purchase order: that part stays and is received as usual; only the rest shown here is closed.</p>}
                <div className="flex flex-wrap gap-1.5">{REASONS.map(r => <button key={r} type="button" onClick={() => setReason(r)} className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${reason === r ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 text-slate-600'}`}>{r}</button>)}</div>
                <textarea className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" rows={2} maxLength={1000} placeholder="Reason for closing (required)" value={reason} onChange={e => setReason(e.target.value)} />
                <ErrorBox text={error} />
                <div className="flex items-center justify-end gap-2">{!reason.trim() && <span className="text-xs font-semibold text-amber-800">Choose or type a reason first</span>}<SecondaryButton onClick={onClose}>{error ? 'Close window' : 'Cancel'}</SecondaryButton><PrimaryButton busy={busy} disabled={busy || !reason.trim() || !lines.length} onClick={go}>Close {lines.length} line(s)</PrimaryButton></div>
            </div>
        </Modal>
    );
}
