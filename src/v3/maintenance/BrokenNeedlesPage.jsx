// Broken-needle register (6 Dec 2026): every broken needle, pieces found or not, held work and how it ended. Printable /
// Excel for a buyer audit. The paper register (pieces taped, signed) carries the same BN3 number.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { useV3Live } from '../live';
import { Chip, OUTCOME, fmtTime } from './maintenanceShared';

const stateOf = (r) => (r.status === 'OPEN' ? (r.retry_found === false ? 'QM to decide' : 'Re-try (search again)') : null);

async function exportExcel(rows, from, to) {
    const XLSX = await import('xlsx');
    const data = rows.map(r => ({ 'BN no': r.bn_no, Date: fmtTime(r.created_at), Machine: r.machine_no, 'Machine name': r.machine_name, Line: r.line_name || r.area || '', Needle: r.needle_code || '',
        Operator: r.operator_name || '', 'Register page': r.register_page || '', 'All pieces found': r.all_found ? 'Yes' : 'No', Bundles: r.bundles || '', '2.0 work': r.work_ref || '',
        Garments: r.garments, Outcome: r.status === 'OPEN' ? stateOf(r) : OUTCOME[r.outcome]?.label || r.outcome, 'Recorded by': r.recorded_by || '' }));
    data.push({ 'BN no': `Total ${rows.length}`, Garments: rows.reduce((s, r) => s + r.garments, 0) });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Broken needles');
    XLSX.writeFile(wb, `broken-needle-register${from ? `-${from}` : ''}${to ? `-${to}` : ''}.xlsx`);
}

export default function BrokenNeedlesPage() {
    const [params, setParams] = useSearchParams();
    const status = params.get('status') || '';
    const [from, setFrom] = useState(''); const [to, setTo] = useState('');
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => maintenanceApi.brokenNeedles({ status: status || undefined, from: from || undefined, to: to || undefined }).then(r => setRows(r.data)).catch(err => setError(apiError(err, 'Failed to load the register.'))), [status, from, to]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    return (
        <div>
            <PageHeader title="Broken-needle register" subtitle="Each broken needle: pieces found or not, the work held, the re-try and QM's decision. Same BN3 number as the paper register page."
                actions={<>
                    <SecondaryButton onClick={() => window.print()}><Printer size={14} /> Print</SecondaryButton>
                    <SecondaryButton disabled={!rows?.length} onClick={() => exportExcel(rows, from, to)}><FileSpreadsheet size={14} /> Excel</SecondaryButton>
                </>} />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={status} onChange={e => setParams(e.target.value ? { status: e.target.value } : {}, { replace: true })}>
                    <option value="">All</option><option value="OPEN">Open (work held)</option><option value="CLOSED">Closed</option></select>
                <label className="text-sm text-slate-600 flex items-center gap-1">From <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={from} onChange={e => setFrom(e.target.value)} /></label>
                <label className="text-sm text-slate-600 flex items-center gap-1">To <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={to} onChange={e => setTo(e.target.value)} /></label>
            </div>
            <ErrorBox text={error} />
            {!rows ? <Loading /> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1100px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <tr><th className="px-3 py-2.5">BN no</th><th className="px-3 py-2.5">When</th><th className="px-3 py-2.5">Machine</th><th className="px-3 py-2.5">Needle</th><th className="px-3 py-2.5">Operator</th><th className="px-3 py-2.5">Page</th>
                                <th className="px-3 py-2.5">All found</th><th className="px-3 py-2.5">Work</th><th className="px-3 py-2.5 text-right">Garments</th><th className="px-3 py-2.5">Outcome</th></tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">No broken needles.</td></tr>}
                            {rows.map(r => (
                                <tr key={r.id} className={`border-t border-slate-100 ${r.status === 'OPEN' ? 'bg-rose-50/40' : ''}`}>
                                    <td className="px-3 py-2"><Link className="font-semibold text-indigo-700 hover:underline whitespace-nowrap" to={`/v3/maintenance/broken-needles/${r.id}`}>{r.bn_no}</Link></td>
                                    <td className="px-3 py-2 whitespace-nowrap">{fmtTime(r.created_at)}</td>
                                    <td className="px-3 py-2"><b>{r.machine_no}</b> <span className="text-xs text-slate-500">{r.line_name || r.area}</span></td>
                                    <td className="px-3 py-2">{r.needle_code || '—'}</td><td className="px-3 py-2">{r.operator_name || '—'}</td><td className="px-3 py-2">{r.register_page || '—'}</td>
                                    <td className="px-3 py-2">{r.all_found ? 'Yes' : <span className="text-rose-700 font-semibold">No</span>}</td>
                                    <td className="px-3 py-2 text-xs">{r.bundles || ''}{r.work_ref && <span className="block text-slate-500">2.0: {r.work_ref}</span>}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{r.garments || '—'}{r.pieces_held > 0 && <span className="block text-xs text-rose-700">{r.pieces_held} pcs held</span>}</td>
                                    <td className="px-3 py-2">{r.status === 'OPEN' ? <span className="text-xs font-bold text-rose-800">{stateOf(r)}</span> : <Chip map={OUTCOME} value={r.outcome} />}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                            <tr><td className="px-3 py-2" colSpan={6}>{rows.length} broken needle(s) · {rows.filter(r => !r.all_found).length} with pieces missing · {rows.filter(r => r.status === 'OPEN').length} open</td>
                                <td colSpan={2} /><td className="px-3 py-2 text-right tabular-nums">{rows.reduce((s, r) => s + r.garments, 0)}</td><td className="px-3 py-2 text-xs">{rows.filter(r => r.outcome === 'SCRAPPED').length} scrapped</td></tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}
