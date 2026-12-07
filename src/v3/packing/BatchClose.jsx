// Ship and close (7 Dec 2026, migration 114; owner: "we have ship and close in despatch portal" → "build"), as 2.0: a batch
// closes with its dispatch receipt — ticked before Dispatch, or Close batch on a dispatched receipt; its order's close closes
// the rest. A closed batch leaves every line screen (kiosk, loading board, the line's WIP); the garments left over are never
// marked checked — they are listed here (where each was) and kept as the batch's shortage. The factory admin reopens.
import { useEffect, useState } from 'react';
import { Lock, Unlock, PackageCheck } from 'lucide-react';
import Modal from '../../shared/Modal';
import { packingApi } from '../api/packingApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox } from '../components/ui';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';

export const stateText = (s) => (s.state === 'FINISHED' ? `finished at ${s.stage}, not dispatched` : s.state === 'IN_REWORK' ? `in rework at ${s.stage}` : `not checked at ${s.stage}`);
export const leftText = (left) => (!left ? '' : left.leftover_count === 0 ? 'nothing left over' : `${left.leftover_count} left over — ${left.by_stage.map(s => `${s.n} ${stateText(s)}`).join(' · ')}`);

// The garments left over, by where they are, in route order (collapsed; a long group shows its first 40).
export function LeftoverList({ items, byStage }) {
    if (!items?.length) return null;
    const groups = new Map((byStage || []).map(s => [stateText(s), []]));
    for (const it of items) { const k = stateText(it); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
    return (
        <details className="mt-1">
            <summary className="text-xs font-semibold text-indigo-700 cursor-pointer">Garment numbers</summary>
            {[...groups].filter(([, list]) => list.length).map(([k, list]) => (
                <p key={k} className="text-xs text-slate-600 mt-1"><b className="text-slate-700">{k}:</b> {list.slice(0, 40).map(x => `${x.item} (${x.size})`).join(', ')}{list.length > 40 ? ` … and ${list.length - 40} more` : ''}</p>
            ))}
        </details>
    );
}

// On a receipt: each batch it ships from — closed or not, what is (or would be) left over; ticks (draft) / Close batch, Reopen.
export function ShipAndClosePanel({ d, perms, closeIds, setCloseIds, closeReason, setCloseReason, onChanged }) {
    const [pv, setPv] = useState(null);
    const [error, setError] = useState('');
    const [ask, setAsk] = useState(null);   // { kind: 'close' | 'reopen', b, text }
    const [busy, setBusy] = useState(false);
    const draft = d.status === 'DRAFT';
    const sig = `${d.id}|${d.status}|${d.qty}|${d.updated_at || ''}`;
    useEffect(() => {
        let live = true;
        if (d.status === 'CANCELLED') { setPv(null); return undefined; }
        packingApi.closePreview(d.id).then(r => { if (live) setPv(r.data); }).catch(err => { if (live) setError(apiError(err, 'Could not load the batches.')); });
        return () => { live = false; };
    }, [sig]);   // eslint-disable-line react-hooks/exhaustive-deps
    if (!pv || !pv.batches.length) return error ? <ErrorBox text={error} /> : null;
    if (!pv.ready) return <p className="mb-4 text-xs text-slate-500">Ship and close needs migration 114 — ask the admin to run it.</p>;
    const ticked = pv.batches.filter(b => closeIds.has(b.batch_id));
    const needReason = ticked.some(b => b.leftover?.leftover_count > 0);
    const toggle = (id) => { const nx = new Set(closeIds); if (nx.has(id)) nx.delete(id); else nx.add(id); setCloseIds(nx); };
    const act = async () => {
        setBusy(true); setError('');
        try {
            if (ask.kind === 'close') await packingApi.closeBatch(ask.b.batch_id, d.id, ask.text.trim() || undefined);
            else await packingApi.reopenBatch(ask.b.batch_id, ask.text.trim());
            setAsk(null); onChanged?.();
        } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    const totalLeft = pv.batches.reduce((a, b) => a + (b.closure ? b.closure.leftover_count : (b.leftover?.leftover_count || 0)), 0);
    return (
        <div className="bg-white border border-slate-200 rounded-xl mb-4">
            <div className="px-4 pt-3">
                <p className="font-black text-slate-800 flex items-center gap-1.5"><PackageCheck size={16} /> Ship and close</p>
                <p className="text-xs text-slate-500">{draft
                    ? 'Tick a batch to close it with this receipt — it leaves every line screen. Garments left over are not marked checked; they stay as the batch\'s shortage (give the reason).'
                    : 'A closed batch is off every line screen. Close one this receipt shipped from if it was not ticked; only the factory admin reopens.'}</p>
            </div>
            <ErrorBox text={error} />
            <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[640px]">
                    <thead className="text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr>{draft && perms.dispatch && <th className="px-3 py-2 w-24">Close it</th>}<th className="px-3 py-2">Batch</th><th className="px-3 py-2 text-right">On this receipt</th><th className="px-3 py-2">{draft ? 'Left over once this ships' : 'Left over'}</th><th className="px-3 py-2" /></tr></thead>
                    <tbody>{pv.batches.map(b => (
                        <tr key={b.batch_id} className="border-t border-slate-100 align-top">
                            {draft && perms.dispatch && <td className="px-3 py-2">{b.closure ? <Lock size={14} className="text-slate-400" /> : <input type="checkbox" className="w-4 h-4" checked={closeIds.has(b.batch_id)} onChange={() => toggle(b.batch_id)} aria-label={`Close batch #${b.floor_no}`} />}</td>}
                            <td className="px-3 py-2 font-bold">#{b.floor_no} <span className="font-normal text-xs text-slate-500">{b.batch_code}</span></td>
                            <td className="px-3 py-2 text-right tabular-nums">{b.qty}</td>
                            <td className="px-3 py-2">
                                {b.closure
                                    ? <p className="text-sm"><b className="text-slate-800">Closed {b.closure.how}</b> · {fmtDate(b.closure.closed_at)}{b.closure.closed_by ? ` by ${b.closure.closed_by}` : ''} · {b.closure.leftover_count ? <span className="text-amber-800 font-semibold">{b.closure.leftover_count} short</span> : 'nothing short'}<span className="block text-xs text-slate-500">{b.closure.reason}</span></p>
                                    : <><p className={b.leftover.leftover_count ? 'text-amber-800 font-semibold' : 'text-emerald-700'}>{leftText(b.leftover)}</p><p className="text-xs text-slate-500">{b.leftover.total} {b.leftover.unit} · {b.leftover.dispatched} dispatched{b.leftover.outlet ? ` · ${b.leftover.outlet} to the outlet` : ''}{b.leftover.rejected ? ` · ${b.leftover.rejected} rejected` : ''}</p><LeftoverList items={b.leftover.items} byStage={b.leftover.by_stage} /></>}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                                {!draft && !b.closure && pv.can_close && d.status === 'DISPATCHED' && <SecondaryButton onClick={() => setAsk({ kind: 'close', b, text: '' })}><Lock size={13} /> Close batch</SecondaryButton>}
                                {b.closure && pv.can_reopen && <SecondaryButton onClick={() => setAsk({ kind: 'reopen', b, text: '' })}><Unlock size={13} /> Reopen</SecondaryButton>}
                            </td>
                        </tr>
                    ))}</tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className="px-3 py-2" colSpan={draft && perms.dispatch ? 2 : 1}>Total · {pv.batches.length} batch(es){draft && ticked.length ? ` · ${ticked.length} to close` : ''}</td><td className="px-3 py-2 text-right tabular-nums">{pv.batches.reduce((a, b) => a + b.qty, 0)}</td><td className="px-3 py-2" colSpan={2}>{totalLeft} left over</td></tr></tfoot>
                </table>
            </div>
            {draft && perms.dispatch && ticked.length > 0 && (
                <div className="px-4 pb-3 pt-2">
                    <Field label={needReason ? 'Why close short? *' : 'Note (optional)'}><textarea className={`${inputCls} min-h-[50px]`} value={closeReason} onChange={e => setCloseReason(e.target.value)} placeholder={needReason ? 'e.g. buyer took what was ready; the rest not found after a floor search' : ''} /></Field>
                </div>
            )}
            {ask && (
                <Modal title={ask.kind === 'close' ? `Close batch #${ask.b.floor_no}` : `Reopen batch #${ask.b.floor_no}`} onClose={() => setAsk(null)}>
                    <div className="space-y-3 w-[min(460px,85vw)]">
                        <p className="text-sm text-slate-600">{ask.kind === 'close'
                            ? <>It leaves every line screen and no more scans are taken on it. {ask.b.leftover?.leftover_count ? <b className="text-amber-800">{leftText(ask.b.leftover)}.</b> : 'Nothing is left over.'}</>
                            : 'Its loads and stages go back as they were before the close; scanning works again.'}</p>
                        <Field label={ask.kind === 'reopen' || ask.b.leftover?.leftover_count ? 'Reason *' : 'Note (optional)'}><textarea className={`${inputCls} min-h-[60px]`} value={ask.text} onChange={e => setAsk({ ...ask, text: e.target.value })} autoFocus /></Field>
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setAsk(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy || ((ask.kind === 'reopen' || ask.b.leftover?.leftover_count) && !ask.text.trim())} onClick={act}>{ask.kind === 'close' ? 'Close the batch' : 'Reopen'}</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
