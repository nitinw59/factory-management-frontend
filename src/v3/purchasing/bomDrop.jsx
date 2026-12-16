// Requisition / PO lines an order's BOM no longer needs (16 Dec 2026, owner: "once line change on bom alert purchase manager and do not
// let purchase manager order item line if it is no more order bom"). The server works it out (controllers/v3/prBomDrop.js) and refuses
// to put it on a PO; these screens show it and keep it off the PO.
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';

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

// PO lines (draft or with the supplier, not yet delivered) no longer needed: an alert — reduce the PO or agree it with the supplier.
export function PoBomDrops({ id, rows, title = "PO lines no longer on the order's BOM" }) {
    if (!rows || !rows.length) return null;
    const units = [...new Set(rows.map(r => r.uom))];
    return (
        <div id={id} className="mb-4 bg-rose-50 border border-rose-300 rounded-xl p-3">
            <p className="text-sm font-black text-rose-900 flex items-center gap-1.5"><AlertTriangle size={15} /> {title} ({rows.length})</p>
            <p className="text-xs text-rose-900 mb-2">Not delivered yet. The orders below don't need this any more — reduce the PO (a revision) or agree it with the supplier. What arrives anyway goes to free stock.</p>
            <div className="overflow-x-auto bg-white border border-rose-200 rounded-lg">
                <table className="w-full text-xs min-w-[900px]">
                    <thead className="bg-rose-50/60 text-rose-900 font-bold uppercase text-left">
                        <tr><th className="px-2 py-1.5">PO</th><th className="px-2 py-1.5">Supplier</th><th className="px-2 py-1.5">Item</th><th className="px-2 py-1.5">Order · why</th><th className="px-2 py-1.5 text-right">Not needed</th><th className="px-2 py-1.5 text-right">In purchase unit</th></tr>
                    </thead>
                    <tbody>
                        {rows.map(r => (
                            <tr key={r.po_line_id} className="border-t border-rose-100 align-top">
                                <td className="px-2 py-1.5 whitespace-nowrap"><Link to={`/v3/purchasing/orders/${r.po_id}`} className="font-semibold text-indigo-700 hover:underline">{r.po_no}</Link><span className="block text-slate-500">line {r.line_no} · {String(r.po_status).toLowerCase().replace('_', ' ')}</span></td>
                                <td className="px-2 py-1.5">{r.supplier_name || '—'}</td>
                                <td className="px-2 py-1.5"><span className="font-semibold text-slate-800">{r.label}</span><span className="block text-slate-500">{r.type_name}</span></td>
                                <td className="px-2 py-1.5">{r.orders.map((o, i) => <span key={i} className="block">{o.order_no}: {o.why} · needs {fmt(o.need, r.uom)} of {fmt(o.raised, r.uom)} {r.uom} raised{o.pr_no ? ` (${o.pr_no} line ${o.pr_line_no})` : ''}</span>)}</td>
                                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-bold text-rose-800">{fmt(r.dropped, r.uom)} {r.uom}</td>
                                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{Number(r.factor) !== 1 && r.purchase_uom ? `${fmt(r.dropped_purchase_units, 'm')} ${r.purchase_uom}` : '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-rose-200 bg-rose-50/60 font-bold text-rose-900">
                        <td className="px-2 py-1.5" colSpan={4}>Total · {rows.length} PO line(s)</td>
                        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{units.map(u => `${fmt(rows.filter(r => r.uom === u).reduce((t, r) => t + r.dropped, 0), u)} ${u}`).join(' + ')}</td>
                        <td />
                    </tr></tfoot>
                </table>
            </div>
        </div>
    );
}
