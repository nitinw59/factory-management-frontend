// One maintenance job (6 Dec 2026) — used on the desk PC (JobPage) and on the mechanic's phone (MyJobsPage): machine,
// problem, actions for whoever is looking (desk: assign / issue spares / cancel / act for the mechanic; mechanic: start,
// ask for spares, accept them, repaired; supervisor: running OK / not fixed), spares and the timeline.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading, inputCls } from '../components/ui';
import { useV3Live } from '../live';
import { Chip, JOB_STATUS, mins, fmtTime, Block } from './maintenanceShared';

const EVENT = { REPORTED: 'Reported', ASSIGNED: 'Given to mechanic', REASSIGNED: 'Given to another mechanic', STARTED: 'Started', SPARE_REQUESTED: 'Spare asked for', SPARE_ISSUED: 'Spare issued',
    SPARE_ACCEPTED: 'Spare accepted', SPARE_CANCELLED: 'Spare request cancelled', REPAIRED: 'Repaired', RUNNING_OK: 'Running OK — closed', NOT_FIXED: 'Not fixed — back to the mechanic', CANCELLED: 'Cancelled' };
const SPARE = { REQUESTED: 'Asked — at the desk', ISSUED: 'Issued — accept it', ACCEPTED: 'Accepted', CANCELLED: 'Cancelled' };

function SparePicker({ onAdd, busy }) {
    const [q, setQ] = useState('');
    const [rows, setRows] = useState([]);
    const [item, setItem] = useState(null);
    const [qty, setQty] = useState('1');
    const [note, setNote] = useState('');
    useEffect(() => {
        if (item || q.trim().length < 2) { setRows([]); return undefined; }
        const t = setTimeout(() => maintenanceApi.spareItems(q.trim()).then(r => setRows(r.data)).catch(() => setRows([])), 250);
        return () => clearTimeout(t);
    }, [q, item]);
    return (
        <div className="space-y-2">
            {item ? (
                <div className="flex items-center justify-between gap-2 text-sm border border-slate-200 rounded-lg px-3 py-2">
                    <span><b>{item.code}</b> {item.name} <span className="text-xs text-slate-500">· {item.on_hand} {item.uom} in stock</span></span>
                    <button type="button" className="text-xs font-semibold text-indigo-700" onClick={() => setItem(null)}>Change</button>
                </div>
            ) : (
                <div className="relative">
                    <input className={inputCls} value={q} onChange={e => setQ(e.target.value)} placeholder="Search spare: code or name" />
                    {rows.length > 0 && (
                        <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                            {rows.map(r => <button key={r.id} type="button" onClick={() => { setItem(r); setQ(''); }} className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 border-b border-slate-100">
                                <b>{r.code}</b> {r.name}<span className="block text-xs text-slate-500">{r.on_hand} {r.uom} in stock</span></button>)}
                        </div>
                    )}
                </div>
            )}
            <div className="flex gap-2">
                <input className={`${inputCls} w-24`} inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} aria-label="Quantity" />
                <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" />
                <PrimaryButton busy={busy} disabled={!item || !(Number(qty) > 0)} onClick={() => onAdd({ store_item_id: item.id, qty: Number(qty), note }, () => { setItem(null); setQty('1'); setNote(''); })}>Add</PrimaryButton>
            </div>
        </div>
    );
}

