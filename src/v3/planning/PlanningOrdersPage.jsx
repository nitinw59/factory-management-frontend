// Order BOMs: the approved sales orders and what each still needs. Open one for its requirements.
// 2 Jan 2027 (owner: "list is getting very long how can we enhance ux" → "build all four"): an order leaves this list only when
// it is closed, so the ones mostly cut get a tab of their own. To plan is grouped by ship date; the needs are the chips of the
// order's page (each item counted once, backend orderBomList.js) and open it filtered on the one tapped. Tab, customer, search
// and folded groups live in the address, so Back brings the list as it was left. Search looks through every tab.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { planningApi } from '../api/planningApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, ErrorBox, Loading, useRowLink } from '../components/ui';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';

const TABS = [['PLAN', 'To plan'], ['DONE', 'Cutting done'], ['ALL', 'All']];
const SOON = 14;
const GROUPS = [
    { key: 'late', label: 'Late', hint: 'ship date passed', cls: 'bg-rose-50 text-rose-800', has: (r) => r.days_to_ship != null && r.days_to_ship < 0 },
    { key: 'soon', label: `Ships in ${SOON} days`, hint: 'today included', cls: 'bg-amber-50 text-amber-900', has: (r) => r.days_to_ship != null && r.days_to_ship >= 0 && r.days_to_ship <= SOON },
    { key: 'later', label: 'Later', hint: `more than ${SOON} days, or no ship date`, cls: 'bg-slate-100 text-slate-700', has: (r) => r.days_to_ship == null || r.days_to_ship > SOON },
];
// The chips of the order's page, in the order someone acts on them.
const NEEDS = [
    ['FREE', 'to allocate', 'bg-blue-50 text-blue-900 border-blue-200', 'mostly in free stock — allocate'],
    ['RAISE', 'to raise', 'bg-rose-50 text-rose-800 border-rose-200', 'mostly on no requisition and no PO — raise'],
    ['REQ', 'on requisition', 'bg-sky-50 text-sky-800 border-sky-200', 'mostly on a requisition with no PO yet'],
    ['PO', 'on PO', 'bg-sky-100 text-sky-900 border-sky-300', 'mostly on a purchase order'],
];
const KINDS = [['FABRIC', 'Fabric'], ['TRIM', 'Trims']];
const n0 = (n) => Number(n || 0).toLocaleString('en-IN');
const daysText = (d) => (d == null ? '' : d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`);
const itemsOf = (c) => Object.values(c).reduce((a, b) => a + b, 0);
const addUp = (rows, kind) => rows.reduce((t, r) => { Object.entries(r.needs[kind] || {}).forEach(([k, v]) => { t[k] = (t[k] || 0) + v; }); return t; }, {});

function Needs({ counts, to }) {
    if (!itemsOf(counts)) return <span className="text-slate-400">—</span>;
    const open = NEEDS.filter(([k]) => counts[k] > 0);
    if (!open.length) return <span className="text-xs font-bold text-emerald-700">all covered</span>;
    return (
        <span className="flex flex-wrap gap-1">
            {open.map(([k, label, cls, hint]) => {
                const chip = `inline-block rounded border px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`;
                const text = <><b className="tabular-nums">{n0(counts[k])}</b> {label}</>;
                return to ? <Link key={k} to={to(k)} title={`${counts[k]} item${counts[k] === 1 ? '' : 's'} ${hint}. Opens the order on them.`} className={`${chip} hover:ring-2 hover:ring-indigo-300`}>{text}</Link>
                    : <span key={k} className={chip}>{text}</span>;
            })}
        </span>
    );
}

export default function PlanningOrdersPage() {
    const rowLink = useRowLink();   // the whole row opens the record
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [params, setParams] = useSearchParams();
    const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'PLAN';
    const customer = params.get('customer') || '';
    const search = params.get('q') || '';
    const folded = (params.get('fold') || '').split(',').filter(Boolean);
    const put = (change) => setParams(prev => {
        const next = new URLSearchParams(prev);
        Object.entries(change).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
        return next;
    }, { replace: true });

    useEffect(() => { planningApi.orders().then(res => setRows(res.data)).catch(err => setError(apiError(err, 'Failed to load orders.'))); }, []);

    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const customers = useMemo(() => [...new Set((rows || []).map(r => r.customer_name))].sort((a, b) => a.localeCompare(b)), [rows]);
    const found = (rows || []).filter(r => (!customer || r.customer_name === customer)
        && words.every(w => `${r.order_no} ${r.buyer_po_no || ''} ${r.customer_name} ${r.styles || ''}`.toLowerCase().includes(w)));
    const inTab = (r, k) => k === 'ALL' || r.stage === k;
    const searching = words.length > 0;
    const shown = searching ? found : found.filter(r => inTab(r, tab));
    const grouped = tab === 'PLAN' && !searching;
    const groups = grouped ? GROUPS.map(g => ({ ...g, rows: shown.filter(g.has) })).filter(g => g.rows.length) : [{ key: '', rows: shown }];
    const kinds = KINDS.filter(([k]) => !rows?.length || rows[0].needs[k]);   // a store sees its own kind
    const cols = 5 + kinds.length;
    const showStage = searching || tab === 'ALL';

    const orderRow = (r) => (
        <tr key={r.id} {...rowLink(`/v3/planning/orders/${r.id}`)} className="border-t border-slate-100 align-top cursor-pointer hover:bg-slate-50 focus-visible:bg-indigo-50 focus:outline-none">
            <td className="px-3 py-2 whitespace-nowrap"><Link to={`/v3/planning/orders/${r.id}`} className="font-semibold text-indigo-700 hover:underline">{r.order_no}</Link>
                <span className="block text-xs text-slate-500">{r.revision_no > 0 ? `rev ${r.revision_no}` : ''}{showStage && <>{r.revision_no > 0 ? ' · ' : ''}<b className={r.stage === 'DONE' ? 'text-emerald-700' : 'text-slate-600'}>{r.stage === 'DONE' ? 'Cutting done' : 'To plan'}</b></>}</span></td>
            <td className="px-3 py-2 text-slate-800">{r.customer_name}
                <span className="block text-xs text-slate-500">{[r.buyer_po_no && `PO ${r.buyer_po_no}`, [...new Set((r.styles || '').split(', '))].join(', ')].filter(Boolean).join(' · ')}</span></td>
            <td className="px-3 py-2 whitespace-nowrap">{fmtDate(r.first_ship_date)}
                <span className={`block text-xs font-semibold ${r.days_to_ship < 0 ? 'text-rose-700' : r.days_to_ship != null && r.days_to_ship <= SOON ? 'text-amber-700' : 'text-slate-500'}`}>{daysText(r.days_to_ship)}</span></td>
            <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums"><b>{n0(r.cut)}</b> of {n0(r.to_cut)}
                <span className="block text-xs text-slate-500">{r.pct == null ? '' : `${r.pct} %`}{r.open_batches ? ` · ${r.open_batches} batch${r.open_batches === 1 ? '' : 'es'} open` : ''}</span></td>
            {kinds.map(([k]) => <td key={k} className="px-3 py-2"><Needs counts={r.needs[k]} to={(show) => `/v3/planning/orders/${r.id}?tab=${k}&show=${show}`} /></td>)}
            <td className={`px-3 py-2 text-right whitespace-nowrap tabular-nums font-semibold ${r.items_total && r.items_covered === r.items_total ? 'text-emerald-700' : 'text-slate-700'}`}>{r.items_covered} / {r.items_total}</td>
        </tr>
    );

    return (
        <div>
            <PageHeader title="Order BOMs" subtitle="What each approved order still needs. Tap a count to open those items."
                actions={<>
                    <select value={customer} onChange={e => put({ customer: e.target.value })} aria-label="Customer" className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white max-w-[16rem]">
                        <option value="">All customers</option>
                        {customers.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <SearchInput value={search} onChange={v => put({ q: v })} placeholder="Order no., PO, customer, style" />
                </>} />
            <ErrorBox text={error} />
            {!rows ? (!error && <Loading />) : (
                <>
                    <div className="flex flex-wrap items-end gap-1 border-b border-slate-200 mb-3">
                        {TABS.map(([k, label]) => (
                            <button key={k} type="button" onClick={() => put({ tab: k === 'PLAN' ? '' : k, q: '' })}
                                className={`px-4 py-2 text-sm font-bold border-b-2 -mb-px ${!searching && tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{label} ({found.filter(r => inTab(r, k)).length})</button>
                        ))}
                        <span className="ml-auto pb-2 text-xs text-slate-500">
                            {searching ? `${found.length} found in all orders` : tab === 'DONE' ? '90 % or more of the pieces cut and no batch open. An order leaves the list when it is closed.' : tab === 'PLAN' ? 'Less than 90 % of the pieces cut, or a batch still open.' : ''}
                            {(customer || searching) && <button type="button" onClick={() => put({ customer: '', q: '' })} className="ml-2 font-bold text-indigo-700 hover:underline">Clear filters</button>}
                        </span>
                    </div>
                    {/* the table scrolls in its own box, so the headings stay in view */}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-16.5rem)] min-h-[16rem]">
                        <table className="w-full text-sm min-w-[980px]">
                            <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider shadow-[0_1px_0_0_#e2e8f0]">
                                <tr className="[&>th]:px-3 [&>th]:py-2.5">
                                    <th>Order</th><th className="w-[22%]">Customer · buyer PO · style</th><th>First ship</th><th className="text-right">Cut</th>
                                    {kinds.map(([k, label]) => <th key={k} className={kinds.length < 2 ? '' : k === 'FABRIC' ? 'w-[18%]' : 'w-[23%]'}>{label}</th>)}<th className="text-right">Covered</th></tr>
                            </thead>
                            <tbody>
                                {shown.length === 0 && <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-400">{rows.length === 0 ? 'No approved sales orders yet.' : searching || customer ? 'No order matches.' : 'No orders here.'}</td></tr>}
                                {groups.map(g => {
                                    const closed = grouped && folded.includes(g.key);
                                    return (
                                        <Fragment key={g.key}>
                                            {grouped && (
                                                <tr className={`border-t border-slate-200 ${g.cls}`}><td colSpan={cols} className="p-0">
                                                    <button type="button" aria-expanded={!closed} onClick={() => put({ fold: (closed ? folded.filter(x => x !== g.key) : [...folded, g.key]).join(',') })} className="w-full flex items-center gap-1.5 px-3 py-1.5 text-left text-sm font-bold">
                                                        {closed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}{g.label} ({g.rows.length}) <span className="text-xs font-normal">{g.hint}</span></button>
                                                </td></tr>
                                            )}
                                            {!closed && g.rows.map(orderRow)}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                            {shown.length > 0 && (
                                <tfoot>
                                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-700 align-top">
                                        <td className="px-3 py-2.5" colSpan={3}>Total · {shown.length} order{shown.length === 1 ? '' : 's'}</td>
                                        <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{n0(shown.reduce((t, r) => t + r.cut, 0))} of {n0(shown.reduce((t, r) => t + r.to_cut, 0))}</td>
                                        {kinds.map(([k]) => <td key={k} className="px-3 py-2.5"><Needs counts={addUp(shown, k)} /></td>)}
                                        <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{n0(shown.reduce((t, r) => t + r.items_covered, 0))} / {n0(shown.reduce((t, r) => t + r.items_total, 0))}</td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
