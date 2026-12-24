// One chat box per sales order (15 Dec 2026, migration 126; owner: "build chatbox for each so there is 1 chatbox related to that so
// only and all the users of application can write and read message on so chatbox and highlight chatbox on /v3/planning/orders/53").
// Every signed-in user reads and writes; messages are never edited or deleted (the order's record). New messages from others are
// highlighted for each user until they have seen them; other users' boxes refresh through the live signal.
// Same day: "chatbox is small button icon not complete pannel on clicking icon it open floating chatbox" — a round button bottom
// right (badge + pulse while something is new), the chat floats above the page (closed on load: "always on loading page open floating
// chatbox", then "revoke open by default on page load"); "add option to tag users and reply to message" — @ in the box lists the office users to tag (their My work
// says so), Reply on a message quotes it; ?chat=<message id> opens the chat on that message (from Tagged in order chats).
// 23 Dec 2026: `embedded` — the same chat inside the Tagged bubble (TagInbox) on any 3.0 page: no round button, always open, fills
// its box, opens on `focusMessageId`, a Back arrow (onClose) and "Open the order page"; seeing it marks the order's chat read
// (the tag "goes away once glanced at" — owner) and calls onSeen.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { MessageSquare, X, Send, CornerUpLeft, AtSign, ArrowLeft, ExternalLink } from 'lucide-react';
import { workApi } from '../api/workApi';
import { apiError } from '../api/mastersApi';
import { useV3Live } from '../live';

