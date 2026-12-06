// Preventive maintenance — the maintenance store keeper's PC screen (6 Dec 2026, migration 113).
//   Due list   every machine on a schedule: last service, next due, overdue / due soon / OK; tick machines → plan them for a
//              date, slot (lunch time / after shift on working days, Friday slot on Fridays) and mechanic, with the minutes
//              that mechanic already has in that slot.
//   Plan       the days ahead per slot and mechanic (minutes), missed services on top; move, give to the other mechanic, cancel.
//   Done       services done (checklist results, minutes, part / breakdown jobs) and the ones in progress.
// Breakdowns come first: a machine that is down can't be serviced.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, ClipboardList, Settings2 } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import Modal from '../../shared/Modal';
import { useV3Live } from '../live';
import { useMaintenancePermissions, useLookups, Chip, mins, fmtTime, MachinePicker, MachineCard, Block } from './maintenanceShared';
import { SLOTS, SLOT_LABEL, PM_STATE, SERVICE_STATUS, dayText, isFriday } from './pmShared';

const th = 'px-3 py-2 text-left text-xs font-bold text-slate-500 uppercase tracking-wider';
const td = 'px-3 py-2';
const num = 'px-3 py-2 text-right tabular-nums';
const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;   // local (IST) date
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return ymd(x); };
const todayStr = () => ymd(new Date());
const slotsFor = (date) => (date ? (isFriday(date) ? ['FRIDAY'] : ['LUNCH', 'AFTER_SHIFT']) : SLOTS);

