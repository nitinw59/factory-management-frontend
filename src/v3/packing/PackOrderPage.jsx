// Dispatch one order (20 Oct 2026, phase 7 — "Dispatch without packing"). 2 Nov 2026 (owner: "let user select from which
// line he wants to take pieces and consider approved pieces from that line only and create despatch reciept"; packing slips
// and the customer's own process are by hand): 1 pick the line — garments approved at a garment stage by that line, not yet
// dispatched (as 2.0's "which stage to dispatch against"); 2 quantities per colour × size, up to that line's count; 3 the
// dispatch receipt page takes the vehicle, invoice and boxes and dispatches. Short-close and close live on the order's Ship
// & close tab. (Carton packing: PackOrderCartonsPage, 3.1.) Same day ("add batch id and buyer name"): a receipt is one batch of
// the line, as 2.0, so the batch printed on it is what was taken; picked after the line, by itself when there is only one.
// 1 Dec 2026 (owner: "why cannot i select more than 2 batches at time as mostly so has multiple batches and despatched as
// complete so"; migration 104): one receipt for the whole truck — tick any number of batches, from any lines / stages;
// quantities per batch (Take all per batch, or everything ticked); each receipt line records where it came from.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Truck } from 'lucide-react';
import { packingApi } from '../api/packingApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import SalesOrderStatusBadge, { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { DispatchStatus } from './PackingPage';

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const th = 'px-3 py-2 text-xs font-bold text-slate-500 uppercase tracking-wider';

