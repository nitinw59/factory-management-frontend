// 3.0 home = "My work": what is waiting for the signed-in user (docs/V3_ROLE_NAVIGATION_PLAN.md
// section 10) — approvals, their own queues with counts (each opens the page, filtered), the
// approved orders where they have the next step, and their pages as quick links.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, ArrowRight, RefreshCw, PackageCheck, ClipboardList, ShoppingBag } from 'lucide-react';
import { useV3Live } from '../live';
import { PageHeader, Loading } from '../components/ui';
import { useV3Access } from '../V3Access';
import { visibleNav } from '../v3Nav';
import { workApi } from '../api/workApi';
import { trackerApi } from '../api/trackerApi';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { Dot } from '../tracker/trackerShared';
import StoreHome from './StoreHome';
import HrHome from '../hr/HrHome';

// 26 Nov 2026: the trim store and the fabric store get their own layout (StoreHome.jsx — counters first, one orders
// table, stock to allocate). Every other role keeps the page below as it was.
const STORE_HOME_ROLES = ['store_manager', 'fabric_store_manager'];

function Card({ to, count, title, hint, tone, changed }) {
    const zero = !count;
    return (
        <Link to={to} className={`bg-white border rounded-xl p-4 flex items-center gap-4 transition ${changed ? 'ring-2 ring-amber-400 border-amber-300' : zero ? 'border-slate-200 opacity-70 hover:opacity-100' : 'border-slate-200 hover:border-indigo-400'}`}>
            <span className={`text-3xl font-black tabular-nums w-14 text-center ${zero ? 'text-slate-300' : tone === 'bad' ? 'text-rose-600' : 'text-indigo-700'}`}>{count}</span>
            <span className="min-w-0 flex-1">
                <span className="block font-bold text-slate-800">{title}</span>
                <span className="block text-xs text-slate-500">{zero ? 'nothing waiting' : hint}</span>
            </span>
            <ArrowRight size={16} className="text-slate-300 shrink-0" />
        </Link>
    );
}

const qtyFmt = (n, uom) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 2 });

