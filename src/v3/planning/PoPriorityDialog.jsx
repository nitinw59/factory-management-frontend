// "This order first on this PO" (9 Dec 2026, migration 117; owner: "po quantity is auto allocated to recent required first …
// on clicking give option to give priority to select so trim line and allocated it first"). Opened from a PO chip's box on
// the Order BOM. Shows, before saving, what every order needing the item gets from this PO now and after the change, and
// what each still has to raise — an order the PO was bought for may give quantity up and go back to "to raise". Reason
// required. mode 'set' (this order first, replacing any other) or 'clear' (remove this order's priority).
import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from '../../shared/Modal';
import { planningApi } from '../api/planningApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading, inputCls } from '../components/ui';

const fmt = (n, uom) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 2 });
const dmy = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—');

export default function PoPriorityDialog({ order, p, item, mode, onClose, onDone }) {
    const [pv, setPv] = useState(null);
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const setting = mode === 'set';
    const key = { po_id: p.po_id, kind: item.kind, item_id: item.item_id };
    useEffect(() => {
        planningApi.poPriorityPreview({ ...key, order_id: setting ? order.id : '' })
            .then(res => setPv(res.data)).catch(err => setError(apiError(err, 'Failed to load what would change.')));
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    const u = pv?.uom || item.uom;
    const save = async () => {
        if (!reason.trim()) return setError(setting ? 'Give the reason this order goes first.' : 'Give the reason the priority is removed.');
        setBusy(true); setError('');
        try {
            const res = setting ? await planningApi.setPoPriority({ ...key, order_id: order.id, reason: reason.trim() })
                : await planningApi.clearPoPriority({ ...key, reason: reason.trim() });
            onDone(res.data?.message);
        } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    const rows = pv?.orders || [];
    const sum = (f) => rows.reduce((t, r) => t + (r[f] || 0), 0);
    const losers = rows.filter(r => r.to_raise_after > r.to_raise_now + 0.0005 && String(r.order_id) !== String(order.id));
    const changed = (a, b) => Math.abs(a - b) > 0.0005;
    return (
        <Modal title={setting ? `${order.order_no} first on ${p.po_no}` : `Remove ${order.order_no}'s priority on ${p.po_no}`} onClose={onClose}>
            <div className="space-y-3 text-sm max-w-2xl">
                <p className="text-slate-600">
                    <b>{item.label}</b> · {fmt(p.line_open, u)} {u} still to come on {p.po_no}{p.due ? ` · due ${dmy(p.due)}` : ''}.{' '}
                    {setting
                        ? <>This PO&apos;s quantity serves <b>{order.order_no}</b>&apos;s open need first; the rest goes to the other orders as usual (the order it was bought for, then the earliest needed-by date).</>
                        : <>The PO&apos;s quantity goes back to the usual order: the order it was bought for, then the earliest needed-by date.</>}
                </p>
                {setting && p.first && String(p.first.order_id) !== String(order.id) && (
                    <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">{p.first.order_no} goes first on this PO now — saving replaces it.</p>
                )}
                {pv === null && !error ? <Loading /> : pv && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-50 text-slate-500">
                                <tr><th className="px-2 py-1.5 text-left">Order</th><th className="px-2 py-1.5 text-left">Needed by</th>
                                    <th className="px-2 py-1.5 text-right">From this PO now</th><th className="px-2 py-1.5 text-right">After</th>
                                    <th className="px-2 py-1.5 text-right">To raise now</th><th className="px-2 py-1.5 text-right">After</th></tr>
                            </thead>
                            <tbody>
                                {rows.map(r => {
                                    const me = String(r.order_id) === String(order.id);
                                    return (
                                        <tr key={r.order_id} className={`border-t border-slate-100 ${me ? 'bg-indigo-50/60 font-semibold' : ''}`}>
                                            <td className="px-2 py-1.5">{r.order_no}{me ? ' (this order)' : ''}</td>
                                            <td className="px-2 py-1.5">{dmy(r.needed_by)}</td>
                                            <td className="px-2 py-1.5 text-right tabular-nums">{fmt(r.on_po_now, u)}</td>
                                            <td className={`px-2 py-1.5 text-right tabular-nums ${changed(r.on_po_now, r.on_po_after) ? 'font-bold text-sky-700' : ''}`}>{fmt(r.on_po_after, u)}</td>
                                            <td className="px-2 py-1.5 text-right tabular-nums">{fmt(r.to_raise_now, u)}</td>
                                            <td className={`px-2 py-1.5 text-right tabular-nums ${r.to_raise_after > r.to_raise_now + 0.0005 ? 'font-bold text-rose-700' : changed(r.to_raise_now, r.to_raise_after) ? 'font-bold text-emerald-700' : ''}`}>{fmt(r.to_raise_after, u)}</td>
                                        </tr>
                                    );
                                })}
                                <tr className="border-t border-slate-100 text-slate-500">
                                    <td className="px-2 py-1.5" colSpan={2}>Spare on the PO (for no order)</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(pv.spare_now, u)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(pv.spare_after, u)}</td><td colSpan={2} />
                                </tr>
                                <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                                    <td className="px-2 py-1.5" colSpan={2}>Total</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(sum('on_po_now') + pv.spare_now, u)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(sum('on_po_after') + pv.spare_after, u)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(sum('to_raise_now'), u)}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(sum('to_raise_after'), u)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                )}
                {losers.length > 0 && (
                    <p className="flex items-start gap-1 text-xs font-semibold text-rose-700"><AlertTriangle size={13} className="mt-0.5 shrink-0" />
                        {losers.map(r => `${r.order_no} goes short by ${fmt(r.to_raise_after - r.to_raise_now, u)} ${u}`).join(' · ')} — the buy list will ask to buy it again.</p>
                )}
                <p className="text-xs text-slate-500">A forecast, nothing is reserved: when the PO arrives the goods are free stock and the store allocates them on the Order BOM.</p>
                <textarea className={inputCls} rows={2} value={reason} onChange={e => setReason(e.target.value)}
                    placeholder={setting ? 'Reason (e.g. ships first, buyer escalation)' : 'Reason'} />
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2">
                    <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
                    <PrimaryButton onClick={save} busy={busy} disabled={busy || !pv}>{setting ? `Put ${order.order_no} first` : 'Remove priority'}</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}
