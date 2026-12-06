// One broken needle (6 Dec 2026): the held work, the re-try ("search again": found → released) and QM's decision when the
// re-try finds nothing (release with a reason, or scrap — scrapped garments drop out of every later stage).
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import { useV3Live } from '../live';
import { useMaintenancePermissions, Chip, OUTCOME, fmtTime } from './maintenanceShared';

const HOLD = { HELD: 'Held', RELEASED: 'Released', SCRAPPED: 'Scrapped' };

export default function BrokenNeedlePage() {
    const { id } = useParams();
    const perms = useMaintenancePermissions();
    const [b, setB] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [note, setNote] = useState('');
    const [reason, setReason] = useState('');
    const [codes, setCodes] = useState('');
    const load = useCallback(() => maintenanceApi.brokenNeedle(id).then(r => setB(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))), [id]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const act = async (key, fn, after) => { setBusy(key); setError(''); try { const r = await fn(); setB(r.data); after?.(); } catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); } };
    if (!b) return <div><ErrorBox text={error} />{!error && <Loading />}</div>;
    const pieces = b.holds.reduce((s, h) => s + h.pieces, 0);
    return (
        <div className="max-w-5xl">
            <PageHeader title={`Broken needle ${b.bn_no}`} subtitle={`${b.machine_no} ${b.machine_name}${b.line_name || b.area ? ` · ${b.line_name || b.area}` : ''} · ${fmtTime(b.created_at)} · recorded by ${b.recorded_by || '—'}`} />
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-4 grid sm:grid-cols-4 gap-3 text-sm">
                <p><span className="block text-xs text-slate-500">All pieces found</span><b className={b.all_found ? '' : 'text-rose-700'}>{b.all_found ? 'Yes' : 'No'}</b></p>
                <p><span className="block text-xs text-slate-500">Needle</span>{b.needle_code || '—'}</p>
                <p><span className="block text-xs text-slate-500">Operator</span>{b.operator_name || '—'}</p>
                <p><span className="block text-xs text-slate-500">Register page</span>{b.register_page || '—'}</p>
                <p className="sm:col-span-4"><span className="block text-xs text-slate-500">Status</span>{b.status === 'OPEN' ? <b className="text-rose-800">{b.retry_found === false ? 'Re-try found nothing — QM decides' : 'Open — search again (re-try)'}</b> : <Chip map={OUTCOME} value={b.outcome} />}</p>
                {b.work_ref && <p className="sm:col-span-4"><span className="block text-xs text-slate-500">2.0 work (red bin, not held by the system)</span>{b.work_ref}</p>}
                {b.retry_at && <p className="sm:col-span-4"><span className="block text-xs text-slate-500">Re-try</span>{b.retry_found ? 'Found' : 'Not found'} — {b.retry_note} <span className="text-xs text-slate-500">({b.retry_by}, {fmtTime(b.retry_at)})</span></p>}
                {b.decided_at && <p className="sm:col-span-4"><span className="block text-xs text-slate-500">QM decision</span>{b.decision_reason} <span className="text-xs text-slate-500">({b.decided_by}, {fmtTime(b.decided_at)})</span></p>}
                {b.note && <p className="sm:col-span-4"><span className="block text-xs text-slate-500">Note</span>{b.note}</p>}
            </div>
            <ErrorBox text={error} />

            {b.status === 'OPEN' && (
                <div className="grid md:grid-cols-2 gap-4 mb-4">
                    {perms.retry && b.retry_found !== false && (
                        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                            <p className="font-bold">Re-try — search again</p>
                            <p className="text-sm text-slate-600">Machine bed, under the plate, the bin, the held garments (magnet / detector if you have one).</p>
                            <Field label="What was searched / where it was found"><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></Field>
                            <div className="flex gap-2">
                                <PrimaryButton busy={busy === 'f'} disabled={!note.trim()} onClick={() => act('f', () => maintenanceApi.retry(b.id, true, note), () => setNote(''))}>Found — release the work</PrimaryButton>
                                <SecondaryButton disabled={busy === 'nf' || !note.trim()} onClick={() => act('nf', () => maintenanceApi.retry(b.id, false, note), () => setNote(''))}>Not found — to QM</SecondaryButton>
                            </div>
                        </div>
                    )}
                    {perms.decide && b.retry_found === false && (
                        <div className="bg-white border border-rose-300 rounded-xl p-4 space-y-2">
                            <p className="font-bold text-rose-900">QM decision</p>
                            <Field label="Reason (what was checked)"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. each garment checked seam by seam with a magnet" /></Field>
                            <div className="flex gap-2">
                                <PrimaryButton busy={busy === 'rel'} disabled={reason.trim().length < 5} onClick={() => act('rel', () => maintenanceApi.decide(b.id, 'RELEASE', reason))}>Release the work</PrimaryButton>
                                <SecondaryButton disabled={busy === 'scr' || reason.trim().length < 5} onClick={() => window.confirm(`Scrap ${b.garments} garment(s)? They drop out of every later stage.`) && act('scr', () => maintenanceApi.decide(b.id, 'SCRAP', reason))}>Scrap the garments</SecondaryButton>
                            </div>
                        </div>
                    )}
                    {b.retry_found === false && !perms.decide && <p className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-4">Waiting for the quality manager to release or scrap the held work.</p>}
                    {(perms.desk || perms.decide) && (
                        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                            <p className="font-bold">Hold more work</p>
                            <Field label="Bundle labels (comma or space between)"><input className={inputCls} value={codes} onChange={e => setCodes(e.target.value)} /></Field>
                            <SecondaryButton disabled={busy === 'add' || !codes.trim()} onClick={() => act('add', () => maintenanceApi.addBundles(b.id, codes.split(/[\s,]+/).filter(Boolean)), () => setCodes(''))}>Hold</SecondaryButton>
                        </div>
                    )}
                </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <p className="px-4 py-2 font-bold text-slate-800 border-b border-slate-100">Work held</p>
                <table className="w-full text-sm min-w-[800px]">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="px-3 py-2">Batch</th><th className="px-3 py-2">Garment</th><th className="px-3 py-2">Bundle scanned</th><th className="px-3 py-2">Pieces</th><th className="px-3 py-2">State</th><th className="px-3 py-2 text-right">Pcs</th></tr></thead>
                    <tbody>{b.holds.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">{b.all_found ? 'All pieces found — nothing held.' : 'No 3.0 work held.'}</td></tr>}
                        {b.holds.map((h, i) => <tr key={i} className="border-t border-slate-100"><td className="px-3 py-1.5">#{h.floor_no} {h.batch_code}</td><td className="px-3 py-1.5 font-semibold">{h.garment_no}</td><td className="px-3 py-1.5">{h.bundle_code}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-600">{h.uids}</td><td className="px-3 py-1.5">{HOLD[h.status]}</td><td className="px-3 py-1.5 text-right tabular-nums">{h.pieces}</td></tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={5}>{b.garments} garment(s) · {b.held} still held</td><td className="px-3 py-2 text-right tabular-nums">{pieces}</td></tr></tfoot>
                </table>
            </div>
        </div>
    );
}
