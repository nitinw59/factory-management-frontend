// The sample plan (27 Nov 2026, migration 94; backend controllers/v3/samplePlanController.js) — shared by the order's
// Samples tab, the Samples page's Approval tab, the sample request page and the cutting pages.
import { Link } from 'react-router-dom';
import { Lock, Unlock, ShieldCheck } from 'lucide-react';

// where a planned sample stands (planLines → state)
export const PLAN_STATE = {
    APPROVED: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    REJECTED: { label: 'Rejected', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
    SENT: { label: 'With buyer', cls: 'bg-sky-50 text-sky-800 border-sky-300' },
    IN_PROGRESS: { label: 'Being made', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    NOT_STARTED: { label: 'Not started', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
    DROPPED: { label: 'Dropped', cls: 'bg-slate-50 text-slate-400 border-slate-200 line-through' },
};
export const VERDICT = {
    APPROVED: { label: 'Approved', cls: 'text-emerald-700' },
    APPROVED_COMMENTS: { label: 'Approved with comments', cls: 'text-emerald-700' },
    REJECTED: { label: 'Rejected', cls: 'text-rose-700' },
};
export const PlanChip = ({ state }) => {
    const s = PLAN_STATE[state] || PLAN_STATE.NOT_STARTED;
    return <span className={`text-[11px] font-black px-2 py-0.5 rounded border whitespace-nowrap ${s.cls}`}>{s.label}</span>;
};
export const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—');

// The rounds of a planned sample: SR3/… links with the buyer's verdict.
export function Rounds({ rounds }) {
    if (!rounds?.length) return <span className="text-slate-400">—</span>;
    return (
        <ul className="space-y-0.5">
            {rounds.map(r => (
                <li key={r.request_id} className="text-xs">
                    <Link to={`/v3/samples/${r.request_id}`} className="font-semibold text-indigo-700 hover:underline">R{r.round_no} · {r.request_no}</Link>
                    {r.verdict ? <span className={`font-bold ${VERDICT[r.verdict]?.cls || ''}`}> — {VERDICT[r.verdict]?.label}</span>
                        : <span className="text-slate-500"> — {r.status === 'DRAFT' ? 'draft' : 'with buyer'}</span>}
                    {r.comment && <span className="block text-slate-500 pl-3">“{r.comment}”</span>}
                </li>
            ))}
        </ul>
    );
}

// Cutting pages: may this line be cut, as far as samples go? (sample_gate from the backend; a release for cutting covers
// only the samples planned before it was given — blocker.covered)
export function SampleGateBanner({ gate, orderId }) {
    // 30 Dec 2026: nobody has planned samples for the line yet, or said none is needed
    if (gate?.needs_plan) return (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            <Lock size={16} className="mt-0.5 shrink-0" />
            <div><b>Cutting held — no samples planned for this line</b>
                <span className="block text-xs mt-0.5">Before the first cut batch the merchandiser plans the samples (PP, size set), or records “no sample needed” with a reason, on the {orderId ? <Link to={`/v3/sales-orders/${orderId}?tab=samples`} className="font-bold underline">order's Samples tab</Link> : 'order\'s Samples tab'}.</span></div>
        </div>
    );
    if (!gate || (!gate.blockers?.length)) return null;
    const held = gate.blockers.filter(b => !b.covered);
    if (gate.allowed) {
        return (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <Unlock size={16} className="mt-0.5 shrink-0" />
                <div><b>Released for cutting before sample approval</b>{gate.released?.by_name ? ` by ${gate.released.by_name}` : ''}{gate.released?.reason ? ` — ${gate.released.reason}` : ''}
                    <span className="block text-xs">Still waiting: {gate.blockers.map(b => b.text).join(' · ')}</span></div>
            </div>
        );
    }
    return (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            <Lock size={16} className="mt-0.5 shrink-0" />
            <div><b>Cutting held — samples wait for the buyer's approval</b>
                <ul className="list-disc ml-5 text-xs mt-0.5">{held.map(b => <li key={b.plan_line_id}>{b.text}</li>)}</ul>
                {gate.released && <span className="block text-xs mt-1">The order was released for cutting{gate.released.by_name ? ` by ${gate.released.by_name}` : ''} before {held.length === 1 ? 'this sample was' : 'these samples were'} planned — the release doesn't cover {held.length === 1 ? 'it' : 'them'}.</span>}
                <span className="block text-xs mt-1">The merchandiser records the buyer's verdict on the {orderId ? <Link to={`/v3/sales-orders/${orderId}?tab=samples`} className="font-bold underline">order's Samples tab</Link> : 'order\'s Samples tab'}. Only the factory admin can release cutting before approval (Order BOM → … → Release for cutting{gate.released ? ', after revoking the earlier release' : ''}).</span></div>
        </div>
    );
}

// One order line's gate as a short line (Samples tab).
export function LineGate({ blockers, released, needsPlan, waiver }) {
    const held = (blockers || []).filter(b => !b.covered);
    if (needsPlan) return <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700"><Lock size={13} /> Cutting held — no samples planned</span>;
    if (waiver) return <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><ShieldCheck size={13} /> No sample needed</span>;
    if (!blockers?.length) return <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><ShieldCheck size={13} /> No sample holds cutting</span>;
    if (!held.length) return <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800"><Unlock size={13} /> Released for cutting{released?.by_name ? ` by ${released.by_name}` : ''} — {blockers.length} sample(s) still waiting</span>;
    return <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700"><Lock size={13} /> Cutting held — {held.map(b => b.type_name).join(', ')} not approved{released ? ' (planned after the release)' : ''}</span>;
}

// Garments per colour × size (with a size-set preset) — cells: Map("colour|size" → "qty")
export function CellsGrid({ grid, cells, setCells }) {
    const val = (c, s) => cells.get(`${c}|${s}`) || '';
    const set = (c, s, v) => setCells(m => new Map(m).set(`${c}|${s}`, v));
    const total = [...cells.values()].reduce((a, v) => a + (Number(v) || 0), 0);
    return (
        <div>
            <div className="flex items-center gap-3 mb-1.5"><span className="text-xs font-bold uppercase tracking-wider text-slate-500">Garments per colour × size</span>
                <button type="button" className="text-xs font-bold text-indigo-700 hover:underline" onClick={() => setCells(new Map(grid.colours.flatMap(c => grid.sizes.map(s => [`${c.id}|${s.id}`, '1']))))}>Size set — 1 per size per colour</button>
                <button type="button" className="text-xs font-bold text-slate-500 hover:underline" onClick={() => setCells(new Map())}>clear</button></div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="text-sm">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500"><tr><th className="px-3 py-1.5 text-left">Colour</th>{grid.sizes.map(s => <th key={s.id} className="px-2 py-1.5 text-center">{s.name}</th>)}<th className="px-3 py-1.5 text-right">Total</th></tr></thead>
                    <tbody>{grid.colours.map(c => (
                        <tr key={c.id} className="border-t border-slate-100">
                            <td className="px-3 py-1 font-semibold whitespace-nowrap">{c.name}</td>
                            {grid.sizes.map(s => <td key={s.id} className="px-1 py-1"><input className="w-14 px-1.5 py-1 text-center border border-slate-300 rounded" type="number" min="0" step="1" value={val(c.id, s.id)} onChange={e => set(c.id, s.id, e.target.value)} aria-label={`${c.name} ${s.name}`} /></td>)}
                            <td className="px-3 py-1 text-right font-bold tabular-nums">{grid.sizes.reduce((a, s) => a + (Number(val(c.id, s.id)) || 0), 0)}</td>
                        </tr>
                    ))}</tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold"><td className="px-3 py-1.5">Total</td>
                        {grid.sizes.map(s => <td key={s.id} className="px-2 py-1.5 text-center tabular-nums">{grid.colours.reduce((a, c) => a + (Number(val(c.id, s.id)) || 0), 0)}</td>)}
                        <td className="px-3 py-1.5 text-right tabular-nums">{total}</td></tr></tfoot>
                </table>
            </div>
        </div>
    );
}
export const cellsOut = (cells) => [...cells.entries()].filter(([, v]) => Number(v) > 0).map(([k, v]) => { const [colour_id, size_id] = k.split('|'); return { colour_id, size_id, qty: Number(v) }; });
export const cellsIn = (list) => new Map((list || []).map(c => [`${c.colour_id}|${c.size_id}`, String(c.qty)]));

// Quantities: pieces whole, metres / kg to 2 decimals.
export const qtyFmt = (v, uom) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 2 });
// "15 pcs · 10,000 m" — a column's total over mixed units
const byUom = (rows, key) => {
    const t = new Map();
    for (const r of rows) t.set(r.uom, (t.get(r.uom) || 0) + Number(r[key] || 0));
    return [...t].filter(([, v]) => v > 0.0005).map(([u, v]) => `${qtyFmt(v, u)} ${u}`).join(' · ') || '—';
};

// What the order's planned samples still need, per item, and how it is covered (phase 2, 28 Nov 2026 — the pegging's sample
// rows): issued already · free stock · on a requisition · on a PO · still to buy (on the buy list). items from
// GET /samples/plan → material.items.
export function SampleMaterial({ items }) {
    if (!items?.length) return <p className="px-4 py-3 text-sm text-slate-500">Nothing more to source — every open round's trims and fabric are issued, or the samples are approved.</p>;
    const n = (v, u, cls = '') => <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${cls}`}>{v > 0.0005 ? `${qtyFmt(v, u)} ${u}` : <span className="text-slate-300">—</span>}</td>;
    return (
        <table className="w-full text-sm min-w-[1000px]">
            <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                <th className="px-4 py-2">Item</th><th className="px-3 py-2">For</th><th className="px-3 py-2 text-right">Needed</th><th className="px-3 py-2 text-right">Issued</th>
                <th className="px-3 py-2 text-right">Free stock</th><th className="px-3 py-2 text-right">On requisition</th><th className="px-3 py-2 text-right">On PO</th>
                <th className="px-3 py-2 text-right">To buy</th><th className="px-3 py-2">Needed by</th></tr></thead>
            <tbody>{items.map(i => (
                <tr key={`${i.kind}:${i.item_id}`} className="border-t border-slate-100 align-top">
                    <td className="px-4 py-2"><span className="font-semibold text-slate-800">{i.label}</span><span className="block text-xs text-slate-500">{i.kind === 'FABRIC' ? 'Fabric' : i.type_name}</span></td>
                    <td className="px-3 py-2 text-xs text-slate-600 max-w-[240px]">{i.for}</td>
                    {n(i.required, i.uom, 'font-semibold')}{n(i.issued, i.uom)}{n(i.from_stock, i.uom)}{n(i.on_pr, i.uom)}{n(i.on_po, i.uom)}
                    {n(i.to_raise, i.uom, i.to_raise > 0.0005 ? 'font-black text-rose-700' : '')}
                    <td className="px-3 py-2 whitespace-nowrap">{day(i.needed_by)}</td>
                </tr>
            ))}</tbody>
            <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold">
                <td className="px-4 py-2">Total · {items.length} item(s)</td><td />
                <td className="px-3 py-2 text-right">{byUom(items, 'required')}</td><td className="px-3 py-2 text-right">{byUom(items, 'issued')}</td>
                <td className="px-3 py-2 text-right">{byUom(items, 'from_stock')}</td><td className="px-3 py-2 text-right">{byUom(items, 'on_pr')}</td>
                <td className="px-3 py-2 text-right">{byUom(items, 'on_po')}</td>
                <td className="px-3 py-2 text-right text-rose-700">{items.filter(i => i.to_raise > 0.0005).length} to buy · {byUom(items, 'to_raise')}</td><td /></tr></tfoot>
        </table>
    );
}

// Sample request page: per item what this request still needs against free stock now (samples are issued from free stock,
// which nothing reserves — phase 2). rows from GET /samples/:id → stock_check.
export function StockCheck({ rows, draft }) {
    if (!rows?.length) return null;
    const short = rows.filter(r => r.short > 0.0005);
    return (
        <div className={`rounded-xl border px-4 py-3 ${short.length ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
            <p className={`text-sm font-bold ${short.length ? 'text-amber-900' : 'text-emerald-900'}`}>
                {short.length ? `Free stock doesn't cover ${short.length} item(s) yet` : 'Free stock covers what this sample still needs'}
                <span className="font-normal"> — {draft ? 'the Order BOM × these garments' : 'what is still to hand over'}, against free stock now (on hand − every order’s reservation). Free stock isn't held for samples, so check before the store prepares it.</span>
            </p>
            <table className="mt-2 w-full text-sm">
                <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="py-1 pr-3">Item</th><th className="py-1 px-3 text-right">Needs</th><th className="py-1 px-3 text-right">Free stock now</th><th className="py-1 pl-3 text-right">Short</th></tr></thead>
                <tbody>{rows.map(r => (
                    <tr key={`${r.kind}:${r.item_id}`} className="border-t border-black/5">
                        <td className="py-1 pr-3">{r.label}<span className="ml-1 text-xs text-slate-500">{r.kind === 'FABRIC' ? 'fabric' : ''}</span></td>
                        <td className="py-1 px-3 text-right tabular-nums">{qtyFmt(r.need, r.uom)} {r.uom}</td>
                        <td className="py-1 px-3 text-right tabular-nums">{qtyFmt(r.free, r.uom)} {r.uom}</td>
                        <td className={`py-1 pl-3 text-right tabular-nums ${r.short > 0.0005 ? 'font-black text-rose-700' : 'text-slate-300'}`}>{r.short > 0.0005 ? `${qtyFmt(r.short, r.uom)} ${r.uom}` : '—'}</td>
                    </tr>
                ))}</tbody>
                <tfoot><tr className="border-t-2 border-black/10 text-xs font-bold"><td className="py-1 pr-3">Total · {rows.length} item(s)</td><td className="py-1 px-3 text-right">{byUom(rows, 'need')}</td><td /><td className="py-1 pl-3 text-right text-rose-700">{short.length} short</td></tr></tfoot>
            </table>
        </div>
    );
}
