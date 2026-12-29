// HR imports (30 Nov 2026, migration 101; moved from 2.0's HR data import): the HR software's files — employees, attendance,
// shift assignments. Every import shows a PREVIEW first (what it will add, change, mark inactive, write) and only writes on
// Apply. HR data is a shared master: only 3.0 writes employee_master / attendance_logs / employee_shifts; every import is
// kept in the history below. Shifts themselves are pasted on the Shifts page (the HR software has no shift export).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, CheckCircle2, AlertTriangle, Users, CalendarCheck, Clock3 } from 'lucide-react';
import { hrDataApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { fmtDate, fmtWhen } from './hrShared';

const KIND = { EMPLOYEES: 'Employees', ATTENDANCE: 'Attendance', SHIFT_ASSIGNMENTS: 'Shift assignments', SHIFTS_PASTE: 'Shifts (pasted)' };

export default function HrImportsPage() {
    const [history, setHistory] = useState(null);
    const [error, setError] = useState('');
    const [pending, setPending] = useState(null);   // (29 Dec 2026, phase 3) days whose punch-outs aren't imported yet
    const load = useCallback(() => {
        hrDataApi.imports().then(r => setHistory(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
        hrDataApi.attendanceOutPending(45).then(r => setPending(r.data.list)).catch(() => setPending([]));   // attendance roles only; others just don't see it
    }, []);
    useEffect(() => { load(); }, [load]);
    return (
        <div>
            <PageHeader title="HR imports" subtitle="Files from the HR software — employees, attendance, shift assignments. Preview first; nothing is written until you apply." />
            <p className="mb-3 text-sm text-slate-600">Shifts and their times: paste them on <Link to="/v3/hr/shifts" className="font-bold text-indigo-700 hover:underline">Shifts</Link> (the HR software has no shift export).</p>
            {pending?.length > 0 && (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <p className="font-bold flex items-center gap-1.5"><AlertTriangle size={15} /> Import these days again — their punch-outs aren't in yet</p>
                    <p className="text-xs mt-0.5 mb-2">Each was last imported before the shift ended, so people who punched in have no punch-out. They count as present, but their hours and overtime are missing and they look like missed punches. Export the day from the HR software after the shift and import it below.</p>
                    <table className="text-sm">
                        <thead><tr>{['Day', 'People without a punch-out', 'Last imported'].map(h => <th key={h} className="pr-6 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-amber-800">{h}</th>)}</tr></thead>
                        <tbody>{pending.map(d => (
                            <tr key={d.date} className="border-t border-amber-200">
                                <td className="pr-6 py-1 font-semibold whitespace-nowrap"><Link to={`/v3/hr/attendance?date=${d.date}`} className="hover:underline">{fmtDate(d.date)}</Link></td>
                                <td className="pr-6 py-1 tabular-nums text-right font-bold">{d.people}</td>
                                <td className="pr-6 py-1 text-xs whitespace-nowrap">{fmtWhen(d.imported_at)}{d.by ? ` · ${d.by}` : ''}</td>
                            </tr>
                        ))}</tbody>
                        <tfoot><tr className="border-t-2 border-amber-300 font-bold"><td className="pr-6 py-1">{pending.length} {pending.length === 1 ? 'day' : 'days'}</td><td className="pr-6 py-1 tabular-nums text-right">{pending.reduce((s, d) => s + d.people, 0)}</td><td /></tr></tfoot>
                    </table>
                </div>
            )}
            <div className="grid xl:grid-cols-3 gap-3 mb-4">
                <ImportCard kind="EMPLOYEES" icon={Users} title="Employees" hint="The HR software's employee export. Active rows are added / updated; everyone active here but not in the file is marked inactive." call={hrDataApi.importEmployees} onDone={load} />
                <ImportCard kind="ATTENDANCE" icon={CalendarCheck} title="Attendance" hint="The punch file — the muster (a column per date) or the day rows (Date, Punch In, Punch Out, Status). Overtime from each person's shift." call={hrDataApi.importAttendance} onDone={load} />
                <ImportCard kind="SHIFT_ASSIGNMENTS" icon={Clock3} title="Shift assignments" hint="Code and the days Sunday … Saturday with the shift name for each day." call={hrDataApi.importAssignments} onDone={load} />
            </div>
            <ErrorBox text={error} />
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <p className="px-3 py-2 text-xs font-black uppercase tracking-widest text-slate-500 border-b border-slate-100">Import history</p>
                {!history ? (!error && <Loading />) : (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>{['When', 'What', 'File', 'Rows', 'What it did', 'By'].map((h, i) => <th key={i} className={`px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider ${h === 'Rows' ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                        <tbody>
                            {history.map(h => (
                                <tr key={h.id} className="border-t border-slate-100 align-top">
                                    <td className="px-3 py-2 whitespace-nowrap text-xs">{fmtWhen(h.created_at)}</td>
                                    <td className="px-3 py-2 font-semibold">{KIND[h.kind] || h.kind}</td>
                                    <td className="px-3 py-2 text-xs text-slate-500 max-w-[200px] truncate">{h.file_name}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{h.rows_read}</td>
                                    <td className="px-3 py-2 text-xs text-slate-600">{summaryText(h)}</td>
                                    <td className="px-3 py-2 text-xs text-slate-500">{h.by_name}</td>
                                </tr>
                            ))}
                            {!history.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No imports yet.</td></tr>}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={6}>{history.length} imports (last 60)</td></tr></tfoot>
                    </table>
                )}
            </div>
        </div>
    );
}

function summaryText(h) {
    const s = h.summary || {};
    if (h.kind === 'EMPLOYEES') return `${s.active_in_file} active in the file · ${s.added} new · ${s.changed} changed · ${(s.deactivated || []).length} marked inactive${(s.deactivated || []).length ? ` (${s.deactivated.slice(0, 5).map(x => x.name).join(', ')}${s.deactivated.length > 5 ? '…' : ''})` : ''}`;
    if (h.kind === 'ATTENDANCE') return `${fmtDate(s.from)} – ${fmtDate(s.to)} · ${s.written} written · ${s.same || 0} unchanged${s.kept ? ` · ${s.kept} punches kept` : ''}${(s.unknown || []).length ? ` · ${s.unknown.length} unknown numbers` : ''}${s.fixes_reapplied ? ` · ${s.fixes_reapplied} fixes re-applied` : ''}`;
    if (h.kind === 'SHIFT_ASSIGNMENTS') return `${s.people} people · ${s.assignments} day assignments${(s.new_shifts || []).length ? ` · new shifts ${s.new_shifts.join(', ')}` : ''}`;
    if (h.kind === 'SHIFTS_PASTE') return `${s.shifts} shifts read · ${s.created} added · ${s.updated} with new times${(s.skipped || []).length ? ` · skipped ${s.skipped.join(', ')}` : ''}`;
    return '';
}

function ImportCard({ kind, icon: Icon, title, hint, call, onDone }) {
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [mass, setMass] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState('');
    const run = async (apply) => {
        setBusy(true); setError(''); setDone('');
        try {
            const fields = apply ? { apply: 1, ...(kind === 'EMPLOYEES' ? { confirm_deactivate: preview.deactivate.length, allow_mass: mass ? 'yes' : undefined } : {}) } : {};
            const r = await call(file, fields);
            if (apply) { setDone(r.data.message); setPreview(null); setFile(null); setMass(false); onDone(); } else setPreview(r.data.preview);
        } catch (err) { setError(apiError(err, 'Failed.')); if (err?.response?.data?.preview) setPreview(err.response.data.preview); } finally { setBusy(false); }
    };
    return (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
            <p className="flex items-center gap-2 font-black text-slate-900"><Icon size={18} className="text-indigo-600" />{title}</p>
            <p className="text-xs text-slate-500 mt-1">{hint}</p>
            <label className="mt-3 flex items-center gap-2 border-2 border-dashed border-slate-300 rounded-lg px-3 py-3 cursor-pointer hover:border-indigo-400">
                <Upload size={16} className="text-slate-400" /><span className="text-sm truncate">{file ? file.name : 'Choose the Excel / CSV file'}</span>
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); setPreview(null); setDone(''); setError(''); }} />
            </label>
            {file && !preview && <div className="mt-2"><PrimaryButton onClick={() => run(false)} busy={busy} disabled={busy}>Preview</PrimaryButton></div>}
            <ErrorBox text={error} />
            {done && <p className="mt-2 flex items-start gap-2 text-sm font-semibold text-emerald-800"><CheckCircle2 size={16} className="shrink-0 mt-0.5" />{done}</p>}
            {preview && (
                <div className="mt-3 space-y-2 text-sm">
                    {kind === 'EMPLOYEES' && <EmployeesPreview p={preview} />}
                    {kind === 'ATTENDANCE' && <AttendancePreview p={preview} />}
                    {kind === 'SHIFT_ASSIGNMENTS' && <AssignPreview p={preview} />}
                    {kind === 'EMPLOYEES' && preview.mass && <label className="flex items-start gap-2 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"><input type="checkbox" className="mt-1" checked={mass} onChange={e => setMass(e.target.checked)} /> Yes — this is the full employee export; mark these {preview.deactivate.length} people inactive.</label>}
                    <div className="flex gap-2 pt-1"><SecondaryButton onClick={() => { setPreview(null); setFile(null); }}>Cancel</SecondaryButton><PrimaryButton onClick={() => run(true)} busy={busy} disabled={busy || (kind === 'EMPLOYEES' && preview.mass && !mass)}>Apply</PrimaryButton></div>
                </div>
            )}
        </div>
    );
}
const Line = ({ label, value, tone }) => <p className={`flex justify-between gap-2 ${tone === 'bad' ? 'text-rose-700 font-bold' : tone === 'warn' ? 'text-amber-800' : ''}`}><span>{label}</span><b className="tabular-nums">{value}</b></p>;
function EmployeesPreview({ p }) {
    return (<>
        <Line label="Rows in the file" value={p.rows} />
        <Line label="Active in the file" value={p.active_in_file} />
        <Line label="New employees" value={p.added.length} />
        <Line label="Changed (name, department, salary)" value={p.changed.length} />
        <Line label="Marked inactive (not in the file)" value={p.deactivate.length} tone={p.mass ? 'bad' : p.deactivate.length ? 'warn' : null} />
        {p.new_departments.length > 0 && <p className="text-xs text-amber-800">New departments: {p.new_departments.join(', ')}</p>}
        {p.added.length > 0 && <details><summary className="text-xs font-bold text-indigo-700 cursor-pointer">New ({p.added.length})</summary><p className="text-xs text-slate-600 mt-1">{p.added.map(a => `${a.name} (${a.id}${a.dept ? `, ${a.dept}` : ''})`).join(' · ')}</p></details>}
        {p.changed.length > 0 && <details><summary className="text-xs font-bold text-indigo-700 cursor-pointer">Changed ({p.changed.length})</summary><ul className="text-xs text-slate-600 mt-1 space-y-0.5 max-h-40 overflow-y-auto">{p.changed.map(c => <li key={c.id}>{c.name} ({c.id}): {c.changes.join('; ')}</li>)}</ul></details>}
        {p.deactivate.length > 0 && <details open={p.deactivate.length <= 10}><summary className="text-xs font-bold text-rose-700 cursor-pointer">Marked inactive ({p.deactivate.length})</summary><ul className="text-xs text-slate-600 mt-1 space-y-0.5 max-h-48 overflow-y-auto">{p.deactivate.map(d => <li key={d.id}>{d.name} ({d.id}){d.line ? ` · ${d.line}` : ''} · last punch {fmtDate(d.last_punch)}</li>)}</ul></details>}
        {p.mass && <p className="flex items-start gap-1.5 text-xs text-rose-800"><AlertTriangle size={14} className="shrink-0 mt-0.5" />That is more than a quarter of the {p.active_now} active people — check it is the full export, not a filtered one.</p>}
    </>);
}
function AttendancePreview({ p }) {
    const c = p.counts;
    return (<>
        <Line label="Layout" value={p.layout === 'MUSTER' ? 'muster (date columns)' : 'day rows'} />
        <Line label="Days" value={`${fmtDate(p.from)} – ${fmtDate(p.to)} (${p.days})`} />
        <Line label="People" value={c.employees} />
        <Line label="New day records" value={c.new} />
        <Line label="Changed" value={c.changed} tone={c.changed ? 'warn' : null} />
        <Line label="Unchanged" value={c.same} />
        {c.kept > 0 && <Line label="Punches kept (file says absent)" value={c.kept} tone="warn" />}
        <p className="text-xs text-slate-500">Present {c.present} · half day {c.half} · missed out-punch {c.missed_out} · absent {c.absent}{p.notes.week_off ? ` · week off ${p.notes.week_off}` : ''}{p.notes.holiday ? ` · holiday ${p.notes.holiday}` : ''}</p>
        {p.notes.paid_leave > 0 && <p className="text-xs text-amber-800">{p.notes.paid_leave} paid-leave rows are not stored (2.0 has no leave status).</p>}
        {p.unknown.length > 0 && <p className="text-xs text-rose-700">Unknown employee numbers, skipped: {p.unknown.join(', ')} — import the employees first.</p>}
        {c.fixes_to_reapply > 0 && <p className="text-xs text-emerald-700">{c.fixes_to_reapply} approved punch fixes in these days will be applied again.</p>}
        {p.sample_changes.length > 0 && <details><summary className="text-xs font-bold text-indigo-700 cursor-pointer">Changes ({c.changed})</summary><ul className="text-xs text-slate-600 mt-1 space-y-0.5 max-h-40 overflow-y-auto">{p.sample_changes.map((s, i) => <li key={i}>{s.id} · {fmtDate(s.date)}: {s.before} → {s.after}</li>)}</ul></details>}
    </>);
}
function AssignPreview({ p }) {
    return (<>
        <Line label="People" value={p.people} />
        <Line label="Day assignments" value={p.assignments} />
        <p className="text-xs text-slate-500">{p.by_shift.map(s => `${s.name} ${s.days}`).join(' · ')}</p>
        {p.new_shifts.length > 0 && <p className="text-xs text-amber-800">New shift names (added without times — set them on Shifts): {p.new_shifts.join(', ')}</p>}
        {p.unknown.length > 0 && <p className="text-xs text-rose-700">Unknown employee numbers, skipped: {p.unknown.join(', ')}</p>}
    </>);
}
