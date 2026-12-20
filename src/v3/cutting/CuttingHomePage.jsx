// Cutting: order lines to cut (planned vs cut, fabric issued to cutting) and the cut batches.
// 20 Oct 2026: the cutting manager answers for the cutting line — their own override password (accepted on checkers'
// screens like any supervisor's) on a third tab.
// 20 Dec 2026 (owner: "is there any way to see line item wise cutting" → "build it"): a line opens in place (colour × size,
// its batches, shell fabric issued / taken / left — CuttingLineDetail); Still to cut against the plan; the fabric this line
// took and the order's fabric issued / left (it was the order's issue repeated on every line); totals rows on both tabs;
// order / line and garments on Cut batches.
import { Fragment, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { cuttingApi } from '../api/cuttingApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, ErrorBox, Loading } from '../components/ui';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { CUT_STATUS, useCuttingPermissions, PriorityBadge } from './cutShared';
import { productionApi } from '../api/productionApi';
import SupervisorPinCard from '../floor/SupervisorPinCard';
import { Caret } from '../components/Section';
import CuttingLineDetail, { uomText, addUom } from './CuttingLineDetail';
import { fmt } from './cutShared';

// "31 yd", "0 yd" — the order's fabric left on rolls, every unit shown (0 too)
const leftText = (list) => (list && list.length ? list.map(x => `${fmt(x.left, 2)} ${x.uom}`).join(' · ') : '—');
// one unit a line (a total can hold yd and m — side by side they widened the table past the screen)
const UomLines = ({ list, k = 'qty' }) => { const xs = (list || []).filter(x => Number(x[k])); return xs.length ? xs.map(x => <span key={x.uom} className="block">{fmt(x[k], 2)} {x.uom}</span>) : '—'; };

export default function CuttingHomePage() {
    const perms = useCuttingPermissions();
    const [params, setParams] = useSearchParams();
    const tab = ['batches', 'password'].includes(params.get('tab')) ? params.get('tab') : 'orders';
    const [pinAllowed, setPinAllowed] = useState(false);
    useEffect(() => { productionApi.permissions().then(r => setPinAllowed(Boolean(r.data.supervisorPin))).catch(() => {}); }, []);
    const [lines, setLines] = useState(null);
    const [batches, setBatches] = useState(null);
    const [status, setStatus] = useState('');
    const [search, setSearch] = useState('');
    const [error, setError] = useState('');
    const [open, setOpen] = useState(() => new Set());
    const toggle = (id) => setOpen(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    useEffect(() => { cuttingApi.orders().then(res => setLines(res.data)).catch(err => setError(apiError(err, 'Failed to load orders.'))); }, []);
    useEffect(() => {
        if (tab !== 'batches') return undefined;
        const t = setTimeout(() => cuttingApi.batches({ status: status || undefined, q: search.trim() || undefined }).then(res => setBatches(res.data)).catch(err => setError(apiError(err, 'Failed to load batches.'))), 250);
        return () => clearTimeout(t);
    }, [tab, status, search]);
    return (
        <div>
            <PageHeader title="Cutting" subtitle="Group the rolls received at cutting, plan the lays (cut plan), create a batch from each lay; the cutter enters lays per roll." />
            <div className="flex gap-1 mb-3 border-b border-slate-200">
                {[['orders', 'Orders to cut'], ['batches', 'Cut batches'], ...(pinAllowed ? [['password', 'My override password']] : [])].map(([k, v]) => <button key={k} type="button" onClick={() => setParams(k === 'orders' ? {} : { tab: k })} className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'}`}>{v}</button>)}
            </div>
            <ErrorBox text={error} />
            {tab === 'password' && <div className="max-w-3xl"><SupervisorPinCard /></div>}
            {tab === 'orders' && (!lines ? <Loading /> : (() => {
                const sum = (k) => lines.reduce((t, l) => t + Number(l[k] || 0), 0);
                const firstOfOrder = new Map();
                for (const l of lines) if (!firstOfOrder.has(l.order_id)) firstOfOrder.set(l.order_id, l);
                const orderFabric = [...firstOfOrder.values()].map(l => l.order_fabric);
                const th = 'px-2.5 py-2.5 text-right';
                return (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-sm min-w-[1040px]">
                            <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                                <tr><th className="px-2.5 py-2.5">Order / line</th><th className="px-2.5 py-2.5">Style</th><th className="px-2.5 py-2.5">Ships</th><th className={th}>Ordered</th><th className={th}>Cut</th>
                                    <th className={th} title="Ordered less cut, per colour × size (the cut allowance is a ceiling, not a target)">Still to cut</th>
                                    <th className={th} title="Fabric laid by this line's batches: each roll less its end bit (a roll not cut yet counts whole)">Line laid</th>
                                    <th className={th} title="Shell fabric issued to the whole order (less returns), and what is left on rolls not yet on a batch">Order fabric: issued · left</th>
                                    <th className={th}>Batches</th><th /></tr>
                            </thead>
                            <tbody>
                                {lines.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">No approved orders.</td></tr>}
                                {lines.map(l => {
                                    const isOpen = open.has(l.line_id);
                                    const issued = uomText(l.order_fabric, 'issued');
                                    return (
                                        <Fragment key={l.line_id}>
                                            <tr className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? 'bg-indigo-50/40' : ''}`} onClick={() => toggle(l.line_id)}>
                                                <td className="px-2.5 py-2.5 font-semibold">
                                                    <button type="button" className="inline-flex items-start gap-1.5 text-left" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} ${l.order_no} line ${l.line_no}`} onClick={(e) => { e.stopPropagation(); toggle(l.line_id); }}>
                                                        <Caret open={isOpen} /><span className="whitespace-nowrap">{l.order_no} <span className="text-xs text-slate-500">line {l.line_no}</span><span className="block text-xs font-normal text-slate-500 truncate max-w-[180px]">{l.customer_name}</span></span>
                                                    </button>
                                                </td>
                                                <td className="px-2.5 py-2.5" title={`${l.style_code} — ${l.style_name}`}><span className="block truncate max-w-[120px]">{l.style_code}</span><span className="block text-xs text-slate-500 truncate max-w-[120px]">{l.style_name}</span></td>
                                                <td className="px-2.5 py-2.5 whitespace-nowrap">{fmtDate(l.ship_date)}</td>
                                                <td className={`${th} tabular-nums`}>{fmt(l.ordered, 0)}</td>
                                                <td className={`${th} tabular-nums font-bold ${l.cut >= l.ordered && l.ordered ? 'text-emerald-700' : ''}`}>{fmt(l.cut, 0)}</td>
                                                <td className={`${th} tabular-nums ${l.to_cut ? 'font-semibold text-amber-700' : 'text-emerald-700'}`}>{l.to_cut ? fmt(l.to_cut, 0) : '✓'}</td>
                                                <td className={`${th} tabular-nums whitespace-nowrap`}>{uomText(l.fabric_used)}</td>
                                                <td className={`${th} tabular-nums whitespace-nowrap`}>
                                                    {issued === '—' ? '—' : <>{issued}<span className={`block text-xs ${l.order_fabric.some(x => x.left > 0) ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`}>left {leftText(l.order_fabric)}</span>{l.order_lines > 1 ? <span className="block text-[11px] text-slate-400">{l.order_lines} lines share it</span> : null}</>}
                                                </td>
                                                <td className={`${th} tabular-nums`}>{l.batches}{l.open_batches ? <span className="block text-xs text-amber-700">{l.open_batches} open</span> : null}</td>
                                                <td className="px-2.5 py-2.5 text-right whitespace-nowrap space-x-2.5" onClick={(e) => e.stopPropagation()}>
                                                    {/* Cut order plan and roll grouping (8 Nov 2026) */}
                                                    <Link to={`/v3/cutting/orders/${l.order_id}/roll-groups`} className="text-sm font-semibold text-slate-600 hover:underline">Rolls</Link>
                                                    <Link to={`/v3/cutting/planner/lines/${l.line_id}`} className="text-sm font-semibold text-indigo-700 hover:underline">Plan</Link>
                                                    {perms.manage && <Link to={`/v3/cutting/lines/${l.line_id}/new`} className="text-sm font-semibold text-slate-500 hover:underline">+ Batch</Link>}
                                                </td>
                                            </tr>
                                            {isOpen && <tr className="bg-slate-50/70"><td colSpan={10} className="px-4 py-4 border-t border-slate-200"><CuttingLineDetail lineId={l.line_id} /></td></tr>}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                            {lines.length > 0 && (
                                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold">
                                    <tr>
                                        <td className="px-2.5 py-2.5" colSpan={3}>Total · {lines.length} line{lines.length === 1 ? '' : 's'} · {firstOfOrder.size} order{firstOfOrder.size === 1 ? '' : 's'}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(sum('ordered'), 0)}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(sum('cut'), 0)}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(sum('to_cut'), 0)}</td>
                                        <td className={`${th} tabular-nums whitespace-nowrap`}><UomLines list={addUom(lines.map(l => l.fabric_used))} /></td>
                                        <td className={`${th} tabular-nums whitespace-nowrap`}><UomLines list={addUom(orderFabric, 'issued')} /><span className="block text-xs font-semibold text-slate-500">left <UomLines list={addUom(orderFabric, 'left')} /></span></td>
                                        <td className={`${th} tabular-nums`}>{fmt(sum('batches'), 0)}</td>
                                        <td />
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                        <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">Tap a line for colour × size, its batches and fabric. Still to cut = ordered less cut, per colour × size (the cut allowance is a ceiling, not a target). Order fabric is shell fabric for the whole order, counted once in the total.</p>
                    </div>
                );
            })())}
            {tab === 'batches' && (
                <>
                    <div className="flex flex-wrap gap-2 mb-3">
                        <SearchInput value={search} onChange={setSearch} placeholder="Batch, style, customer" />
                        <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"><option value="">All</option>{Object.entries(CUT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
                    </div>
                    {!batches ? <Loading /> : (
                        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                            <table className="w-full text-sm min-w-[960px]">
                                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2.5">Batch</th><th className="px-3 py-2.5">Order / line</th><th className="px-3 py-2.5">Style</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5 text-right">Rolls cut</th><th className="px-3 py-2.5 text-right">Garments</th><th className="px-3 py-2.5 text-right">Pieces</th><th className="px-3 py-2.5">Created</th></tr></thead>
                                <tbody>
                                    {batches.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">No cut batches.</td></tr>}
                                    {batches.map(b => (
                                        <tr key={b.id} className="border-t border-slate-100">
                                            <td className="px-3 py-2.5"><Link to={`/v3/cutting/batches/${b.id}`} className="font-semibold text-indigo-700 hover:underline"><b className="text-slate-900">#{b.floor_no}</b> {b.batch_code}</Link> <PriorityBadge p={b.priority} /><span className="block text-xs text-slate-500">{b.customer_name} · {b.numbering_mode === 'MODE_2' ? 'continuous' : 'per roll'}</span></td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">{b.order_no} <span className="text-xs text-slate-500">line {b.line_no}</span></td>
                                            <td className="px-3 py-2.5">{b.style_code}</td>
                                            <td className="px-3 py-2.5"><span className={`whitespace-nowrap text-[11px] font-black px-2 py-0.5 rounded border ${CUT_STATUS[b.status].cls}`}>{CUT_STATUS[b.status].label}</span></td>
                                            <td className="px-3 py-2.5 text-right tabular-nums">{b.rolls_cut} / {b.rolls}</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{fmt(b.garments, 0)}</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums">{fmt(b.pieces, 0)}</td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">{new Date(b.created_at).toLocaleDateString('en-IN')}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                {batches.length > 0 && (() => {
                                    const live = batches.filter(b => b.status !== 'CANCELLED');
                                    const t = (k) => live.reduce((s2, b) => s2 + Number(b[k] || 0), 0);
                                    return (
                                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold">
                                            <tr>
                                                <td className="px-3 py-2.5" colSpan={4}>Total · {live.length} batch{live.length === 1 ? '' : 'es'}{batches.length > live.length ? ` (${batches.length - live.length} cancelled left out)` : ''}{batches.length >= 500 ? ' · first 500 shown' : ''}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">{t('rolls_cut')} / {t('rolls')}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">{fmt(t('garments'), 0)}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">{fmt(t('pieces'), 0)}</td>
                                                <td />
                                            </tr>
                                        </tfoot>
                                    );
                                })()}
                            </table>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
