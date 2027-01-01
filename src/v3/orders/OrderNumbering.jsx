// Piece numbers of a sales order (1 Jan 2027, migration 141; owner: "cutting mode selection linked to sales order … no mode
// selection on first batch", "we can change and re number anytime", "cutting manager allowed access to perform all task").
// Shown on the sales order, the new batch page and the batch page; the same window changes it from each of them.
import { useState } from 'react';
import { AlertTriangle, ListOrdered } from 'lucide-react';
import Modal from '../../shared/Modal';
import { useV3Access } from '../V3Access';
import { cuttingApi } from '../api/cuttingApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';

export const NUMBERING = {
    COLOUR: { label: 'Restart for each colour', text: 'Each garment colour counts from 1 through all batches, rolls and sizes. Black 20 and Navy 20 both exist.' },
    ORDER: { label: 'Run across colours', text: 'One count for the whole order, whatever the colour. Number 20 exists once. Fewer machine settings when a lay has several colours.' },
};
export const n4 = (n) => String(n).padStart(4, '0');
export const blocksLabel = (blocks) => (blocks || []).map(x => `${x.colour ? `${x.colour} ` : ''}${n4(x.from)}–${n4(x.to)}`).join(', ');

// Only the factory admin changes it (2 Jan 2027, owner); everyone else reads it.
export function useCanChangeNumbering() {
    const { me } = useV3Access();
    return [me?.role, ...(me?.granted_roles || []).map(g => g.role)].includes('factory_admin');
}

// Choice when the order is made, and inside the change window.
export function NumberingChoice({ value, onChange, name = 'piece-numbering' }) {
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(NUMBERING).map(([k, m]) => (
                <label key={k} className={`flex items-start gap-2 text-sm rounded-lg border px-3 py-2 cursor-pointer ${value === k ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                    <input type="radio" className="mt-1" name={name} checked={value === k} onChange={() => onChange(k)} />
                    <span><b className="text-slate-800">{m.label}</b><span className="block text-xs text-slate-500">{m.text}</span></span>
                </label>
            ))}
        </div>
    );
}

// Button that opens the change window; onChanged() after it was saved.
export function ChangeNumbering({ orderId, onChanged, label = 'Change' }) {
    const allowed = useCanChangeNumbering();
    const [d, setD] = useState(null);
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState(null);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const start = async () => {
        setOpen(true); setD(null); setError(''); setReason('');
        try { const res = await cuttingApi.orderNumbering(orderId); setD(res.data); setMode(res.data.mode || 'COLOUR'); } catch (err) { setError(apiError(err, 'Failed to load the numbering.')); }
    };
    const save = async () => {
        setBusy(true); setError('');
        try { await cuttingApi.changeOrderNumbering(orderId, { mode, reason: reason.trim() }); setOpen(false); onChanged?.(); } catch (err) { setError(apiError(err, 'The numbering was not changed.')); } finally { setBusy(false); }
    };
    const given = (d?.batches || []).filter(b => b.blocks);
    const again = given.filter(b => !b.keeps);
    const sum = (k) => again.reduce((a, b) => a + b[k], 0);
    const starts = d && d.ready && !d.mode;   // an order on the old numbering: start the new one from its next batch
    const changed = d && mode !== d.mode;
    if (!allowed) return null;
    return (
        <>
            <button type="button" className="text-xs font-semibold text-indigo-700 hover:underline" onClick={start}>{label}</button>
            {open && (
                <Modal title={`Piece numbering${d?.order_no ? ` — ${d.order_no}` : ''}`} onClose={() => setOpen(false)}>
                    <div className="space-y-3 w-[min(680px,90vw)]">
                        {d && !d.ready ? <p className="text-sm text-slate-600">Numbering through the whole order is not set up yet (migration 141).</p> : !d ? (error ? <ErrorBox text={error} /> : <Loading />) : (
                            <>
                                {starts && (
                                    <div className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 space-y-1">
                                        <p><b>This order is on the old numbering</b>: every batch counts on its own. The new numbering starts with the next batch.</p>
                                        {d.batches.length > 0 && <p>{d.batches.map(b => `#${b.floor_no}`).join(', ')} keep their old numbers, also if finalised again. Nothing is marked again.</p>}
                                        <p>A colour already cut goes on after the highest number used in those batches; a colour not cut yet starts from 1. The order can't go back to the old numbering.</p>
                                    </div>
                                )}
                                <NumberingChoice value={mode} onChange={setMode} name="change-numbering" />
                                {given.length > 0 && (
                                    <div className="border border-slate-200 rounded-lg overflow-auto max-h-64">
                                        <table className="w-full text-sm">
                                            <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2">Batch</th><th className="px-3 py-2 text-right">Garments</th><th className="px-3 py-2">Numbers now</th><th className="px-3 py-2 text-right">Labels printed</th><th className="px-3 py-2">If changed</th></tr></thead>
                                            <tbody>{given.map(b => (
                                                <tr key={b.id} className="border-t border-slate-100 align-top">
                                                    <td className="px-3 py-1.5 font-bold">#{b.floor_no}</td><td className="px-3 py-1.5 text-right tabular-nums">{b.garments.toLocaleString('en-IN')}</td>
                                                    <td className="px-3 py-1.5 text-xs">{blocksLabel(b.blocks)}</td><td className="px-3 py-1.5 text-right tabular-nums">{(b.garment_labels + b.bundle_labels).toLocaleString('en-IN')}</td>
                                                    <td className="px-3 py-1.5 text-xs">{b.keeps ? <span className="text-slate-500">keeps its numbers — {b.keeps}</span> : <span className="font-semibold text-amber-800">numbered again</span>}</td>
                                                </tr>
                                            ))}</tbody>
                                            <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold text-slate-700"><tr><td className="px-3 py-2">{given.length} batch(es)</td><td className="px-3 py-2 text-right tabular-nums">{given.reduce((a, b) => a + b.garments, 0).toLocaleString('en-IN')}</td><td /><td className="px-3 py-2 text-right tabular-nums">{given.reduce((a, b) => a + b.garment_labels + b.bundle_labels, 0).toLocaleString('en-IN')}</td><td className="px-3 py-2">{again.length} numbered again</td></tr></tfoot>
                                        </table>
                                    </div>
                                )}
                                {changed && again.length > 0 && (
                                    <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 flex gap-1.5"><AlertTriangle size={15} className="shrink-0 mt-0.5" />
                                        <span><b>{sum('garments').toLocaleString('en-IN')} garments already numbered get new numbers.</b> Every piece must be marked again{sum('garment_labels') + sum('bundle_labels') > 0 ? `, and ${(sum('garment_labels') + sum('bundle_labels')).toLocaleString('en-IN')} printed labels are voided — destroy them and print again` : ''}. An old number left on a piece is then another garment's number.</span></p>
                                )}
                                {changed && (starts || given.length > 0) && <Field label="Reason *"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder={starts ? 'e.g. numbers repeat between batches' : 'e.g. lays have several colours'} /></Field>}
                                <ErrorBox text={error} />
                                <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setOpen(false)}>Back</SecondaryButton>
                                    <PrimaryButton onClick={save} busy={busy} disabled={busy || !changed || ((starts || given.length > 0) && !reason.trim())}><ListOrdered size={14} /> {starts ? 'Start the new numbering' : again.length && changed ? 'Change and number again' : 'Change'}</PrimaryButton></div>
                            </>
                        )}
                    </div>
                </Modal>
            )}
        </>
    );
}
