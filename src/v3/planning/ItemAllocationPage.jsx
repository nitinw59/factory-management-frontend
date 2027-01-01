// One item: its stock, every approved order that needs it (earliest ship date
// first) with allocate / release, what is coming in, and one history of stock
// moves and reservations.
// 9 Dec 2026 (stock position item page, phases 1–2): a plain verdict line, On PO / Requested tiles, issued / needed-by /
// trim order columns with a totals row, shipped / closed orders apart (not counted), the open POs and requisitions
// behind "incoming", and stock moves + reservations as one timeline in Indian date format.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { planningApi } from '../api/planningApi';
import { apiError } from '../api/mastersApi';
import { SecondaryButton, ErrorBox, Loading } from '../components/ui';
import SalesOrderStatusBadge, { fmtDate, todayLocal } from '../salesOrders/SalesOrderStatusBadge';
import AllocateModal from './AllocateModal';
import RollAssignModal from './RollAssignModal';

const fmt = (n, uom) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 3 });
const signed = (n, uom) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n), uom)}`;
// '7 Dec 2026, 10:07' in factory time (toLocaleString() alone printed 12/7/2026 — read as 12 July)
const fmtWhen = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : '—');
const shortNo = (no) => String(no || '').split('/').pop();
const sum = (list, f) => list.reduce((n, x) => n + (Number(f(x)) || 0), 0);

const STOCK_KIND = { OPENING: 'Opening stock', GRN: 'Received (GRN)', ISSUE: 'Issued to production', RETURN: 'Returned from production', ADJUSTMENT: 'Adjusted', SUPPLIER_RETURN: 'Returned to supplier' };
const ALLOC_ACTION = { ALLOCATE: 'Reserved', RELEASE: 'Released', AUTO_RELEASE: 'Released automatically', ISSUE: 'Reservation used by an issue', ISSUE_RETURN: 'Reserved again (return)' };
const ALLOC_SIGN = { ALLOCATE: 1, ISSUE_RETURN: 1, RELEASE: -1, AUTO_RELEASE: -1, ISSUE: -1 };
const REF_LINK = { GRN: (id) => `/v3/purchasing/grns/${id}`, MATERIAL_ISSUE: (id) => `/v3/material-issue/issues/${id}`, TRIM_KIT: (id) => `/v3/trim-orders/${id}`, RETURN_NOTE: (id) => `/v3/purchasing/return-notes/${id}` };
const REF_LABEL = { GRN: 'GRN', MATERIAL_ISSUE: 'Issue slip', TRIM_KIT: 'Trim order', RETURN_NOTE: 'Return note' };

const th = 'px-3 py-2.5';
const td = 'px-3 py-2';

export default function ItemAllocationPage() {
    const { kind, itemId } = useParams();
    const [data, setData] = useState(null);
    const [canPlan, setCanPlan] = useState(false);
    const [target, setTarget] = useState(null);
    const [rolls, setRolls] = useState(null);   // fabric: whole rolls (19 Oct 2026)
    const [error, setError] = useState('');

    const load = useCallback(() => planningApi.positionItem(kind, itemId).then(res => setData(res.data))
        .catch(err => setError(apiError(err, 'Failed to load.'))), [kind, itemId]);
    useEffect(() => {
        load();
        // Allocating is the store's (19 Oct 2026): the trim store for trims, the fabric store for fabric.
        planningApi.permissions().then(res => setCanPlan((res.data.alloc_kinds || []).includes(String(kind).toUpperCase()))).catch(() => {});
    }, [load, kind]);

    if (!data) return <div>{error ? <ErrorBox text={error} /> : <Loading />}</div>;
    const { item, stock } = data;
    const u = item.uom;
    const active = data.orders.filter(o => o.active);
    const closed = data.orders.filter(o => !o.active);
    const lines = data.incoming_lines || [];
    const onPo = sum(lines.filter(l => l.type === 'PO'), l => l.open);
    const requested = sum(lines.filter(l => l.type === 'PR'), l => l.open);
    const stillNeeded = sum(active, o => o.open);
    const today = todayLocal();
    const open = (mode, o) => (item.kind === 'FABRIC'
        ? setRolls({ orderId: o.id, orderNo: o.order_no, itemId: item.id, label: item.label })
        : setTarget({ mode, orderId: o.id, orderNo: o.order_no, kind: item.kind, itemId: item.id, label: item.label, uom: item.uom, open: o.open, overRoom: o.over_room, allocated: o.allocated, free: stock.free }));
    const showBought = item.purchase_uom && (item.purchase_uom !== u || Number(item.usage_per_purchase_uom) !== 1);
    const masterLink = item.kind === 'TRIM' ? `/v3/masters/trim-items?q=${encodeURIComponent(item.code || '')}` : '/v3/masters/fabric-items';

    const tiles = [
        ['On hand', stock.on_hand, 'text-slate-900'],
        ['Allocated', stock.allocated, 'text-slate-900'],
        ['Free', stock.free, stock.free < 0 ? 'text-rose-700' : 'text-emerald-700'],
        ['Still needed', stillNeeded, stillNeeded > 0 ? 'text-rose-700' : 'text-slate-900'],
        ['On PO', onPo, 'text-slate-900'],
        ['Requested', requested, 'text-slate-900'],
    ];

    return (
        <div>
            <h1 className="text-2xl font-black text-slate-900">{item.label}</h1>
            <p className="text-sm text-slate-500 mb-4 flex flex-wrap gap-x-2 gap-y-1 items-center">
                <span>{item.type_name} · {u}{showBought ? ` · bought in ${item.purchase_uom} of ${fmt(item.usage_per_purchase_uom, u)} ${u}` : ''}</span>
                <span>· Last received <b className="text-slate-700">{item.last_in ? fmtDate(item.last_in) : 'never'}</b></span>
                <span>· Last issued <b className="text-slate-700">{item.last_issue ? fmtDate(item.last_issue) : 'never'}</b></span>
                {item.is_active === false && <span className="text-[11px] font-black px-2 py-0.5 rounded border bg-slate-100 text-slate-600 border-slate-300">Inactive</span>}
                <span className="ml-auto flex gap-3 text-xs font-semibold">
                    <Link to={masterLink} className="text-indigo-700 hover:underline">Item master</Link>
                    <a href="#history" className="text-indigo-700 hover:underline">Stock history ↓</a>
                </span>
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 mb-3">
                {tiles.map(([label, v, cls]) => (
                    <div key={label} className="bg-white border border-slate-200 rounded-xl p-3">
                        <p className="text-xs font-bold text-slate-500">{label}</p>
                        <p className={`text-xl font-black tabular-nums ${cls}`}>{fmt(v, u)} <span className="text-xs font-normal text-slate-500">{u}</span></p>
                    </div>
                ))}
            </div>
            <Verdict data={data} active={active} onPo={onPo} requested={requested} stillNeeded={stillNeeded} />
            {stock.free < 0 && <p className="mb-3 text-sm font-semibold text-rose-700">More is allocated than is on hand (stock went down after allocating). Release from the orders that can wait.</p>}

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
                <table className="w-full text-sm min-w-[1100px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <tr className="text-right"><th className={`${th} text-left`}>Order</th><th className={`${th} text-left`}>Ship</th><th className={`${th} text-left`}>Needed by</th>
                            <th className={th}>Required</th><th className={th}>Allocated</th><th className={th}>Issued</th><th className={th}>Still needed</th><th className={`${th} text-left`}>Covered by</th>
                            {item.kind === 'TRIM' && <th className={`${th} text-left`}>Trim orders</th>}<th className={`${th} w-28`} /></tr>
                    </thead>
                    <tbody>
                        {active.length === 0 && <tr><td colSpan={10} className="px-4 py-6 text-center text-slate-400">No approved order needs this item.</td></tr>}
                        {active.map(o => {
                            const shipPassed = o.ship_date && o.ship_date < today && (o.allocated > 0 || o.open > 0);
                            const needLate = o.needed_by && o.needed_by < today && o.open > 0;
                            return (
                                <tr key={o.id} className="border-t border-slate-100 text-right tabular-nums align-top">
                                    <td className={`${td} text-left`}><Link to={`/v3/planning/orders/${o.id}`} className="font-semibold text-indigo-700 hover:underline whitespace-nowrap">{o.order_no}</Link>
                                        <span className="block text-xs text-slate-500">{o.customer_name}</span></td>
                                    <td className={`${td} text-left whitespace-nowrap`}>{fmtDate(o.ship_date)}
                                        {shipPassed && <span className="block text-[11px] font-bold text-amber-700">{o.issued > 0 ? 'ship date passed' : 'passed · nothing issued'}</span>}</td>
                                    <td className={`${td} text-left whitespace-nowrap ${needLate ? 'font-bold text-rose-700' : ''}`}>{o.open > 0 ? fmtDate(o.needed_by) : '—'}</td>
                                    <td className={td}>{fmt(o.required, u)}</td>
                                    <td className={td}>{fmt(o.allocated, u)}</td>
                                    <td className={td}>{o.issued > 0 ? fmt(o.issued, u) : '—'}</td>
                                    <td className={`${td} font-bold ${o.open > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{o.open > 0 ? fmt(o.open, u) : 'covered'}</td>
                                    <td className={`${td} text-xs text-left whitespace-nowrap`}><CoveredBy o={o} u={u} /></td>
                                    {item.kind === 'TRIM' && <td className={`${td} text-xs text-left`}><TrimOrders list={o.trim_orders} u={u} max={2} /></td>}
                                    <td className={td}>
                                        {canPlan && <span className="flex flex-col items-end gap-1.5">
                                            {item.kind === 'FABRIC'
                                                ? (o.open > 0 || o.allocated > 0) && <SecondaryButton onClick={() => open('rolls', o)}>{o.open > 0 ? 'Assign rolls' : 'Rolls'}</SecondaryButton>
                                                : <>
                                                    {o.open > 0 && <SecondaryButton onClick={() => open('allocate', o)}>Allocate</SecondaryButton>}
                                                    {o.allocated > 0 && <SecondaryButton onClick={() => open('release', o)}>Release</SecondaryButton>}
                                                </>}
                                        </span>}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                    {active.length > 0 && (
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-right tabular-nums">
                            <td className={`${td} text-left`} colSpan={3}>Total · {active.length} order{active.length === 1 ? '' : 's'}</td>
                            <td className={td}>{fmt(sum(active, o => o.required), u)}</td>
                            <td className={td}>{fmt(sum(active, o => o.allocated), u)}</td>
                            <td className={td}>{fmt(sum(active, o => o.issued), u)}</td>
                            <td className={`${td} ${stillNeeded > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{fmt(stillNeeded, u)}</td>
                            <td className={`${td} text-left`}>{sum(active, o => o.to_raise) > 0 ? <span className="text-amber-700">{fmt(sum(active, o => o.to_raise), u)} to raise</span> : ''}</td>
                            {item.kind === 'TRIM' && <td className={`${td} text-left`}>{(() => { const n = sum(active, o => sum(o.trim_orders || [], t => t.to_issue)); return n > 0 ? `${fmt(n, u)} to hand` : ''; })()}</td>}
                            <td />
                        </tr></tfoot>
                    )}
                </table>
            </div>

            {closed.length > 0 && <ClosedOrders list={closed} item={item} />}

            {data.samples?.length > 0 && (
                <div className="bg-white border border-violet-200 rounded-xl overflow-x-auto mb-4">
                    <p className="px-4 pt-3 text-sm font-bold text-violet-900">For planned samples <span className="font-normal text-slate-500">— issued to sampling from free stock, never allocated (the buy list buys for them)</span></p>
                    <table className="w-full text-sm min-w-[760px]">
                        <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <tr className="text-right"><th className="px-4 py-2 text-left">Order</th><th className="px-4 py-2 text-left">Samples</th><th className="px-4 py-2 text-left">Needed by</th>
                                <th className="px-4 py-2">Needs</th><th className="px-4 py-2">Issued</th><th className="px-4 py-2">Still needed</th><th className="px-4 py-2 text-left">Covered by</th></tr>
                        </thead>
                        <tbody>{data.samples.map(o => (
                            <tr key={o.order_id} className="border-t border-slate-100 text-right tabular-nums align-top">
                                <td className="px-4 py-2 text-left"><Link to={`/v3/sales-orders/${o.order_id}?tab=samples`} className="font-semibold text-indigo-700 hover:underline">{o.order_no}</Link><span className="block text-xs text-slate-500">{o.customer_name}</span></td>
                                <td className="px-4 py-2 text-left text-xs text-slate-600 max-w-[260px]">{o.for}</td>
                                <td className="px-4 py-2 text-left whitespace-nowrap">{fmtDate(o.needed_by)}</td>
                                <td className="px-4 py-2">{fmt(o.required, u)}</td>
                                <td className="px-4 py-2">{o.issued > 0 ? fmt(o.issued, u) : '—'}</td>
                                <td className="px-4 py-2 font-bold">{fmt(o.open, u)}</td>
                                <td className="px-4 py-2 text-xs text-left"><CoveredBy o={o} u={u} /></td>
                            </tr>
                        ))}</tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-right tabular-nums">
                            <td className="px-4 py-2 text-left" colSpan={3}>Total · {data.samples.length} order(s)</td>
                            <td className="px-4 py-2">{fmt(sum(data.samples, o => o.required), u)}</td>
                            <td className="px-4 py-2">{fmt(sum(data.samples, o => o.issued), u)}</td>
                            <td className="px-4 py-2">{fmt(sum(data.samples, o => o.open), u)}</td>
                            <td className="px-4 py-2 text-left text-amber-700">{fmt(sum(data.samples, o => o.to_raise), u)} to raise</td></tr></tfoot>
                    </table>
                </div>
            )}

            {lines.length > 0 && <Incoming lines={lines} u={u} />}

            <History data={data} item={item} />

            {rolls && <RollAssignModal target={rolls} canAssign={canPlan} onClose={() => setRolls(null)} onDone={(msg) => { setRolls(null); load(); window.alert(msg); }} />}
            {target && <AllocateModal target={target} onClose={() => setTarget(null)} onDone={() => { setTarget(null); load(); }} />}
        </div>
    );
}

// One plain sentence: where the stock on hand is and what is still missing.
function Verdict({ data, active, onPo, requested, stillNeeded }) {
    const { stock, item } = data;
    const u = item.uom;
    const holders = active.filter(o => o.allocated > 0);
    const canTake = sum(active, o => o.from_stock);
    const toRaise = sum(active, o => o.to_raise);
    const parts = [];
    parts.push(<><b>{fmt(stock.on_hand, u)} {u}</b> on hand</>);
    if (stock.allocated > 0) {
        parts.push(<>: <b>{fmt(stock.allocated, u)}</b> reserved{holders.length === 1 ? <> for {shortNo(holders[0].order_no) ? `SO ${shortNo(holders[0].order_no)}` : ''}</> : holders.length > 1 ? <> for {holders.length} orders</> : ''}</>);
    }
    if (stock.free > 0) {
        parts.push(<>; <b className="text-emerald-700">{fmt(stock.free, u)}</b> free</>);
        parts.push(canTake > 0
            ? <>, of which <b>{fmt(canTake, u)}</b> can go to orders still short ({item.kind === 'FABRIC' ? 'Assign rolls' : 'Allocate'})</>
            : stillNeeded > 0 ? <> but the orders still short are covered by POs / requisitions</> : <> and no open order needs it</>);
    }
    parts.push('.');
    const tail = [];
    if (stillNeeded > 0) tail.push(<><b className="text-rose-700">{fmt(stillNeeded, u)}</b> still needed</>);
    if (onPo > 0) tail.push(<><b>{fmt(onPo, u)}</b> on PO</>);
    if (requested > 0) tail.push(<><b>{fmt(requested, u)}</b> requested</>);
    if (toRaise > 0) tail.push(<><b className="text-amber-700">{fmt(toRaise, u)}</b> still to raise</>);
    return (
        <p className="mb-4 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {parts.map((p, i) => <span key={i}>{p}</span>)}
            {tail.length > 0 && <> {tail.map((t, i) => <span key={i}>{i ? ' · ' : ''}{t}</span>)}.</>}
        </p>
    );
}

function CoveredBy({ o, u }) {
    return (
        <>
            {o.from_stock > 0 && <p className="text-emerald-700">{fmt(o.from_stock, u)} free stock</p>}
            {o.pr_approved > 0 && <p>{fmt(o.pr_approved, u)} on order</p>}
            {o.pr_pending > 0 && <p>{fmt(o.pr_pending, u)} requested</p>}
            {o.to_raise > 0 && <p className="font-bold text-amber-700">{fmt(o.to_raise, u)} to raise</p>}
        </>
    );
}

// An order's trim orders on this item: the open ones with what is still to hand over, the rest counted.
function TrimOrders({ list, u, max = 3 }) {
    if (!list?.length) return <span className="text-slate-400">—</span>;
    const openOnes = list.filter(t => t.to_issue > 0);
    const done = list.length - openOnes.length;
    return (
        <span className="flex flex-wrap gap-1 max-w-[220px]">
            {openOnes.slice(0, max).map(t => (
                <Link key={t.id} to={`/v3/trim-orders/${t.id}`} title={`${t.no} · ${t.status} · ${fmt(t.qty, u)} ordered, ${fmt(t.issued, u)} handed`}
                    className="px-1.5 py-0.5 rounded border border-indigo-200 bg-indigo-50 text-indigo-800 font-semibold hover:underline whitespace-nowrap">TO {shortNo(t.no)} · {fmt(t.to_issue, u)}</Link>
            ))}
            {openOnes.length > max && <span className="text-slate-500" title={openOnes.slice(max).map(t => `${t.no} · ${fmt(t.to_issue, u)}`).join('\n')}>+{openOnes.length - max} more ({fmt(sum(openOnes.slice(max), t => t.to_issue), u)})</span>}
            {done > 0 && <span className="text-slate-400">{done} handed</span>}
        </span>
    );
}

// Shipped / closed orders: not counted above; shown so a leftover reservation or open trim order is seen.
function ClosedOrders({ list, item }) {
    const u = item.uom;
    const leftovers = list.filter(o => o.allocated > 0 || (o.trim_orders || []).some(t => t.to_issue > 0));
    const [show, setShow] = useState(leftovers.length > 0);
    return (
        <div className="bg-white border border-slate-200 rounded-xl mb-4">
            <button type="button" onClick={() => setShow(s => !s)} className="w-full text-left px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 rounded-xl">
                {show ? '▾' : '▸'} {list.length} shipped / closed order{list.length === 1 ? '' : 's'} <span className="font-normal text-slate-500">— not counted in the figures above; they need nothing more</span>
                {leftovers.length > 0 && <span className="ml-2 text-amber-700">· {leftovers.length} still {leftovers.length === 1 ? 'has' : 'have'} something open</span>}
            </button>
            {show && (
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <tr className="text-right"><th className={`${th} text-left`}>Order</th><th className={`${th} text-left`}>Status</th><th className={`${th} text-left`}>Ship</th>
                            <th className={th}>Required</th><th className={th}>Allocated</th><th className={th}>Issued</th><th className={`${th} text-left`}>Left open</th></tr>
                    </thead>
                    <tbody>{list.map(o => {
                        const openTos = (o.trim_orders || []).filter(t => t.to_issue > 0);
                        return (
                            <tr key={o.id} className="border-t border-slate-100 text-right tabular-nums align-top text-slate-600">
                                <td className={`${td} text-left`}><Link to={`/v3/planning/orders/${o.id}`} className="font-semibold text-indigo-700 hover:underline">{o.order_no}</Link>
                                    <span className="block text-xs text-slate-500">{o.customer_name}</span></td>
                                <td className={`${td} text-left`}><SalesOrderStatusBadge status={o.status} /></td>
                                <td className={`${td} text-left whitespace-nowrap`}>{fmtDate(o.ship_date)}</td>
                                <td className={td}>{fmt(o.required, u)}</td>
                                <td className={td}>{fmt(o.allocated, u)}</td>
                                <td className={td}>{o.issued > 0 ? fmt(o.issued, u) : '—'}</td>
                                <td className={`${td} text-left text-xs`}>
                                    {o.allocated > 0 && <p className="font-bold text-rose-700">Still holds {fmt(o.allocated, u)} {u} — release it to free the stock.</p>}
                                    {openTos.length > 0 && <p className="text-amber-800"><b>{openTos.length} trim order{openTos.length === 1 ? '' : 's'} still open</b> ({fmt(sum(openTos, t => t.to_issue), u)} {u} not handed): <TrimOrders list={openTos} u={u} /></p>}
                                    {o.allocated <= 0 && !openTos.length && <span className="text-slate-400">nothing</span>}
                                </td>
                            </tr>
                        );
                    })}</tbody>
                </table>
            )}
        </div>
    );
}

// The open POs and requisitions behind "On PO" / "Requested", and which orders each one is meant for.
function Incoming({ lines, u }) {
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
            <p className="px-4 pt-3 text-xs font-black uppercase tracking-wider text-slate-500">Coming in</p>
            <table className="w-full text-sm min-w-[900px]">
                <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <tr className="text-right"><th className={`${th} text-left`}>Document</th><th className={`${th} text-left`}>Supplier</th><th className={`${th} text-left`}>Due</th>
                        <th className={th}>Ordered</th><th className={th}>Still to come</th><th className={`${th} text-left`}>For</th><th className={th}>Spare</th></tr>
                </thead>
                <tbody>{lines.map(l => (
                    <tr key={`${l.type}${l.id}`} className="border-t border-slate-100 text-right tabular-nums align-top">
                        <td className={`${td} text-left whitespace-nowrap`}>
                            <Link to={l.type === 'PO' ? `/v3/purchasing/orders/${l.id}` : `/v3/planning/purchase-requisitions/${l.id}`} className="font-semibold text-indigo-700 hover:underline">{l.no}</Link>
                            <span className="ml-1.5 text-[11px] font-bold text-slate-500">{l.type === 'PO' ? 'PO' : 'Requisition'} · {String(l.status).replace(/_/g, ' ').toLowerCase()}</span></td>
                        <td className={`${td} text-left`}>{l.supplier_name || '—'}</td>
                        <td className={`${td} text-left whitespace-nowrap`}>{l.due ? fmtDate(l.due) : '—'}</td>
                        <td className={td}>{fmt(l.ordered, u)}</td>
                        <td className={`${td} font-bold`}>{fmt(l.open, u)}</td>
                        <td className={`${td} text-left text-xs`}><div className="max-w-[440px] flex flex-wrap gap-x-3 gap-y-0.5">{l.for.length ? l.for.map(f => (
                            <span key={`${f.order_id}${f.sample}`} className="whitespace-nowrap"><Link to={`/v3/planning/orders/${f.order_id}`} className="text-indigo-700 hover:underline">SO {shortNo(f.order_no)}</Link>{f.sample ? ' samples' : ''} {fmt(f.qty, u)}</span>
                        )) : <span className="text-slate-400">no order</span>}</div></td>
                        <td className={`${td} ${l.spare > 0 ? 'text-sky-700' : 'text-slate-400'}`}>{l.spare > 0 ? fmt(l.spare, u) : '—'}</td>
                    </tr>
                ))}</tbody>
                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-right tabular-nums">
                    <td className={`${td} text-left`} colSpan={3}>Total · {lines.length} document{lines.length === 1 ? '' : 's'}</td>
                    <td className={td}>{fmt(sum(lines, l => l.ordered), u)}</td>
                    <td className={td}>{fmt(sum(lines, l => l.open), u)}</td>
                    <td className={`${td} text-left`}>{fmt(sum(lines, l => sum(l.for, f => f.qty)), u)} for orders</td>
                    <td className={td}>{fmt(sum(lines, l => l.spare), u)}</td>
                </tr></tfoot>
            </table>
            <p className="px-4 py-2 text-xs text-slate-500">Spare = not meant for any order yet; it covers the next order that needs this item.</p>
        </div>
    );
}

// Stock moves (ledger) and reservations (allocation log) as one timeline, newest first.
function History({ data, item }) {
    const u = item.uom;
    const [show, setShow] = useState('ALL');   // ALL | STOCK | ALLOC
    const [orderId, setOrderId] = useState('');
    const rows = useMemo(() => {
        const stockRows = (data.stock_log || []).map(s => ({ ...s, t: 'STOCK', key: `s${s.id}` }));
        const allocRows = (data.log || []).map(a => ({ ...a, t: 'ALLOC', key: `a${a.id}`, signedQty: (ALLOC_SIGN[a.action] || 0) * a.qty }));
        return [...stockRows, ...allocRows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || (a.t === b.t ? 0 : a.t === 'STOCK' ? -1 : 1));
    }, [data]);
    const orders = useMemo(() => {
        const m = new Map();
        for (const a of data.log || []) m.set(a.order_id, a.order_no);
        return [...m].sort((a, b) => a[1].localeCompare(b[1]));
    }, [data]);
    const shown = rows.filter(r => (show === 'ALL' || r.t === show) && (!orderId || (r.t === 'ALLOC' && r.order_id === orderId)));
    const stockIn = sum(shown.filter(r => r.t === 'STOCK' && r.qty > 0), r => r.qty);
    const stockOut = sum(shown.filter(r => r.t === 'STOCK' && r.qty < 0), r => -r.qty);
    const resIn = sum(shown.filter(r => r.t === 'ALLOC' && r.signedQty > 0), r => r.signedQty);
    const resOut = sum(shown.filter(r => r.t === 'ALLOC' && r.signedQty < 0), r => -r.signedQty);
    const capped = (data.stock_log || []).length >= 300 || (data.log || []).length >= 300;
    const seg = (v, label) => (
        <button type="button" onClick={() => setShow(v)} className={`px-2.5 py-1 text-xs font-bold rounded-md ${show === v ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>
    );
    return (
        <div id="history" className="bg-white border border-slate-200 rounded-xl overflow-x-auto scroll-mt-4">
            <div className="flex flex-wrap items-center gap-3 px-4 pt-3 pb-2">
                <p className="text-xs font-black uppercase tracking-wider text-slate-500 mr-auto">History · stock moves and reservations</p>
                <span className="inline-flex border border-slate-200 rounded-lg p-0.5">{seg('ALL', 'All')}{seg('STOCK', 'Stock moves')}{seg('ALLOC', 'Reservations')}</span>
                <select value={orderId} onChange={e => setOrderId(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2 py-1">
                    <option value="">All orders</option>
                    {orders.map(([id, no]) => <option key={id} value={id}>{no}</option>)}
                </select>
            </div>
            {orderId && show !== 'ALLOC' && <p className="px-4 pb-2 text-xs text-slate-500">Stock moves belong to the item, not to one order; with an order picked only its reservations show.</p>}
            {shown.length === 0 ? <p className="px-4 pb-4 text-sm text-slate-400">Nothing yet.</p> : (
                <table className="w-full text-sm min-w-[1000px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <tr className="text-right"><th className={`${th} text-left`}>When</th><th className={`${th} text-left`}>What</th><th className={th}>Qty</th>
                            <th className={th}>{item.kind === 'TRIM' ? 'Stock after' : 'Roll after'}</th><th className={`${th} text-left`}>Order</th><th className={th}>Order holds after</th>
                            <th className={`${th} text-left`}>Detail</th><th className={`${th} text-left`}>By</th></tr>
                    </thead>
                    <tbody>{shown.map(r => r.t === 'STOCK' ? (
                        <tr key={r.key} className="border-t border-slate-100 text-right tabular-nums align-top">
                            <td className={`${td} text-left whitespace-nowrap text-xs text-slate-500`}>{fmtWhen(r.created_at)}</td>
                            <td className={`${td} text-left whitespace-nowrap`}><span className="text-[10px] font-black uppercase text-slate-400 mr-1.5">Stock</span><b>{STOCK_KIND[r.kind] || r.kind}</b></td>
                            <td className={`${td} font-bold ${r.qty > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{signed(r.qty, u)}</td>
                            <td className={td}>{r.balance_after != null ? fmt(r.balance_after, u) : r.roll_no ? <span className="text-xs whitespace-nowrap">{r.roll_no}: {fmt(r.roll_balance_after, u)}</span> : '—'}</td>
                            <td className={`${td} text-left text-slate-400`}>—</td>
                            <td className={`${td} text-slate-400`}>—</td>
                            <td className={`${td} text-left text-xs text-slate-600 max-w-[380px]`}>{r.reason || ''}
                                {REF_LINK[r.reference_type] && r.reference_id && <Link to={REF_LINK[r.reference_type](r.reference_id)} className="ml-1.5 font-semibold text-indigo-700 hover:underline whitespace-nowrap">{REF_LABEL[r.reference_type]} →</Link>}</td>
                            <td className={`${td} text-left text-xs text-slate-500`}>{r.user_name || '—'}</td>
                        </tr>
                    ) : (
                        <tr key={r.key} className="border-t border-slate-100 text-right tabular-nums align-top">
                            <td className={`${td} text-left whitespace-nowrap text-xs text-slate-500`}>{fmtWhen(r.created_at)}</td>
                            <td className={`${td} text-left whitespace-nowrap`}><span className="text-[10px] font-black uppercase text-indigo-400 mr-1.5">Reserve</span><b>{ALLOC_ACTION[r.action] || r.action}</b></td>
                            <td className={`${td} font-bold ${r.signedQty > 0 ? 'text-indigo-700' : 'text-slate-600'}`}>{signed(r.signedQty, u)}</td>
                            <td className={`${td} text-slate-400`}>—</td>
                            <td className={`${td} text-left whitespace-nowrap`}><Link to={`/v3/planning/orders/${r.order_id}`} className="font-semibold text-indigo-700 hover:underline">SO {shortNo(r.order_no)}</Link>
                                {r.order_status !== 'APPROVED' && <span className="ml-1.5"><SalesOrderStatusBadge status={r.order_status} /></span>}</td>
                            <td className={td}>{fmt(r.allocated_after, u)}</td>
                            <td className={`${td} text-left text-xs text-slate-600 max-w-[380px]`}>{r.reason || ''}</td>
                            <td className={`${td} text-left text-xs text-slate-500`}>{r.user_name || '—'}</td>
                        </tr>
                    ))}</tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold tabular-nums">
                        <td className={`${td}`} colSpan={8}>
                            {shown.length} entr{shown.length === 1 ? 'y' : 'ies'}
                            {(stockIn > 0 || stockOut > 0) && <> · Stock{stockIn > 0 && <span className="text-emerald-700"> +{fmt(stockIn, u)} in</span>}{stockIn > 0 && stockOut > 0 && ' /'}{stockOut > 0 && <span className="text-rose-700"> −{fmt(stockOut, u)} out</span>}</>}
                            {(resIn > 0 || resOut > 0) && <> · Reservations{resIn > 0 && <span className="text-indigo-700"> +{fmt(resIn, u)} reserved</span>}{resIn > 0 && resOut > 0 && ' /'}{resOut > 0 && <span className="text-slate-600"> −{fmt(resOut, u)} released or used</span>}</>}
                            {capped && <span className="font-normal text-slate-500"> · latest 300 of each shown</span>}
                        </td>
                    </tr></tfoot>
                </table>
            )}
        </div>
    );
}
