// Preventive maintenance — shared bits (6 Dec 2026, migration 113): slots, due states, checklist results, and one service
// (the mechanic's checklist on the phone; the desk's view of it on the PC).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading, inputCls } from '../components/ui';
import { Chip, fmtTime, mins } from './maintenanceShared';

export const SLOTS = ['LUNCH', 'AFTER_SHIFT', 'FRIDAY'];
export const SLOT_LABEL = { LUNCH: 'Lunch time', AFTER_SHIFT: 'After shift', FRIDAY: 'Friday' };
export const PM_STATE = {
    OVERDUE: { label: 'Overdue', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
    DUE_SOON: { label: 'Due soon', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    OK: { label: 'OK', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    NOT_STARTED: { label: 'Not started', cls: 'bg-slate-100 text-slate-600 border-slate-300' },
    NO_SCHEDULE: { label: 'No schedule', cls: 'bg-slate-100 text-slate-500 border-slate-300' },
};
export const SERVICE_STATUS = {
    IN_PROGRESS: { label: 'In progress', cls: 'bg-indigo-50 text-indigo-800 border-indigo-300' },
    DONE: { label: 'Done', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    CANCELLED: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border-slate-300' },
    PLANNED: { label: 'Planned', cls: 'bg-sky-50 text-sky-800 border-sky-300' },
};
export const RESULT = {
    OK: { label: 'OK', cls: 'bg-emerald-600 text-white border-emerald-600', soft: 'text-emerald-700' },
    FIXED: { label: 'Fixed', cls: 'bg-sky-600 text-white border-sky-600', soft: 'text-sky-700' },
    NEEDS_PART: { label: 'Needs part', cls: 'bg-amber-500 text-white border-amber-500', soft: 'text-amber-700' },
    SKIPPED: { label: 'Skipped', cls: 'bg-slate-600 text-white border-slate-600', soft: 'text-slate-600' },
};
export const dayText = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' }) : '—');
export const isFriday = (d) => d && new Date(`${d}T00:00:00`).getDay() === 5;

// One service. The mechanic it belongs to (or the desk) ticks every item and finishes it; anyone else sees it read-only.
export function PmServiceDetail({ id, perms, compact = false, onChanged }) {
    const [sv, setSv] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [res, setRes] = useState({});
    const [notes, setNotes] = useState({});
    const [note, setNote] = useState('');
    const [stop, setStop] = useState(false);
    const [fault, setFault] = useState('');
    const load = useCallback(() => maintenanceApi.pmService(id).then(r => setSv(r.data)).catch(err => setError(apiError(err, 'Failed to load the service.'))), [id]);
    useEffect(() => { load(); }, [load]);
    if (!sv) return <div><ErrorBox text={error} />{!error && <Loading />}</div>;
    const canAct = sv.status === 'IN_PROGRESS' && (perms.desk || String(perms.user_id) === String(sv.mechanic_user_id));
    const needNote = (k) => res[k] === 'NEEDS_PART' || res[k] === 'SKIPPED';
    const ready = sv.lines.every(l => res[l.item_id] && (!needNote(l.item_id) || (notes[l.item_id] || '').trim())) && (!stop || fault.trim());
    const act = async (key, fn) => { setBusy(key); setError(''); try { const r = await fn(); setSv(r.data); onChanged?.(r.data); } catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); } };
    const done = () => act('done', () => maintenanceApi.donePmService(sv.id, { lines: sv.lines.map(l => ({ item_id: l.item_id, result: res[l.item_id], note: notes[l.item_id] || undefined })), note: note || undefined, stop_machine: stop, fault: stop ? fault : undefined }));
    const cancel = () => { const reason = window.prompt('Why is this service stopped?'); if (reason && reason.trim()) act('cancel', () => maintenanceApi.cancelPmService(sv.id, reason)); };
    const btn = compact ? 'px-3 py-2.5 text-sm' : 'px-2.5 py-1.5 text-xs';
    return (
        <div className="space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2"><p className="text-lg font-black">{sv.machine_no} <span className="text-sm font-normal text-slate-600">{sv.machine_name}</span></p><Chip map={SERVICE_STATUS} value={sv.status} /></div>
                <p className="text-sm text-slate-600">{[sv.type_code, sv.line_name || sv.area, sv.position && `seat ${sv.position}`].filter(Boolean).join(' · ')}</p>
                <p className="text-xs text-slate-500 mt-1">{sv.service_no} · {sv.schedule_name} (every {sv.frequency_days} days, ~{sv.minutes_per_machine} min) · {SLOT_LABEL[sv.slot]} · {sv.mechanic}{sv.planned_date ? ` · planned ${dayText(sv.planned_date)}` : ' · not planned'}</p>
                <p className="text-xs text-slate-500">Started {fmtTime(sv.started_at)}{sv.done_at ? ` · ${sv.status === 'DONE' ? 'done' : 'stopped'} ${fmtTime(sv.done_at)}` : ''}{sv.minutes != null ? ` · ${mins(sv.minutes)}` : ''}</p>
                {sv.cancelled_reason && <p className="text-sm text-slate-700 mt-1">Stopped: {sv.cancelled_reason}</p>}
                {sv.followup_job_no && <p className="text-sm mt-1 font-semibold text-amber-800">{sv.followup_kind === 'BREAKDOWN' ? 'Breakdown' : 'Part job'}: {compact ? sv.followup_job_no : <Link className="text-indigo-700 hover:underline" to={`/v3/maintenance/jobs/${sv.followup_job_id}`}>{sv.followup_job_no}</Link>}{compact ? ' — on My jobs' : ''}</p>}
                {sv.note && <p className="text-sm text-slate-700 mt-1">Note: {sv.note}</p>}
            </div>
            <ErrorBox text={error} />
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                <div className="px-4 py-2 flex items-center justify-between"><p className="font-bold text-slate-800">Checklist</p>
                    {canAct && <button type="button" className="text-sm font-semibold text-emerald-700" onClick={() => setRes(r => Object.fromEntries(sv.lines.map(l => [l.item_id, r[l.item_id] || 'OK'])))}>Rest all OK</button>}</div>
                {sv.lines.map((l, i) => (
                    <div key={l.item_id} className="px-4 py-3">
                        <p className={`${compact ? 'text-base' : 'text-sm'} font-semibold text-slate-900`}>{i + 1}. {l.item}</p>
                        {canAct ? (
                            <>
                                <div className="grid grid-cols-4 gap-1.5 mt-2">
                                    {Object.entries(RESULT).map(([k, v]) => <button key={k} type="button" onClick={() => setRes(r => ({ ...r, [l.item_id]: k }))}
                                        className={`${btn} rounded-lg border font-semibold ${res[l.item_id] === k ? v.cls : 'bg-white border-slate-300 text-slate-700'}`}>{v.label}</button>)}
                                </div>
                                {(needNote(l.item_id) || res[l.item_id] === 'FIXED') && <input className={`${inputCls} mt-2`} value={notes[l.item_id] || ''} onChange={e => setNotes(n => ({ ...n, [l.item_id]: e.target.value }))}
                                    placeholder={res[l.item_id] === 'NEEDS_PART' ? 'Which part is needed?' : res[l.item_id] === 'SKIPPED' ? 'Why skipped?' : 'What was fixed (optional)'} />}
                            </>
                        ) : l.result && <p className={`text-sm font-bold ${RESULT[l.result].soft}`}>{RESULT[l.result].label}{l.note ? <span className="font-normal text-slate-600"> — {l.note}</span> : ''}</p>}
                    </div>
                ))}
            </div>
            {canAct && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <textarea className={inputCls} rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" />
                    <label className="flex items-center gap-2 text-sm font-semibold text-rose-800"><input type="checkbox" className="w-5 h-5" checked={stop} onChange={e => setStop(e.target.checked)} /> Machine must stop — report a breakdown</label>
                    {stop && <input className={inputCls} value={fault} onChange={e => setFault(e.target.value)} placeholder="What is wrong?" />}
                    {sv.lines.some(l => res[l.item_id] === 'NEEDS_PART') && !stop && <p className="text-xs text-amber-800">A part job will open for {sv.mechanic} — the machine keeps running; ask for the spare on that job.</p>}
                    <div className="flex gap-2">
                        <PrimaryButton busy={busy === 'done'} disabled={!ready} onClick={done}>Service done</PrimaryButton>
                        <SecondaryButton disabled={busy === 'cancel'} onClick={cancel}>Stop this service</SecondaryButton>
                    </div>
                    {!ready && <p className="text-xs text-slate-500">Tick every item; "needs part" and "skipped" need a note.</p>}
                </div>
            )}
        </div>
    );
}
