// The deliveries pop-up (2 Jan 2027, migration 145; owner: "some ping to purchase manager or how would store manager know passed
// delivery dates"). Mounted once in the 3.0 office layout. The server decides who gets what:
//   purchase manager — PO lines that became overdue since they last closed this (once per passed date), and the store's questions;
//   stores           — the supplier's new dates and purchase's answers for their own items.
// "Got it" or opening Deliveries closes it until something new happens. Not on Deliveries itself: the page shows it all.
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Truck, X } from 'lucide-react';
import { purchasingApi } from '../api/purchasingApi';
import { useV3Access } from '../V3Access';
import { useV3Live, useV3Message } from '../live';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { fmtQty } from './ui';

const PAGE = '/v3/purchasing/deliveries';
const LINES = 4;   // the longest overdue; the page has them all

export default function DeliveryPopup() {
    const { me } = useV3Access();
    const on = Boolean(me?.menu?.['purchasing.deliveries']);
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const [d, setD] = useState(null);
    const load = useCallback(() => purchasingApi.deliveryPopup().then(r => setD(r.data)).catch(() => {}), []);
    useEffect(() => { if (on) load(); }, [on, load]);
    useV3Message((m) => { if (m?.type === 'V3_DELIVERY') load(); }, on);
    useV3Live(load, on, { minGapMs: 5 * 60 * 1000 });   // the next morning's overdue lines come with any change

    const n = d ? d.overdue.total + d.asks.length + d.news.length : 0;
    if (!on || !n || pathname === PAGE) return null;
    const close = () => { const { at } = d; setD(null); purchasingApi.deliveryPopupSeen(at).catch(() => {}); };
    const open = (show) => { close(); navigate(`${PAGE}${show ? `?show=${show}` : ''}`); };
    const row = 'px-3 py-2 border-t border-slate-100 text-sm text-slate-800';
    return (
        <div role="dialog" aria-label="Deliveries" className="fixed top-16 right-5 z-40 w-[min(400px,calc(100vw-2.5rem))] max-h-[min(560px,calc(100vh-8rem))] flex flex-col overflow-hidden rounded-2xl border border-rose-300 bg-white shadow-2xl">
            <div className="flex items-center gap-2 px-4 py-2.5 bg-rose-600 text-white">
                <Truck size={17} /><p className="font-black">Deliveries</p>
                <button type="button" onClick={close} aria-label="Close" className="ml-auto p-1 rounded hover:bg-rose-700"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto">
                {d.asks.length > 0 && <p className="px-3 pt-2.5 pb-1 text-xs font-black text-slate-500">THE STORE ASKS · {d.asks.length}</p>}
                {d.asks.map(a => (
                    <div key={a.id} className={row}><b>{a.label}</b>{a.note && <span className="block">“{a.note}”</span>}
                        <span className="block text-xs text-slate-500">{a.by || 'Store'} · {a.po_no} line {a.line_no} · {a.supplier}</span></div>
                ))}
                {d.overdue.total > 0 && <p className="px-3 pt-2.5 pb-1 text-xs font-black text-slate-500">{d.overdue.first ? 'PAST THEIR DELIVERY DATE' : 'NEWLY PAST THEIR DELIVERY DATE'} · {d.overdue.total} {d.overdue.total === 1 ? 'LINE' : 'LINES'}</p>}
                {d.overdue.lines.slice(0, LINES).map(l => (
                    <div key={l.id} className={row}><b>{l.label}</b> <span className="whitespace-nowrap">{fmtQty(l.open)} {l.purchase_uom}</span>
                        <span className="block text-xs text-slate-500"><b className="text-rose-700">{l.days} day{l.days === 1 ? '' : 's'} overdue</b> · {l.supplier} · {l.po_no}</span></div>
                ))}
                {d.overdue.total > LINES && <p className={`${row} text-slate-500`}>and {d.overdue.total - LINES} more</p>}
                {d.news.length > 0 && <p className="px-3 pt-2.5 pb-1 text-xs font-black text-slate-500">FROM PURCHASE · {d.news.length}</p>}
                {d.news.map((x, i) => (
                    <div key={`${x.what}:${x.po_line_id}:${i}`} className={row}><b>{x.label}</b>
                        {x.what === 'DATE' ? <span className="block">New date <b>{fmtDate(x.date)}</b> (was {fmtDate(x.was)}) — {x.text}</span> : <span className="block">“{x.text}”</span>}
                        <span className="block text-xs text-slate-500">{x.by || 'Purchase'} · {x.po_no} line {x.line_no} · {x.supplier}</span></div>
                ))}
            </div>
            <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-slate-200">
                <button type="button" onClick={close} className="px-3 py-1.5 text-sm font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50">Got it</button>
                <button type="button" onClick={() => open(d.asks.length ? 'asked' : d.overdue.total ? '' : 'all')} className="px-3 py-1.5 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700">Open deliveries</button>
            </div>
        </div>
    );
}
