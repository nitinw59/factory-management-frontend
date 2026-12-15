// Requisition changes purchasing must note (15 Dec 2026, migration 125; owner: "requisition list silently changed for purchase
// manager it is wrong purchase manager portal must be notified of changes"). A DTM match, Clear match or Change item moved a line
// of a requisition already with purchasing; the change waits here until a purchasing user marks it noted (written in the
// requisition's history). Shown on To order (all of them), New PO (the lines being ordered) and the requisition page.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { purchasingApi } from '../api/purchasingApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox } from '../components/ui';

const when = (ts) => (ts ? new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const th = 'px-3 py-1.5', td = 'px-3 py-1.5';

// notices: rows from the API; noted ones (the requisition page) are listed under the open ones, greyed.
export function RequisitionChanges({ notices, canNote, onNoted, title = 'Requisition changes to note', hint, showPr = true, id }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const list = notices || [];
    const open = list.filter(n => !n.noted_at), noted = list.filter(n => n.noted_at);
    const [showNoted, setShowNoted] = useState(false);
    if (!list.length) return null;
    const note = async (ids) => {
        setBusy(true); setError('');
        try { await purchasingApi.noteRequisitionNotices(ids); onNoted?.(); } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    const row = (n) => (
        <tr key={n.id} className={`border-t border-amber-100 align-top ${n.noted_at ? 'text-slate-500' : ''}`}>
            {showPr && <td className={`${td} whitespace-nowrap`}><Link to={`/v3/planning/purchase-requisitions/${n.pr_id}`} className="font-bold text-indigo-700 hover:underline">{n.pr_no}</Link></td>}
            <td className={`${td} whitespace-nowrap`}>{n.line_no ? `Line ${n.line_no}` : '—'}</td>
            <td className={td}><span className={n.noted_at ? '' : 'font-semibold text-slate-800'}>{n.summary}</span>{n.reason && <span className="block text-xs text-slate-500">{n.reason}</span>}</td>
            <td className={`${td} text-xs whitespace-nowrap`}>{n.created_by_name || '—'}<span className="block text-slate-400">{when(n.created_at)}</span></td>
            <td className={`${td} text-right whitespace-nowrap`}>
                {n.noted_at ? <span className="text-xs">noted by {n.noted_by_name || '—'}<span className="block text-slate-400">{when(n.noted_at)}</span></span>
                    : canNote ? <button type="button" disabled={busy} className="text-xs font-bold text-emerald-700 hover:underline disabled:opacity-50" onClick={() => note([n.id])}>Noted</button> : null}
            </td>
        </tr>
    );
    return (
        <div id={id} className={`mb-3 rounded-xl border ${open.length ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'} overflow-x-auto`}>
            <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-1">
                {open.length > 0 && <AlertTriangle size={16} className="text-amber-700 shrink-0" />}
                <span className={`font-bold ${open.length ? 'text-amber-900' : 'text-slate-700'}`}>{open.length ? `${title}: ${open.length}` : 'Requisition changes — all noted'}</span>
                {open.length > 1 && canNote && <button type="button" disabled={busy} className="ml-auto text-xs font-bold text-emerald-700 hover:underline disabled:opacity-50" onClick={() => note(open.map(n => n.id))}>Mark all {open.length} noted</button>}
            </div>
            {open.length > 0 && <p className="px-4 pb-2 text-xs text-amber-900">{hint || 'A DTM match moved these lines after the requisition reached purchasing. Check any PO you are making from them, then mark noted.'}</p>}
            <ErrorBox text={error} />
            {(open.length > 0 || showNoted) && (
                <table className="w-full text-sm min-w-[760px] bg-white/60">
                    <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <tr>{showPr && <th className={th}>Requisition</th>}<th className={th}>Line</th><th className={th}>What changed · why</th><th className={th}>By</th><th className={th} /></tr>
                    </thead>
                    <tbody>{open.map(row)}{showNoted && noted.map(row)}</tbody>
                    <tfoot><tr className="border-t-2 border-amber-200 text-xs font-bold text-slate-600">
                        <td className={th} colSpan={showPr ? 5 : 4}>Total · {open.length} to note{showNoted && noted.length ? ` · ${noted.length} noted` : ''}</td>
                    </tr></tfoot>
                </table>
            )}
            {noted.length > 0 && <button type="button" className="px-4 pb-2 pt-1 text-xs font-bold text-slate-500 hover:underline" onClick={() => setShowNoted(v => !v)}>{showNoted ? 'Hide' : 'Show'} {noted.length} noted earlier</button>}
        </div>
    );
}

// On a line: it changed and nobody in purchasing has noted it yet.
export function ChangedChip({ notices }) {
    const open = (notices || []).filter(n => !n.noted_at);
    if (!open.length) return null;
    return <span className="block"><span className="inline-block mt-0.5 text-[11px] font-black px-2 py-0.5 rounded border bg-amber-100 text-amber-900 border-amber-300" title={open.map(n => `${n.summary}${n.reason ? ` — ${n.reason}` : ''}`).join('\n')}>Changed by DTM match — to note</span></span>;
}
