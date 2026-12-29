// Attendance (30 Nov 2026, migration 101; moved from 2.0's daily attendance dashboard): every active person's day — shift,
// punches, hours, overtime (from their shift end), late (after the grace), status, and the estimated cost (HR, admin,
// production manager, accountant). Department summary on top (click to filter). A missing punch is put right on Absentees →
// Missed punches (HR approves; it then goes into this record). A line supervisor sees their own lines.
// 3 Dec 2026: hover (or tap) any count in the department table for the people behind it; click a department row to open it
// in place — its people by status; a name opens the person's record. All from the day's list already loaded, no extra call.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, ChevronRight, X } from 'lucide-react';
import { hrDataApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useV3Access } from '../V3Access';
import { PersonPanel } from './hrShared';
import AttendanceRegister from './AttendanceRegister';
import { exportDayExcel, importNote, dataNotes } from './attendanceExport';

const ST = { PRESENT: ['Present', 'bg-emerald-100 text-emerald-800'], AT_WORK: ['At work', 'bg-emerald-50 text-emerald-700'], OUT_NOT_IMPORTED: ['Out not imported', 'bg-sky-100 text-sky-800'], HALF_DAY: ['Half day', 'bg-amber-100 text-amber-800'], MISSED_OUT_PUNCH: ['No punch-out', 'bg-orange-100 text-orange-800'],
    ABSENT: ['Absent', 'bg-rose-100 text-rose-800'], WEEK_OFF: ['Week off', 'bg-slate-100 text-slate-500'], WEEKOFF: ['Week off', 'bg-slate-100 text-slate-500'], HOLIDAY: ['Holiday', 'bg-slate-100 text-slate-500'] };
const rs = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;
// The department table's count columns, and who each one counts — the same rule as the server's department summary.
const COLS = [['headcount', 'Headcount'], ['present', 'Present'], ['half', 'Half day'], ['missing', 'No punch-out'], ['absent', 'Absent'], ['week_off', 'Week off'], ['late', 'Late'], ['ot_hours', 'Overtime (h)']];
// (29 Dec 2026, phase 3) OUT_NOT_IMPORTED: in, the day imported before their shift end — counted present like "at work"
const PRESENT_LIKE = ['PRESENT', 'AT_WORK', 'OUT_NOT_IMPORTED'];
const COUNTED = [...PRESENT_LIKE, 'HALF_DAY', 'MISSED_OUT_PUNCH', 'WEEK_OFF'];
const inCol = (x, k) => k === 'headcount' ? true : k === 'present' ? PRESENT_LIKE.includes(x.status) : k === 'half' ? x.status === 'HALF_DAY'
    : k === 'missing' ? x.status === 'MISSED_OUT_PUNCH' : k === 'week_off' ? x.status === 'WEEK_OFF' : k === 'late' ? x.late : k === 'ot_hours' ? (x.ot || 0) > 0 : !COUNTED.includes(x.status);
const GROUPS = [['present', 'Present', 'bg-emerald-100 text-emerald-800'], ['half', 'Half day', 'bg-amber-100 text-amber-800'], ['missing', 'No punch-out', 'bg-orange-100 text-orange-800'],
    ['absent', 'Absent', 'bg-rose-100 text-rose-800'], ['week_off', 'Week off', 'bg-slate-100 text-slate-500']];
const byName = (a, b) => String(a.name).localeCompare(String(b.name));
const times = (x) => x.punch_in ? `${x.punch_in}–${x.punch_out || ''}` : '';