function TaskForm({ task, mechanics, onClose, onSaved }) {
    const [date, setDate] = useState(task.planned_date >= todayStr() ? task.planned_date : todayStr());
    const [slot, setSlot] = useState(task.slot);
    const [mech, setMech] = useState(task.mechanic_user_id);
    const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const allowed = slotsFor(date);
    const save = async () => { setBusy(true); setError(''); try { await maintenanceApi.updatePmTask(task.id, { planned_date: date, slot, mechanic_user_id: mech }); onSaved(); } catch (err) { setError(apiError(err, 'Could not change it.')); } finally { setBusy(false); } };
    return (
        <Modal title={`Change ${task.machine_no}`} onClose={onClose}>
            <div className="space-y-3 w-[min(28rem,90vw)]">
                <Field label="Date"><input type="date" className={inputCls} value={date} min={todayStr()} onChange={e => { setDate(e.target.value); if (!slotsFor(e.target.value).includes(slot)) setSlot(slotsFor(e.target.value)[0]); }} /></Field>
                <Field label="Slot"><select className={inputCls} value={slot} onChange={e => setSlot(e.target.value)}>{allowed.map(s => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}</select></Field>
                <Field label="Mechanic"><select className={inputCls} value={mech} onChange={e => setMech(e.target.value)}>{mechanics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} onClick={save}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function RecordModal({ mechanics, onClose, onDone }) {
    const [m, setM] = useState(null);
    const [mech, setMech] = useState('');
    const friday = isFriday(todayStr());
    const [slot, setSlot] = useState(friday ? 'FRIDAY' : 'LUNCH');
    const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const save = async () => { setBusy(true); setError(''); try { const r = await maintenanceApi.startPmService({ machine_id: m.id, mechanic_user_id: mech || undefined, slot }); onDone(r.data); } catch (err) { setError(apiError(err, 'Could not start it.')); } finally { setBusy(false); } };
    return (
        <Modal title="Record a service for a mechanic" onClose={onClose}>
            <div className="space-y-3 w-[min(34rem,90vw)]">
                <Block label="Machine">{m ? <MachineCard m={m} onClear={() => setM(null)} /> : <MachinePicker autoFocus onPick={setM} />}</Block>
                <Field label="Mechanic"><select className={inputCls} value={mech} onChange={e => setMech(e.target.value)}><option value="">— the one it is planned for —</option>{mechanics.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
                <Field label="Slot"><select className={inputCls} value={slot} onChange={e => setSlot(e.target.value)}>{slotsFor(todayStr()).map(s => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}</select></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={!m} onClick={save}>Start the checklist</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function DueTab({ perms, lookups }) {
    const [f, setF] = useState({ state: '', line_id: '', type_id: '', q: '' });
    const [d, setD] = useState(null);
    const [plan, setPlan] = useState([]);
    const [sel, setSel] = useState({});
    const [date, setDate] = useState(todayStr());
    const [slot, setSlot] = useState(slotsFor(todayStr())[0]);
    const [mech, setMech] = useState('');
    const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [msg, setMsg] = useState('');
    const load = useCallback(() => Promise.all([
        maintenanceApi.pmDue(Object.fromEntries(Object.entries(f).filter(([, v]) => v))),
        maintenanceApi.pmPlan({ from: todayStr(), to: addDays(todayStr(), 30) }),
    ]).then(([a, b]) => { setD(a.data); setPlan(b.data.tasks); }).catch(err => setError(apiError(err, 'Failed to load the due list.'))), [f]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const rows = d?.rows || [];
    const canPick = (r) => perms.desk && !r.task_id && !r.service_id && r.machine_status !== 'DOWN';
    const picked = rows.filter(r => sel[r.machine_id]);
    const pickedMin = picked.reduce((s, r) => s + r.minutes_per_machine, 0);
    const slotOk = picked.filter(r => !r.slots.includes(slot));
    const already = plan.filter(t => t.status === 'PLANNED' && t.planned_date === date && t.slot === slot && t.mechanic_user_id === mech).reduce((s, t) => s + t.minutes_per_machine, 0);
    const doPlan = async () => {
        setBusy(true); setError(''); setMsg('');
        try { const r = await maintenanceApi.planPm({ machine_ids: picked.map(p => p.machine_id), planned_date: date, slot, mechanic_user_id: mech }); setMsg(`Planned ${r.data.planned} machine(s), ${mins(r.data.minutes)}.`); setSel({}); await load(); }
        catch (err) { setError(apiError(err, 'Could not plan.')); } finally { setBusy(false); }
    };
    return (
        <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={f.state} onChange={e => setF({ ...f, state: e.target.value })}>
                    <option value="">All on a schedule</option>{['OVERDUE', 'DUE_SOON', 'OK', 'NOT_STARTED', 'NO_SCHEDULE'].map(s => <option key={s} value={s}>{PM_STATE[s].label}</option>)}</select>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={f.line_id} onChange={e => setF({ ...f, line_id: e.target.value })}><option value="">All lines</option>{lookups.lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={f.type_id} onChange={e => setF({ ...f, type_id: e.target.value })}><option value="">All types</option>{lookups.types.map(t => <option key={t.id} value={t.id}>{t.code}</option>)}</select>
                <input className="px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="Machine no / name" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
                {perms.desk && <SecondaryButton onClick={() => setSel(Object.fromEntries(rows.filter(r => canPick(r) && ['OVERDUE', 'DUE_SOON'].includes(r.state)).map(r => [r.machine_id, true])))}>Tick overdue + due soon</SecondaryButton>}
            </div>
            {d && <p className="text-sm text-slate-600 mb-2">{d.totals.machines} machine(s) on a schedule · <b className="text-rose-700">{d.totals.overdue} overdue</b> ({mins(d.totals.overdue_minutes)}) · {d.totals.due_soon} due soon · {d.totals.ok} OK · {d.totals.not_started} not started · {d.totals.planned} planned{d.totals.no_schedule ? ` · ${d.totals.no_schedule} machine(s) with no schedule` : ''}</p>}
            <ErrorBox text={error} />
            {msg && <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mb-2">{msg}</p>}
            {!d ? <Loading /> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1100px]">
                        <thead className="bg-slate-50"><tr>{perms.desk && <th className={th}><input type="checkbox" checked={rows.some(canPick) && rows.filter(canPick).every(r => sel[r.machine_id])} onChange={e => setSel(e.target.checked ? Object.fromEntries(rows.filter(canPick).map(r => [r.machine_id, true])) : {})} /></th>}
                            <th className={th}>Machine</th><th className={th}>Type</th><th className={th}>Line · seat</th><th className={th}>Schedule</th><th className={th}>Last service</th><th className={th}>Due</th><th className={th}>State</th><th className={th}>Planned</th><th className={`${th} text-right`}>Min</th></tr></thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">No machines.</td></tr>}
                            {rows.map(r => (
                                <tr key={r.machine_id} className={`border-t border-slate-100 ${sel[r.machine_id] ? 'bg-indigo-50/60' : r.state === 'OVERDUE' ? 'bg-rose-50/40' : ''}`}>
                                    {perms.desk && <td className={td}><input type="checkbox" disabled={!canPick(r)} checked={!!sel[r.machine_id]} onChange={e => setSel(s => ({ ...s, [r.machine_id]: e.target.checked }))} /></td>}
                                    <td className={td}><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/machines/${r.machine_id}`}>{r.machine_no}</Link> <span className="text-xs text-slate-500">{r.machine_name}</span>{r.machine_status === 'DOWN' && <span className="block text-xs font-semibold text-rose-700">Down{r.open_job_no ? ` · ${r.open_job_no}` : ''}</span>}</td>
                                    <td className={td}>{r.type_code || '—'}</td><td className={td}>{[r.line_name || r.area, r.position].filter(Boolean).join(' · ') || '—'}</td>
                                    <td className={td}>{r.schedule_name ? <>{r.schedule_name}{r.own_schedule && <span className="text-[10px] font-bold text-indigo-700"> OWN</span>}<span className="block text-xs text-slate-500">every {r.frequency_days} d · {r.slots.map(s => SLOT_LABEL[s]).join(' / ')}</span></> : '—'}</td>
                                    <td className={td}>{dayText(r.last_done_date)}</td><td className={td}>{dayText(r.due_date)}</td>
                                    <td className={td}><Chip map={PM_STATE} value={r.state} />{r.state === 'OVERDUE' && <span className="block text-xs text-rose-700">{r.days_over} day(s) over</span>}</td>
                                    <td className={td}>{r.service_in_progress ? <Link className="text-indigo-700 font-semibold hover:underline" to={`/v3/maintenance/pm/services/${r.service_id}`}>{r.service_in_progress} in progress</Link> : r.task_id ? <span className="text-xs">{dayText(r.planned_date)} · {SLOT_LABEL[r.planned_slot]}<span className="block text-slate-500">{r.planned_mechanic}</span></span> : '—'}</td>
                                    <td className={num}>{r.minutes_per_machine || '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={perms.desk ? 9 : 8}>{rows.length} machine(s) · {rows.filter(r => r.state === 'OVERDUE').length} overdue · {rows.filter(r => r.task_id).length} planned</td><td className={num}>{rows.reduce((s, r) => s + (r.minutes_per_machine || 0), 0)}</td></tr></tfoot>
                    </table>
                </div>
            )}
            {perms.desk && picked.length > 0 && (
                <div className="sticky bottom-0 mt-3 bg-white border-2 border-indigo-300 rounded-xl p-3 shadow-lg flex flex-wrap items-end gap-3">
                    <p className="text-sm font-bold text-indigo-900 self-center">{picked.length} machine(s) · {mins(pickedMin)}</p>
                    <label className="text-xs font-semibold text-slate-600">Date<input type="date" className={`${inputCls} mt-1`} min={todayStr()} value={date} onChange={e => { setDate(e.target.value); if (!slotsFor(e.target.value).includes(slot)) setSlot(slotsFor(e.target.value)[0]); }} /></label>
                    <label className="text-xs font-semibold text-slate-600">Slot<select className={`${inputCls} mt-1`} value={slot} onChange={e => setSlot(e.target.value)}>{slotsFor(date).map(s => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}</select></label>
                    <label className="text-xs font-semibold text-slate-600">Mechanic<select className={`${inputCls} mt-1`} value={mech} onChange={e => setMech(e.target.value)}><option value="">— pick —</option>{lookups.mechanics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
                    <PrimaryButton busy={busy} disabled={!mech || !date || slotOk.length > 0} onClick={doPlan}><CalendarPlus size={14} /> Plan</PrimaryButton>
                    <SecondaryButton onClick={() => setSel({})}>Clear</SecondaryButton>
                    <p className="text-xs text-slate-600 w-full">{mech ? `Already planned for this mechanic on ${dayText(date)} ${SLOT_LABEL[slot].toLowerCase()}: ${mins(already)} · with these: ${mins(already + pickedMin)}` : 'Pick the mechanic to see their load in that slot.'}
                        {slotOk.length > 0 && <span className="block text-rose-700 font-semibold">{slotOk.map(r => r.machine_no).join(', ')}: their schedule is not done {SLOT_LABEL[slot].toLowerCase()} — untick or pick another slot.</span>}</p>
                </div>
            )}
        </div>
    );
}

function PlanTab({ perms, lookups }) {
    const [from, setFrom] = useState(todayStr());
    const [d, setD] = useState(null);
    const [edit, setEdit] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => maintenanceApi.pmPlan({ from, to: addDays(from, 6) }).then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load the plan.'))), [from]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const tasks = useMemo(() => d?.tasks || [], [d]);
    const mechs = lookups.mechanics;
    const groups = useMemo(() => {
        const g = new Map();
        for (const t of tasks.filter(x => !x.missed)) { const k = `${t.planned_date}|${t.slot}`; if (!g.has(k)) g.set(k, { date: t.planned_date, slot: t.slot, rows: [] }); g.get(k).rows.push(t); }
        return [...g.values()].sort((a, b) => (a.date + SLOTS.indexOf(a.slot)).localeCompare(b.date + SLOTS.indexOf(b.slot)));
    }, [tasks]);
    const cell = (rows, mid) => { const r = rows.filter(t => t.mechanic_user_id === mid); return r.length ? `${r.length} · ${mins(r.reduce((s, t) => s + t.minutes_per_machine, 0))}` : '—'; };
    const missed = tasks.filter(t => t.missed);
    const cancel = async (t) => { const reason = window.prompt(`Cancel the planned service of ${t.machine_no}? Reason:`); if (!reason?.trim()) return; try { await maintenanceApi.cancelPmTask(t.id, reason); load(); } catch (err) { setError(apiError(err, 'Could not cancel.')); } };
    const Row = ({ t }) => (
        <tr className={`border-t border-slate-100 ${t.missed ? 'bg-rose-50/50' : ''}`}>
            <td className={td}>{dayText(t.planned_date)}</td><td className={td}>{SLOT_LABEL[t.slot]}</td>
            <td className={td}><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/machines/${t.machine_id}`}>{t.machine_no}</Link> <span className="text-xs text-slate-500">{[t.line_name || t.area, t.position].filter(Boolean).join(' · ')}</span></td>
            <td className={td}>{t.schedule_name}</td><td className={td}>{t.mechanic}</td>
            <td className={td}>{t.status === 'DONE' ? <Link className="text-emerald-700 font-semibold hover:underline" to={`/v3/maintenance/pm/services/${t.service_id}`}>Done · {t.service_no}</Link> : t.in_progress_id ? <Link className="text-indigo-700 font-semibold hover:underline" to={`/v3/maintenance/pm/services/${t.in_progress_id}`}>{t.in_progress_no} in progress</Link> : t.missed ? <span className="text-rose-700 font-semibold">Missed — move it</span> : <Chip map={SERVICE_STATUS} value="PLANNED" />}</td>
            <td className={num}>{t.minutes_per_machine}</td>
            <td className={`${td} whitespace-nowrap`}>{perms.desk && t.status === 'PLANNED' && !t.in_progress_id && <><button type="button" className="text-xs font-semibold text-indigo-700 hover:underline mr-3" onClick={() => setEdit(t)}>Change</button><button type="button" className="text-xs font-semibold text-rose-700 hover:underline" onClick={() => cancel(t)}>Cancel</button></>}</td>
        </tr>
    );
    const head = <thead className="bg-slate-50"><tr><th className={th}>Day</th><th className={th}>Slot</th><th className={th}>Machine</th><th className={th}>Schedule</th><th className={th}>Mechanic</th><th className={th}>State</th><th className={`${th} text-right`}>Min</th><th className={th} /></tr></thead>;
    return (
        <div>
            <div className="flex items-center gap-2 mb-3">
                <SecondaryButton onClick={() => setFrom(addDays(from, -7))}><ChevronLeft size={14} /></SecondaryButton>
                <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={from} onChange={e => e.target.value && setFrom(e.target.value)} />
                <span className="text-sm text-slate-600">to {dayText(addDays(from, 6))}</span>
                <SecondaryButton onClick={() => setFrom(addDays(from, 7))}><ChevronRight size={14} /></SecondaryButton>
                <SecondaryButton onClick={() => setFrom(todayStr())}>This week</SecondaryButton>
            </div>
            <ErrorBox text={error} />
            {!d ? <Loading /> : (
                <>
                    {missed.length > 0 && (
                        <div className="bg-white border border-rose-300 rounded-xl overflow-x-auto mb-4">
                            <p className="px-3 py-2 text-sm font-bold text-rose-900 bg-rose-50 border-b border-rose-200">Missed — planned for a day that has passed; move them to a new day</p>
                            <table className="w-full text-sm min-w-[900px]">{head}<tbody>{missed.map(t => <Row key={t.id} t={t} />)}</tbody>
                                <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={6}>{missed.length} missed</td><td className={num}>{missed.reduce((s, t) => s + t.minutes_per_machine, 0)}</td><td /></tr></tfoot></table>
                        </div>
                    )}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
                        <p className="px-3 py-2 text-sm font-bold text-slate-800 border-b border-slate-100">Load per slot — machines · minutes for each mechanic</p>
                        <table className="w-full text-sm min-w-[600px]">
                            <thead className="bg-slate-50"><tr><th className={th}>Day</th><th className={th}>Slot</th>{mechs.map(m => <th key={m.id} className={`${th} text-right`}>{m.name}</th>)}<th className={`${th} text-right`}>Total</th></tr></thead>
                            <tbody>{groups.length === 0 && <tr><td colSpan={mechs.length + 3} className="px-4 py-6 text-center text-slate-400">Nothing planned this week — plan from the Due list.</td></tr>}
                                {groups.map(g => <tr key={`${g.date}${g.slot}`} className="border-t border-slate-100"><td className={td}>{dayText(g.date)}</td><td className={td}>{SLOT_LABEL[g.slot]}</td>{mechs.map(m => <td key={m.id} className={num}>{cell(g.rows, m.id)}</td>)}<td className={num}>{g.rows.length} · {mins(g.rows.reduce((s, t) => s + t.minutes_per_machine, 0))}</td></tr>)}</tbody>
                            <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={2}>Week</td>{mechs.map(m => <td key={m.id} className={num}>{cell(groups.flatMap(g => g.rows), m.id)}</td>)}<td className={num}>{groups.flatMap(g => g.rows).length} · {mins(groups.flatMap(g => g.rows).reduce((s, t) => s + t.minutes_per_machine, 0))}</td></tr></tfoot>
                        </table>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-sm min-w-[900px]">{head}
                            <tbody>{groups.flatMap(g => g.rows).length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">No services this week.</td></tr>}{groups.flatMap(g => g.rows).map(t => <Row key={t.id} t={t} />)}</tbody>
                            <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={6}>{groups.flatMap(g => g.rows).length} service(s) · {groups.flatMap(g => g.rows).filter(t => t.status === 'DONE').length} done</td><td className={num}>{groups.flatMap(g => g.rows).reduce((s, t) => s + t.minutes_per_machine, 0)}</td><td /></tr></tfoot>
                        </table>
                    </div>
                </>
            )}
            {edit && <TaskForm task={edit} mechanics={mechs} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
        </div>
    );
}

function DoneTab({ perms, lookups }) {
    const navigate = useNavigate();
    const [from, setFrom] = useState(addDays(todayStr(), -6)); const [to, setTo] = useState(todayStr());
    const [mech, setMech] = useState('');
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [rec, setRec] = useState(false);
    const load = useCallback(() => maintenanceApi.pmServices({ from, to, mechanic_id: mech || undefined }).then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load the services.'))), [from, to, mech]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const rows = d?.services || [];
    const done = rows.filter(r => r.status === 'DONE');
    const bySlot = (s) => done.filter(r => r.slot === s).reduce((a, r) => a + (r.minutes || 0), 0);
    return (
        <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <label className="text-sm text-slate-600 flex items-center gap-1">From <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={from} onChange={e => setFrom(e.target.value)} /></label>
                <label className="text-sm text-slate-600 flex items-center gap-1">To <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={to} onChange={e => setTo(e.target.value)} /></label>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={mech} onChange={e => setMech(e.target.value)}><option value="">All mechanics</option>{lookups.mechanics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                {perms.desk && <SecondaryButton onClick={() => setRec(true)}><ClipboardList size={14} /> Record for a mechanic</SecondaryButton>}
            </div>
            <ErrorBox text={error} />
            {d?.in_progress?.length > 0 && (
                <div className="bg-white border border-indigo-300 rounded-xl mb-4 divide-y divide-slate-100">
                    <p className="px-3 py-2 text-sm font-bold text-indigo-900 bg-indigo-50">In progress</p>
                    {d.in_progress.map(s => <Link key={s.id} to={`/v3/maintenance/pm/services/${s.id}`} className="block px-3 py-2 text-sm hover:bg-slate-50"><b>{s.machine_no}</b> {s.service_no} · {s.mechanic} · {SLOT_LABEL[s.slot]} · started {fmtTime(s.started_at)}</Link>)}
                </div>
            )}
            {!d ? <Loading /> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1100px]">
                        <thead className="bg-slate-50"><tr><th className={th}>Service</th><th className={th}>Done</th><th className={th}>Machine</th><th className={th}>Schedule</th><th className={th}>Mechanic</th><th className={th}>Slot</th><th className={`${th} text-right`}>OK</th><th className={`${th} text-right`}>Fixed</th><th className={`${th} text-right`}>Part</th><th className={`${th} text-right`}>Skipped</th><th className={th}>Job</th><th className={`${th} text-right`}>Time</th></tr></thead>
                        <tbody>{rows.length === 0 && <tr><td colSpan={12} className="px-4 py-8 text-center text-slate-400">No services in these days.</td></tr>}
                            {rows.map(s => <tr key={s.id} className="border-t border-slate-100">
                                <td className={td}><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/pm/services/${s.id}`}>{s.service_no}</Link>{s.status === 'CANCELLED' && <span className="block text-xs text-slate-500">Stopped: {s.cancelled_reason}</span>}</td>
                                <td className={`${td} whitespace-nowrap`}>{fmtTime(s.done_at)}{s.planned_date && s.status === 'DONE' && <span className={`block text-xs ${ymd(new Date(s.done_at)) > s.planned_date ? 'text-amber-700' : 'text-slate-500'}`}>planned {dayText(s.planned_date)}</span>}</td>
                                <td className={td}><b>{s.machine_no}</b> <span className="text-xs text-slate-500">{s.line_name || s.area}</span></td><td className={td}>{s.schedule_name}</td><td className={td}>{s.mechanic}</td><td className={td}>{SLOT_LABEL[s.slot]}</td>
                                <td className={num}>{s.ok}</td><td className={num}>{s.fixed}</td><td className={num}>{s.needs_part}</td><td className={num}>{s.skipped}</td>
                                <td className={td}>{s.followup_job_no ? <Link className="text-indigo-700 hover:underline" to={`/v3/maintenance/jobs/${s.followup_job_id}`}>{s.followup_job_no}</Link> : '—'}</td>
                                <td className={num}>{s.status === 'DONE' ? mins(s.minutes) : '—'}</td></tr>)}</tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={6}>{done.length} done · {rows.length - done.length} stopped · lunch {mins(bySlot('LUNCH'))} · after shift {mins(bySlot('AFTER_SHIFT'))} · Friday {mins(bySlot('FRIDAY'))}</td>
                            {['ok', 'fixed', 'needs_part', 'skipped'].map(k => <td key={k} className={num}>{done.reduce((a, r) => a + r[k], 0)}</td>)}<td className="px-3 py-2">{done.filter(r => r.followup_job_no).length} job(s)</td><td className={num}>{mins(done.reduce((a, r) => a + (r.minutes || 0), 0))}</td></tr></tfoot>
                    </table>
                </div>
            )}
            {rec && <RecordModal mechanics={lookups.mechanics} onClose={() => setRec(false)} onDone={(sv) => navigate(`/v3/maintenance/pm/services/${sv.id}`)} />}
        </div>
    );
}

const TABS = [['due', 'Due list'], ['plan', 'Plan'], ['done', 'Done']];

export default function PmPage() {
    const perms = useMaintenancePermissions();
    const [lookups] = useLookups();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') || 'due';
    return (
        <div>
            <PageHeader title="Preventive maintenance" subtitle="Machines due for servicing, the plan per slot (lunch time, after shift, Friday) and mechanic, services done. Breakdowns always come first."
                actions={perms.pm_admin && <SecondaryButton onClick={() => navigate('/v3/maintenance/pm-schedules')}><Settings2 size={14} /> Schedules</SecondaryButton>} />
            <div className="flex gap-1 border-b border-slate-200 mb-4">
                {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setParams(k === 'due' ? {} : { tab: k }, { replace: true })} className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>)}
            </div>
            {tab === 'due' && <DueTab perms={perms} lookups={lookups} />}
            {tab === 'plan' && <PlanTab perms={perms} lookups={lookups} />}
            {tab === 'done' && <DoneTab perms={perms} lookups={lookups} />}
        </div>
    );
}
