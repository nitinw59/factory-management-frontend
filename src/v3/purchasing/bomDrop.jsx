// Requisition / PO lines an order's BOM no longer needs (16 Dec 2026, owner: "once line change on bom alert purchase manager and do not
// let purchase manager order item line if it is no more order bom"). The server works it out (controllers/v3/prBomDrop.js) and refuses
// to put it on a PO; these screens show it and keep it off the PO.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { purchasingApi } from '../api/purchasingApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox } from '../components/ui';
import Modal from '../../shared/Modal';

const fmt = (v, uom) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 3 });

// To order lines as New PO may order them: a line no longer needed at all is left out, a partly dropped one is capped.
export function orderableLines(lines) {
    return (lines || []).filter(l => !l.bom_drop || l.bom_drop.orderable > 1e-9).map(l => (l.bom_drop
        ? { ...l, remaining: l.bom_drop.orderable, remaining_purchase_units: Math.ceil(l.bom_drop.orderable / (Number(l.factor) || 1) - 1e-9), capped_by_bom: l.bom_drop.qty }
        : l));
}

// The red chip on a line: what is no longer needed, for which order and why.
export function BomDropChip({ drop, uom, className = '' }) {
    if (!drop || !(drop.qty > 0)) return null;
    const none = !(drop.orderable > 1e-9);
    return (
        <span className={`mt-0.5 block text-[11px] font-bold text-rose-800 bg-rose-50 border border-rose-300 rounded px-1.5 py-0.5 ${className}`}>
            <AlertTriangle size={11} className="inline -mt-0.5 mr-1" />
            {none ? 'No longer on the order\'s BOM — can\'t be ordered, close it' : `${fmt(drop.qty, uom)} ${uom} no longer on the order's BOM — at most ${fmt(drop.orderable, uom)} ${uom} can be ordered`}
            {(drop.orders || []).map(o => <span key={o.order_id} className="block font-semibold">{o.order_no}: {o.why} · needs {fmt(o.need, uom)} of {fmt(o.raised, uom)} {uom} raised</span>)}
        </span>
    );
}

