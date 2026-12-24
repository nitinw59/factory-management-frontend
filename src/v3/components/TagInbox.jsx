// The Tagged bubble (23 Dec 2026; owner: "can we make chatbox visible on everypage if user is tagged in message only to tagged user
// only user see message chatbox must disappear from every page except its own sales order page"; "the bubble goes away when I've
// glanced at it"; "we can use live refresh websocket"; "not needed on 2.0 pages").
// Mounted once in the 3.0 office layout (V3Layout), so it is on every 3.0 office page and on no 2.0 page. It shows only to the
// person tagged: their tags not yet seen, by order. A tag opens that order's chat right here (reply without leaving the page);
// seeing it marks the order's chat read, the same as opening the chat on the order page, and once nothing is left the bubble goes.
// On an order's own page (Order BOM, Receive) that order's tags are left out — the page's own chat shows them.
// Live: the server tells only the tagged user's screens (V3_CHAT_TAG) and the reader's own screens (V3_CHAT_SEEN) over /ws;
// backup re-read at most once a minute on other 3.0 changes, when the socket comes back and when the tab is shown again.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AtSign, X } from 'lucide-react';
import { workApi } from '../api/workApi';
import { useV3Live, useV3Message } from '../live';
import OrderChat from './OrderChat';

// the sales order whose own page this is (both pages carry the order chat)
const ORDER_PAGE = /^\/v3\/(?:planning\/orders|material-issue\/receive)\/(\d+)(?:\/|$)/;
const orderOnPage = (path) => ORDER_PAGE.exec(path)?.[1] || null;
const when = (ts) => {
    const d = new Date(ts);
    const sameDay = d.toDateString() === new Date().toDateString();
    return d.toLocaleString('en-IN', sameDay ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function TagInbox() {
    const location = useLocation();
    const here = orderOnPage(location.pathname);
    const [rows, setRows] = useState([]);
    const [off, setOff] = useState(false);        // before migration 126: nothing to show
    const [open, setOpen] = useState(false);
    const [chat, setChat] = useState(null);       // { orderId, orderNo, messageId } open in the panel
    const load = useCallback(() => workApi.chatMentions({ unseen: 1 }).then(r => { setRows(r.data || []); setOff(false); })
        .catch(err => { if (err?.response?.status === 503) setOff(true); }), []);
    useEffect(() => { load(); }, [load, location.pathname]);
    useV3Message((m) => { if (m?.type === 'V3_CHAT_TAG' || m?.type === 'V3_CHAT_SEEN') load(); }, !off);
    useV3Live(load, !off, { minGapMs: 60 * 1000 });

    // newest order first; inside an order oldest tag first (read in the order they were written)
    const orders = useMemo(() => {
        const by = new Map();
        for (const r of rows) {
            if (r.order_id === here) continue;
            if (!by.has(r.order_id)) by.set(r.order_id, { orderId: r.order_id, orderNo: r.order_no, tags: [] });
            by.get(r.order_id).tags.push(r);
        }
        return [...by.values()].map(o => ({ ...o, tags: o.tags.slice().reverse() }));
    }, [rows, here]);
    const count = orders.reduce((n, o) => n + o.tags.length, 0);
    // walking onto the order's own page: its chat takes over
    useEffect(() => { if (chat && chat.orderId === here) setChat(null); }, [here, chat]);
    useEffect(() => { if (!count && !chat) setOpen(false); }, [count, chat]);

    if (off || (!count && !chat)) return null;
    // left of the order chat's round button on an order page, else where that button would be
    const right = here ? 'right-[5.75rem]' : 'right-5';
    return (
        <>
            <button type="button" onClick={() => { setOpen(o => !o); setChat(null); }} aria-expanded={open}
                aria-label={`Tagged in order chats${count ? `, ${count} new` : ''}`}
                title={count ? `You were tagged in ${count} message${count === 1 ? '' : 's'} (${orders.map(o => o.orderNo).join(', ')}) — click to read and answer` : 'Tagged in order chats'}
                className={`fixed bottom-5 ${right} z-40 h-14 w-14 rounded-full shadow-lg flex items-center justify-center text-white transition-transform hover:scale-105 bg-amber-500 hover:bg-amber-600`}>
                {count > 0 && !open && <span className="absolute inset-0 rounded-full bg-amber-400 animate-ping opacity-40" aria-hidden="true" />}
                {open ? <X size={24} /> : <AtSign size={24} />}
                {count > 0 && <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-black flex items-center justify-center ring-2 ring-white">{count > 99 ? '99+' : count}</span>}
            </button>
            {open && (
                <div className={`fixed bottom-24 ${right} z-40 w-[min(400px,calc(100vw-2.5rem))] ${chat ? 'h-[min(560px,calc(100vh-8rem))]' : 'max-h-[min(560px,calc(100vh-8rem))]'} flex flex-col overflow-hidden rounded-2xl border border-amber-300 bg-white shadow-2xl`}
                    role="dialog" aria-label="Tagged in order chats">
                    {chat ? (
                        <OrderChat key={chat.orderId} orderId={chat.orderId} orderNo={chat.orderNo} embedded focusMessageId={chat.messageId}
                            onClose={() => setChat(null)} onSeen={load} />
                    ) : (
                        <>
                            <div className="flex items-center gap-2 px-4 py-3 bg-amber-500 text-white">
                                <AtSign size={17} />
                                <div className="min-w-0">
                                    <p className="font-black leading-tight">You were tagged</p>
                                    <p className="text-[11px] text-amber-50">{count} new in {orders.length} order{orders.length === 1 ? '' : 's'} · open one to read and answer — it goes once you have seen it</p>
                                </div>
                                <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="ml-auto p-1 rounded hover:bg-amber-600"><X size={18} /></button>
                            </div>
                            <div className="flex-1 overflow-y-auto bg-slate-50 p-2 space-y-2">
                                {!count && <p className="text-sm text-slate-500 p-2">Nothing new.</p>}
                                {orders.map(o => (
                                    <div key={o.orderId} className="rounded-xl border border-slate-200 bg-white">
                                        <button type="button" onClick={() => setChat({ orderId: o.orderId, orderNo: o.orderNo, messageId: o.tags[0].id })}
                                            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left border-b border-slate-100 hover:bg-indigo-50 rounded-t-xl">
                                            <span className="font-black text-slate-800">{o.orderNo}</span>
                                            <span className="text-[11px] font-bold text-amber-700">{o.tags.length} new · open the chat</span>
                                        </button>
                                        {o.tags.map(t => (
                                            <button key={t.id} type="button" onClick={() => setChat({ orderId: o.orderId, orderNo: o.orderNo, messageId: t.id })}
                                                className="w-full text-left px-3 py-2 border-t border-slate-50 first:border-t-0 hover:bg-amber-50">
                                                <p className="text-[11px] font-bold text-slate-500">{t.from_name || '—'}{t.from_role_label ? ` · ${t.from_role_label}` : ''} · {when(t.created_at)}</p>
                                                <p className="text-sm text-slate-800 line-clamp-2 whitespace-pre-wrap break-words">{t.body}</p>
                                            </button>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            )}
        </>
    );
}