// Quantities of one order line from the chosen line: colours × sizes that have something free there.
function QtyMatrix({ L, source, qty, setCell, canEdit, prefix = '' }) {
    const cellOf = (c, s) => `${L.line_id}|${c.id}|${s.id}`;
    const keyOf = (c, s) => `${prefix}${cellOf(c, s)}`;
    const free = (c, s) => source.cells[cellOf(c, s)] || 0;
    const colours = L.colours.filter(c => L.sizes.some(s => free(c, s) > 0));
    const sizes = L.sizes.filter(s => L.colours.some(c => free(c, s) > 0));
    if (!colours.length) return null;
    const val = (c, s) => Number(qty[keyOf(c, s)]) || 0;
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
            <p className="px-4 pt-3 pb-1 font-black text-slate-800">Line {L.line_no} · {L.style_code}</p>
            <table className="w-full text-sm">
                <thead><tr className="text-right"><th className={`${th} text-left`}>Colour</th>{sizes.map(s => <th key={s.id} className={th}>{s.name}</th>)}<th className={th}>Total</th></tr></thead>
                <tbody>
                    {colours.map(c => (
                        <tr key={c.id} className="border-t border-slate-100 text-right tabular-nums">
                            <td className="px-3 py-2 text-left font-bold text-slate-800 whitespace-nowrap">{c.name}</td>
                            {sizes.map(s => {
                                const max = free(c, s);
                                if (!max) return <td key={s.id} className="px-3 py-2 text-slate-300">—</td>;
                                return (
                                    <td key={s.id} className="px-2 py-1.5 align-top">
                                        {canEdit ? <input aria-label={`${c.name} ${s.name}`} className="w-16 px-2 py-1 text-right border border-slate-300 rounded" type="number" min="0" max={max} value={qty[keyOf(c, s)] || ''} onChange={e => setCell(keyOf(c, s), e.target.value, max)} /> : null}
                                        <span className={`block text-[11px] ${canEdit ? 'text-slate-400' : 'text-slate-800 font-semibold text-sm'}`}>{canEdit ? `of ${max}` : max}</span>
                                    </td>
                                );
                            })}
                            <td className="px-3 py-2 font-black">{canEdit ? sum(sizes, s => val(c, s)) : sum(sizes, s => free(c, s))}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot><tr className="border-t border-slate-200 bg-slate-50 text-right tabular-nums font-black"><td className="px-3 py-2 text-left">Total</td>
                    {sizes.map(s => <td key={s.id} className="px-3 py-2">{sum(colours, c => (canEdit ? val(c, s) : free(c, s)))}</td>)}
                    <td className="px-3 py-2">{sum(colours, c => sum(sizes, s => (canEdit ? val(c, s) : free(c, s))))}</td></tr></tfoot>
            </table>
        </div>
    );
}

// The order at a glance, one row per colour: what is left to ship.
function OrderPicture({ L }) {
    const rows = L.colours.map(c => {
        const cells = L.cells.filter(x => x.colour_id === c.id);
        return { id: c.id, name: c.name, ordered: sum(cells, x => x.ordered), dispatched: sum(cells, x => x.dispatched), short: sum(cells, x => x.short_closed), open: sum(cells, x => Math.max(0, x.ordered - x.short_closed - x.dispatched)) };
    });
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
            <p className="px-4 pt-3 pb-1 font-black text-slate-800">Line {L.line_no} · {L.style_code} <span className="text-xs font-normal text-slate-500">order position</span></p>
            <table className="w-full text-sm">
                <thead><tr className="text-right"><th className={`${th} text-left`}>Colour</th><th className={th}>Ordered</th><th className={th}>Dispatched</th><th className={th}>Short-closed</th><th className={th}>Still to ship</th></tr></thead>
                <tbody>{rows.map(r => (
                    <tr key={r.id} className="border-t border-slate-100 text-right tabular-nums"><td className="px-3 py-1.5 text-left font-semibold">{r.name}</td><td className="px-3 py-1.5">{r.ordered}</td><td className="px-3 py-1.5">{r.dispatched}</td><td className="px-3 py-1.5">{r.short || '—'}</td><td className={`px-3 py-1.5 font-semibold ${r.open ? 'text-rose-700' : 'text-emerald-700'}`}>{r.open || '✓'}</td></tr>
                ))}</tbody>
                <tfoot><tr className="border-t border-slate-200 bg-slate-50 text-right tabular-nums font-black"><td className="px-3 py-2 text-left">Total</td><td className="px-3 py-2">{sum(rows, r => r.ordered)}</td><td className="px-3 py-2">{sum(rows, r => r.dispatched)}</td><td className="px-3 py-2">{sum(rows, r => r.short) || '—'}</td><td className="px-3 py-2">{sum(rows, r => r.open)}</td></tr></tfoot>
            </table>
        </div>
    );
}

export default function PackOrderPage() {
    const { orderId } = useParams();
    const navigate = useNavigate();
    const [d, setD] = useState(null);
    const [perms, setPerms] = useState({});
    const [sel, setSel] = useState([]);       // ticked batches: `${stage}|${line}|${batch}`, in the order ticked
    const [qty, setQty] = useState({});       // `${stage}|${line}|${batch}#${order line}|${colour}|${size}` → qty
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const load = useCallback(() => packingApi.order(orderId).then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))), [orderId]);
    useEffect(() => { load(); packingApi.permissions().then(r => setPerms(r.data)).catch(() => {}); }, [load]);
    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    const sources = d.sources || [];
    const selKey = (s, b) => `${s.stage_type_id}|${s.source_line_id}|${b.batch_id}`;
    const picked = sel.map(k => { for (const s of sources) for (const b of s.batches) if (selKey(s, b) === k) return { key: k, s, b }; return null; }).filter(Boolean);
    const canNew = perms.dispatch && d.order.status === 'APPROVED';
    const lines = Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([k, v]) => {
        const [src, cell] = k.split('#'); const [st, li, bt] = src.split('|'); const [line_id, garment_colour_id, size_id] = cell.split('|');
        return { line_id, garment_colour_id, size_id, qty: Number(v), source_stage_type_id: st, source_line_id: li, source_batch_id: bt };
    });
    const total = sum(lines, l => l.qty);
    const qtyOf = (k) => sum(lines.filter(l => `${l.source_stage_type_id}|${l.source_line_id}|${l.source_batch_id}` === k), l => l.qty);
    const toggle = (s, b) => { const k = selKey(s, b); setError(''); setSel(x => (x.includes(k) ? x.filter(y => y !== k) : [...x, k])); if (sel.includes(k)) setQty(q => Object.fromEntries(Object.entries(q).filter(([qk]) => !qk.startsWith(`${k}#`)))); };
    const setCell = (k, v, max) => setQty(q => ({ ...q, [k]: v === '' ? '' : String(Math.min(Math.max(0, Math.floor(Number(v)) || 0), max)) }));
    const takeAllOf = (x) => setQty(q => ({ ...q, ...Object.fromEntries(Object.entries(x.b.cells).map(([c, n]) => [`${x.key}#${c}`, String(n)])) }));
    const clearOf = (x) => setQty(q => Object.fromEntries(Object.entries(q).filter(([qk]) => !qk.startsWith(`${x.key}#`))));
    // the same batch ticked from two stages / lines: a garment approved at both is one garment (the server checks too)
    const twice = [...new Set(picked.map(x => x.b.batch_id))].filter(bid => picked.filter(x => x.b.batch_id === bid).length > 1)
        .map(bid => picked.find(x => x.b.batch_id === bid).b.floor_no);
    const create = async () => {
        setBusy(true); setError('');
        try { const r = await packingApi.createDispatch({ order_id: orderId, lines }); navigate(`/v3/packing/dispatches/${r.data.id}`); }
        catch (err) { setError(apiError(err, 'Failed to make the dispatch receipt.')); setBusy(false); load(); }
    };
    const live = d.dispatches.filter(x => x.status !== 'CANCELLED');
    return (
        <div>
            <Link to="/v3/packing" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-indigo-600 mb-3"><ArrowLeft size={15} /> Dispatch</Link>
            <div className="flex flex-wrap items-center gap-3 mb-3">
                <h1 className="text-2xl font-black text-slate-900">{d.order.order_no}</h1><SalesOrderStatusBadge status={d.order.status} />
                <span className="text-sm text-slate-500">Buyer <b className="text-slate-700">{d.order.customer_name}</b>{d.order.buyer_po_no ? ` · PO ${d.order.buyer_po_no}` : ''} · ships {fmtDate(d.order.ship_date)} · tolerance {d.tolerance.pct} %</span>
                <Link to={`/v3/orders/${orderId}/close`} className="ml-auto text-sm font-bold text-indigo-700 hover:underline">Ship &amp; close →</Link>
            </div>
            <ErrorBox text={error} />

            <h2 className="font-black text-slate-800 mb-1">1. Tick the batches going on this truck</h2>
            <p className="text-xs text-slate-500 mb-2">Any number of batches, from any line — garments approved at a garment stage by that line and not yet dispatched. A garment is listed once, at the last stage it passed. One receipt shows each batch with its line.</p>
            {sources.length === 0 ? <p className="bg-white border border-slate-200 rounded-xl px-4 py-6 text-center text-sm text-slate-500 mb-4">No garment of this order has been approved on a line yet.</p> : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 mb-4">
                    {sources.map(s => {
                        const free = s.batches.filter(bt => bt.available > 0);
                        const n = free.filter(bt => sel.includes(selKey(s, bt))).length;
                        return (
                            <div key={`${s.stage_type_id}|${s.source_line_id}`} className={`rounded-xl border-2 bg-white ${n ? 'border-indigo-500' : 'border-slate-200'} ${s.available ? '' : 'opacity-60'}`}>
                                <div className="flex items-baseline gap-2 px-4 pt-3 pb-2 border-b border-slate-100">
                                    <span className="font-black text-slate-900">{s.line}</span><span className="text-xs font-semibold text-slate-500">{s.stage}</span>
                                    <span className="ml-auto text-xs text-slate-500"><b className={`text-lg tabular-nums ${s.available ? 'text-indigo-700' : 'text-slate-400'}`}>{s.available}</b> to ship · {s.approved} approved{s.passed_on ? ` · ${s.passed_on} gone on` : ''}</span>
                                </div>
                                {free.length === 0 ? <p className="px-4 py-2 text-xs text-slate-400">{s.passed_on ? 'Everything passed here has gone on to the next stage or been dispatched.' : 'Nothing free here.'}</p> : (
                                    <div className="px-2 py-1.5">
                                        {free.length > 1 && canNew && <button type="button" className="px-2 text-[11px] font-bold text-indigo-700 hover:underline" onClick={() => { const ks = free.map(bt => selKey(s, bt)); const all = ks.every(k => sel.includes(k)); setSel(x => (all ? x.filter(k => !ks.includes(k)) : [...x, ...ks.filter(k => !x.includes(k))])); }}>{free.every(bt => sel.includes(selKey(s, bt))) ? 'untick all' : 'tick all batches'}</button>}
                                        {free.map(bt => {
                                            const on = sel.includes(selKey(s, bt));
                                            return (
                                                <label key={bt.batch_id} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer ${on ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
                                                    <input type="checkbox" checked={on} disabled={!canNew} onChange={() => toggle(s, bt)} aria-label={`Batch ${bt.floor_no} from ${s.line}`} />
                                                    <span className="font-bold text-slate-900">#{bt.floor_no}</span><span className="text-xs text-slate-500 truncate">{bt.batch_code}</span>
                                                    <span className="ml-auto font-black tabular-nums text-indigo-700">{bt.available}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
            {twice.length > 0 && <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Batch {twice.map(x => `#${x}`).join(', ')} is ticked from two lines / stages: a garment approved at both is one garment — don't take it twice (the receipt is refused if the batch hasn't that many different garments).</p>}

            {picked.length > 0 && (
                <>
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                        <h2 className="font-black text-slate-800">2. How many — {picked.length} batch{picked.length === 1 ? '' : 'es'} ticked</h2>
                        {canNew && <span className="ml-auto flex gap-2"><SecondaryButton onClick={() => picked.forEach(takeAllOf)}>Take all from ticked ({sum(picked, x => x.b.available)})</SecondaryButton><SecondaryButton onClick={() => setQty({})}>Clear</SecondaryButton></span>}
                    </div>
                    {picked.map(x => (
                        <div key={x.key} className="mb-4 rounded-xl border border-slate-200 bg-slate-50/50 p-2">
                            <div className="flex flex-wrap items-center gap-3 px-2 pb-2">
                                <span className="font-black text-slate-900">Batch #{x.b.floor_no}</span><span className="text-xs text-slate-500">{x.b.batch_code}</span>
                                <span className="text-sm text-slate-700">from <b>{x.s.line}</b> ({x.s.stage})</span>
                                <span className="text-sm text-slate-600">· {qtyOf(x.key)} of {x.b.available} taken</span>
                                {canNew && <span className="ml-auto flex gap-2"><SecondaryButton onClick={() => takeAllOf(x)}>Take all ({x.b.available})</SecondaryButton><SecondaryButton onClick={() => clearOf(x)}>Clear</SecondaryButton></span>}
                            </div>
                            {d.lines.map(L => <QtyMatrix key={L.line_id} L={L} source={x.b} qty={qty} setCell={setCell} canEdit={canNew} prefix={`${x.key}#`} />)}
                        </div>
                    ))}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50"><tr className="text-left"><th className={th}>Batch</th><th className={th}>From</th><th className={`${th} text-right`}>Available</th><th className={`${th} text-right`}>On this receipt</th></tr></thead>
                            <tbody>{picked.map(x => (
                                <tr key={x.key} className="border-t border-slate-100"><td className="px-3 py-1.5 font-bold">#{x.b.floor_no} <span className="font-normal text-xs text-slate-500">{x.b.batch_code}</span></td><td className="px-3 py-1.5">{x.s.line} <span className="text-xs text-slate-500">({x.s.stage})</span></td>
                                    <td className="px-3 py-1.5 text-right tabular-nums">{x.b.available}</td><td className="px-3 py-1.5 text-right tabular-nums font-bold">{qtyOf(x.key) || '—'}</td></tr>
                            ))}</tbody>
                            <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className="px-3 py-2" colSpan={2}>Total · {picked.filter(x => qtyOf(x.key) > 0).length} batch(es) on the receipt</td><td className="px-3 py-2 text-right tabular-nums">{sum(picked, x => x.b.available)}</td><td className="px-3 py-2 text-right tabular-nums">{total}</td></tr></tfoot>
                        </table>
                    </div>
                    {canNew && <div className="flex justify-end mb-5"><PrimaryButton onClick={create} busy={busy} disabled={busy || !lines.length}><Truck size={14} /> Create dispatch receipt ({total} pcs · {picked.filter(x => qtyOf(x.key) > 0).length} batch{picked.filter(x => qtyOf(x.key) > 0).length === 1 ? '' : 'es'})</PrimaryButton></div>}
                </>
            )}

            <h2 className="font-black text-slate-800 mb-2 mt-5">Order position</h2>
            {d.lines.map(L => <OrderPicture key={L.line_id} L={L} />)}

            <div className="bg-white border border-slate-200 rounded-xl p-4 mt-4">
                <p className="font-black text-slate-800 mb-2">Dispatch receipts</p>
                {d.dispatches.length === 0 ? <p className="text-sm text-slate-400">None yet.</p> : d.dispatches.map(x => (
                    <Link key={x.id} to={`/v3/packing/dispatches/${x.id}`} className="flex flex-wrap items-center gap-3 py-1.5 border-t border-slate-100 first:border-0 text-sm hover:bg-slate-50">
                        <b>{x.dispatch_no}</b><DispatchStatus s={x.status} /><span className="text-slate-600">{x.qty} pcs{x.source_batches ? ` · batch ${x.source_batches}` : x.source_floor_no ? ` · batch #${x.source_floor_no}` : ''}{x.source_line ? ` · from ${x.source_line}` : ''}{x.boxes != null ? ` · ${x.boxes} box(es)` : ''}{x.invoice_no ? ` · invoice ${x.invoice_no}` : ''}</span><span className="ml-auto text-xs text-slate-500">{fmtDate(x.dispatch_date)}</span>
                    </Link>
                ))}
                {live.length > 0 && <p className="border-t border-slate-200 mt-1 pt-2 text-sm font-black text-slate-800">Total {sum(live, x => x.qty)} pcs on {live.length} receipt{live.length === 1 ? '' : 's'} (cancelled left out)</p>}
            </div>
        </div>
    );
}