// The people behind one count: opens on hover, stays while the mouse is on it; a tap / click keeps it open (tablets have no hover).
function PeoplePeek({ peek, onEnter, onLeave, onClose, onPerson }) {
    const W = 360;
    const r = peek.rect;
    const left = Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8));
    const below = window.innerHeight - r.bottom > 300;
    const pos = below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 };
    return (
        <div role="dialog" data-peek aria-label={peek.title} onMouseEnter={onEnter} onMouseLeave={onLeave} onClick={e => e.stopPropagation()}
            style={{ position: 'fixed', left, width: W, zIndex: 60, ...pos }} className="bg-white border border-slate-300 rounded-xl shadow-xl text-sm">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50 rounded-t-xl">
                <p className="font-bold text-slate-700 truncate">{peek.title}</p>
                <span className="ml-auto text-xs font-black tabular-nums text-slate-500">{peek.people.length}</span>
                {peek.pinned && <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700"><X size={15} /></button>}
            </div>
            <div className="max-h-72 overflow-y-auto">
                <table className="w-full">
                    <tbody>{peek.people.map(x => (
                        <tr key={x.id} className="border-t border-slate-100 first:border-t-0">
                            <td className="px-3 py-1"><button type="button" onClick={() => onPerson(x.id)} className="font-semibold text-left hover:text-indigo-700">{x.name}</button> <span className="text-[11px] text-slate-400">{x.id}</span></td>
                            <td className={`px-2 py-1 text-xs tabular-nums whitespace-nowrap ${x.late ? 'text-amber-700 font-bold' : 'text-slate-500'}`}>{times(x)}{x.late ? ' late' : ''}</td>
                            <td className="px-3 py-1 text-right whitespace-nowrap">{peek.col === 'ot_hours' ? <span className="text-xs tabular-nums font-bold">{(x.ot || 0).toFixed(2)} h</span>
                                : ['headcount', 'late', 'absent'].includes(peek.col) ? <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${ST[x.status]?.[1] || ''}`}>{ST[x.status]?.[0] || x.status}</span> : !peek.dept ? <span className="text-[11px] text-slate-400">{x.dept}</span> : null}</td>
                        </tr>
                    ))}</tbody>
                </table>
            </div>
            <p className="px-3 py-1.5 text-[11px] text-slate-400 border-t border-slate-100">Click a name for their record{peek.pinned ? '' : ' · click the count to keep this open'}</p>
        </div>
    );
}

// A department opened in place: its people by status, each a button to their record.
function DeptPeople({ people, onPerson }) {
    return (
        <div className="space-y-2">
            {GROUPS.map(([k, label, tone]) => {
                const ps = people.filter(x => inCol(x, k)).sort(byName);
                if (!ps.length) return null;
                return (
                    <div key={k} className="flex flex-wrap items-start gap-1.5">
                        <span className={`text-[11px] font-black uppercase tracking-wider px-2 py-1 rounded ${tone} min-w-[120px]`}>{label} · {ps.length}</span>
                        {ps.map(x => (
                            <button key={x.id} type="button" onClick={() => onPerson(x.id)} className="text-xs border border-slate-200 bg-white rounded-lg px-2 py-1 hover:border-indigo-400 hover:text-indigo-700 text-left">
                                <span className="font-semibold">{x.name}</span> <span className="text-slate-400">{x.id}</span>
                                {times(x) && <span className={`ml-1 tabular-nums ${x.late ? 'text-amber-700 font-bold' : 'text-slate-500'}`}>{times(x)}{x.late ? ' late' : ''}</span>}
                                {x.status === 'AT_WORK' && <span className="ml-1 text-emerald-700">at work</span>}
                                {x.status === 'OUT_NOT_IMPORTED' && <span className="ml-1 text-sky-700">out not imported</span>}
                            </button>
                        ))}
                    </div>
                );
            })}
        </div>
    );
}

// Day | Month register (29 Dec 2026, owner: "excel … incomplete … just raw data" → phase 1 day report, phase 2 the register).
export default function AttendancePage() {
    const [params, setParams] = useSearchParams();
    const month = params.get('view') === 'month';
    const tab = (on) => setParams(on ? { view: 'month' } : {}, { replace: true });
    return (
        <div>
            <PageHeader title="Attendance" subtitle={month ? 'The month: everyone × every day — present, no punch-out, half day, absent, week off — with days worked, hours, overtime and late.' : "Everyone's day from the punches — shift, in, out, hours, overtime from the shift end, late, status. A missing punch is put right on Absentees → Missed punches."} />
            <div className="flex gap-1 mb-3 border-b border-slate-200">
                {[[false, 'Day'], [true, 'Month register']].map(([on, label]) => (
                    <button key={label} type="button" onClick={() => tab(on)} className={`px-3 py-1.5 text-sm font-bold border-b-2 -mb-px ${month === on ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{label}</button>
                ))}
            </div>
            {month ? <AttendanceRegister /> : <DayView params={params} setParams={setParams} />}
        </div>
    );
}

function DayView({ params, setParams }) {
    const me = useV3Access()?.me;
    const [busy, setBusy] = useState(false);
    const date = params.get('date') || '';
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [dept, setDept] = useState('');
    const [status, setStatus] = useState('');
    const [person, setPerson] = useState(null);
    const [opened, setOpened] = useState(() => new Set());
    const [peek, setPeek] = useState(null);
    const timer = useRef(null);
    const clearTimer = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
    const peopleOf = (deptName, col) => (data?.list || []).filter(x => (!deptName || x.dept === deptName) && inCol(x, col)).sort(byName);
    const peekFor = (e, deptName, col, label, pinned) => ({ col, dept: deptName, pinned, rect: e.currentTarget.getBoundingClientRect(), title: `${label} · ${deptName || 'all departments'}`, people: peopleOf(deptName, col) });
    const hoverIn = (e, deptName, col, label) => {
        if (peek?.pinned) return;
        clearTimer(); const next = peekFor(e, deptName, col, label, false);
        timer.current = setTimeout(() => setPeek(next), 150);
    };
    const hoverOut = () => { clearTimer(); timer.current = setTimeout(() => setPeek(p => (p?.pinned ? p : null)), 200); };
    const pin = (e, deptName, col, label) => {
        e.stopPropagation(); clearTimer();
        const same = peek && peek.pinned && peek.col === col && peek.dept === deptName;
        setPeek(same ? null : peekFor(e, deptName, col, label, true));
    };
    useEffect(() => {
        if (!peek) return undefined;
        const esc = (e) => { if (e.key === 'Escape') setPeek(null); };
        const away = () => setPeek(null);
        const scrolled = (e) => { if (!e.target?.closest?.('[data-peek]')) setPeek(null); };   // the page moved; scrolling the list itself is fine
        window.addEventListener('keydown', esc); window.addEventListener('scroll', scrolled, true);
        // a click anywhere else closes a kept-open list — from the next tick, so the click that opened it doesn't close it
        const later = peek.pinned ? setTimeout(() => window.addEventListener('click', away), 0) : null;
        return () => { clearTimeout(later); window.removeEventListener('keydown', esc); window.removeEventListener('scroll', scrolled, true); window.removeEventListener('click', away); };
    }, [peek]);
    useEffect(() => () => clearTimer(), []);
    const toggleDept = (name) => setOpened(o => { const n = new Set(o); if (n.has(name)) n.delete(name); else n.add(name); return n; });
    const openPerson = (id) => { setPeek(null); setPerson(id); };
    const load = useCallback(() => { hrDataApi.attendance(date || undefined).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [date]);
    useEffect(() => { setData(null); setError(''); load(); }, [load]);
    const t = data?.totals;
    const list = (data?.list || []).filter(x => (!dept || x.dept === dept) && (!status || (status === 'PRESENT' ? PRESENT_LIKE.includes(x.status) : status === 'LATE' ? x.late : status === 'NO_SHIFT' ? !x.shift : x.status === status)));
    // (29 Dec 2026) the day report: Summary (counts, departments, notes) + People (by department, subtotals, total); the filter is said
    const statusLabel = { PRESENT: 'Present', HALF_DAY: 'Half day', MISSED_OUT_PUNCH: 'No punch-out', ABSENT: 'Absent', WEEK_OFF: 'Week off', LATE: 'Late', NO_SHIFT: 'No shift', OUT_NOT_IMPORTED: 'Out not imported' };
    const filter = [dept && `department ${dept}`, status && `status ${statusLabel[status] || status}`].filter(Boolean).join(' · ');
    const download = async () => { setBusy(true); try { await exportDayExcel({ data, list, filter, by: me?.user?.name }); } finally { setBusy(false); } };
    const imp = data ? importNote(data.imported, data.date) : null;
    const notes = data ? dataNotes(data.list || []) : [];
    const noShift = (data?.list || []).filter(x => !x.shift).length;
    const noTimes = (data?.list || []).some(x => x.shift && !/WEEK\s*OFF/i.test(x.shift) && !x.shift_start);
    return (
        <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={date || data?.today || ''} max={data?.today} onChange={e => setParams(e.target.value === data?.today ? {} : { date: e.target.value }, { replace: true })} aria-label="Day" />
                {data && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={dept} onChange={e => setDept(e.target.value)} aria-label="Department for the list">
                    <option value="">All departments</option>{data.departments.map(g => <option key={g.dept} value={g.dept}>{g.dept}</option>)}</select>}
                {data && <button type="button" disabled={busy} onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700 disabled:opacity-50"><Download size={15} /> {busy ? 'Making…' : 'Excel'}</button>}
            </div>
            <ErrorBox text={error} />
            {!data ? (!error && <Loading />) : (<>
                <div className="mb-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs space-y-1">
                    <p className={imp.warn ? 'text-amber-800 font-semibold' : 'text-slate-500'}>{imp.text}</p>
                    {notes.map(n => <p key={n} className="text-amber-800">{n}</p>)}
                    {(t.out_pending > 0 || noShift > 0 || noTimes) && <p className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
                        {t.out_pending > 0 && <button type="button" onClick={() => setStatus(status === 'OUT_NOT_IMPORTED' ? '' : 'OUT_NOT_IMPORTED')} className="font-bold text-indigo-700 hover:underline">{status === 'OUT_NOT_IMPORTED' ? 'Show everyone' : `Show the ${t.out_pending} without a punch-out yet`}</button>}
                        {t.out_pending > 0 && <Link to="/v3/hr/imports" className="font-bold text-indigo-700 hover:underline">Import the day again →</Link>}
                        {noShift > 0 && <button type="button" onClick={() => setStatus(status === 'NO_SHIFT' ? '' : 'NO_SHIFT')} className="font-bold text-indigo-700 hover:underline">{status === 'NO_SHIFT' ? 'Show everyone' : `Show the ${noShift} with no shift`}</button>}
                        {noShift > 0 && <Link to="/v3/hr/shifts?assign=no-shift" className="font-bold text-indigo-700 hover:underline">Put them on a shift →</Link>}
                        {noTimes && <Link to="/v3/hr/shifts" className="font-bold text-indigo-700 hover:underline">Set the shift times →</Link>}
                    </p>}
                </div>
                <div className="grid grid-cols-3 lg:grid-cols-9 gap-2 mb-3">
                    {[['', 'Headcount', t.headcount], ['PRESENT', 'Present', t.present], ['HALF_DAY', 'Half day', t.half], ['MISSED_OUT_PUNCH', 'No punch-out', t.missing], ['ABSENT', 'Absent', t.absent], ['WEEK_OFF', 'Week off', t.week_off], ['LATE', 'Late', t.late]].map(([k, l, v]) => (
                        <button key={l} type="button" onClick={() => setStatus(status === k ? '' : k)} className={`text-left border rounded-xl px-3 py-2 bg-white ${status === k && k ? 'ring-2 ring-indigo-500' : ''} ${k === 'ABSENT' && v ? 'border-rose-200' : k === 'MISSED_OUT_PUNCH' && v ? 'border-orange-200' : 'border-slate-200'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{l}</p><p className="text-xl font-black tabular-nums">{v}</p></button>
                    ))}
                    <div className="border border-slate-200 rounded-xl px-3 py-2 bg-white"><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Attendance</p><p className="text-xl font-black tabular-nums">{t.attendance_pct == null ? '—' : `${t.attendance_pct}%`}</p></div>
                    <div className="border border-slate-200 rounded-xl px-3 py-2 bg-white"><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{data.money ? 'Cost today' : 'Overtime'}</p><p className="text-xl font-black tabular-nums">{data.money ? rs(t.cost) : `${t.ot_hours} h`}</p>{data.money && <p className="text-[11px] text-slate-500">{t.ot_hours} h overtime</p>}</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Department / line', 'Labour', 'Headcount', 'Present', 'Half day', 'No punch-out', 'Absent', 'Week off', 'Late', 'Overtime (h)', ...(data.money ? ['Cost'] : [])].map((h, i) => <th key={i} className={`px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider ${i < 2 ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
                        <tbody>{data.departments.map(g => {
                            const isOpen = opened.has(g.dept);
                            return [
                                <tr key={g.dept} onClick={() => toggleDept(g.dept)} aria-expanded={isOpen} className={`border-t border-slate-100 cursor-pointer hover:bg-indigo-50/40 ${isOpen ? 'bg-indigo-50' : ''}`}>
                                    <td className="px-3 py-1.5 font-semibold whitespace-nowrap"><ChevronRight size={14} className={`inline -mt-0.5 mr-1 text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''}`} />{g.dept}</td><td className="px-3 py-1.5 text-xs text-slate-500">{g.labour}</td>
                                    {COLS.map(([k, label]) => <CountCell key={k} value={g[k]} tone={k === 'absent' && g[k] ? 'text-rose-700 font-bold' : k === 'missing' && g[k] ? 'text-orange-700 font-bold' : ''}
                                        active={peek && peek.col === k && peek.dept === g.dept} onEnter={e => hoverIn(e, g.dept, k, label)} onLeave={hoverOut} onPin={e => pin(e, g.dept, k, label)} />)}
                                    {data.money && <td className="px-3 py-1.5 text-right tabular-nums">{rs(g.cost)}</td>}
                                </tr>,
                                isOpen && <tr key={`${g.dept}-people`} className="bg-indigo-50/30"><td colSpan={COLS.length + 2 + (data.money ? 1 : 0)} className="px-4 py-3 border-t border-indigo-100">
                                    <DeptPeople people={(data.list || []).filter(x => x.dept === g.dept)} onPerson={openPerson} /></td></tr>,
                            ];
                        })}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={2}>{data.departments.length} departments <span className="font-normal text-xs text-slate-400">— click a row to open it, hover a count for the people</span></td>
                            {COLS.map(([k, label]) => { const v = k === 'headcount' ? t.headcount : k === 'half' ? t.half : k === 'ot_hours' ? t.ot_hours : t[k];
                                return <CountCell key={k} value={v} foot active={peek && peek.col === k && !peek.dept} onEnter={e => hoverIn(e, null, k, label)} onLeave={hoverOut} onPin={e => pin(e, null, k, label)} />; })}
                            {data.money && <td className="px-3 py-2 text-right tabular-nums">{rs(t.cost)}</td>}</tr></tfoot>
                    </table>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Employee', 'Department', 'Shift', 'In', 'Out', 'Hours', 'Overtime', 'Status', ...(data.money ? ['Cost'] : []), ''].map((h, i) => <th key={i} className={`px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider ${['Hours', 'Overtime', 'Cost'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                        <tbody>{list.map(x => (
                            <tr key={x.id} className="border-t border-slate-100">
                                <td className="px-3 py-1.5"><button type="button" onClick={() => setPerson(x.id)} className="font-semibold hover:text-indigo-700">{x.name}</button> <span className="text-xs text-slate-400">{x.id}</span></td>
                                <td className="px-3 py-1.5 text-xs">{x.dept}</td>
                                <td className="px-3 py-1.5 text-xs whitespace-nowrap">{x.shift || <span className="text-amber-700">no shift</span>}{x.shift_start && <span className="block text-slate-400">{x.shift_start}–{x.shift_end}</span>}</td>
                                <td className={`px-3 py-1.5 tabular-nums ${x.late ? 'text-amber-700 font-bold' : ''}`}>{x.punch_in || '—'}{x.late && <span className="block text-[10px]">late{x.late_min ? ` ${x.late_min} min` : ''}</span>}</td>
                                <td className="px-3 py-1.5 tabular-nums">{x.punch_out || '—'}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums">{x.hours ? x.hours.toFixed(1) : '—'}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums">{x.ot ? x.ot.toFixed(2) : '—'}</td>
                                <td className="px-3 py-1.5"><span className={`text-xs px-1.5 py-0.5 rounded font-bold ${ST[x.status]?.[1] || ''}`}>{ST[x.status]?.[0] || x.status}</span>{x.fix_status && <span className="block text-[10px] text-emerald-700">fix {x.fix_status.toLowerCase()}</span>}</td>
                                {data.money && <td className="px-3 py-1.5 text-right tabular-nums text-xs">{x.cost ? rs(x.cost) : '—'}</td>}
                                <td className="px-3 py-1.5 text-right">{x.status === 'OUT_NOT_IMPORTED' && <Link to="/v3/hr/imports" title="The day was imported before the shift ended — import it again for the punch-outs" className="text-xs font-bold text-sky-700 hover:underline">Import again</Link>}{(x.status === 'MISSED_OUT_PUNCH' || x.status === 'ABSENT') && !x.fix_id && <Link to={`/v3/hr/absentees?tab=missed&date=${data.date}`} className="text-xs font-bold text-indigo-700 hover:underline">{x.status === 'ABSENT' ? 'Absentees' : 'Put right'}</Link>}</td>
                            </tr>
                        ))}{!list.length && <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={5}>{list.length} people</td><td className="px-3 py-2 text-right tabular-nums">{list.reduce((s, x) => s + (x.hours || 0), 0).toFixed(1)}</td><td className="px-3 py-2 text-right tabular-nums">{list.reduce((s, x) => s + (x.ot || 0), 0).toFixed(1)}</td><td className="px-3 py-2" />{data.money && <td className="px-3 py-2 text-right tabular-nums">{rs(list.reduce((s, x) => s + (x.cost || 0), 0))}</td>}<td /></tr></tfoot>
                    </table>
                    {data.money && <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">Cost = monthly salary ÷ working days in the month (the month's days minus the person's week-off days) — per present day, half for a half day, as 2.0's estimate.</p>}
                </div>
            </>)}
            {peek && <PeoplePeek peek={peek} onEnter={clearTimer} onLeave={hoverOut} onClose={() => setPeek(null)} onPerson={openPerson} />}
            {person && <PersonPanel id={person} onClose={() => setPerson(null)} />}
        </div>
    );
}

// One count in the department table: hover shows the people, a click keeps the list open; an empty count is just a dash.
function CountCell({ value, tone = '', foot, active, onEnter, onLeave, onPin }) {
    const pad = foot ? 'px-3 py-2' : 'px-3 py-1.5';
    if (!value) return <td className={`${pad} text-right tabular-nums`}>{foot ? (value ?? 0) : '—'}</td>;
    return (
        <td className={`${pad} text-right tabular-nums`} onMouseEnter={onEnter} onMouseLeave={onLeave} onClick={onPin}>
            <span className={`inline-block px-1.5 -mx-1.5 rounded cursor-help underline decoration-dotted decoration-slate-300 underline-offset-4 hover:bg-indigo-100 ${active ? 'bg-indigo-100' : ''} ${tone}`}>{value}</span>
        </td>
    );
}
