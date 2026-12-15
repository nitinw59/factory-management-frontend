// One chat box per sales order (15 Dec 2026, migration 126; owner: "build chatbox for each so there is 1 chatbox related to that so
// only and all the users of application can write and read message on so chatbox and highlight chatbox on /v3/planning/orders/53").
// Every signed-in user reads and writes; messages are never edited or deleted (the order's record). New messages from others are
// highlighted for each user until they have seen them; other users' boxes refresh through the live signal.
// Owner, same day: "chatbox is small button icon not complete pannel on clicking icon it open floating chatbox" — a round button
// bottom right (badge + pulse while something is new), the chat floats above the page when clicked; seen only while it is open.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, X, Send } from 'lucide-react';
import { workApi } from '../api/workApi';
import { apiError } from '../api/mastersApi';
import { useV3Live } from '../live';

const when = (ts) => {
    const d = new Date(ts), today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return d.toLocaleString('en-IN', sameDay ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function OrderChat({ orderId, orderNo }) {
    const [d, setD] = useState(null);
    const [off, setOff] = useState(false);          // before migration 126: no chat box
    const [open, setOpen] = useState(false);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [fresh, setFresh] = useState(() => new Set());   // shown as new in this view (seen once the box is open)
    const box = useRef(null);
    const load = useCallback(() => workApi.orderMessages(orderId).then(r => {
        setD(r.data); setOff(false);
        setFresh(cur => new Set([...cur, ...r.data.messages.filter(m => m.unread).map(m => m.id)]));
    }).catch(err => { if (err?.response?.status === 503) setOff(true); else setError(apiError(err, 'Failed to load the order chat.')); }), [orderId]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load, !off, { minGapMs: 1500 });
    const last = d?.messages.length ? d.messages[d.messages.length - 1].id : null;
    // open and showing the latest: mark seen (no live signal — nobody else's screen changes)
    useEffect(() => {
        if (open && last && d && Number(last) > Number(d.last_read_id)) workApi.readOrderMessages(orderId, last).then(() => setD(x => (x ? { ...x, last_read_id: last, unread: 0 } : x))).catch(() => {});
    }, [open, last]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (open && box.current) box.current.scrollTop = box.current.scrollHeight; }, [open, last]);
    if (off) return null;
    const send = async () => {
        const body = text.trim();
        if (!body || busy) return;
        setBusy(true); setError('');
        try { await workApi.postOrderMessage(orderId, body); setText(''); await load(); } catch (err) { setError(apiError(err, 'Failed to send.')); } finally { setBusy(false); }
    };
    const unread = d?.unread || 0;
    const count = d?.total || 0;
    const max = d?.max || 2000;
    return (
        <>
            {/* the button: always there, bottom right; amber with a count while something is new */}
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`Order chat${orderNo ? ` ${orderNo}` : ''}${unread ? `, ${unread} new` : ''}`}
                title={`Order chat${orderNo ? ` · ${orderNo}` : ''} — ${count ? `${count} message${count === 1 ? '' : 's'}` : 'no messages yet'}${unread ? `, ${unread} new` : ''}`}
                className={`fixed bottom-5 right-5 z-40 h-14 w-14 rounded-full shadow-lg flex items-center justify-center text-white transition-transform hover:scale-105 ${unread ? 'bg-amber-500 hover:bg-amber-600' : 'bg-indigo-600 hover:bg-indigo-700'}`}>
                {unread > 0 && !open && <span className="absolute inset-0 rounded-full bg-amber-400 animate-ping opacity-40" aria-hidden="true" />}
                {open ? <X size={24} /> : <MessageSquare size={24} />}
                {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-black flex items-center justify-center ring-2 ring-white">{unread > 99 ? '99+' : unread}</span>}
            </button>
            {open && (
                <div className="fixed bottom-24 right-5 z-40 w-[min(400px,calc(100vw-2.5rem))] h-[min(560px,calc(100vh-8rem))] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl" role="dialog" aria-label="Order chat">
                    <div className="flex items-center gap-2 px-4 py-3 rounded-t-2xl bg-indigo-600 text-white">
                        <MessageSquare size={17} />
                        <div className="min-w-0">
                            <p className="font-black leading-tight truncate">Order chat{orderNo ? ` · ${orderNo}` : ''}</p>
                            <p className="text-[11px] text-indigo-100">{count ? `${count.toLocaleString('en-IN')} message${count === 1 ? '' : 's'}` : 'no messages yet'} · everyone in the app can read and write</p>
                        </div>
                        <button type="button" onClick={() => setOpen(false)} aria-label="Close the chat" className="ml-auto p-1 rounded hover:bg-indigo-500"><X size={18} /></button>
                    </div>
                    <div ref={box} className="flex-1 overflow-y-auto px-3 py-2 space-y-2 bg-slate-50">
                        {!d && !error && <p className="text-sm text-slate-400 py-2">Loading…</p>}
                        {d && d.total > d.shown && <p className="text-[11px] text-center text-slate-400">The latest {d.shown} of {d.total.toLocaleString('en-IN')} messages</p>}
                        {d && !d.messages.length && <p className="text-sm text-slate-500 py-2">Nothing here yet. Write the first message about this order — merchandising, stores, purchasing, cutting and the floor all see it.</p>}
                        {d?.messages.map(m => (
                            <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                                <div className={`max-w-[85%] rounded-xl px-3 py-1.5 text-sm shadow-sm ${m.mine ? 'bg-indigo-600 text-white' : fresh.has(m.id) ? 'bg-amber-50 border border-amber-300 text-slate-800' : 'bg-white border border-slate-200 text-slate-800'}`}>
                                    <p className={`text-[11px] font-bold ${m.mine ? 'text-indigo-100' : 'text-slate-500'}`}>
                                        {m.mine ? 'You' : m.user_name || '—'}{!m.mine && m.user_role_label ? ` · ${m.user_role_label}` : ''} · {when(m.created_at)}
                                        {!m.mine && fresh.has(m.id) && <span className="ml-1.5 font-black text-amber-700">new</span>}
                                    </p>
                                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="border-t border-slate-200 p-2">
                        {error && <p className="text-xs font-semibold text-rose-700 mb-1">{error}</p>}
                        <div className="flex items-end gap-2">
                            <textarea className="flex-1 min-h-[42px] max-h-32 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" rows={1} autoFocus
                                value={text} maxLength={max} placeholder="Write a message… (Enter sends, Shift+Enter new line)" aria-label="Message"
                                onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
                            <button type="button" onClick={send} disabled={busy || !text.trim()} aria-label="Send" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 disabled:opacity-50"><Send size={14} /></button>
                        </div>
                        {text.length > max - 200 && <p className="text-[11px] text-slate-500 text-right mt-0.5">{text.length.toLocaleString('en-IN')} / {max.toLocaleString('en-IN')}</p>}
                    </div>
                </div>
            )}
        </>
    );
}