const when = (ts) => {
    const d = new Date(ts), today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return d.toLocaleString('en-IN', sameDay ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// the @word being typed just before the caret (names can have spaces: up to 30 characters, no new line)
const atQuery = (text, caret) => { const m = /(^|\s)@([^\n@]{0,30})$/.exec(text.slice(0, caret)); return m ? { q: m[2], start: caret - m[2].length - 1 } : null; };

// The body with its tagged names marked (me in amber).
function Body({ m }) {
    const tags = (m.mentions || []).filter(t => t.name);
    if (!tags.length) return <p className="whitespace-pre-wrap break-words">{m.body}</p>;
    const byName = new Map(tags.map(t => [`@${t.name}`.toLowerCase(), t]));
    const re = new RegExp(`(${[...byName.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})`, 'gi');
    return (
        <p className="whitespace-pre-wrap break-words">
            {m.body.split(re).map((part, i) => {
                const t = byName.get(part.toLowerCase());
                if (!t) return <span key={i}>{part}</span>;
                return <span key={i} className={`font-bold rounded px-0.5 ${m.mine ? 'bg-indigo-500 text-white' : t.me ? 'bg-amber-200 text-amber-900' : 'text-indigo-700'}`}>{part}</span>;
            })}
        </p>
    );
}

export default function OrderChat({ orderId, orderNo, embedded = false, focusMessageId = null, onClose, onSeen }) {
    const [params, setParams] = useSearchParams();
    const focusId = embedded ? focusMessageId : params.get('chat');
    const [d, setD] = useState(null);
    const [off, setOff] = useState(false);          // before migration 126: no chat box
    const [openState, setOpen] = useState(false);   // closed on load (owner asked for open on load, then "revoke open by default on page load")
    const open = embedded || openState;             // inside the Tagged bubble: always open
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [fresh, setFresh] = useState(() => new Set());   // shown as new in this view (seen once the box is open)
    const [people, setPeople] = useState(null);
    const [tags, setTags] = useState(() => new Map());   // picked: name → user id (sent if "@name" is still in the text)
    const [at, setAt] = useState(null);                   // { q, start } while typing @…
    const [atPick, setAtPick] = useState(0);
    const [replyTo, setReplyTo] = useState(null);
    const [flash, setFlash] = useState(null);
    const box = useRef(null), input = useRef(null);
    const load = useCallback(() => workApi.orderMessages(orderId).then(r => {
        setD(r.data); setOff(false);
        setFresh(cur => new Set([...cur, ...r.data.messages.filter(m => m.unread).map(m => m.id)]));
    }).catch(err => { if (err?.response?.status === 503) setOff(true); else setError(apiError(err, 'Failed to load the order chat.')); }), [orderId]);
    useEffect(() => { load(); }, [load]);
    useV3Live(load, !off, { minGapMs: 1500 });
    useEffect(() => { if (open && !people) workApi.chatPeople().then(r => setPeople(r.data)).catch(() => setPeople([])); }, [open, people]);
    const me = people?.find(p => p.me);
    const messages = useMemo(() => (d?.messages || []).map(m => ({ ...m, mentions: (m.mentions || []).map(t => ({ ...t, me: me && t.user_id === me.id })) })), [d, me]);
    const last = messages.length ? messages[messages.length - 1].id : null;
    // open and showing the latest: mark seen (no live signal — nobody else's screen changes)
    useEffect(() => {
        if (open && last && d && Number(last) > Number(d.last_read_id)) workApi.readOrderMessages(orderId, last).then(() => { setD(x => (x ? { ...x, last_read_id: last, unread: 0, unread_mentions: 0 } : x)); onSeen?.(orderId); }).catch(() => {});
    }, [open, last]); // eslint-disable-line react-hooks/exhaustive-deps
    const scrollTo = (id) => {
        const el = box.current?.querySelector(`[data-msg="${id}"]`);
        if (!el) return false;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setFlash(id); setTimeout(() => setFlash(f => (f === id ? null : f)), 2500);
        return true;
    };
    useEffect(() => { if (open && box.current && !focusId) box.current.scrollTop = box.current.scrollHeight; }, [open, last]); // eslint-disable-line react-hooks/exhaustive-deps
    // ?chat=<id>: open on that message once it is loaded, then drop the parameter
    useEffect(() => {
        if (!focusId || !d) return;
        setOpen(true);
        setTimeout(() => { scrollTo(focusId); if (embedded) return; const p = new URLSearchParams(params); p.delete('chat'); setParams(p, { replace: true }); }, 50);
    }, [focusId, d]); // eslint-disable-line react-hooks/exhaustive-deps
    if (off) return null;

    const choices = at && people ? people.filter(p => !p.me && p.name.toLowerCase().includes(at.q.toLowerCase())).slice(0, 8) : [];
    const typed = (value, caret) => { setText(value); const a = atQuery(value, caret); setAt(a); setAtPick(0); };
    const pickPerson = (p) => {
        if (!at) return;
        const caret = input.current?.selectionStart ?? text.length;
        const next = `${text.slice(0, at.start)}@${p.name} ${text.slice(caret)}`;
        setText(next); setAt(null);
        setTags(cur => new Map(cur).set(p.name, p.id));
        const pos = at.start + p.name.length + 2;
        setTimeout(() => { input.current?.focus(); input.current?.setSelectionRange(pos, pos); }, 0);
    };
    const send = async () => {
        const body = text.trim();
        if (!body || busy) return;
        const mentionIds = [...tags.entries()].filter(([name]) => body.toLowerCase().includes(`@${name}`.toLowerCase())).map(([, id]) => id);
        setBusy(true); setError('');
        try {
            await workApi.postOrderMessage(orderId, body, { replyTo: replyTo?.id, mentionIds });
            setText(''); setTags(new Map()); setReplyTo(null); setAt(null);
            await load();
        } catch (err) { setError(apiError(err, 'Failed to send.')); } finally { setBusy(false); }
    };
    const onKey = (e) => {
        if (at && choices.length) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAtPick(i => (i + 1) % choices.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAtPick(i => (i - 1 + choices.length) % choices.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickPerson(choices[Math.min(atPick, choices.length - 1)]); return; }
            if (e.key === 'Escape') { e.preventDefault(); setAt(null); return; }
        }
        if (e.key === 'Escape' && replyTo) { setReplyTo(null); return; }
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
    };
    const startAt = () => { const caret = input.current?.selectionStart ?? text.length; const pre = text.slice(0, caret); const add = pre && !/\s$/.test(pre) ? ' @' : '@'; typed(pre + add + text.slice(caret), caret + add.length); setTimeout(() => { input.current?.focus(); input.current?.setSelectionRange(caret + add.length, caret + add.length); }, 0); };
    const unread = d?.unread || 0, unreadTags = d?.unread_mentions || 0;
    const count = d?.total || 0;
    const max = d?.max || 2000;
    return (
        <>
            {/* the button: always there, bottom right; amber with a count while something is new, "@" when you are tagged */}
            {!embedded && <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`Order chat${orderNo ? ` ${orderNo}` : ''}${unread ? `, ${unread} new` : ''}`}
                title={`Order chat${orderNo ? ` · ${orderNo}` : ''} — ${count ? `${count} message${count === 1 ? '' : 's'}` : 'no messages yet'}${unread ? `, ${unread} new` : ''}${unreadTags ? `, you are tagged in ${unreadTags}` : ''}`}
                className={`fixed bottom-5 right-5 z-40 h-14 w-14 rounded-full shadow-lg flex items-center justify-center text-white transition-transform hover:scale-105 ${unread ? 'bg-amber-500 hover:bg-amber-600' : 'bg-indigo-600 hover:bg-indigo-700'}`}>
                {unread > 0 && !open && <span className="absolute inset-0 rounded-full bg-amber-400 animate-ping opacity-40" aria-hidden="true" />}
                {open ? <X size={24} /> : <MessageSquare size={24} />}
                {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-black flex items-center justify-center ring-2 ring-white">{unreadTags ? '@' : ''}{unread > 99 ? '99+' : unread}</span>}
            </button>}
            {open && (
                <div className={embedded ? 'h-full min-h-0 flex flex-col bg-white' : 'fixed bottom-24 right-5 z-40 w-[min(400px,calc(100vw-2.5rem))] h-[min(560px,calc(100vh-8rem))] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl'} role="dialog" aria-label="Order chat">
                    <div className={`flex items-center gap-2 px-4 py-3 bg-indigo-600 text-white ${embedded ? '' : 'rounded-t-2xl'}`}>
                        {embedded ? <button type="button" onClick={onClose} aria-label="Back to your tags" title="Back to your tags" className="-ml-1 p-1 rounded hover:bg-indigo-500"><ArrowLeft size={17} /></button> : <MessageSquare size={17} />}
                        <div className="min-w-0">
                            <p className="font-black leading-tight truncate">{embedded ? 'Chat' : 'Order chat'}{orderNo ? ` · ${orderNo}` : ''}</p>
                            <p className="text-[11px] text-indigo-100">{count ? `${count.toLocaleString('en-IN')} message${count === 1 ? '' : 's'}` : 'no messages yet'} · everyone in the app can read and write · @ to tag</p>
                        </div>
                        {embedded
                            ? <Link to={`/v3/planning/orders/${orderId}?tab=TRIM${focusMessageId ? `&chat=${focusMessageId}` : ''}`} onClick={onClose} title="Open the order page (Order BOM) with this chat" className="ml-auto shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-bold hover:bg-indigo-500"><ExternalLink size={13} /> Order page</Link>
                            : <button type="button" onClick={() => setOpen(false)} aria-label="Close the chat" className="ml-auto p-1 rounded hover:bg-indigo-500"><X size={18} /></button>}
                    </div>
                    <div ref={box} className="flex-1 overflow-y-auto px-3 py-2 space-y-2 bg-slate-50">
                        {!d && !error && <p className="text-sm text-slate-400 py-2">Loading…</p>}
                        {d && d.total > d.shown && <p className="text-[11px] text-center text-slate-400">The latest {d.shown} of {d.total.toLocaleString('en-IN')} messages</p>}
                        {d && !messages.length && <p className="text-sm text-slate-500 py-2">Nothing here yet. Write the first message about this order — merchandising, stores, purchasing, cutting and the floor all see it. Type @ to tag someone.</p>}
                        {messages.map(m => (
                            <div key={m.id} data-msg={m.id} className={`group flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                                <div className={`max-w-[85%] rounded-xl px-3 py-1.5 text-sm shadow-sm transition-shadow ${flash === m.id ? 'ring-4 ring-amber-300' : ''} ${m.mine ? 'bg-indigo-600 text-white' : m.mentions_me && fresh.has(m.id) ? 'bg-amber-100 border-2 border-amber-400 text-slate-800' : fresh.has(m.id) ? 'bg-amber-50 border border-amber-300 text-slate-800' : 'bg-white border border-slate-200 text-slate-800'}`}>
                                    <p className={`text-[11px] font-bold ${m.mine ? 'text-indigo-100' : 'text-slate-500'}`}>
                                        {m.mine ? 'You' : m.user_name || '—'}{!m.mine && m.user_role_label ? ` · ${m.user_role_label}` : ''} · {when(m.created_at)}
                                        {!m.mine && fresh.has(m.id) && <span className="ml-1.5 font-black text-amber-700">{m.mentions_me ? 'tagged you' : 'new'}</span>}
                                    </p>
                                    {m.reply_to && (
                                        <button type="button" onClick={() => { if (!scrollTo(m.reply_to.id)) setError('That message is older than the ones shown.'); }}
                                            className={`block w-full text-left my-1 border-l-4 rounded px-2 py-1 text-xs ${m.mine ? 'border-indigo-200 bg-indigo-500/60 text-indigo-50' : 'border-indigo-300 bg-slate-100 text-slate-600'}`} title="Show the message this answers">
                                            <b>{m.reply_to.mine ? 'You' : m.reply_to.user_name || '—'}</b>: <span className="line-clamp-2">{m.reply_to.body}</span>
                                        </button>
                                    )}
                                    <Body m={m} />
                                    <button type="button" onClick={() => { setReplyTo(m); setTimeout(() => input.current?.focus(), 0); }}
                                        className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold opacity-70 group-hover:opacity-100 hover:underline ${m.mine ? 'text-indigo-100' : 'text-indigo-700'}`}><CornerUpLeft size={11} /> Reply</button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="relative border-t border-slate-200 p-2">
                        {at && choices.length > 0 && (
                            <ul className="absolute bottom-full left-2 right-2 mb-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl text-sm z-10" role="listbox" aria-label="Tag someone">
                                {choices.map((p, i) => (
                                    <li key={p.id} role="option" aria-selected={i === atPick}>
                                        <button type="button" onMouseDown={e => { e.preventDefault(); pickPerson(p); }} onMouseEnter={() => setAtPick(i)}
                                            className={`w-full text-left px-3 py-1.5 ${i === atPick ? 'bg-indigo-50' : ''}`}><b className="text-slate-800">{p.name}</b> <span className="text-xs text-slate-500">{p.role_label}</span></button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {at && people && !choices.length && <p className="absolute bottom-full left-2 mb-1 rounded bg-white border border-slate-200 px-2 py-1 text-xs text-slate-500 shadow">No one called "{at.q}"</p>}
                        {replyTo && (
                            <div className="flex items-start gap-2 mb-1.5 rounded-lg border-l-4 border-indigo-400 bg-indigo-50 px-2 py-1 text-xs text-slate-700">
                                <CornerUpLeft size={12} className="mt-0.5 shrink-0 text-indigo-600" />
                                <span className="min-w-0 flex-1"><b>Replying to {replyTo.mine ? 'yourself' : replyTo.user_name || '—'}</b>: <span className="line-clamp-2">{replyTo.body}</span></span>
                                <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel the reply" className="p-0.5 rounded hover:bg-indigo-100"><X size={12} /></button>
                            </div>
                        )}
                        {error && <p className="text-xs font-semibold text-rose-700 mb-1">{error}</p>}
                        <div className="flex items-end gap-2">
                            <button type="button" onClick={startAt} aria-label="Tag someone" title="Tag someone" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"><AtSign size={16} /></button>
                            <textarea ref={input} className="flex-1 min-h-[42px] max-h-32 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" rows={1}
                                value={text} maxLength={max} placeholder="Write a message… @ to tag (Enter sends, Shift+Enter new line)" aria-label="Message"
                                onChange={e => typed(e.target.value, e.target.selectionStart)} onKeyDown={onKey} onBlur={() => setTimeout(() => setAt(null), 150)} />
                            <button type="button" onClick={send} disabled={busy || !text.trim()} aria-label="Send" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 disabled:opacity-50"><Send size={14} /></button>
                        </div>
                        {text.length > max - 200 && <p className="text-[11px] text-slate-500 text-right mt-0.5">{text.length.toLocaleString('en-IN')} / {max.toLocaleString('en-IN')}</p>}
                    </div>
                </div>
            )}
        </>
    );
}