export default function JobDetail({ id, perms, lookups, compact = false }) {
    const [j, setJ] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [notes, setNotes] = useState('');
    const [note, setNote] = useState('');
    const [showSpare, setShowSpare] = useState(false);
    const load = useCallback(() => maintenanceApi.job(id).then(r => setJ(r.data)).catch(err => setError(apiError(err, 'Failed to load the job.'))), [id]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const act = async (key, fn, after) => {
        setBusy(key); setError('');
        try { const r = await fn(); if (r?.data?.id) setJ(r.data); else await load(); after?.(); } catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); }
    };
    if (!j) return <div><ErrorBox text={error} />{!error && <Loading />}</div>;
    const mine = String(j.assigned_to_user_id || '') === String(perms.user_id || '');
    const asMechanic = (perms.mechanic && mine) || perms.desk;
    const live = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'REPAIRED'].includes(j.status);
    const btn = compact ? 'w-full justify-center py-3 text-base' : '';
    return (
        <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                    <p className="text-lg font-black text-slate-900">{j.job_no} <Chip map={JOB_STATUS} value={j.status} /></p>
                    <p className="text-sm text-slate-600">{j.kind === 'SERVICE' ? 'Part after a service — the machine keeps running' : <>Down for <b className="tabular-nums">{mins(j.down_minutes)}</b></>}</p>
                </div>
                <p className="mt-2 text-base"><Link to={compact ? '#' : `/v3/maintenance/machines/${j.machine_id}`} className="font-bold hover:underline">{j.machine_no}</Link> {j.machine_name}
                    <span className="block text-sm text-slate-600">{[j.type_code, j.line_name || j.area, j.position].filter(Boolean).join(' · ')}</span></p>
                <p className="mt-2 text-slate-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{j.problem}</p>
                <p className="mt-2 text-xs text-slate-500">Reported {fmtTime(j.reported_at)} by {j.reported_by || '—'}{j.reported_via === 'SCAN' ? ' (machine QR)' : ''} · Mechanic: <b>{j.assigned_to || 'not given yet'}</b></p>
                {j.repair_notes && <p className="mt-2 text-sm"><span className="text-xs font-bold text-slate-500">Done: </span>{j.repair_notes}</p>}
                {j.cancelled_reason && <p className="mt-2 text-sm text-slate-600">Cancelled: {j.cancelled_reason}</p>}
                {j.close_note && <p className="mt-2 text-sm text-slate-600">Closed: {j.close_note}</p>}
            </div>
            <ErrorBox text={error} />

            {live && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    {perms.desk && ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(j.status) && (
                        <Block label={j.assigned_to ? 'Give to another mechanic' : 'Give to a mechanic'}>
                            <div className="flex flex-wrap gap-2">{(lookups?.mechanics || []).map(m => (
                                <SecondaryButton key={m.id} disabled={busy === 'assign' || m.id === j.assigned_to_user_id} onClick={() => act('assign', () => maintenanceApi.assign(j.id, m.id))}>
                                    {m.name}{m.open_jobs ? ` (${m.open_jobs})` : ''}</SecondaryButton>))}
                                {!(lookups?.mechanics || []).length && <span className="text-sm text-amber-700">No mechanics yet — give the Mechanic role in Access.</span>}
                            </div>
                        </Block>
                    )}
                    {asMechanic && j.status === 'ASSIGNED' && <PrimaryButton className={btn} busy={busy === 'start'} onClick={() => act('start', () => maintenanceApi.start(j.id))}>{perms.desk && !mine ? `Started (for ${j.assigned_to})` : 'Start the job'}</PrimaryButton>}
                    {asMechanic && ['ASSIGNED', 'IN_PROGRESS'].includes(j.status) && (
                        <Block label="What was done">
                            <textarea className={inputCls} rows={compact ? 3 : 2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. hook timing set, needle bar spring changed" />
                            <div className="mt-2"><PrimaryButton busy={busy === 'rep'} disabled={!notes.trim()} onClick={() => act('rep', () => maintenanceApi.repaired(j.id, notes), () => setNotes(''))}>
                                {perms.desk && !mine ? `Repaired (for ${j.assigned_to || 'the mechanic'})` : 'Repaired — ask the supervisor to check'}</PrimaryButton></div>
                        </Block>
                    )}
                    {j.status === 'REPAIRED' && perms.confirm && (
                        <Block label="Does the machine run? (line supervisor)">
                            <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder={perms.desk ? 'Who confirmed, e.g. supervisor Shan by phone' : 'Note (needed for "not fixed")'} />
                            <div className="mt-2 flex flex-wrap gap-2">
                                <PrimaryButton busy={busy === 'ok'} onClick={() => act('ok', () => maintenanceApi.confirm(j.id, true, note || undefined), () => setNote(''))}>Running OK — close</PrimaryButton>
                                <SecondaryButton disabled={busy === 'nf' || !note.trim()} onClick={() => act('nf', () => maintenanceApi.confirm(j.id, false, note), () => setNote(''))}>Not fixed</SecondaryButton>
                            </div>
                        </Block>
                    )}
                    {j.status === 'REPAIRED' && !perms.confirm && <p className="text-sm text-sky-800">Waiting for the line supervisor to confirm the machine runs.</p>}
                    {perms.desk && !compact && (
                        <div className="pt-2 border-t border-slate-100">
                            <SecondaryButton disabled={busy === 'cancel'} onClick={() => { const r = window.prompt('Why cancel this job? (e.g. reported twice, operator error)'); if (r && r.trim()) act('cancel', () => maintenanceApi.cancel(j.id, r.trim())); }}>Cancel job…</SecondaryButton>
                        </div>
                    )}
                </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100">
                    <p className="font-bold text-slate-800">Spares</p>
                    {(asMechanic || perms.desk) && ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(j.status) && <button type="button" className="text-sm font-semibold text-indigo-700" onClick={() => setShowSpare(s => !s)}>{showSpare ? 'Close' : '+ Ask for a spare'}</button>}
                </div>
                {showSpare && <div className="p-4 border-b border-slate-100"><SparePicker busy={busy === 'spare'} onAdd={(data, reset) => act('spare', () => maintenanceApi.requestSpare(j.id, data), () => { reset(); setShowSpare(false); })} /></div>}
                {j.spares.length === 0 ? <p className="px-4 py-3 text-sm text-slate-400">No spares on this job.</p> : (
                    <ul className="divide-y divide-slate-100">
                        {j.spares.map(s => (
                            <li key={s.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div className="text-sm">
                                    <b>{s.qty} {s.uom}</b> {s.code} — {s.name}{s.note && <span className="text-slate-500"> · {s.note}</span>}
                                    <span className="block text-xs text-slate-500">{SPARE[s.status]}{s.issue_no ? ` · ${s.issue_no}` : ''}{s.accepted_by ? ` · ${s.accepted_by}` : ''}{s.status === 'REQUESTED' ? ` · ${s.on_hand} in stock` : ''}</span>
                                </div>
                                <div className="flex gap-2">
                                    {perms.desk && s.status === 'REQUESTED' && <PrimaryButton busy={busy === `i${s.id}`} onClick={() => act(`i${s.id}`, () => maintenanceApi.issueSpare(s.id))}>Issue</PrimaryButton>}
                                    {asMechanic && s.status === 'ISSUED' && <PrimaryButton busy={busy === `a${s.id}`} onClick={() => act(`a${s.id}`, () => maintenanceApi.acceptSpare(s.id))}>{perms.desk && !mine ? 'Accepted (for mechanic)' : 'I have it — accept'}</PrimaryButton>}
                                    {(asMechanic || perms.desk) && s.status === 'REQUESTED' && <SecondaryButton disabled={busy === `c${s.id}`} onClick={() => act(`c${s.id}`, () => maintenanceApi.cancelSpare(s.id, 'not needed'))}>Cancel</SecondaryButton>}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="font-bold text-slate-800 mb-2">Timeline</p>
                <ol className="space-y-1.5 text-sm">
                    {j.events.map(e => (
                        <li key={e.id} className="flex gap-3"><span className="text-xs text-slate-500 w-28 shrink-0 tabular-nums">{fmtTime(e.created_at)}</span>
                            <span><b>{EVENT[e.action] || e.action}</b>{e.note ? ` — ${e.note}` : ''} <span className="text-xs text-slate-500">{e.user_name}{e.for_name ? ` for ${e.for_name}` : ''}</span></span></li>
                    ))}
                </ol>
            </div>
        </div>
    );
}
