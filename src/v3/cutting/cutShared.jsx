// Shared bits for 3.0 cutting: status labels, the order grid (planned / cut / to cut per colour × size).
// The lay sheet and cut sheet PDFs are in cutPrint.js (17 Oct 2026).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cuttingApi } from '../api/cuttingApi';
import { TONE } from '../components/Section';
import { Field, inputCls } from '../components/ui';

export const CUT_STATUS = {
    DRAFT:     { label: 'Draft',     cls: 'bg-slate-50 text-slate-600 border-slate-300' },
    CUTTING:   { label: 'Cutting',   cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    CUT:       { label: 'Cut — to numbering', cls: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
    CANCELLED: { label: 'Cancelled', cls: 'bg-slate-50 text-slate-400 border-slate-300' },
};
// Layer length is in inches; a roll counts in its fabric's unit (m or yd; kg has no lay length).
export const LEN_PER_IN = { m: 0.0254, yd: 1 / 36 };
export const IN_TO_M = LEN_PER_IN.m;
export const perLay = (inches, uom) => (LEN_PER_IN[uom] && Number(inches) > 0 ? Number(inches) * LEN_PER_IN[uom] : null);
export const layerText = (inches) => `${fmt(inches * LEN_PER_IN.m, 2)} m = ${fmt(inches * LEN_PER_IN.yd, 2)} yd`;
export const fmt = (v, d = 3) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: d });

// Layer length in the unit the floor works in (12 Dec 2026, owner: "layer length is fixed uom as inches"): typed in m, in
// or yd, saved in inches as before (2 decimals — 4.61 m is 181.50 in and reads back 4.61 m). Metres by default; the
// last unit chosen is remembered on this PC.
export const LEN_UNITS = { m: { perIn: 0.0254, dp: 3 }, in: { perIn: 1, dp: 2 }, yd: { perIn: 1 / 36, dp: 3 } };
const UNIT_KEY = 'v3.cutting.layerUnit';
const savedUnit = () => { try { const u = localStorage.getItem(UNIT_KEY); return LEN_UNITS[u] ? u : 'm'; } catch { return 'm'; } };
export const toInches = (v, unit) => Math.round((Number(v) / LEN_UNITS[unit].perIn) * 100) / 100;
export const fromInches = (inches, unit) => { const f = 10 ** LEN_UNITS[unit].dp; return Math.round(Number(inches) * LEN_UNITS[unit].perIn * f) / f; };
// "5.779 m (227.5 in = 6.319 yd)" — metres first, as the floor reads it.
export const layerLabel = (inches) => `${fmt(fromInches(inches, 'm'))} m (${fmt(inches, 2)} in = ${fmt(fromInches(inches, 'yd'))} yd)`;

// value / onChange: inches as a string ('' when empty), like the inputs it replaces.
export function LengthField({ label = 'Layer length', required = false, value, onChange, autoFocus = false }) {
    const [unit, setUnit] = useState(savedUnit);
    const [text, setText] = useState(() => (value === '' || value == null ? '' : String(fromInches(value, unit))));
    const asInches = (t, u) => (t === '' ? '' : String(toInches(t, u)));
    // Filled from outside (a plan lay, the saved batch): show it in the chosen unit.
    useEffect(() => {
        if (asInches(text, unit) !== String(value ?? '')) setText(value === '' || value == null ? '' : String(fromInches(value, unit)));
    }, [value]);   // eslint-disable-line react-hooks/exhaustive-deps
    const pickUnit = (u) => {
        try { localStorage.setItem(UNIT_KEY, u); } catch { /* private mode */ }
        setUnit(u);
        setText(value === '' || value == null ? '' : String(fromInches(value, u)));
    };
    const n = Number(value);
    const others = Object.keys(LEN_UNITS).filter(u => u !== unit);
    return (
        <Field label={`${label}${required ? ' *' : ''}`} hint={value !== '' && n > 0 ? `= ${others.map(u => `${fmt(fromInches(n, u), LEN_UNITS[u].dp)} ${u}`).join(' = ')} per lay` : ' '}>
            <div className="flex">
                <input className={`${inputCls} rounded-r-none`} type="number" min="0" step="any" value={text} autoFocus={autoFocus} aria-label={`${label} in ${unit}`}
                    onChange={e => { setText(e.target.value); onChange(asInches(e.target.value, unit)); }} />
                <select className="px-2 text-sm font-bold border border-l-0 border-slate-300 rounded-r-lg bg-slate-50 text-slate-700" value={unit} onChange={e => pickUnit(e.target.value)} aria-label="Unit">
                    {Object.keys(LEN_UNITS).map(u => <option key={u} value={u}>{u}</option>)}
                </select>
            </div>
        </Field>
    );
}