// Goods received into free stock that an approved order needs but nobody has reserved yet (13 Oct 2026):
// for the kinds this user plans — trim store, fabric store, merchandiser / admin.
function AllocateBanner({ a, changed }) {
    const kind = a.kinds.length === 1 ? `&kind=${a.kinds[0]}` : '';
    return (
        <div className={`rounded-xl p-4 border bg-emerald-50 border-emerald-200 ${changed ? 'ring-2 ring-amber-400' : ''}`}>
            <Link to={`/v3/planning/position?to_allocate=1${kind}`} className="flex items-center gap-3 group">
                <PackageCheck size={22} className="text-emerald-700" />
                <p className="font-black text-slate-800 text-lg group-hover:text-emerald-800">{a.total} item{a.total === 1 ? '' : 's'} in stock waiting for allocation</p>
                <ArrowRight size={16} className="ml-auto text-slate-400" />
            </Link>
            <p className="text-sm text-slate-600 mt-1 ml-9">Goods received and free in the store, needed by {a.orders} approved order{a.orders === 1 ? '' : 's'} — reserve them so the orders count as ready.</p>
            <div className="mt-2 ml-9 divide-y divide-emerald-100">
                {a.items.map(it => (
                    <Link key={`${it.kind}:${it.item_id}`} to={`/v3/planning/position/${it.kind}/${it.item_id}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-sm hover:text-emerald-800">
                        <b className="text-slate-800">{it.label}</b>
                        <span className="text-emerald-800 font-semibold">{qtyFmt(it.qty, it.uom)} {it.uom} free</span>
                        <span className="text-xs text-slate-500">for {it.orders.slice(0, 2).map(o => o.order_no).join(', ')}{it.orders.length > 2 ? ` +${it.orders.length - 2}` : ''}</span>
                        {it.last_grn && <span className="ml-auto text-xs text-slate-500">arrived {fmtDate(it.last_grn.received_date)} · {it.last_grn.grn_no}</span>}
                    </Link>
                ))}
                {a.total > a.items.length && <Link to={`/v3/planning/position?to_allocate=1${kind}`} className="block py-1.5 text-xs font-bold text-emerald-800">… and {a.total - a.items.length} more</Link>}
            </div>
        </div>
    );
}

// Approved orders whose Order BOM needs the store's action (15 Oct 2026): allocate from free stock, or raise a
// requisition for what nothing covers. "New" = the store has not allocated or issued anything to it yet.
function OrderMaterialBanner({ m, changed }) {
    const what = m.kinds.length === 1 ? (m.kinds[0] === 'TRIM' ? 'trims' : 'fabric') : 'material';
    const tab = m.kinds.length === 1 && m.kinds[0] === 'TRIM' ? '?tab=TRIM' : '';
    const kindQ = m.kinds.length === 1 ? `&kind=${m.kinds[0]}` : '';
    const names = (list, n) => `${list.map(i => i.label).join(', ')}${n > list.length ? ` +${n - list.length}` : ''}`;
    return (
        <div className={`rounded-xl p-4 border bg-amber-50 border-amber-200 ${changed ? 'ring-2 ring-amber-400' : ''}`}>
            <Link to="/v3/tracker?mine=1" className="flex items-center gap-3 group">
                <ClipboardList size={22} className="text-amber-700" />
                <p className="font-black text-slate-800 text-lg group-hover:text-amber-800">{m.total} approved order{m.total === 1 ? '' : 's'} need{m.total === 1 ? 's' : ''} {what}</p>
                {m.new > 0 && <span className="text-[11px] font-black uppercase tracking-wider bg-indigo-600 text-white rounded px-1.5 py-0.5">{m.new} new</span>}
                <ArrowRight size={16} className="ml-auto text-slate-400" />
            </Link>
            <p className="text-sm text-slate-600 mt-1 ml-9">
                From the Order BOM: {m.to_allocate} to allocate from stock · {m.to_raise} to raise a requisition for — so the orders count as ready for cutting.
            </p>
            <div className="mt-2 ml-9 divide-y divide-amber-100">
                {m.orders.map(o => (
                    <div key={o.order_id} className="py-2 text-sm">
                        <Link to={`/v3/planning/orders/${o.order_id}${tab}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 hover:text-amber-800">
                            <b className="text-slate-800">{o.order_no}</b>
                            {o.is_new && <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-100 rounded px-1.5">New</span>}
                            <span className="text-xs text-slate-500">{o.customer_name} · approved {fmtDate(new Date(o.approved_at).toLocaleDateString('en-CA'))}{o.revision_no > 0 ? ` (rev ${o.revision_no})` : ''}</span>
                            {o.needed_by && <span className="ml-auto text-xs text-slate-500">needed by <b className="text-slate-700">{fmtDate(o.needed_by)}</b> · ship {fmtDate(o.ship_date)}</span>}
                        </Link>
                        <div className="flex flex-col gap-0.5 mt-1">
                            {o.allocate_count > 0 && (
                                <Link to={`/v3/planning/orders/${o.order_id}${tab}`} className="text-xs text-emerald-800 hover:underline">
                                    <b>Allocate {o.allocate_count} item{o.allocate_count === 1 ? '' : 's'} from stock</b> <span className="text-slate-500">— {names(o.allocate, o.allocate_count)}</span>
                                </Link>
                            )}
                            {o.raise_count > 0 && (
                                <Link to={`/v3/planning/buy-list?order=${o.order_id}${kindQ}`} className="text-xs text-rose-700 hover:underline">
                                    <b>Raise a requisition for {o.raise_count} item{o.raise_count === 1 ? '' : 's'}</b> <span className="text-slate-500">— {names(o.raise, o.raise_count)}</span>
                                </Link>
                            )}
                        </div>
                    </div>
                ))}
                {m.total > m.orders.length && <Link to="/v3/tracker?mine=1" className="block py-1.5 text-xs font-bold text-amber-800">… and {m.total - m.orders.length} more in the order tracker</Link>}
            </div>
        </div>
    );
}

// HR's home is the attendance and nothing else (owner, 3 Jan 2027).
export default function V3HomePage() {
    const { me } = useV3Access();
    return me.role === 'hr_manager' ? <HrHome /> : <MyWork />;
}

function MyWork() {
    const { me } = useV3Access();
    const [work, setWork] = useState(null);
    const [orders, setOrders] = useState(null);
    const [loadedAt, setLoadedAt] = useState(null);
    const [changed, setChanged] = useState(new Set());   // cards whose number just changed (highlighted a few seconds)
    const [, tick] = useState(0);
    const prev = useRef(null);
    const load = useCallback(() => {
        workApi.myWork().then(res => {
            const next = Object.fromEntries([...res.data.cards.map(c => [c.key, c.count]), ['approvals', res.data.approvals.total], ['allocate', res.data.allocate?.total ?? 0], ['order_material', res.data.order_material?.total ?? 0]]);
            if (prev.current) {
                const diff = new Set(Object.keys(next).filter(k => prev.current[k] !== undefined && prev.current[k] !== next[k]));
                if (diff.size) { setChanged(diff); setTimeout(() => setChanged(new Set()), 5000); }
            }
            prev.current = next;
            setWork(res.data); setLoadedAt(Date.now());
        }).catch(() => setWork(w => w || { approvals: { total: 0, kinds: [] }, cards: [] }));
        if (me.menu['tracker.orders']) trackerApi.orders({ mine: 1 }).then(res => setOrders(res.data.orders)).catch(() => setOrders(o => o || []));
    }, [me]);
    useEffect(() => { load(); }, [load]);
    const live = useV3Live(load);   // live: refresh when 3.0 work changes (websocket), 5-minute backup
    useEffect(() => { const t = setInterval(() => tick(x => x + 1), 15000); return () => clearInterval(t); }, []);
    const ago = loadedAt ? Math.max(0, Math.round((Date.now() - loadedAt) / 1000)) : null;

    const pages = visibleNav(me.menu, me.work).filter(n => !n.section && n.key !== 'home' && n.key !== 'approvals');
    const extra = me.granted_roles.length ? ` · extra access: ${me.granted_roles.map(g => g.label).join(', ')}` : '';
    const areas = [];
    for (const c of work?.cards || []) {
        let a = areas.find(x => x.area === c.area);
        if (!a) { a = { area: c.area, cards: [] }; areas.push(a); }
        a.cards.push(c);
    }
    const nothing = work && !work.approvals.kinds.length && !work.cards.length && !me.menu['tracker.orders'];
    // The role's main area (e.g. Purchasing for the purchase manager) comes first, above the approvals.
    const mainArea = areas.find(a => a.area === work?.main_area);
    const section = (a) => (
        <section key={a.area}>
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2">{a.area}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{a.cards.map(c => <Card key={c.key} {...c} changed={changed.has(c.key)} />)}</div>
        </section>
    );

    return (
        <div>
            <PageHeader title={`My work${me.user.name ? ` — ${me.user.name}` : ''}`} subtitle={`${me.role_label}${extra}`}
                actions={(ago != null || me.menu['purchasing.direct']) && (
                    <span className="inline-flex flex-wrap items-center gap-3">
                    {/* store manager: buy spares / general items on a bill with no PO beforehand (25 Oct 2026) */}
                    {me.menu['purchasing.direct'] && <Link to="/v3/purchasing/direct" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700 shadow-sm"><ShoppingBag size={15} /> Direct purchase</Link>}
                    {ago != null && <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                        <span className={`w-2 h-2 rounded-full ${live ? 'bg-emerald-500' : 'bg-slate-300'}`} title={live ? 'Live: updates as work changes' : 'Not live: refreshes every 5 minutes'} />
                        {live ? 'Live' : 'Offline'} · updated {ago < 10 ? 'just now' : ago < 60 ? `${ago} s ago` : `${Math.round(ago / 60)} min ago`}
                        <button type="button" onClick={load} className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline"><RefreshCw size={12} /> Refresh</button>
                    </span>}
                    </span>
                )} />
            {!work ? <Loading /> : STORE_HOME_ROLES.includes(me.role) ? (
                <StoreHome work={work} tracker={me.menu['tracker.orders'] ? orders : []} changed={changed} />
            ) : nothing && pages.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
                    No pages are open for your role yet. Ask the factory admin to give you the access you need.
                </div>
            ) : (
                <div className="space-y-6">
                    {work.order_material?.total > 0 && <OrderMaterialBanner m={work.order_material} changed={changed.has('order_material')} />}

                    {mainArea && section(mainArea)}

                    {work.approvals.kinds.length > 0 && (
                        <Link to="/v3/approvals" className={`block rounded-xl p-4 border ${changed.has('approvals') ? 'ring-2 ring-amber-400' : ''} ${work.approvals.total ? 'bg-rose-50 border-rose-200 hover:border-rose-400' : 'bg-white border-slate-200 hover:border-indigo-400'}`}>
                            <div className="flex items-center gap-3">
                                <Inbox size={22} className={work.approvals.total ? 'text-rose-600' : 'text-slate-400'} />
                                <p className="font-black text-slate-800 text-lg">{work.approvals.total ? `${work.approvals.total} waiting for your approval` : 'No approvals waiting'}</p>
                                <ArrowRight size={16} className="ml-auto text-slate-400" />
                            </div>
                            <p className="text-sm text-slate-600 mt-1 ml-9">{work.approvals.kinds.map(k => `${k.label}s: ${k.count}`).join(' · ')}</p>
                        </Link>
                    )}

                    {work.allocate?.total > 0 && <AllocateBanner a={work.allocate} changed={changed.has('allocate')} />}

                    {areas.filter(a => a !== mainArea).map(section)}

                    {me.menu['tracker.orders'] && (
                        <section>
                            <div className="flex items-center mb-2">
                                <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Orders with your next step</p>
                                <Link to="/v3/tracker?mine=1" className="ml-auto text-xs font-bold text-indigo-700 hover:underline">All in the order tracker →</Link>
                            </div>
                            {!orders ? <Loading /> : orders.length === 0 ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4">No approved order is waiting on you.</p> : (
                                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                                    {orders.slice(0, 8).map(o => (
                                        <Link key={o.order_id} to={`/v3/orders/${o.order_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 hover:bg-slate-50">
                                            <Dot rag={o.rag} title={`Overall: ${String(o.rag).toLowerCase()}`} />
                                            <b className="text-slate-800">{o.order_no}</b>
                                            <span className="text-xs text-slate-500">{o.customer_name} · ship {fmtDate(o.ship_date)}</span>
                                            <span className="ml-auto text-xs font-semibold text-indigo-700">{o.my_step_labels.join(' · ')}{o.my_steps > o.my_step_labels.length ? ' …' : ''}</span>
                                        </Link>
                                    ))}
                                    {orders.length > 8 && <Link to="/v3/tracker?mine=1" className="block px-4 py-2 text-xs font-bold text-indigo-700">… and {orders.length - 8} more</Link>}
                                </div>
                            )}
                        </section>
                    )}

                    {pages.length > 0 && (
                        <section>
                            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2">Your pages</p>
                            <div className="flex flex-wrap gap-2">
                                {pages.map(n => (
                                    <Link key={n.to} to={n.to} className="inline-flex items-center gap-1.5 bg-white border border-slate-200 hover:border-indigo-400 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700">
                                        <n.icon size={14} className="text-indigo-600" /> {n.label}
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            )}
        </div>
    );
}
