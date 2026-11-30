// Operation labels of a bulletin in force (1 Dec 2026, migration 103; owner: "re use [the bundle printing module] to print OB
// which will print qr code of each operation … IE then print it hand stick it on each machine … same qr will be used by
// supervisor to select and assign operator to build layout"). Pick the operations (by stage, or one by one), then either
// an A4 sheet from the browser (any printer, works today) or a job to the label printer through the BarTender print agent
// (the operation-label printer entry, 2.0 Admin → Label Printers) — the same queue as the bundle labels. Printing an
// operation again on the label printer asks the reason. The printer choice is remembered on this device.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, FileDown, RotateCcw, X, QrCode } from 'lucide-react';
import Modal from '../../shared/Modal';
import { ieApi } from '../api/ieApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import { printOperationLabels } from './opLabelPrint';

const PRINTER_KEY = 'v3.opLabels.printer';
const readPrinter = () => { try { return localStorage.getItem(PRINTER_KEY) || ''; } catch { return ''; } };
const savePrinter = (v) => { try { localStorage.setItem(PRINTER_KEY, v); } catch { /* per-device convenience only */ } };
const JOB_CLS = { QUEUED: 'bg-sky-50 text-sky-800 border-sky-200', PRINTING: 'bg-indigo-50 text-indigo-800 border-indigo-200', PRINTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    FAILED: 'bg-rose-50 text-rose-700 border-rose-200', CANCELLED: 'bg-slate-50 text-slate-500 border-slate-200' };
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