// Number each cake separately (21 Dec 2026, migration 131; owner: "build it with 34A / 34B, default on"). Continuous numbering
// only: a size cut 2 to a lay is 2 cakes side by side, and each cake is numbered by layer down the whole lay across the rolls —
// 34A 1, 2, 3 … and 34B 1, 2, 3 … (the cake letter is in the garment number: 564-549-34A-007).
// ratios: [{ name, ratio }]. Shown only for mode 2.
export const cakeSizes = (ratios) => (ratios || []).filter(r => Number(r.ratio) > 1);
export const cakeText = (ratios) => cakeSizes(ratios).map(r => Array.from({ length: Math.min(Number(r.ratio), 26) }, (_, i) => `${r.name}${String.fromCharCode(65 + i)}`).join(' / ')).join(', ');
export function CakeToggle({ mode, value, onChange, ratios }) {
    if (mode !== 'MODE_2') return null;
    const multi = cakeSizes(ratios);
    return (
        <label className="flex items-start gap-2 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <input type="checkbox" className="mt-0.5" checked={value} onChange={e => onChange(e.target.checked)} />
            <span><b>Number each cake separately</b>
                <span className="block text-xs text-slate-500">
                    {multi.length
                        ? (value ? `Each cake gets its own count by layer, down the whole lay across the rolls: ${cakeText(ratios)} — each starts at 1.` : `Cakes counted together: ${multi.map(r => r.name).join(', ')} runs 1, 2, 3 … through both cakes roll by roll.`)
                        : 'Applies to sizes cut more than once to a lay (ratio 2 or more) — none in this ratio yet.'}
                </span>
            </span>
        </label>
    );
}

export function useCuttingPermissions() {
    const [p, setP] = useState({ manage: false, cut: false, view: false, priority: false });
    useEffect(() => { cuttingApi.permissions().then(res => setP(res.data)).catch(() => {}); }, []);
    return p;
}

// Batch priority (17 Oct 2026): 1 = most urgent … 5 = lowest, 3 = normal (shown only when not normal).
export const PRIORITY = { 1: ['P1 urgent', 'bg-rose-600 text-white border-rose-600'], 2: ['P2 high', 'bg-orange-100 text-orange-800 border-orange-300'], 3: ['P3 normal', 'bg-slate-50 text-slate-600 border-slate-300'], 4: ['P4 low', 'bg-slate-50 text-slate-500 border-slate-200'], 5: ['P5 lowest', 'bg-slate-50 text-slate-400 border-slate-200'] };
export const PriorityBadge = ({ p, note, always = false }) => (p && (always || Number(p) !== 3)
    ? <span title={note || ''} className={`inline-block text-[10px] font-black px-1.5 py-0.5 rounded border align-middle ${PRIORITY[p]?.[1] || ''}`}>{PRIORITY[p]?.[0] || `P${p}`}</span> : null);

// Page sections (Section / TONE) now live in ../components/Section.jsx — re-exported for the cutting pages.
export { TONE, Section } from '../components/Section';

// Done bar for a total cell: green when complete, red when over the ceiling (the plan, or ordered + allowance).
const DoneBar = ({ cut, planned, ceiling = planned }) => {
    const pct = planned ? Math.round((cut / planned) * 100) : 0;
    return (
        <span className="flex items-center justify-end gap-1.5 mt-0.5">
            <span className="w-14 h-1.5 rounded-full bg-slate-200 overflow-hidden"><span className={`block h-full ${cut > ceiling ? 'bg-rose-500' : cut >= planned && planned ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${Math.min(100, pct)}%` }} /></span>
            <span className="text-[11px] font-semibold text-slate-500 w-9 text-right">{pct}%</span>
        </span>
    );
};

