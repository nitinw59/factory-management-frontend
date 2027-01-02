// Deliveries — /v3/purchasing/deliveries (2 Jan 2027, migration 145): PO lines still to come from suppliers, the overdue ones first.
// Purchasing calls a supplier once: tick its lines → New date (with a reason), or short-close a line. The stores see their own items,
// without prices, and ask purchase about a line; a new date or an answer closes the question. The ordered date is kept.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, MessageCircleQuestion, Phone } from 'lucide-react';
import { purchasingApi } from '../api/purchasingApi';
import { apiError } from '../api/mastersApi';
import { useV3Live } from '../live';
import Modal from '../../shared/Modal';
import { PageHeader, SearchInput, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, fmtQty } from '../components/ui';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { PoLineDecision } from './bomDrop';

const KIND = { FABRIC: 'Fabric', TRIM: 'Trims', STORE: 'Store items' };
const SHOW = [
    ['overdue', 'Overdue', l => l.days_overdue > 0],
    ['week', 'Due in 7 days', l => l.due_in != null && l.due_in >= 0 && l.due_in <= 7],
    ['asked', 'Store asks', l => l.ask && !l.ask.answered_at],
    ['all', 'All to come', () => true],
];
const DATE_REASONS = ['Supplier is late with production', 'In transit', 'Supplier waits for payment', 'Supplier says delivered — checking'];
const ANSWERS = ['Supplier says it is on the way', 'Calling the supplier today', 'Check the gate / receiving area — supplier says delivered'];
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
const todayIst = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const Picks = ({ list, value, onPick }) => (
    <div className="flex flex-wrap gap-1.5">{list.map(r => (
        <button key={r} type="button" onClick={() => onPick(r)} className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${value === r ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{r}</button>))}</div>
);

// New date / Ask purchase / Answer — one dialog: mode + the lines it is about.
function LineDialog({ mode, lines, onClose, onDone }) {
    const [date, setDate] = useState('');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const today = todayIst();
    const ids = lines.map(l => l.id);
    const T = {
        date: { title: "Supplier's new date", label: 'Reason', need: true, button: 'Save new date', run: () => purchasingApi.deliveryDate(ids, date, text.trim()) },
        ask: { title: 'Ask purchase', label: 'Note (optional)', need: false, button: 'Ask purchase', run: () => purchasingApi.deliveryAsk(ids, text.trim()) },
        answer: { title: 'Answer the store', label: 'Answer', need: true, button: 'Send answer', run: () => purchasingApi.deliveryAnswer(lines[0].ask.ask_id, text.trim()) },
    }[mode];
    const missing = mode === 'date' && !date ? 'Pick the new date' : mode === 'date' && date < today ? 'The new date must be today or later' : T.need && !text.trim() ? `${T.label} needed` : '';
    const go = async () => { setBusy(true); setError(''); try { await T.run(); onDone(); } catch (err) { setError(apiError(err, 'Not saved.')); setBusy(false); } };
    return (
        <Modal title={T.title} onClose={onClose}>
            <div className="space-y-3">
                <ul className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 text-sm">
                    {lines.map(l => <li key={l.id} className="px-3 py-1.5"><b>{l.label}</b> <span className="text-slate-500">{fmtQty(l.open)} {l.purchase_uom} · {l.po_no} line {l.line_no} · due {fmtDate(l.due) || '—'}</span></li>)}
                </ul>
                {mode === 'answer' && lines[0].ask.note && <p className="text-sm text-slate-700">{lines[0].ask.asked_by || 'The store'}: “{lines[0].ask.note}”</p>}
                {mode === 'date' && <Field label="New date *" hint="The ordered date stays on the PO. To change the PO itself, revise it."><input className={inputCls} type="date" min={today} value={date} onChange={e => setDate(e.target.value)} /></Field>}
                {mode !== 'ask' && <Picks list={mode === 'date' ? DATE_REASONS : ANSWERS} value={text} onPick={setText} />}
                <Field label={`${T.label}${T.need ? ' *' : ''}`}><textarea className={inputCls} rows={2} maxLength={500} value={text} onChange={e => setText(e.target.value)} placeholder={mode === 'ask' ? 'e.g. cutting needs it on Monday' : ''} /></Field>
                <ErrorBox text={error} />
                <div className="flex items-center justify-end gap-2">{missing && <span className="text-xs font-semibold text-amber-800">{missing}</span>}
                    <SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={busy || Boolean(missing)} onClick={go}>{T.button}</PrimaryButton></div>
            </div>
        </Modal>
    );
}

export default function DeliveriesPage() {
    const [params, setParams] = useSearchParams();
    const show = SHOW.some(([k]) => k === params.get('show')) ? params.get('show') : 'overdue';
    const order = params.get('order') || '';   // a sales order id, 'none' = no order waits for the line, '' = all
    const setParam = (k, v) => { setTicked(new Set()); setParams(p => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true }); };
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [kind, setKind] = useState('');
    const [q, setQ] = useState('');
    const [ticked, setTicked] = useState(() => new Set());
    const [dialog, setDialog] = useState(null);   // { mode, lines }
    const [closing, setClosing] = useState(null);
    const load = useCallback(() => purchasingApi.deliveries().then(r => { setD(r.data); setError(''); }).catch(err => setError(apiError(err, 'Failed to load the deliveries.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load, true, { minGapMs: 15 * 1000 });

    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const searched = useMemo(() => (d?.lines || []).filter(l => (!kind || l.kind === kind)
        && words.every(w => `${l.label} ${l.type_name || ''} ${l.po_no} ${l.supplier} ${l.orders.map(o => o.order_no).join(' ')}`.toLowerCase().includes(w))), [d, kind, q]);   // eslint-disable-line react-hooks/exhaustive-deps
    const waits = (l, o) => !o || (o === 'none' ? l.orders.length === 0 : l.orders.some(x => x.id === o));
    const inScope = searched.filter(l => waits(l, order));
    const inShow = SHOW.find(([k]) => k === show)[2];
    const rows = inScope.filter(inShow);
    // every order an open line waits for; the number is its lines under the chosen button
    const orderList = useMemo(() => [...new Map((d?.lines || []).flatMap(l => l.orders.map(o => [o.id, o.order_no])))].map(([id, no]) => ({ id, no })).sort((a, b) => a.no.localeCompare(b.no)), [d]);
    const countFor = (o) => searched.filter(l => waits(l, o) && inShow(l)).length;
    // suppliers with the longest overdue line first
    const groups = useMemo(() => {
        const by = new Map();
        for (const l of rows) { if (!by.has(l.supplier_id)) by.set(l.supplier_id, { id: l.supplier_id, name: l.supplier, contact: l.contact_person, phone: l.phone, lines: [] }); by.get(l.supplier_id).lines.push(l); }
        return [...by.values()].map(g => ({ ...g, worst: Math.max(...g.lines.map(l => l.days_overdue)), lines: g.lines.sort((a, b) => b.days_overdue - a.days_overdue || String(a.due || '9999').localeCompare(String(b.due || '9999'))) }))
            .sort((a, b) => b.worst - a.worst || a.name.localeCompare(b.name));
    }, [d, kind, q, show, order]);   // eslint-disable-line react-hooks/exhaustive-deps

    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    const act = d.ready && (d.manage ? 'date' : d.ask ? 'ask' : null);
    // the store can't ask twice before purchase has answered
    const tickable = (l) => act === 'date' || !(l.ask && !l.ask.answered_at);
    const pickedOf = (g) => g.lines.filter(l => ticked.has(l.id) && tickable(l));
    const toggle = (ids, on) => setTicked(s => { const n = new Set(s); ids.forEach(i => (on ? n.add(i) : n.delete(i))); return n; });
    const done = () => { setDialog(null); setClosing(null); setTicked(new Set()); load(); };
    const th = 'px-3 py-2 text-left text-xs font-bold text-slate-500', td = 'px-3 py-2 align-top';
    const link = 'text-xs font-bold text-indigo-700 hover:underline whitespace-nowrap';
    const late = rows.filter(l => l.days_overdue > 0).length;

    return (
        <div>
            <PageHeader title="Deliveries" subtitle={d.manage ? 'What suppliers still owe. Call a supplier, tick its lines and give the new date, or short-close what will not come.'
                : 'What suppliers still owe your store. Purchase calls the supplier; ask them about a line here.'} />
            <ErrorBox text={error} />
            {!d.ready && <p className="mb-3 text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">New dates and questions need database migration 145.</p>}
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {SHOW.map(([k, label, f]) => { const n = inScope.filter(f).length; const on = show === k; return (
                    <button key={k} type="button" aria-pressed={on} onClick={() => setParam('show', k === 'overdue' ? '' : k)}
                        className={`px-3 py-1.5 rounded-full border text-sm font-bold whitespace-nowrap ${on ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300 hover:border-slate-500'}`}>{label} <span className={`tabular-nums ${on ? '' : n && (k === 'overdue' || k === 'asked') ? 'text-rose-700' : 'text-slate-500'}`}>{n}</span></button>); })}
                {d.kinds.length > 1 && <select aria-label="Kind" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={kind} onChange={e => setKind(e.target.value)}>
                    <option value="">{d.kinds.length === 3 ? 'Fabric, trims and store items' : 'Trims and store items'}</option>{d.kinds.map(k => <option key={k} value={k}>{KIND[k]}</option>)}</select>}
                <select aria-label="Orders waiting" className={`px-2 py-1.5 text-sm border rounded-lg bg-white ${order ? 'border-indigo-600 font-bold text-indigo-800' : 'border-slate-300'}`} value={order} onChange={e => setParam('order', e.target.value)}>
                    <option value="">All orders waiting</option>
                    {orderList.map(o => <option key={o.id} value={o.id}>{o.no} ({countFor(o.id)})</option>)}
                    <option value="none">No order waiting ({countFor('none')})</option>
                    {order && order !== 'none' && !orderList.some(o => o.id === order) && <option value={order}>This order: nothing to come</option>}
                </select>
                <div className="ml-auto"><SearchInput value={q} onChange={setQ} placeholder="Item, PO, supplier, order" /></div>
            </div>
            {groups.length === 0 && <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6 text-center">{q || kind || order ? 'Nothing matches.' : show === 'overdue' ? 'Nothing is past its delivery date.' : 'Nothing here.'}</p>}
            <div className="space-y-4">
                {groups.map(g => { const picked = pickedOf(g); const can = g.lines.filter(tickable); const all = can.length > 0 && can.every(l => ticked.has(l.id)); return (
                    <section key={g.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <header className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 border-b border-slate-200 bg-slate-50">
                            <h2 className="font-black text-slate-900">{g.name}</h2>
                            {d.manage && (g.phone || g.contact) && <span className="text-sm text-slate-600 inline-flex items-center gap-1"><Phone size={13} />{g.contact} {g.phone && <a href={`tel:${g.phone}`} className="font-semibold text-indigo-700 hover:underline">{g.phone}</a>}</span>}
                            <span className="text-sm text-slate-600">{g.lines.length} line{g.lines.length === 1 ? '' : 's'}{g.worst > 0 && <> · <b className="text-rose-700">up to {days(g.worst)} overdue</b></>}</span>
                            {act && <span className="ml-auto"><SecondaryButton disabled={!picked.length} onClick={() => setDialog({ mode: act, lines: picked })} title={picked.length ? undefined : 'Tick the lines first'}>
                                {act === 'date' ? <CalendarClock size={14} /> : <MessageCircleQuestion size={14} />} {act === 'date' ? 'New date' : 'Ask purchase'}{picked.length ? ` for ${picked.length} line${picked.length === 1 ? '' : 's'}` : ''}</SecondaryButton></span>}
                        </header>
                        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[980px] table-fixed">
                            <colgroup><col className="w-10" /><col /><col className="w-36" /><col className="w-28" /><col className="w-36" /><col className="w-36" /><col className="w-52" />{d.manage && <col className="w-28" />}</colgroup>
                            <thead><tr><th className={th}>{act && <input type="checkbox" aria-label={`Tick all lines of ${g.name}`} checked={all} disabled={!can.length} onChange={() => toggle(can.map(l => l.id), !all)} />}</th>
                                <th className={th}>Item</th><th className={th}>PO</th><th className={`${th} text-right`}>Still to come</th><th className={th}>Due</th><th className={th}>Orders waiting</th><th className={th}>Store and purchase</th>{d.manage && <th className={th} />}</tr></thead>
                            <tbody>{g.lines.map(l => { const last = l.dates[0]; const waiting = l.ask && !l.ask.answered_at; return (
                                <tr key={l.id} className="border-t border-slate-100">
                                    <td className={td}>{act && <input type="checkbox" aria-label={`Tick ${l.label}`} checked={ticked.has(l.id) && tickable(l)} disabled={!tickable(l)} title={tickable(l) ? undefined : 'Purchase has been asked already'} onChange={() => toggle([l.id], !ticked.has(l.id))} />}</td>
                                    <td className={`${td} break-words`}><b className="text-slate-800">{l.label}</b>{l.type_name && <span className="block text-xs text-slate-500">{l.type_name}</span>}</td>
                                    <td className={td}><Link to={d.manage || d.kinds.includes('TRIM') ? `/v3/purchasing/orders/${l.po_id}` : `/v3/purchasing/receive/${l.po_id}`} className="font-semibold text-indigo-700 hover:underline whitespace-nowrap">{l.po_no}</Link><span className="block text-xs text-slate-500">line {l.line_no}</span></td>
                                    <td className={`${td} text-right tabular-nums`}><b>{fmtQty(l.open)}</b> {l.purchase_uom}{l.received > 0 && <span className="block text-xs text-slate-500">{fmtQty(l.received)} of {fmtQty(l.qty)} in</span>}</td>
                                    <td className={td}><span className="whitespace-nowrap">{fmtDate(l.due) || 'no date'}</span>{l.days_overdue > 0 && <b className="block text-rose-700">{days(l.days_overdue)} overdue</b>}
                                        {l.new_date && l.new_date !== l.ordered_date && <span className="block text-xs text-slate-500">ordered for {fmtDate(l.ordered_date)}{l.dates.length > 1 ? ` · moved ${l.dates.length} times` : ''}</span>}
                                        {l.grn_waiting && <span className="block text-xs font-semibold text-emerald-700">{l.grn_waiting} waits for approval</span>}</td>
                                    <td className={td}>{l.orders.length === 0 ? <span className="text-slate-500">none</span> : l.orders.map(o => <span key={o.id} className="block"><Link to={`/v3/planning/orders/${o.id}`} className={`text-indigo-700 hover:underline whitespace-nowrap ${o.id === order ? 'font-bold' : ''}`}>{o.order_no}</Link></span>)}</td>
                                    <td className={`${td} text-xs text-slate-700 break-words`}>
                                        {waiting && <p className="font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-1.5 py-1">{l.ask.asked_by || 'Store'} asked {fmtDate(l.ask.asked_on)}{l.ask.note ? `: “${l.ask.note}”` : ''}{d.manage && d.ready && <button type="button" onClick={() => setDialog({ mode: 'answer', lines: [l] })} className={`${link} block mt-0.5`}>Answer</button>}</p>}
                                        {last && <p>{last.by || 'Purchase'}: {last.reason}</p>}
                                        {l.ask?.answered_at && !l.ask.answer.startsWith('New date') && <p>{l.ask.answered_by || 'Purchase'}: {l.ask.answer}</p>}
                                        {!waiting && !last && !l.ask && <span className="text-slate-400">—</span>}</td>
                                    {d.manage && <td className={`${td} text-right`}>{l.can_short_close ? <button type="button" className={link} onClick={() => setClosing(l)}>Short-close</button>
                                        : l.status === 'ISSUED' && <Link to={`/v3/purchasing/orders/${l.po_id}`} className={link} title="Nothing received yet: change or cancel the purchase order">Change the PO</Link>}</td>}
                                </tr>); })}</tbody>
                        </table></div>
                    </section>); })}
            </div>
            {rows.length > 0 && <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800">Total · {rows.length} line{rows.length === 1 ? '' : 's'} on {new Set(rows.map(l => l.po_id)).size} POs · {groups.length} supplier{groups.length === 1 ? '' : 's'} · {late} overdue</p>}
            {dialog && <LineDialog {...dialog} onClose={() => setDialog(null)} onDone={done} />}
            {closing && <PoLineDecision mode="SHORT" line={{ ...closing, po_line_id: closing.id }} onClose={() => setClosing(null)} onDone={done} />}
        </div>
    );
}
