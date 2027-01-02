// Allocate (reserve free stock for an order) or release it back, for one
// order × item. Allocation never moves stock; release needs a reason.
import { useState } from 'react';
import Modal from '../../shared/Modal';
import { planningApi } from '../api/planningApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox } from '../components/ui';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

// target: { mode: 'allocate' | 'release', orderId, orderNo, kind, itemId, label, uom, open, allocated, free, switchable?, canAllocate? }
// switchable (15 Dec 2026, owner: "change allocate button to allocate/release"): one button on the Order BOM line opens this with an
// Allocate | Release switch; canAllocate false (a DTM need: allocated through In-house) leaves only Release.
// overRoom (1 Jan 2027, owner: "allow marginal over allocation and issue"): fabric by metres may go a little over the need; the box
// still starts at the need.
const maxOf = (target, mode) => (mode === 'allocate' ? Math.max(0, Math.min(Math.max(target.open, target.overRoom || 0), target.free)) : target.allocated);
const startQty = (target, mode) => { const m = mode === 'allocate' ? Math.max(0, Math.min(target.open, target.free)) : target.allocated; return m > 0 ? String(target.uom === 'pcs' && mode === 'allocate' ? Math.floor(m + 1e-9) : m) : ''; };

export default function AllocateModal({ target, onClose, onDone }) {
    const [mode, setMode] = useState(target.mode);
    const allocating = mode === 'allocate';
    const max = maxOf(target, mode);
    const [qty, setQty] = useState(() => startQty(target, target.mode));
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [packed, setPacked] = useState(null);   // { kits, packed, not_packed, uom } — what is released sits in a kit (3 Jan 2027)
    const pick = (m) => { setMode(m); setQty(startQty(target, m)); setError(''); setPacked(null); };
    const changeQty = (v) => { setQty(v); setPacked(null); };
    const over = allocating ? Math.round((Number(qty || 0) - target.open) * 1000) / 1000 : 0;   // over the need, within the margin
    const canAllocate = target.canAllocate !== false, canRelease = target.allocated > 0;

    const save = async () => {
        setBusy(true); setError('');
        try {
            const body = { order_id: target.orderId, kind: target.kind, item_id: target.itemId, qty: Number(qty) };
            if (allocating) await planningApi.allocate(body); else await planningApi.release({ ...body, reason, ...(packed ? { release_packed: true } : {}) });
            onDone();
        } catch (err) {
            if (err?.response?.data?.code === 'PACKED_IN_KITS') setPacked(err.response.data); else setError(apiError(err, 'Failed.'));
            setBusy(false);
        }
    };

    return (
        <Modal title={`${target.switchable ? 'Allocate / Release' : allocating ? 'Allocate' : 'Release'} — ${target.orderNo}`} onClose={onClose}>
            <div className="space-y-3 w-[min(460px,85vw)]">
                <p className="text-sm font-semibold text-slate-800">{target.label}</p>
                {target.switchable && (
                    <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-sm font-bold" role="group">
                        {[['allocate', 'Allocate', canAllocate, 'Allocated through In-house for a DTM need'], ['release', 'Release', canRelease, 'Nothing allocated to release']].map(([m, label, can, why]) => (
                            <button key={m} type="button" disabled={!can} title={can ? '' : why} onClick={() => pick(m)}
                                className={`px-4 py-1.5 ${mode === m ? (m === 'allocate' ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-white') : 'bg-white text-slate-700 hover:bg-slate-50'} disabled:opacity-40 disabled:cursor-not-allowed`}>{label}</button>
                        ))}
                    </div>
                )}
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="bg-slate-50 rounded-lg py-2"><p className="text-slate-500">Still needed</p><p className="font-black text-slate-800">{fmt(target.open)} {target.uom}</p></div>
                    <div className="bg-slate-50 rounded-lg py-2"><p className="text-slate-500">Allocated</p><p className="font-black text-slate-800">{fmt(target.allocated)} {target.uom}</p></div>
                    <div className="bg-slate-50 rounded-lg py-2"><p className="text-slate-500">Free stock</p><p className={`font-black ${target.free < 0 ? 'text-rose-700' : 'text-slate-800'}`}>{fmt(target.free)} {target.uom}</p></div>
                </div>
                {allocating && max <= 0 && <p className="text-sm text-amber-700">{target.open <= 0 ? 'Already fully allocated.' : target.kind === 'FABRIC' ? 'No free fabric: add rolls in Stores → Fabric stock, or release from another order.' : 'No free stock to allocate.'}</p>}
                <Field label={`Quantity (${target.uom}) *`} hint={allocating ? `Up to ${fmt(max)} ${target.uom}. ${max > target.open + 1e-9 ? `That is ${fmt(max - target.open)} ${target.uom} over the need, which is allowed. ` : ''}Stock isn't moved; it's reserved for this order.` : `Up to ${fmt(max)} ${target.uom} back to free stock.`}>
                    <input className={inputCls} type="number" min="0" step={target.uom === 'pcs' ? 1 : 'any'} value={qty} onChange={e => changeQty(e.target.value)} autoFocus />
                </Field>
                {over > 1e-9 && Number(qty) <= max + 1e-9 && <p className="text-sm text-amber-700">{fmt(over)} {target.uom} more than the order needs.</p>}
                {!allocating && <Field label="Reason *"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} /></Field>}
                {packed && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 space-y-1.5" role="alert">
                        <p className="font-bold">This stock is packed in a kit:</p>
                        <ul className="list-disc ml-5">{packed.kits.map(k => <li key={k.kit_no}><b>{k.kit_no}</b> — {fmt(k.qty)} {packed.uom}, {k.status === 'READY' ? 'ready for pickup' : 'being prepared'}</li>)}</ul>
                        <p>If you release it, the line loader cannot sign {packed.kits.length === 1 ? 'that kit' : 'those kits'}. {packed.not_packed > 0 ? `${fmt(packed.not_packed)} ${packed.uom} is not in a kit and can be released.` : 'Take it out of the kit first.'}</p>
                        {packed.not_packed > 0 && <button type="button" onClick={() => changeQty(String(packed.not_packed))} className="font-bold text-indigo-700 hover:underline">Release only {fmt(packed.not_packed)} {packed.uom}</button>}
                    </div>
                )}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2">
                    <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
                    <PrimaryButton onClick={save} busy={busy} disabled={busy || !(Number(qty) > 0) || (!allocating && !reason.trim()) || (allocating && max <= 0)}>{allocating ? 'Allocate' : packed ? 'Release anyway' : 'Release'}</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}
