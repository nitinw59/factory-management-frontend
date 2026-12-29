// Shifts (30 Nov 2026, migration 101; moved from 2.0's shift configuration): the factory's shifts with their times — pasted
// from the HR software's Shifts screen (it has no export), or added / edited here — and who is on which shift each day.
// 2.0 kept shift names without times; with the times, attendance overtime is measured from the person's own shift end.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardPaste, Plus, Pencil, Users, CheckCircle2, Moon } from 'lucide-react';
import Modal from '../../shared/Modal';
import { hrDataApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const ACTION = { NEW: ['added', 'text-emerald-700'], UPDATE_TIMES: ['times updated', 'text-indigo-700'], SAME_TIMES: ['no change', 'text-slate-400'], SKIP_FLEXIBLE: ['skipped — flexible timing', 'text-slate-400'] };

export default function ShiftsPage() {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [params, setParams] = useSearchParams();
    // (29 Dec 2026, phase 3) ?assign=no-shift — from Attendance: opens "Put people on a shift" showing only people with no shift
    const [modal, setModal] = useState(() => (params.get('assign') === 'no-shift' ? 'assign-none' : null));   // 'paste' | 'assign' | 'assign-none' | { shift } (edit / add)
    const closeModal = () => { setModal(null); if (params.get('assign')) setParams({}, { replace: true }); };
    const load = useCallback(() => { hrDataApi.shifts().then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, []);
    useEffect(() => { load(); }, [load]);
    const done = (m) => { closeModal(); setFlash(m); load(); };
    return (
        <div>
            <PageHeader title="Shifts" subtitle="The factory's shifts and their times, and who is on which shift each day. Attendance overtime is measured from each person's shift end." />
            <ErrorBox text={error} />
            {flash && <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900"><CheckCircle2 size={16} />{flash}<button type="button" onClick={() => setFlash('')} className="ml-auto text-xs text-emerald-700">close</button></div>}
            {!data ? (!error && <Loading />) : (<>
                {data.may_edit && (
                    <div className="flex flex-wrap gap-2 mb-3">
                        <PrimaryButton onClick={() => setModal('paste')}><ClipboardPaste size={15} className="inline mr-1 -mt-0.5" />Paste from the HR software</PrimaryButton>
                        <SecondaryButton onClick={() => setModal({ shift: null })}><Plus size={15} className="inline mr-1 -mt-0.5" />Add a shift</SecondaryButton>
                        <SecondaryButton onClick={() => setModal('assign')}><Users size={15} className="inline mr-1 -mt-0.5" />Put people on a shift</SecondaryButton>
                        {data.unassigned > 0 && <button type="button" onClick={() => setModal('assign-none')} className="self-center text-sm font-semibold text-amber-800 hover:underline">{data.unassigned} active people have no shift — put them on one</button>}
                    </div>
                )}
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Shift', 'Times', 'Break', 'Grace', 'People (3.0)', 'In the HR software', 'Source', ''].map((h, i) => <th key={i} className={`px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider ${['Break', 'Grace', 'People (3.0)', 'In the HR software'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                        <tbody>
                            {data.shifts.map(s => {
                                const weekOff = /WEEK\s*OFF/i.test(s.name);
                                const off = s.hr_software_count != null && s.hr_software_count !== s.people;
                                return (
                                    <tr key={s.id} className="border-t border-slate-100">
                                        <td className="px-3 py-2 font-semibold">{s.name}</td>
                                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">{weekOff ? <span className="text-slate-500">weekly off</span> : s.start_time ? <>{s.start_time} – {s.end_time}{s.overnight && <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-700"><Moon size={11} />overnight</span>}</> : s.flexible ? <span className="text-slate-500">flexible</span> : <span className="font-bold text-amber-700">no times</span>}</td>
                                        <td className="px-3 py-2 text-right tabular-nums">{s.break_minutes ? `${s.break_minutes} min` : '—'}</td>
                                        <td className="px-3 py-2 text-right tabular-nums">{s.grace_time_minutes ?? '—'} min</td>
                                        <td className="px-3 py-2 text-right tabular-nums font-bold">{s.people}<span className="block text-[10px] font-normal text-slate-400">{s.person_days} person-days a week</span></td>
                                        <td className={`px-3 py-2 text-right tabular-nums ${off ? 'font-bold text-amber-700' : ''}`}>{s.hr_software_count ?? '—'}</td>
                                        <td className="px-3 py-2 text-xs text-slate-500">{s.source === 'HR_PASTE' ? 'pasted from the HR software' : s.source === '3.0' ? 'set here' : '2.0'}</td>
                                        <td className="px-3 py-2 text-right">{data.may_edit && <button type="button" onClick={() => setModal({ shift: s })} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" title="Edit" aria-label="Edit"><Pencil size={15} /></button>}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={4}>{data.shifts.length} shifts</td><td className="px-3 py-2 text-right tabular-nums">{data.shifts.reduce((t, s) => t + s.people, 0)}</td><td className="px-3 py-2 text-right tabular-nums">{data.shifts.reduce((t, s) => t + (s.hr_software_count || 0), 0) || '—'}</td><td className="px-3 py-2" colSpan={2}>{data.unassigned} with no shift</td></tr></tfoot>
                    </table>
                    <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">People (3.0) counts each active person once per shift they are on any day; an amber HR-software count means the HR software has a different number of people on it — put them on the shift here (or import the assignments).</p>
                </div>
            </>)}
            {modal === 'paste' && <PasteModal onClose={() => setModal(null)} onDone={done} />}
            {(modal === 'assign' || modal === 'assign-none') && data && data.may_edit && <AssignModal shifts={data.shifts} days={data.days} noShiftOnly={modal === 'assign-none'} onClose={closeModal} onDone={done} />}
            {modal && modal.shift !== undefined && <ShiftModal shift={modal.shift} onClose={() => setModal(null)} onDone={done} />}
        </div>
    );
}

function PasteModal({ onClose, onDone }) {
    const [text, setText] = useState('');
    const [preview, setPreview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const run = async (apply) => {
        setBusy(true); setError('');
        try { const r = await hrDataApi.pasteShifts(text, apply); if (apply) onDone(r.data.message); else setPreview(r.data.preview); } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    return (
        <Modal title="Paste shifts from the HR software" onClose={onClose}>
            <div className="space-y-3 w-[min(760px,92vw)]">
                {!preview ? (<>
                    <p className="text-sm text-slate-600">In the HR software open <b>Shifts</b>, select the whole table (from "Shift Name" to the last shift), copy, and paste it here.</p>
                    <textarea className={`${inputCls} font-mono text-xs h-72`} value={text} onChange={e => setText(e.target.value)} placeholder={'Shift Name\nSun\nMon\n…\n6PM SHIFT\nDefault\n09:00 AM - 06:00 PM\n…'} />
                    <ErrorBox text={error} />
                    <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={() => run(false)} busy={busy} disabled={busy || !text.trim()}>Read the shifts</PrimaryButton></div>
                </>) : (<>
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto max-h-[52vh]">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0"><tr>{['Shift', 'Times', 'People in HR software', 'Now in 3.0', 'Will be'].map((h, i) => <th key={i} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">{h}</th>)}</tr></thead>
                            <tbody>{preview.shifts.map((s, i) => (
                                <tr key={i} className="border-t border-slate-100">
                                    <td className="px-3 py-2 font-semibold">{s.key}</td>
                                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{s.flexible ? 'flexible' : `${s.start} – ${s.end}`}{s.overnight && <span className="ml-1 text-[10px] font-bold text-indigo-700">overnight</span>}{s.varies && <span className="block text-[10px] text-amber-700">days differ: {s.varies.join(', ')}</span>}</td>
                                    <td className="px-3 py-2 tabular-nums">{s.hr_count ?? '—'}</td>
                                    <td className="px-3 py-2 tabular-nums text-xs text-slate-500">{s.current ? (s.current.start ? `${s.current.start} – ${s.current.end}` : 'no times') : 'not here'}</td>
                                    <td className={`px-3 py-2 text-xs font-bold ${ACTION[s.action][1]}`}>{ACTION[s.action][0]}</td>
                                </tr>
                            ))}</tbody>
                        </table>
                    </div>
                    {preview.problems.length > 0 && <p className="text-xs text-amber-800">{preview.problems.join(' · ')}</p>}
                    <ErrorBox text={error} />
                    <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setPreview(null)}>Back</SecondaryButton><PrimaryButton onClick={() => run(true)} busy={busy} disabled={busy || !preview.shifts.some(s => s.action === 'NEW' || s.action === 'UPDATE_TIMES')}>Apply</PrimaryButton></div>
                </>)}
            </div>
        </Modal>
    );
}

function ShiftModal({ shift, onClose, onDone }) {
    const [f, setF] = useState({ name: shift?.name || '', start_time: shift?.start_time || '09:00', end_time: shift?.end_time || '18:00', break_minutes: shift?.break_minutes ?? 0, grace_time_minutes: shift?.grace_time_minutes ?? 15, flexible: Boolean(shift?.flexible) });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => { setBusy(true); setError(''); try { await hrDataApi.saveShift(shift?.id, f); onDone(shift ? `${f.name.toUpperCase()} saved.` : `${f.name.toUpperCase()} added.`); } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); } };
    const weekOff = /WEEK\s*OFF/i.test(f.name);
    return (
        <Modal title={shift ? `Edit ${shift.name}` : 'Add a shift'} onClose={onClose}>
            <div className="space-y-3 w-[min(480px,88vw)]">
                <Field label="Name"><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} maxLength={60} placeholder="6PM SHIFT" /></Field>
                {!weekOff && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.flexible} onChange={e => setF({ ...f, flexible: e.target.checked })} /> Flexible timing (no fixed start and end)</label>}
                {!weekOff && !f.flexible && <div className="grid grid-cols-2 gap-3">
                    <Field label="Starts"><input type="time" className={inputCls} value={f.start_time} onChange={e => setF({ ...f, start_time: e.target.value })} /></Field>
                    <Field label="Ends" hint="earlier than the start = overnight"><input type="time" className={inputCls} value={f.end_time} onChange={e => setF({ ...f, end_time: e.target.value })} /></Field>
                </div>}
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Break (minutes)"><input type="number" min="0" max="240" className={inputCls} value={f.break_minutes} onChange={e => setF({ ...f, break_minutes: e.target.value })} /></Field>
                    <Field label="Late grace (minutes)"><input type="number" min="0" max="120" className={inputCls} value={f.grace_time_minutes} onChange={e => setF({ ...f, grace_time_minutes: e.target.value })} /></Field>
                </div>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || !f.name.trim()}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function AssignModal({ shifts, days, noShiftOnly = false, onClose, onDone }) {
    const [people, setPeople] = useState(null);
    const [shiftId, setShiftId] = useState('');
    const [picked, setPicked] = useState(new Set());
    const [dayset, setDayset] = useState(new Set(days.filter(d => d !== 'Friday')));
    const [line, setLine] = useState('');
    const [q, setQ] = useState('');
    const [none, setNone] = useState(noShiftOnly);   // only people with no shift on any day
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { hrDataApi.employees('Active').then(r => setPeople(r.data.list)).catch(err => setError(apiError(err, 'Failed to load people.'))); }, []);
    const groups = useMemo(() => [...new Set((people || []).map(p => p.line_name || p.department || 'No department'))].sort(), [people]);
    const noneCount = (people || []).filter(p => !p.shift_days).length;
    const shown = (people || []).filter(p => (!none || !p.shift_days) && (!line || (p.line_name || p.department || 'No department') === line) && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id === q));
    const toggle = (id) => { const s = new Set(picked); if (s.has(id)) s.delete(id); else s.add(id); setPicked(s); };
    const save = async () => { setBusy(true); setError(''); try { const r = await hrDataApi.assign({ employee_ids: [...picked], shift_id: shiftId, days: days.filter(d => dayset.has(d)) }); onDone(r.data.message); } catch (err) { setError(apiError(err, 'Failed.')); setBusy(false); } };
    return (
        <Modal title="Put people on a shift" onClose={onClose}>
            <div className="space-y-3 w-[min(760px,92vw)]">
                <div className="grid sm:grid-cols-2 gap-3">
                    <Field label="Shift"><select className={inputCls} value={shiftId} onChange={e => setShiftId(e.target.value)}><option value="">Choose…</option>{shifts.map(s => <option key={s.id} value={s.id}>{s.name}{s.start_time ? ` (${s.start_time}–${s.end_time})` : ''}</option>)}</select></Field>
                    <Field label="Days"><div className="flex flex-wrap gap-1.5">{days.map(d => <button key={d} type="button" onClick={() => { const s = new Set(dayset); if (s.has(d)) s.delete(d); else s.add(d); setDayset(s); }} className={`px-2 py-1 rounded text-xs font-bold border ${dayset.has(d) ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-500'}`}>{d.slice(0, 3)}</button>)}</div></Field>
                </div>
                <p className="text-xs text-slate-500">The weekly off day: put people on WEEK OFF for that day.</p>
                <div className="flex flex-wrap gap-2"><select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={line} onChange={e => setLine(e.target.value)}><option value="">All lines / departments</option>{groups.map(g => <option key={g} value={g}>{g}</option>)}</select><input className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-48" value={q} onChange={e => setQ(e.target.value)} placeholder="Name or number" />
                    <label className="self-center inline-flex items-center gap-1 text-xs font-semibold text-amber-800"><input type="checkbox" checked={none} onChange={e => setNone(e.target.checked)} /> Only people with no shift ({noneCount})</label>
                    <button type="button" onClick={() => setPicked(new Set([...picked, ...shown.map(p => p.id)]))} className="text-xs font-bold text-indigo-700">Select all {shown.length}</button><button type="button" onClick={() => setPicked(new Set())} className="text-xs font-bold text-slate-500">Clear</button></div>
                <div className="border border-slate-200 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {!people ? <Loading /> : shown.map(p => <label key={p.id} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-slate-50"><input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} /><span className="font-semibold">{p.name}</span><span className="text-xs text-slate-400">{p.id} · {p.line_name || p.department || '—'} · today {p.shift_today || 'no shift'}</span></label>)}
                </div>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || !shiftId || !picked.size || !dayset.size}>Put {picked.size} on the shift</PrimaryButton></div>
            </div>
        </Modal>
    );
}
