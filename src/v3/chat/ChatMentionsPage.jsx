// Tagged in order chats (15 Dec 2026, migration 126; owner: "add option to tag users and reply to message"): where someone tagged
// me in an order's chat, newest first — new until I have opened that order's chat. Each row opens the order with the chat on the
// message (?chat=<id>). My work counts the new ones.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workApi } from '../api/workApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useV3Live } from '../live';

const when = (ts) => new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const th = 'px-3 py-2', td = 'px-3 py-2';

export default function ChatMentionsPage() {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => workApi.chatMentions().then(r => { setRows(r.data); setError(''); })
        .catch(err => setError(err?.response?.status === 503 ? 'Order chats are not switched on yet (migration 126).' : apiError(err, 'Failed to load.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const unseen = (rows || []).filter(r => r.unseen).length;
    return (
        <div>
            <PageHeader title="Tagged in order chats" subtitle="Where someone tagged you in a sales order's chat, newest first. Open one to read and answer — it stops being new once you have seen that order's chat." />
            <ErrorBox text={error} />
            {!rows && !error && <Loading />}
            {rows && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[760px]">
                        <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50">
                            <tr><th className={th}>Order</th><th className={th}>From</th><th className={th}>Message</th><th className={th}>When</th><th className={th} /></tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">Nobody has tagged you yet.</td></tr>}
                            {rows.map(r => (
                                <tr key={r.id} className={`border-t border-slate-100 align-top ${r.unseen ? 'bg-amber-50' : ''}`}>
                                    <td className={`${td} whitespace-nowrap font-bold text-slate-800`}>{r.order_no}</td>
                                    <td className={`${td} whitespace-nowrap`}>{r.from_name || '—'}{r.from_role_label && <span className="block text-xs text-slate-500">{r.from_role_label}</span>}</td>
                                    <td className={td}><span className="line-clamp-2 whitespace-pre-wrap">{r.body}</span></td>
                                    <td className={`${td} whitespace-nowrap text-xs text-slate-600`}>{when(r.created_at)}{r.unseen && <span className="block font-black text-amber-700">new</span>}</td>
                                    <td className={`${td} text-right whitespace-nowrap`}><Link to={`/v3/planning/orders/${r.order_id}?tab=TRIM&chat=${r.id}`} className="text-xs font-bold text-indigo-700 hover:underline">Open the chat</Link></td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                            <td className={th} colSpan={5}>Total · {rows.length} tag{rows.length === 1 ? '' : 's'}{unseen ? ` · ${unseen} new` : ''}{rows.length === 100 ? ' (the latest 100)' : ''}</td>
                        </tr></tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}
