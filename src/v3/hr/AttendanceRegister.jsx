// Month register (29 Dec 2026, owner: "excel … incomplete … just raw data" → phase 2): everyone × every day of the month,
// P / MP / HD / A / WO / H, with each person's counts, days worked, hours, overtime, late days and (money roles) the estimated
// cost; per-day counts and the totals row under it; grouped by department; the same Excel. The day rule is the day page's
// (server: controllers/v3/attendanceDay.js dayStatus; a day imported before the shift ended is flagged). Notes say what the data can't tell (no shift, shifts without times, days not imported).
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { hrDataApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox, Loading } from '../components/ui';
import { useV3Access } from '../V3Access';
import { PersonPanel } from './hrShared';
import { CODES, importNote, pendingDays, exportRegisterExcel } from './attendanceExport';

const TONE = { P: 'bg-emerald-100 text-emerald-800', MP: 'bg-orange-100 text-orange-800', HD: 'bg-amber-100 text-amber-800', A: 'bg-rose-100 text-rose-700 font-black',
    WO: 'bg-slate-200 text-slate-600', H: 'bg-slate-200 text-slate-600', '–': 'text-slate-300' };
const rs = (v) => `₹${Math.round(Number(v || 0)).toLocaleString('en-IN')}`;
const n2 = (v) => (v ? Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—');
const monthName = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const COUNTS = ['P', 'MP', 'HD', 'A', 'WO', 'H'];

export default function AttendanceRegister() {
    const [params, setParams] = useSearchParams();
    const month = params.get('month') || '';
    const me = useV3Access()?.me;
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [dept, setDept] = useState('');
    const [q, setQ] = useState('');
    const [person, setPerson] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        setData(null); setError('');
        hrDataApi.attendanceRegister(month || undefined).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
    }, [month]);
    const depts = useMemo(() => [...new Set((data?.list || []).map(x => x.dept))].sort(), [data]);
    const list = useMemo(() => (data?.list || []).filter(x => (!dept || x.dept === dept) && (!q.trim() || `${x.name} ${x.id}`.toLowerCase().includes(q.trim().toLowerCase()))), [data, dept, q]);
    const groups = useMemo(() => depts.map(d => [d, list.filter(x => x.dept === d)]).filter(([, ps]) => ps.length), [depts, list]);
    const filter = [dept && `department ${dept}`, q.trim() && `search "${q.trim()}"`].filter(Boolean).join(' · ');
    const setMonth = (m) => setParams(p => { const n = new URLSearchParams(p); if (m && m !== data?.today?.slice(0, 7)) n.set('month', m); else n.delete('month'); return n; }, { replace: true });
    const download = async () => { setBusy(true); try { await exportRegisterExcel({ data, list, filter, by: me?.user?.name }); } finally { setBusy(false); } };
    const sum = (ps, k) => ps.reduce((s, x) => s + (COUNTS.includes(k) ? x.counts[k] : x[k] || 0), 0);
    const money = data?.money;
    const totalCols = [...COUNTS, 'worked', 'hours', 'ot', 'late', ...(money ? ['cost'] : [])];
    const head = { worked: 'Days worked', hours: 'Hours', ot: 'OT (h)', late: 'Late', cost: 'Cost' };
    const fmtTot = (k, v) => (k === 'cost' ? rs(v) : k === 'hours' || k === 'ot' ? n2(v) : k === 'worked' ? (v ? Number(v).toLocaleString('en-IN', { maximumFractionDigits: 1 }) : '0') : (v || '—'));

    const imp = data ? importNote(data.imported, null) : null;
    const noData = data ? data.days.filter(d => d.no_data).map(d => Number(d.date.slice(8))) : [];
    const pend = data ? pendingDays(data.days) : [];
    return (
        <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <input type="month" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={month || data?.month || ''} max={data?.today?.slice(0, 7)} onChange={e => setMonth(e.target.value)} aria-label="Month" />
                {data && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={dept} onChange={e => setDept(e.target.value)} aria-label="Department">
                    <option value="">All departments</option>{depts.map(d => <option key={d} value={d}>{d}</option>)}</select>}
                {data && <input className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg w-56" placeholder="Search name or emp no." value={q} onChange={e => setQ(e.target.value)} aria-label="Search people" />}
                {data && <button type="button" disabled={busy || !list.length} onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700 disabled:opacity-50"><Download size={15} /> {busy ? 'Making…' : 'Excel'}</button>}
            </div>
            <ErrorBox text={error} />
            {!data ? (!error && <Loading />) : (<>
                <div className="mb-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs space-y-1">
                    <p className="text-slate-600"><b className="text-slate-800">{monthName(data.month)}</b> · {list.length} {list.length === 1 ? 'person' : 'people'}{filter ? ` (${filter})` : ''} · {imp.text}</p>
                    {pend.length > 0 && <p className="text-amber-800">Punch-outs not imported yet on <b>{pend.join(', ')}</b> — the day was imported before the shift ended: those people show <b>P</b>, but their hours and overtime are missing. <Link to="/v3/hr/imports" className="font-bold text-indigo-700 hover:underline">Import the day again →</Link></p>}
                    {data.no_shift > 0 && <p className="text-amber-800">{data.no_shift} people have no shift: their week off shows as <b>A</b>, and late can't be worked out. <Link to="/v3/hr/shifts?assign=no-shift" className="font-bold text-indigo-700 hover:underline">Put them on a shift →</Link></p>}
                    {data.shifts_without_times?.length > 0 && <p className="text-amber-800">{data.shifts_without_times.join(', ')} {data.shifts_without_times.length > 1 ? 'have' : 'has'} no start time, so nobody shows as late. <Link to="/v3/hr/shifts" className="font-bold text-indigo-700 hover:underline">Set the times →</Link></p>}
                    {noData.length > 0 && <p className="text-slate-500">No punches imported for anyone on {noData.length > 1 ? 'days' : 'day'} {noData.join(', ')} — shown as –, not counted as absent.</p>}
                    <p className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">{CODES.map(([c, label]) => <span key={c} className="inline-flex items-center gap-1 text-slate-500"><span className={`inline-block min-w-[22px] text-center rounded px-1 text-[10px] font-bold ${TONE[c]}`}>{c}</span>{label}</span>)}</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[72vh]">
                    <table className="text-xs border-separate border-spacing-0">
                        <thead className="sticky top-0 z-[2]">
                            <tr className="bg-slate-50">
                                <th className="sticky left-0 z-[3] bg-slate-50 px-3 py-1.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 min-w-[220px]">Employee</th>
                                {data.days.map(d => (
                                    <th key={d.date} className={`px-0 py-1 w-7 min-w-[28px] text-center border-b border-slate-200 ${d.no_data ? 'bg-slate-100 text-slate-300' : d.out_pending ? 'bg-amber-100 text-amber-800' : d.dow === 'Sun' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`} title={d.no_data ? 'No punches imported for anyone' : d.out_pending ? `${d.date}: ${d.out_pending} punch-outs not imported yet — import the day again` : d.date}>
                                        <span className="block text-[11px] font-bold tabular-nums">{Number(d.date.slice(8))}</span><span className="block text-[9px] font-normal">{d.dow.slice(0, 2)}</span>
                                    </th>
                                ))}
                                {totalCols.map(k => <th key={k} className="px-2 py-1.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-l border-slate-200 whitespace-nowrap bg-slate-50">{head[k] || k}</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {groups.map(([d, ps]) => [
                                <tr key={`g-${d}`} className="bg-indigo-50/60">
                                    <td className="sticky left-0 z-[1] bg-indigo-50 px-3 py-1 font-bold text-slate-700 border-t border-slate-200 whitespace-nowrap">{d} <span className="font-normal text-slate-500">· {ps[0].labour} · {ps.length}</span></td>
                                    <td colSpan={data.days.length} className="border-t border-slate-200" />
                                    {totalCols.map(k => <td key={k} className="px-2 py-1 text-right tabular-nums font-bold text-slate-600 border-t border-l border-slate-200">{fmtTot(k, sum(ps, k))}</td>)}
                                </tr>,
                                ...[...ps].sort((a, b) => String(a.name).localeCompare(String(b.name))).map(x => (
                                    <tr key={x.id} className="hover:bg-slate-50">
                                        <td className="sticky left-0 z-[1] bg-white px-3 py-1 border-t border-slate-100 whitespace-nowrap">
                                            <button type="button" onClick={() => setPerson(x.id)} className="font-semibold hover:text-indigo-700">{x.name}</button> <span className="text-[10px] text-slate-400">{x.id}</span>
                                            {!x.active && <span className="ml-1 text-[10px] font-bold text-rose-600">left{x.left_on ? ` ${x.left_on.slice(8)}/${x.left_on.slice(5, 7)}` : ''}</span>}
                                        </td>
                                        {x.cells.map((c, i) => <td key={i} className="p-px border-t border-slate-100 text-center"><span className={`block rounded text-[10px] leading-5 ${TONE[c] || ''}`}>{c}</span></td>)}
                                        {totalCols.map(k => <td key={k} className={`px-2 py-1 text-right tabular-nums border-t border-l border-slate-100 ${k === 'worked' ? 'font-bold' : ''} ${k === 'A' && x.counts.A ? 'text-rose-700' : ''}`}>{fmtTot(k, COUNTS.includes(k) ? x.counts[k] : x[k])}</td>)}
                                    </tr>
                                )),
                            ])}
                            {!list.length && <tr><td colSpan={data.days.length + totalCols.length + 1} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-[2] bg-slate-50 font-bold text-slate-700">
                            {[['P', 'Present per day'], ['A', 'Absent per day']].map(([code, label]) => (
                                <tr key={code}>
                                    <td className="sticky left-0 z-[3] bg-slate-50 px-3 py-1 border-t border-slate-200 text-[11px]">{label}</td>
                                    {data.days.map((dd, i) => { const v = list.filter(x => (code === 'P' ? ['P', 'MP'] : ['A']).includes(x.cells[i])).length; return <td key={dd.date} className="px-0 py-1 text-center text-[10px] tabular-nums border-t border-slate-200">{v || ''}</td>; })}
                                    <td colSpan={totalCols.length} className="border-t border-l border-slate-200" />
                                </tr>
                            ))}
                            <tr>
                                <td className="sticky left-0 z-[3] bg-slate-50 px-3 py-1.5 border-t-2 border-slate-200">Total · {list.length} people</td>
                                <td colSpan={data.days.length} className="border-t-2 border-slate-200 text-[10px] font-normal text-slate-400 px-2">Days worked = P + MP + ½ HD{money ? ' · cost is an estimate, not payroll' : ''}</td>
                                {totalCols.map(k => <td key={k} className="px-2 py-1.5 text-right tabular-nums border-t-2 border-l border-slate-200 whitespace-nowrap">{fmtTot(k, sum(list, k))}</td>)}
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </>)}
            {person && <PersonPanel id={person} onClose={() => setPerson(null)} />}
        </div>
    );
}