export default function OperationLabelsPanel({ obId, onClose }) {
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [picked, setPicked] = useState(new Set());
    const [stage, setStage] = useState('');
    const [printer, setPrinter] = useState(readPrinter);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState('');
    const adopt = useCallback((data, first) => {
        setD(data);
        if (first) setPicked(new Set(data.operations.map(o => o.id)));
        setPrinter(p => (p && data.printers.some(x => x.id === p) ? p : ''));
    }, []);
    useEffect(() => { ieApi.opLabels(obId).then(r => adopt(r.data, true)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [obId, adopt]);
    const stages = useMemo(() => [...new Set((d?.operations || []).map(o => o.stage_name || '—'))], [d]);
    const shown = (d?.operations || []).filter(o => !stage || (o.stage_name || '—') === stage);
    const chosen = (d?.operations || []).filter(o => picked.has(o.id));
    const again = chosen.filter(o => o.printed_at).length;
    const allShown = shown.length > 0 && shown.every(o => picked.has(o.id));
    const toggle = (id) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const toggleShown = () => setPicked(s => { const n = new Set(s); shown.forEach(o => (allShown ? n.delete(o.id) : n.add(o.id))); return n; });
    const run = async (key, fn, msg) => {
        setBusy(key); setError(''); setFlash('');
        try { const r = await fn(); if (r?.data) adopt(r.data); if (msg) setFlash(msg); } catch (err) { setError(err?.response ? apiError(err, 'Failed.') : err.message); } finally { setBusy(''); }
    };
    const pr = d?.printers.find(x => x.id === printer);
    const open = (d?.jobs || []).some(j => j.status === 'QUEUED' || j.status === 'PRINTING');
    const b = d?.bulletin;
    return (
        <Modal title={b ? `Operation labels — ${b.style_code} OB v${b.version_no}` : 'Operation labels'} onClose={onClose}>
            <div className="w-[min(1000px,92vw)] space-y-3">
                {!d ? (error ? <ErrorBox text={error} /> : <Loading />) : !d.in_force ? (
                    <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Labels print from the bulletin in force — this one is {b.status.toLowerCase().replace('_', ' ')}. Once the factory admin approves it, the operation codes are fixed and the labels can go on the machines.</p>
                ) : (<>
                    <p className="text-sm text-slate-600">One label per operation: its QR code (and the same code as a barcode), number, name, part, machine and grade. Stick it on the machine — the section tablet scans it to record pieces, and the supervisor scans it on the line layout to put a person on that operation.</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {['', ...stages].map(s => <button key={s || 'all'} type="button" onClick={() => setStage(s)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${stage === s ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{s || 'All stages'}</button>)}
                        <span className="ml-auto text-sm text-slate-600"><b>{chosen.length}</b> of {d.operations.length} chosen</span>
                    </div>
                    <div className="max-h-[42vh] overflow-y-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0"><tr>
                                <th className="px-3 py-2 w-8"><input type="checkbox" checked={allShown} onChange={toggleShown} aria-label="All shown" /></th>
                                {['#', 'Operation', 'Part', 'Stage', 'Machine', 'Grade', 'Code', 'On the label printer'].map(h => <th key={h} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>)}
                            </tr></thead>
                            <tbody>{shown.map(o => (
                                <tr key={o.id} className="border-t border-slate-100 cursor-pointer hover:bg-slate-50" onClick={() => toggle(o.id)}>
                                    <td className="px-3 py-1.5"><input type="checkbox" checked={picked.has(o.id)} readOnly aria-label={`Choose #${o.seq_no}`} /></td>
                                    <td className="px-3 py-1.5 tabular-nums font-bold">{o.seq_no}</td>
                                    <td className="px-3 py-1.5 font-semibold">{o.name}</td>
                                    <td className="px-3 py-1.5 text-xs">{o.part_name || 'Garment'}</td>
                                    <td className="px-3 py-1.5 text-xs">{o.stage_name || '—'}</td>
                                    <td className="px-3 py-1.5 text-xs">{o.machine_code || '—'}</td>
                                    <td className="px-3 py-1.5 text-xs">{o.grade || '—'}</td>
                                    <td className="px-3 py-1.5 text-xs font-mono">{o.op_code}</td>
                                    <td className="px-3 py-1.5 text-xs">{o.printed_at ? <span className="text-emerald-700">{when(o.printed_at)}{o.printed_times > 1 ? ` · ${o.printed_times}×` : ''}</span> : <span className="text-slate-400">not yet</span>}</td>
                                </tr>))}</tbody>
                            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={9}>{shown.length} operations shown · {shown.filter(o => picked.has(o.id)).length} chosen · {shown.filter(o => o.printed_at).length} printed on the label printer</td></tr></tfoot>
                        </table>
                    </div>
                    <ErrorBox text={error} />
                    {flash && <p className="text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{flash}</p>}
                    <div className="grid md:grid-cols-2 gap-3">
                        <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                            <p className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-1"><QrCode size={14} /> A4 sheet — any printer</p>
                            <p className="text-xs text-slate-500">12 labels a page (95 × 44 mm). Print at 100%, cut, stick on the machine (laminate or tape over it on the floor).</p>
                            <PrimaryButton disabled={!chosen.length || !!busy} busy={busy === 'a4'} onClick={() => run('a4', () => printOperationLabels(chosen, { styleCode: b.style_code, versionNo: b.version_no }))}><Printer size={14} /> Print {chosen.length} on A4</PrimaryButton>
                        </div>
                        <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                            <p className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-1"><Printer size={14} /> Label printer — BarTender</p>
                            {!d.queue_ready ? <p className="text-xs text-amber-800">Needs migration 103 on this database first.</p> : (<>
                                <Field label="Operation label printer">
                                    <select className={inputCls} value={printer} onChange={e => { setPrinter(e.target.value); savePrinter(e.target.value); }}>
                                        <option value="">{d.printers.length ? '— choose —' : 'No printer set up (2.0 Admin → Label Printers)'}</option>
                                        {d.printers.map(x => <option key={x.id} value={x.id}>{x.name}{x.location ? ` · ${x.location}` : ''}{x.agent_online ? '' : ' — agent offline'}</option>)}
                                    </select>
                                </Field>
                                {pr && <p className={`text-xs font-bold ${pr.agent_online ? 'text-emerald-700' : 'text-rose-700'}`}>{pr.agent_online ? 'Agent online' : 'Agent offline — the job waits until the BarTender PC is on'}</p>}
                                {again > 0 && <Field label={`Reason to print ${again} again`}><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="label torn, machine moved, new line…" maxLength={200} /></Field>}
                                <div className="flex flex-wrap items-center gap-2">
                                    <PrimaryButton disabled={!chosen.length || !printer || open || !!busy || (again > 0 && reason.trim().length < 3)} busy={busy === 'bt'}
                                        onClick={() => run('bt', () => ieApi.printOpLabels(obId, { operation_ids: chosen.map(o => o.id), printer_id: printer, reason: reason.trim() || undefined }), `${chosen.length} label(s) sent to the printer.`)}><Printer size={14} /> Send {chosen.length} to the label printer</PrimaryButton>
                                    <button type="button" className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700" onClick={() => run('csv', async () => {
                                        const r = await ieApi.opLabelsCsv(obId); const url = URL.createObjectURL(r.data); const a = document.createElement('a');
                                        a.href = url; a.download = `operation-labels-${b.style_code}-v${b.version_no}.csv`; a.click(); URL.revokeObjectURL(url);
                                    })}><FileDown size={13} /> CSV (fields for the template)</button>
                                </div>
                                {open && <p className="text-xs text-slate-500">A job is waiting at the printer — wait for it or cancel it below.</p>}
                            </>)}
                        </div>
                    </div>
                    {d.jobs.length > 0 && (
                        <div>
                            <p className="text-xs font-black uppercase tracking-widest text-slate-500 mb-1">Label printer jobs</p>
                            <ul className="space-y-1">{d.jobs.slice(0, 8).map(j => (
                                <li key={j.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 border rounded-lg px-3 py-1.5 text-sm ${JOB_CLS[j.status]}`}>
                                    <b>{j.label_count} label(s)</b><span className="text-xs">{j.status.toLowerCase()}{j.is_reprint ? ` · again: ${j.reason || ''}` : ''}{j.retry_of_job_id ? ' · retry' : ''}</span>
                                    <span className="text-xs opacity-80">{j.printer_name} · {j.requested_by_name || '—'} {when(j.requested_at)}{j.error_message ? ` · ${j.error_message}` : ''}{j.cancel_reason ? ` · ${j.cancel_reason}` : ''}</span>
                                    {d.can_print && j.status === 'QUEUED' && <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs font-bold" onClick={() => { const r = window.prompt('Why cancel this job?'); if (r && r.trim().length >= 3) run('cancel', () => ieApi.cancelOpLabelJob(obId, j.id, r.trim()), 'Job cancelled.'); }}><X size={13} /> Cancel</button>}
                                    {d.can_print && j.status === 'FAILED' && <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs font-bold" onClick={() => run('retry', () => ieApi.retryOpLabelJob(obId, j.id, printer || undefined), 'Sent again.')}><RotateCcw size={13} /> Retry</button>}
                                </li>))}</ul>
                        </div>
                    )}
                </>)}
                <div className="flex justify-end"><SecondaryButton onClick={onClose}>Close</SecondaryButton></div>
            </div>
        </Modal>
    );
}
