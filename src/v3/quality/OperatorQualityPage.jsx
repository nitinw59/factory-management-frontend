// Operator quality (27 Dec 2026, migration 135): each piece defect found at a check → the bundle's scan claims at that stage →
// the operation its code is linked to on the style's bulletin (Defect → operation) → the operator(s) who claimed it. Defects per
// 100 pieces they claimed in the range. A report for coaching — nothing here touches pay (owner's question open).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { qualityApi, todayIst } from '../api/qualityApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, inputCls, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const th = 'px-3 py-2';
const td = 'px-3 py-1.5';
const minus = (iso, days) => new Date(new Date(`${iso}T00:00:00Z`).getTime() - days * 86400000).toISOString().slice(0, 10);

export default function OperatorQualityPage() {
    const [to, setTo] = useState(todayIst());
    const [from, setFrom] = useState(minus(todayIst(), 6));
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => {
        setBusy(true); setError('');
        qualityApi.operators({ from, to }).then(r => setD(r.data)).catch(e => setError(apiError(e, 'Failed to load.'))).finally(() => setBusy(false));
    }, [from, to]);
    useEffect(() => { load(); }, [load]);
    const tracedPct = d && d.piece_defects ? Math.round((d.traced / d.piece_defects) * 100) : null;
    const T = (d?.operators || []).reduce((a, o) => ({ defects: a.defects + o.defects, pieces: a.pieces + o.pieces }), { defects: 0, pieces: 0 });
    return (
        <div>
            <PageHeader title="Operator quality" subtitle="Piece defects traced to the operator who did the operation that causes them — defects per 100 pieces each operator scanned. For coaching; nothing here changes pay."
                actions={<>
                    <input type="date" className={inputCls} style={{ width: "10rem" }} value={from} max={to} onChange={e => setFrom(e.target.value || from)} aria-label="From" />
                    <span className="text-slate-400">to</span>
                    <input type="date" className={inputCls} style={{ width: "10rem" }} value={to} max={todayIst()} onChange={e => setTo(e.target.value || to)} aria-label="To" />
                    <SecondaryButton onClick={load} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> Refresh</SecondaryButton>
                </>} />
            <ErrorBox text={error} />
            {!d ? (!error && <Loading />) : <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
                    {[['Piece defects', d.piece_defects, ''], ['Traced to an operator', d.traced, tracedPct != null ? `${tracedPct} %` : ''], ['Code not linked', d.not_linked, 'scanned, but the code has no operation'],
                        ['Not scanned', d.not_scanned, 'no scan claim on the bundle at that stage'], ['Garment defects', d.garment_defects, 'assembly — not traced yet']].map(([k, v, h]) => (
                        <div key={k} className="bg-white border border-slate-200 rounded-xl px-3 py-2.5">
                            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{k}</p>
                            <p className="text-2xl font-black tabular-nums text-slate-900">{v}</p>
                            {h && <p className="text-xs text-slate-500">{h}</p>}
                        </div>
                    ))}
                </div>
                {d.not_linked > 0 && <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{d.not_linked} defect(s) were scanned but their code has no operation on the style's bulletin — link them in <Link to="/v3/quality/defect-operations" className="font-semibold underline">Defect → operation</Link> (list below) and they trace from then on, the past included.</p>}

                <h2 className="font-black text-slate-800 mb-2">Operators</h2>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-5">
                    <table className="w-full text-sm min-w-[900px]">
                        <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className={`${th} text-left`}>Operator</th><th className={`${th} text-left`}>Line</th><th className={th}>Defects</th><th className={th}>Pieces scanned</th><th className={th}>Per 100</th><th className={`${th} text-left`}>Defects</th><th className={`${th} text-left`}>Operations</th></tr></thead>
                        <tbody>
                            {d.operators.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-slate-400">No defect traced to an operator in this range.</td></tr>}
                            {d.operators.map(o => (
                                <tr key={o.employee_id} className="border-t border-slate-100 text-right tabular-nums">
                                    <td className={`${td} text-left font-semibold`}>{o.name}</td><td className={`${td} text-left`}>{o.line_name || '—'}</td>
                                    <td className={`${td} font-bold`}>{o.defects}</td><td className={td}>{o.pieces}</td>
                                    <td className={`${td} ${o.per_100 != null && o.per_100 >= 2 ? 'text-rose-700 font-bold' : ''}`}>{o.per_100 ?? '—'}</td>
                                    <td className={`${td} text-left text-xs`}>{o.codes.map(c => <span key={c.code} className="inline-block mr-2" title={c.description}><b>{c.code}</b> × {c.n}</span>)}</td>
                                    <td className={`${td} text-left text-xs`}>{o.operations.join(', ')}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums"><td className={`${th} text-left`} colSpan={2}>Total · {d.operators.length} operator(s)</td><td className={th}>{T.defects}</td><td className={th}>{T.pieces}</td><td className={th}>{T.pieces ? Math.round((T.defects / T.pieces) * 10000) / 100 : '—'}</td><td colSpan={2} /></tr></tfoot>
                    </table>
                </div>
                <p className="text-xs text-slate-500 -mt-3 mb-5">A defect on a bundle two operators shared counts for both. Pieces scanned = everything the operator claimed in the range, any operation.</p>

                <div className="grid xl:grid-cols-2 gap-4">
                    <div>
                        <h2 className="font-black text-slate-800 mb-2">Operations causing defects</h2>
                        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr><th className={th}>Style</th><th className={th}>Operation</th><th className={`${th} text-right`}>Defects</th></tr></thead>
                                <tbody>
                                    {d.operations.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-slate-400">None traced.</td></tr>}
                                    {d.operations.map(o => <tr key={o.id} className="border-t border-slate-100"><td className={td}>{o.style_code}</td><td className={td}>{o.seq_no}. {o.name}</td><td className={`${td} text-right tabular-nums font-bold`}>{o.n}</td></tr>)}
                                </tbody>
                                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className={th} colSpan={2}>Total · {d.operations.length}</td><td className={`${th} text-right tabular-nums`}>{d.operations.reduce((a, o) => a + o.n, 0)}</td></tr></tfoot>
                            </table>
                        </div>
                    </div>
                    <div>
                        <h2 className="font-black text-slate-800 mb-2">Codes to link</h2>
                        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr><th className={th}>Style</th><th className={th}>Code</th><th className={`${th} text-right`}>Operations on the bundle</th><th className={`${th} text-right`}>Defects</th></tr></thead>
                                <tbody>
                                    {d.unlinked.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-slate-400">Every scanned defect is linked.</td></tr>}
                                    {d.unlinked.map(u => (
                                        <tr key={`${u.ob_id}|${u.defect_code_id}`} className="border-t border-slate-100">
                                            <td className={td}><Link to={`/v3/quality/defect-operations?ob=${u.ob_id}`} className="font-semibold text-indigo-700 hover:underline">{u.style_code} v{u.version_no}</Link></td>
                                            <td className={td}><b>{u.code}</b> <span className="text-xs text-slate-600">{u.description}</span></td>
                                            <td className={`${td} text-right tabular-nums`}>{u.operations}</td><td className={`${td} text-right tabular-nums font-bold`}>{u.n}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className={th} colSpan={3}>Total · {d.unlinked.length} code(s)</td><td className={`${th} text-right tabular-nums`}>{d.unlinked.reduce((a, u) => a + u.n, 0)}</td></tr></tfoot>
                            </table>
                        </div>
                    </div>
                </div>
            </>}
        </div>
    );
}