// What the purchase manager decides on one PO line (1 Jan 2027, migration 143): keep what no order needs, or stop expecting the rest of
// the line. line: { po_id, po_no, po_line_id, line_no, label, uom, purchase_uom, dropped?, open? (purchase unit), received? }.
const KEEP_REASONS = ['Small quantity — not worth changing the PO', 'Supplier has already made it', 'For stock — used on other orders'];
const SHORT_REASONS = ["No longer on the order's BOM", "Supplier can't deliver the rest", 'Received quantity is enough'];
export function PoLineDecision({ mode, line, onClose, onDone }) {
    const keep = mode === 'KEEP';
    const [reason, setReason] = useState('');
    const [rest, setRest] = useState(line.dropped > 0 ? 'CLOSE' : '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const missing = !keep && !rest ? 'Say what happens to the rest' : !reason.trim() ? 'Choose or type a reason first' : '';
    const go = async () => {
        setBusy(true); setError('');
        try { const { data } = await (keep ? purchasingApi.keepExtra(line.po_id, line.po_line_id, reason.trim()) : purchasingApi.shortCloseLine(line.po_id, line.po_line_id, reason.trim(), rest)); onDone(data); }
        catch (err) { setError(apiError(err, 'Not saved.')); setBusy(false); }
    };
    return (
        <Modal title={keep ? 'Keep the extra' : `Short-close line ${line.line_no}`} onClose={onClose}>
            <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-800">{line.label}<span className="block text-xs font-normal text-slate-500">{line.po_no} · line {line.line_no}</span></p>
                {keep
                    ? <p className="text-sm text-slate-600"><b>{fmt(line.dropped, line.uom)} {line.uom}</b> is more than the orders need. The PO stays as it is, what arrives goes to free stock, and the line leaves this list. It comes back only if more than this is no longer needed.</p>
                    : <p className="text-sm text-slate-600">{line.open != null && <><b>{fmt(line.open, 'm')} {line.purchase_uom}</b> of this line will not come{line.received > 0 ? `; ${fmt(line.received, 'm')} is received and stays` : '; nothing of it is received, so the line comes off the PO'}. </>}The other lines of the PO stay open.</p>}
                {!keep && (
                    <div className="space-y-1.5">
                        {[['CLOSE', 'Not needed', 'its requisition quantity is closed too'], ['REORDER', 'Still needed', 'it goes back on To order, for another PO']].map(([k, t, d]) => (
                            <label key={k} className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${rest === k ? 'border-indigo-600 bg-indigo-50' : 'border-slate-300'}`}>
                                <input type="radio" name="rest" className="mt-1" checked={rest === k} onChange={() => setRest(k)} /><span><b>{t}</b> — {d}</span>
                            </label>
                        ))}
                    </div>
                )}
                <div className="flex flex-wrap gap-1.5">{(keep ? KEEP_REASONS : SHORT_REASONS).map(r => <button key={r} type="button" onClick={() => setReason(r)} className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${reason === r ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 text-slate-600'}`}>{r}</button>)}</div>
                <textarea className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" rows={2} maxLength={1000} placeholder="Reason (required)" value={reason} onChange={e => setReason(e.target.value)} />
                <ErrorBox text={error} />
                <div className="flex items-center justify-end gap-2">{missing && <span className="text-xs font-semibold text-amber-800">{missing}</span>}<SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={busy || Boolean(missing)} onClick={go}>{keep ? 'Keep the extra' : 'Short-close this line'}</PrimaryButton></div>
            </div>
        </Modal>
    );
}

// PO lines (draft or with the supplier, not yet delivered) no longer needed: an alert — reduce the PO or agree it with the supplier.
export function PoBomDrops({ id, rows: all, title = "PO lines no longer on the order's BOM", canManage = false, onChanged }) {
    const [ask, setAsk] = useState(null);       // { mode, line }
    const [showKept, setShowKept] = useState(false);
    const [error, setError] = useState('');
    if (!all || !all.length) return null;
    const rows = all.filter(r => !r.kept);
    const kept = all.filter(r => r.kept);
    const undo = async (r) => { setError(''); try { await purchasingApi.undoKeepExtra(r.po_id, r.po_line_id); if (onChanged) onChanged(); } catch (err) { setError(apiError(err, 'Not changed.')); } };
    const keptList = kept.length > 0 && (
        <div className={`text-xs text-slate-700 ${rows.length ? 'mt-2' : 'mb-4'}`}>
            <button type="button" className="font-bold text-slate-600 hover:underline" onClick={() => setShowKept(v => !v)}>{showKept ? 'Hide' : 'Show'} {kept.length} PO line(s) where the extra is kept</button>
            {showKept && <ul className="mt-1 space-y-1">{kept.map(r => <li key={r.po_line_id} className="bg-white border border-slate-200 rounded-lg px-2 py-1.5"><Link to={`/v3/purchasing/orders/${r.po_id}`} className="font-semibold text-indigo-700 hover:underline">{r.po_no}</Link> line {r.line_no} · {r.label}: {fmt(r.dropped, r.uom)} {r.uom} kept — {r.kept.reason}{r.kept.by ? ` · ${r.kept.by}` : ''}{canManage && <button type="button" className="ml-2 font-bold text-rose-700 hover:underline" onClick={() => undo(r)}>Take back</button>}</li>)}</ul>}
            <ErrorBox text={error} />
        </div>
    );
    const dialog = ask && <PoLineDecision mode={ask.mode} line={ask.line} onClose={() => setAsk(null)} onDone={(d) => { setAsk(null); if (onChanged) onChanged(d); }} />;
    if (!rows.length) return <div id={id}>{keptList}{dialog}</div>;
    const units = [...new Set(rows.map(r => r.uom))];
    const act = canManage && rows.some(r => r.can_keep);
    return (
        <div id={id} className="mb-4 bg-rose-50 border border-rose-300 rounded-xl p-3">
            <p className="text-sm font-black text-rose-900 flex items-center gap-1.5"><AlertTriangle size={15} /> {title} ({rows.length})</p>
            <p className="text-xs text-rose-900 mb-2">Not delivered yet. The orders below don't need this any more — reduce the PO (a revision) after agreeing it with the supplier{act ? ', stop expecting the rest of a part-received line, or keep the extra' : ''}. What arrives anyway goes to free stock.</p>
            <div className="overflow-x-auto bg-white border border-rose-200 rounded-lg">
                <table className="w-full text-xs min-w-[900px]">
                    <thead className="bg-rose-50/60 text-rose-900 font-bold uppercase text-left">
                        <tr><th className="px-2 py-1.5">PO</th><th className="px-2 py-1.5">Supplier</th><th className="px-2 py-1.5">Item</th><th className="px-2 py-1.5">Order · why</th><th className="px-2 py-1.5 text-right">Not needed</th><th className="px-2 py-1.5 text-right">In purchase unit</th>{act && <th className="px-2 py-1.5">Decide</th>}</tr>
                    </thead>
                    <tbody>
                        {rows.map(r => (
                            <tr key={r.po_line_id} className="border-t border-rose-100 align-top">
                                <td className="px-2 py-1.5 whitespace-nowrap"><Link to={`/v3/purchasing/orders/${r.po_id}`} className="font-semibold text-indigo-700 hover:underline">{r.po_no}</Link><span className="block text-slate-500">line {r.line_no} · {String(r.po_status).toLowerCase().replace('_', ' ')}</span></td>
                                <td className="px-2 py-1.5">{r.supplier_name || '—'}</td>
                                <td className="px-2 py-1.5"><span className="font-semibold text-slate-800">{r.label}</span><span className="block text-slate-500">{r.type_name}</span></td>
                                <td className="px-2 py-1.5">{r.orders.map((o, i) => <span key={i} className="block">{o.order_no}: {o.why} · needs {fmt(o.need, r.uom)} of {fmt(o.raised, r.uom)} {r.uom} raised{o.pr_no ? ` (${o.pr_no} line ${o.pr_line_no})` : ''}</span>)}{r.kept_before && <span className="block text-slate-500">{fmt(r.kept_before.qty, r.uom)} {r.uom} was kept before; now more is not needed</span>}</td>
                                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-bold text-rose-800">{fmt(r.dropped, r.uom)} {r.uom}</td>
                                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{Number(r.factor) !== 1 && r.purchase_uom ? `${fmt(r.dropped_purchase_units, 'm')} ${r.purchase_uom}` : '—'}</td>
                                {act && <td className="px-2 py-1.5 whitespace-nowrap">
                                    {r.can_short_close
                                        ? <button type="button" className="block font-bold text-indigo-700 hover:underline" onClick={() => setAsk({ mode: 'SHORT', line: r })}>Short-close this line</button>
                                        : <Link to={`/v3/purchasing/orders/${r.po_id}`} className="block font-bold text-indigo-700 hover:underline">Reduce on the PO</Link>}
                                    <button type="button" className="mt-1 block font-bold text-slate-700 hover:underline" onClick={() => setAsk({ mode: 'KEEP', line: r })}>Keep the extra</button>
                                </td>}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-rose-200 bg-rose-50/60 font-bold text-rose-900">
                        <td className="px-2 py-1.5" colSpan={4}>Total · {rows.length} PO line(s)</td>
                        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{units.map(u => `${fmt(rows.filter(r => r.uom === u).reduce((t, r) => t + r.dropped, 0), u)} ${u}`).join(' + ')}</td>
                        <td />{act && <td />}
                    </tr></tfoot>
                </table>
            </div>
            {keptList}{dialog}
        </div>
    );
}