// planned / cut per colour × size for the order line (all batches) — 20 Oct 2026: a summary first (garments cut per
// size with the plan in grey, a Total column with % done, a Total row); tap a colour for its breakdown per size —
// planned, this batch / earlier batches (`mine`: this batch's garments per `colour|size`, already inside `cut`),
// the projection of a batch being made (`extra`, added on top) and the balance still to cut.
// `tone` tints its header / totals row; `bare` drops its own card (when it sits inside a Section).
// 20 Dec 2026 (Orders to cut line view, owner "build both"): `byBatch` — [{ batch_id, floor_no, status, colour_id,
// size_id, cut }] — lists each batch's garments under an opened colour, and the Total row opens every batch across all
// colours; `basis="ordered"` shows only the ordered quantity as the plan (owner 20 Dec: "allowance is permitted extra") —
// green once the order is met, red only past ordered + allowance.
export function OrderGrid({ grid, extra = null, mine = null, tone = 'slate', bare = false, byBatch = null, basis = 'planned' }) {
    const t0 = TONE[tone];
    const [openColour, setOpenColour] = useState(null);
    const [openTotal, setOpenTotal] = useState(false);
    const vsOrder = basis === 'ordered';
    const target = vsOrder ? 'Ordered' : 'Planned';
    const cell = (c, s) => grid.cells.find(x => x.colour_id === c && x.size_id === s);
    const colours = grid.colours.filter(c => grid.cells.some(x => x.colour_id === c.id));
    const key = (c, s) => `${c}|${s}`;
    const numsOf = (c, s) => {
        const x = cell(c, s);
        const add = extra?.[key(c, s)] || 0;
        const own = mine?.[key(c, s)] || 0;
        const planned = (vsOrder ? x?.ordered : x?.planned) || 0;
        const ceiling = x?.planned || 0;
        const cut = (x?.cut || 0) + add;
        return { has: Boolean(x || add), planned, ceiling, cut, add, own, earlier: (x?.cut || 0) - own, balance: planned - cut };
    };
    const sum = (list, f) => list.reduce((s, v) => s + f(v), 0);
    const rowTotal = (c) => { const n = grid.sizes.map(s => numsOf(c, s.id)); return { cut: sum(n, x => x.cut), planned: sum(n, x => x.planned), ceiling: sum(n, x => x.ceiling), add: sum(n, x => x.add), own: sum(n, x => x.own) }; };
    const colTotal = (s) => { const n = colours.map(c => numsOf(c.id, s)); return { cut: sum(n, x => x.cut), planned: sum(n, x => x.planned), ceiling: sum(n, x => x.ceiling) }; };
    const all = colours.map(c => rowTotal(c.id));
    const grand = { cut: sum(all, x => x.cut), planned: sum(all, x => x.planned), ceiling: sum(all, x => x.ceiling), add: sum(all, x => x.add), own: sum(all, x => x.own) };
    const cellTone = (cut, planned, ceiling = planned) => (cut > ceiling ? 'text-rose-700 font-bold' : cut >= planned && planned ? 'text-emerald-700 font-semibold' : '');
    // Batches in the order they were made, each with its garments per colour|size.
    const batches = [];
    if (byBatch) {
        const seen = new Map();
        for (const r of byBatch) {
            let b = seen.get(r.batch_id);
            if (!b) { b = { id: r.batch_id, floor_no: r.floor_no, status: r.status, cut: new Map() }; seen.set(r.batch_id, b); batches.push(b); }
            b.cut.set(key(r.colour_id, r.size_id), (b.cut.get(key(r.colour_id, r.size_id)) || 0) + Number(r.cut || 0));
        }
    }
    const batchLabel = (b) => (
        <Link to={`/v3/cutting/batches/${b.id}`} onClick={e => e.stopPropagation()} className="text-indigo-700 hover:underline">
            <b>#{b.floor_no}</b>{b.status && b.status !== 'CUT' ? <span className="font-normal text-slate-400"> · {CUT_STATUS[b.status]?.label || b.status}</span> : ''}
        </Link>
    );
    // Breakdown lines under an opened colour: { key, label, vals per size, total, cls, bal }
    const detail = (c) => {
        const per = (f) => grid.sizes.map(s => { const n = numsOf(c, s.id); return n.has ? f(n, s.id) : null; });
        const lines = [{ key: 'target', label: target, vals: per(n => n.planned) }];
        if (mine) lines.push({ key: 'mine', label: 'This batch', vals: per(n => n.own) }, { key: 'earlier', label: 'Earlier batches', vals: per(n => n.earlier) });
        else if (byBatch) {
            for (const b of batches) {
                const vals = per((n, sid) => b.cut.get(key(c, sid)) || 0);
                if (vals.some(v => v)) lines.push({ key: `b${b.id}`, label: batchLabel(b), vals });
            }
            lines.push({ key: 'sofar', label: 'Cut so far', vals: per(n => n.cut - n.add), cls: 'font-semibold' });
        } else lines.push({ key: 'sofar', label: 'Cut so far', vals: per(n => n.cut - n.add) });
        if (extra) lines.push({ key: 'extra', label: 'This new batch', vals: per(n => n.add), cls: 'text-indigo-700 font-semibold' });
        lines.push({ key: 'bal', label: 'Balance to cut', vals: per(n => n.balance), cls: 'font-semibold', bal: true });
        return lines.map(l => ({ ...l, total: l.vals.reduce((s, v) => s + (v || 0), 0) }));
    };
    const fmtBal = (v) => (v < 0 ? `${fmt(-v)} over` : fmt(v));
    const detailRow = (prefix, l) => (
        <tr key={`${prefix}-${l.key}`} className={`bg-slate-50 text-xs ${l.cls || ''}`}>
            <td className="pl-8 pr-3 py-1 text-slate-500 font-semibold whitespace-nowrap">{l.label}</td>
            {l.vals.map((v, j) => <td key={j} className={`px-3 py-1 text-right tabular-nums ${l.bal && v < 0 ? 'text-rose-700' : ''}`}>{v == null ? '' : l.bal ? fmtBal(v) : fmt(v)}</td>)}
            <td className={`px-3 py-1 text-right tabular-nums border-l border-slate-200 ${l.bal && l.total < 0 ? 'text-rose-700' : ''}`}>{l.bal ? fmtBal(l.total) : fmt(l.total)}</td>
        </tr>
    );
    // Total row opened: every batch across all colours, per size (blank for a size this line has none of).
    const usedSize = (sid) => colours.some(c => numsOf(c.id, sid).has);
    const totalByBatch = () => batches.map(b => {
        const vals = grid.sizes.map(s => (usedSize(s.id) ? sum(colours, c => b.cut.get(key(c.id, s.id)) || 0) : null));
        return { key: `b${b.id}`, label: batchLabel(b), vals, total: sum(vals, v => v || 0) };
    }).filter(l => l.total);
    return (
        <div className={bare ? 'overflow-x-auto' : 'bg-white border border-slate-200 rounded-xl overflow-x-auto'}>
            <table className="w-full text-sm">
                <thead className={`${t0.head} text-xs font-bold uppercase tracking-wider`}>
                    <tr><th className="px-3 py-2 text-left">Colour</th>{grid.sizes.map(s => <th key={s.id} className="px-3 py-2 text-right">{s.name}</th>)}<th className="px-3 py-2 text-right border-l border-slate-200">Total</th></tr>
                </thead>
                <tbody>
                    {colours.map((c, i) => {
                        const t = all[i];
                        const isOpen = openColour === c.id;
                        return [
                            <tr key={c.id} className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? 'bg-slate-50' : ''}`} onClick={() => setOpenColour(isOpen ? null : c.id)}>
                                <td className="px-3 py-2 font-semibold whitespace-nowrap">
                                    <button type="button" className="inline-flex items-center gap-1 text-left" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} ${c.name} by batch`}>
                                        <span className={`inline-block text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''}`}>▸</span>{c.name}
                                    </button>
                                </td>
                                {grid.sizes.map(s => {
                                    const n = numsOf(c.id, s.id);
                                    if (!n.has) return <td key={s.id} className="px-3 py-2 text-right text-slate-300">—</td>;
                                    return <td key={s.id} className={`px-3 py-2 text-right tabular-nums ${cellTone(n.cut, n.planned, n.ceiling)} ${n.add ? 'bg-indigo-50/60' : ''}`}>{fmt(n.cut)}<span className="text-[11px] font-normal text-slate-400"> /{fmt(n.planned)}</span></td>;
                                })}
                                <td className={`px-3 py-2 text-right tabular-nums border-l border-slate-200 whitespace-nowrap ${cellTone(t.cut, t.planned, t.ceiling)}`}>
                                    {fmt(t.cut)}<span className="text-[11px] font-normal text-slate-400"> /{fmt(t.planned)}</span>
                                    {t.add > 0 && <span className="block text-[11px] font-semibold text-indigo-700">+{fmt(t.add)} new batch</span>}
                                    <DoneBar cut={t.cut} planned={t.planned} ceiling={t.ceiling} />
                                </td>
                            </tr>,
                            ...(isOpen ? detail(c.id).map(l => detailRow(c.id, l)) : []),
                        ];
                    })}
                </tbody>
                <tfoot className={`${t0.foot} border-t-2 font-bold`}>
                    <tr className={byBatch ? 'cursor-pointer' : ''} onClick={byBatch ? () => setOpenTotal(v => !v) : undefined}>
                        <td className="px-3 py-2 whitespace-nowrap">
                            {byBatch ? (
                                <button type="button" className="inline-flex items-center gap-1 text-left" aria-expanded={openTotal} aria-label={`${openTotal ? 'Hide' : 'Show'} all colours by batch`}>
                                    <span className={`inline-block text-slate-400 transition-transform ${openTotal ? 'rotate-90' : ''}`}>▸</span>Total
                                </button>
                            ) : 'Total'}
                        </td>
                        {grid.sizes.map(s => { const t = colTotal(s.id); return <td key={s.id} className={`px-3 py-2 text-right tabular-nums ${cellTone(t.cut, t.planned, t.ceiling)}`}>{fmt(t.cut)}<span className="block text-[11px] font-normal text-slate-400">of {fmt(t.planned)}</span></td>; })}
                        <td className={`px-3 py-2 text-right tabular-nums border-l border-slate-200 whitespace-nowrap ${cellTone(grand.cut, grand.planned, grand.ceiling)}`}>
                            {fmt(grand.cut)}<span className="text-[11px] font-normal text-slate-400"> /{fmt(grand.planned)}</span>
                            {mine && grand.own > 0 && <span className="block text-[11px] font-semibold text-slate-500">{fmt(grand.own)} this batch</span>}
                            {grand.add > 0 && <span className="block text-[11px] font-semibold text-indigo-700">+{fmt(grand.add)} new batch</span>}
                            <DoneBar cut={grand.cut} planned={grand.planned} ceiling={grand.ceiling} />
                        </td>
                    </tr>
                    {byBatch && openTotal && (() => {
                        const rows = totalByBatch();
                        if (!rows.length) return <tr className="bg-slate-50 text-xs font-normal"><td colSpan={grid.sizes.length + 2} className="pl-8 pr-3 py-1.5 text-slate-400">No garments cut on this line yet.</td></tr>;
                        return [...rows.map(l => detailRow('all', { ...l, cls: 'font-normal' })),
                            detailRow('all', { key: 'sofar', label: 'Cut so far', vals: grid.sizes.map(s => (usedSize(s.id) ? colTotal(s.id).cut : null)), total: grand.cut, cls: 'font-semibold' }),
                            detailRow('all', { key: 'bal', label: 'Balance to cut', vals: grid.sizes.map(s => { if (!usedSize(s.id)) return null; const t = colTotal(s.id); return t.planned - t.cut; }), total: grand.planned - grand.cut, cls: 'font-semibold', bal: true })];
                    })()}
                </tfoot>
            </table>
            <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">
                {vsOrder
                    ? `Garments cut / ordered — green once the order is met. The ${grid.allowance_pct}% cut allowance is permitted extra, not part of the plan: "over" within it is fine, red only past it. Tap a colour for its batches; tap Total for every batch.`
                    : `Garments cut / planned (ordered + ${grid.allowance_pct}% cut allowance) — tap a colour for planned, by batch and balance to cut. Red = over-cut (allowed, with a warning).`}
            </p>
        </div>
    );
}
