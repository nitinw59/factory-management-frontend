// Employees (30 Nov 2026, migration 101; moved from 2.0's employee directory): everyone from the HR software's employee
// import — line or department, labour (direct on a line / overhead), shift today, grade, ID card, joining date, last punch,
// PF / ESIC / bank, exit — and salary for HR, admin, production manager, accountant. The employee data itself comes from the
// HR software (HR imports); HR's own records (buddy, documents, check-ins, exit) open from a row.
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download } from 'lucide-react';
import { hrDataApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { PersonPanel, fmtDate } from './hrShared';

const rs = (v) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN')}`);

export default function EmployeesPage() {
    const [status, setStatus] = useState('Active');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [q, setQ] = useState('');
    const [group, setGroup] = useState('');
    const [labour, setLabour] = useState('');
    const [person, setPerson] = useState(null);
    const load = useCallback(() => { hrDataApi.employees(status).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [status]);
    useEffect(() => { setData(null); load(); }, [load]);
    const groups = useMemo(() => [...new Set((data?.list || []).map(p => p.line_name || p.department || 'No department'))].sort(), [data]);
    const list = (data?.list || []).filter(p => (!group || (p.line_name || p.department || 'No department') === group) && (!labour || p.labour === labour)
        && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id === q.trim() || (p.designation || '').toLowerCase().includes(q.toLowerCase())));
    const download = () => {
        const ws = XLSX.utils.json_to_sheet(list.map(p => ({ 'Employee no.': Number(p.id), Name: p.name, Designation: p.designation || '', 'Line / department': p.line_name || p.department || '', Labour: p.labour, Status: p.status, 'Shift today': p.shift_today || '', Grade: p.grade || '', 'ID card': p.card_code || '', Joined: p.joining_date || '', 'Last punch': p.last_punch || '', PF: p.has_pf ? 'yes' : '', ESIC: p.has_esic ? 'yes' : '', Bank: p.has_bank ? 'yes' : '', ...(data.money ? { Salary: p.base_salary } : {}) })));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Employees'); XLSX.writeFile(wb, `employees-${status.toLowerCase()}.xlsx`);
    };
    const t = data?.totals;
    return (
        <div>
            <PageHeader title="Employees" subtitle="Everyone from the HR software's employee import, with line, shift, grade, ID card, joining date and last punch. Open a person for their HR card." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {['Active', 'Inactive', 'ALL'].map(s => <button key={s} type="button" onClick={() => setStatus(s)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${status === s ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{s === 'ALL' ? 'All' : s}</button>)}
                <input className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-56" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, number, designation" />
                <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={group} onChange={e => setGroup(e.target.value)}><option value="">All lines / departments</option>{groups.map(g => <option key={g} value={g}>{g}</option>)}</select>
                <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={labour} onChange={e => setLabour(e.target.value)}><option value="">Direct and overhead</option><option value="Direct">Direct (on a line)</option><option value="Overhead">Overhead</option></select>
                {data && <button type="button" onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel</button>}
            </div>
            <ErrorBox text={error} />
            {!data ? (!error && <Loading />) : (<>
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
                    {[['People', t.people], ['Direct (on a line)', t.direct], ['Overhead', t.overhead], ['No shift today', t.no_shift], ['No bank account', t.no_bank], [data.money ? 'Monthly salaries' : 'No PF number', data.money ? rs(t.salary) : t.no_pf]].map(([l, v]) => <div key={l} className="border border-slate-200 rounded-xl px-3 py-2 bg-white"><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{l}</p><p className="text-xl font-black tabular-nums">{v}</p></div>)}
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Employee', 'Line / department', 'Labour', 'Shift today', 'Grade', 'ID card', 'Joined', 'Last punch', 'PF · ESIC · bank', ...(data.money ? ['Salary'] : []), 'Status'].map((h, i) => <th key={i} className={`px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap ${h === 'Salary' ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
                        <tbody>{list.map(p => (
                            <tr key={p.id} className="border-t border-slate-100">
                                <td className="px-3 py-1.5"><button type="button" onClick={() => setPerson(p.id)} className="font-semibold hover:text-indigo-700">{p.name}</button><span className="block text-xs text-slate-400">{p.id}{p.designation ? ` · ${p.designation}` : ''}</span></td>
                                <td className="px-3 py-1.5 text-xs">{p.line_name || p.department || '—'}</td>
                                <td className="px-3 py-1.5 text-xs">{p.labour}</td>
                                <td className="px-3 py-1.5 text-xs">{p.shift_today || <span className="text-amber-700">none</span>}</td>
                                <td className="px-3 py-1.5 text-xs font-bold">{p.grade || '—'}</td>
                                <td className="px-3 py-1.5 text-xs font-mono">{p.card_code || '—'}</td>
                                <td className="px-3 py-1.5 text-xs whitespace-nowrap">{fmtDate(p.joining_date)}</td>
                                <td className="px-3 py-1.5 text-xs whitespace-nowrap">{fmtDate(p.last_punch)}</td>
                                <td className="px-3 py-1.5 text-xs">{[p.has_pf && 'PF', p.has_esic && 'ESIC', p.has_bank && 'bank'].filter(Boolean).join(' · ') || <span className="text-slate-300">none</span>}</td>
                                {data.money && <td className="px-3 py-1.5 text-right tabular-nums text-xs">{rs(p.base_salary)}</td>}
                                <td className="px-3 py-1.5 text-xs">{p.exit_day ? <span className="text-rose-700">left {fmtDate(p.exit_day)}</span> : p.status === 'Active' ? <span className="text-emerald-700">active</span> : <span className="text-slate-500">inactive</span>}</td>
                            </tr>
                        ))}{!list.length && <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={data.money ? 9 : 9}>{list.length} people · {list.filter(p => p.labour === 'Direct').length} direct · {list.filter(p => p.labour === 'Overhead').length} overhead</td>{data.money && <td className="px-3 py-2 text-right tabular-nums">{rs(list.reduce((s, p) => s + (p.base_salary || 0), 0))}</td>}<td /></tr></tfoot>
                    </table>
                </div>
            </>)}
            {person && <PersonPanel id={person} onClose={() => setPerson(null)} />}
        </div>
    );
}
