// Roll checks (11 Dec 2026, migration 122): the cutting planner's requests for rolls' widths and shade bands. The fabric store
// sees the rolls still in stock, the cutting manager the rolls at cutting; each opens a request and enters the rolls on its side.
// A roll issued while a request is open moves to the cutting room's list.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { rollChecksApi } from '../api/rollChecksApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useV3Live } from '../live';

const SIDES = [['STORE', 'Fabric store — rolls in stock'], ['CUTTING', 'Cutting room — rolls issued'], ['', 'All']];
const STATUSES = [['OPEN', 'Open'], ['DONE', 'Done'], ['CANCELLED', 'Cancelled'], ['ALL', 'All']];
export const RC_STATUS = {
    OPEN: { label: 'Open', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    DONE: { label: 'Done', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    CANCELLED: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};
export const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const fmtN = (n, d = 2) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });

export default function RollChecksPage() {
    const [params, setParams] = useSearchParams();
    const [perm, setPerm] = useState(null);
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const side = params.get('side') ?? (perm ? (perm.STORE && !perm.CUTTING ? 'STORE' : perm.CUTTING && !perm.STORE ? 'CUTTING' : perm.STORE ? 'STORE' : '') : null);
    const status = params.get('status') || 'OPEN';
    useEffect(() => { rollChecksApi.permissions().then(r => setPerm(r.data)).catch(() => setPerm({})); }, []);
    const load = useCallback(() => {
        if (side === null) return;
        rollChecksApi.list({ side: side || undefined, status }).then(r => { setD(r.data); setError(''); }).catch(err => setError(apiError(err, 'Failed to load roll checks.')));
    }, [side, status]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load, true);
    const set = (k, v) => { const p = new URLSearchParams(params); p.set(k, v); if (k === 'side' && !v) p.set('side', ''); setParams(p, { replace: true }); };
    const rows = d?.rows || [];
    const tot = rows.reduce((t, r) => ({ here: t.here + r.here, todo: t.todo + r.here_to_do, qty: t.qty + r.here_qty }), { here: 0, todo: 0, qty: 0 });
    const sideText = side === 'STORE' ? 'in the store' : side === 'CUTTING' ? 'at cutting' : 'all';
    return (
        <div>
            <PageHeader title="Roll checks" subtitle="The cutting planner asks for rolls with no width of their own or no shade band. Whoever holds the roll measures it and gives the band; the plan waits for them." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {SIDES.map(([k, label]) => (
                    <button key={k || 'all'} type="button" onClick={() => set('side', k)}
                        className={`px-3 py-1.5 rounded-lg border text-sm font-semibold ${side === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300'}`}>{label}</button>
                ))}
                <span className="mx-2 text-slate-300">|</span>
                {STATUSES.map(([k, label]) => (
                    <button key={k} type="button" onClick={() => set('status', k)}
                        className={`px-2.5 py-1 rounded-lg text-sm ${status === k ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>
                ))}
            </div>
            <ErrorBox text={error} />
            {!d ? (error ? null : <Loading />) : d.ready === false ? <p className="text-sm text-slate-500">Roll checks need the database update (migration 122).</p> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
                            <tr>
                                <th className="px-3 py-2.5">Request</th><th className="px-3 py-2.5">Order · line · style</th><th className="px-3 py-2.5">Asked by</th><th className="px-3 py-2.5">Note</th>
                                <th className="px-3 py-2.5 text-right">Rolls {sideText}</th><th className="px-3 py-2.5 text-right">To do</th><th className="px-3 py-2.5 text-right">Length to do</th><th className="px-3 py-2.5 text-right">All rolls done</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map(r => (
                                <tr key={r.id} className="align-top hover:bg-slate-50">
                                    <td className="px-3 py-2"><Link to={`/v3/roll-checks/${r.id}${side ? `?side=${side}` : ''}`} className="font-bold text-indigo-700 hover:underline whitespace-nowrap">{r.request_no}</Link>
                                        <div className="mt-1"><span className={`inline-block text-[11px] font-black px-2 py-0.5 rounded border ${RC_STATUS[r.status]?.cls}`}>{RC_STATUS[r.status]?.label}</span></div></td>
                                    <td className="px-3 py-2"><span className="font-semibold">{r.order_no}</span> · line {r.line_no} · {r.style_code}<span className="block text-xs text-slate-500">{r.customer_name}</span></td>
                                    <td className="px-3 py-2 whitespace-nowrap">{r.requested_by_name || '—'}<span className="block text-xs text-slate-500">{when(r.requested_at)}</span></td>
                                    <td className="px-3 py-2 text-slate-600 max-w-xs">{r.note || ''}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{r.here}</td>
                                    <td className={`px-3 py-2 text-right tabular-nums font-bold ${r.here_to_do ? 'text-amber-700' : 'text-emerald-700'}`}>{r.here_to_do || '✓'}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{r.here_to_do ? fmtN(r.here_qty) : ''}</td>
                                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{r.done} of {r.rolls}</td>
                                </tr>
                            ))}
                            {!rows.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">{status === 'OPEN' ? `No roll waiting ${side ? sideText : ''} — nothing to measure.` : 'Nothing here.'}</td></tr>}
                        </tbody>
                        {rows.length > 0 && (
                            <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                                <tr><td className="px-3 py-2" colSpan={4}>Total · {rows.length} request{rows.length === 1 ? '' : 's'}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{tot.here}</td><td className="px-3 py-2 text-right tabular-nums">{tot.todo}</td><td className="px-3 py-2 text-right tabular-nums">{fmtN(tot.qty)}</td><td /></tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            )}
        </div>
    );
}
