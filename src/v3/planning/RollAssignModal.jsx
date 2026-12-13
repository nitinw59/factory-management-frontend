// Fabric is allocated in whole rolls (19 Oct 2026, "on clicking assign open modal with list of rolls and user select and
// assign fabric rolls, allow selection until required quantity is hit"). The fabric store ticks free rolls of the fabric;
// ticking is allowed while the ticked total is below what the order still needs — the roll that crosses it is the last
// one. Rolls the order already holds can be given back (un-assign) with a reason.
//
// Search and filters (12 Dec 2026, owner: "Assign rolls — add search and filter"): search roll no. / dye lot / shade band /
// location; filter by dye lot, shade band (roll checks, migration 122), width (tape-measured if checked, else the GRN's),
// location and length; sort; "ticked only". Ticks are kept when a filter hides a roll (the footer says how many are hidden);
// Select all works on the rolls shown, by the same rule as ticking one by one.
import { useEffect, useMemo, useState } from 'react';
import Modal from '../../shared/Modal';
import { planningApi } from '../api/planningApi';
import { apiError } from '../api/mastersApi';
import { inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, SearchInput } from '../components/ui';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const NONE = '__none__';
const widthOf = (r) => (r.measured_width ? `${r.measured_width} ${r.measured_width_unit || ''}`.trim() : r.width ? `${r.width} ${r.width_unit || ''}`.trim() : null);
const SORTS = {
    received: { label: 'Received first', fn: null },
    longest: { label: 'Longest first', fn: (a, b) => b.qty - a.qty },
    shortest: { label: 'Shortest first', fn: (a, b) => a.qty - b.qty },
    roll: { label: 'Roll no.', fn: (a, b) => String(a.roll_no).localeCompare(String(b.roll_no), 'en', { numeric: true }) },
    lot: { label: 'Dye lot, then roll', fn: (a, b) => String(a.dye_lot || '~').localeCompare(String(b.dye_lot || '~'), 'en', { numeric: true }) || String(a.roll_no).localeCompare(String(b.roll_no), 'en', { numeric: true }) },
};
const EMPTY = { q: '', lot: '', shade: '', width: '', loc: '', min: '', max: '', ticked: false, sort: 'received' };

// The distinct values of one field, with roll counts and metres: [{ v, n, qty }] (NONE for rolls without it, last).
function optionsOf(rolls, get) {
    const m = new Map();
    for (const r of rolls) { const v = get(r) || NONE; const o = m.get(v) || { v, n: 0, qty: 0 }; o.n += 1; o.qty += r.qty; m.set(v, o); }
    return [...m.values()].sort((a, b) => (a.v === NONE) - (b.v === NONE) || String(a.v).localeCompare(String(b.v), 'en', { numeric: true }));
}
function FilterSelect({ label, value, onChange, options, u, noneText }) {
    if (options.length < 2 && !value) return null;   // one value only: nothing to filter
    return (
        <select className={`${inputCls} !w-auto !max-w-[230px] !py-1.5`} value={value} onChange={e => onChange(e.target.value)} aria-label={label}>
            <option value="">{label}: all</option>
            {options.map(o => <option key={o.v} value={o.v}>{o.v === NONE ? noneText : `${label} ${o.v}`} — {o.n} roll{o.n === 1 ? '' : 's'} · {fmt(o.qty)} {u}</option>)}
        </select>
    );
}

// target: { orderId, orderNo, itemId, label }
export default function RollAssignModal({ target, canAssign, onClose, onDone }) {
    const [d, setD] = useState(null);
    const [pick, setPick] = useState([]);          // free roll ids, in the order ticked
    const [back, setBack] = useState(new Set());   // held roll ids to give back
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [f, setF] = useState(EMPTY);
    const setFilter = (k) => (v) => setF(x => ({ ...x, [k]: v }));
    useEffect(() => { planningApi.fabricRolls(target.orderId, target.itemId).then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load the rolls.'))); }, [target]);

    const free = useMemo(() => d?.free || [], [d]);
    const opts = useMemo(() => ({
        lot: optionsOf(free, r => r.dye_lot), shade: optionsOf(free, r => r.shade_group), width: optionsOf(free, widthOf), loc: optionsOf(free, r => r.location),
    }), [free]);
    const shown = useMemo(() => {
        const q = f.q.trim().toLowerCase();
        const is = (want, v) => !want || (want === NONE ? !v : v === want);
        const min = f.min === '' ? null : Number(f.min), max = f.max === '' ? null : Number(f.max);
        const out = free.filter(r => (!q || [r.roll_no, r.dye_lot, r.shade_group, r.location].some(x => String(x || '').toLowerCase().includes(q)))
            && is(f.lot, r.dye_lot) && is(f.shade, r.shade_group) && is(f.width, widthOf(r)) && is(f.loc, r.location)
            && (min == null || r.qty + 1e-9 >= min) && (max == null || r.qty - 1e-9 <= max) && (!f.ticked || pick.includes(r.id)));
        const s = SORTS[f.sort]?.fn;
        return s ? [...out].sort(s) : out;
    }, [free, f, pick]);
    const filtered = JSON.stringify({ ...f, sort: 'received' }) !== JSON.stringify(EMPTY);

    const picked = free.filter(r => pick.includes(r.id));
    const pickedQty = picked.reduce((s, r) => s + r.qty, 0);
    const hiddenTicked = picked.filter(r => !shown.includes(r));
    const covered = d ? pickedQty + 1e-9 >= d.open : false;   // the roll that crossed the need was the last one
    const toggle = (r) => setPick(p => (p.includes(r.id) ? p.filter(x => x !== r.id) : covered ? p : [...p, r.id]));
    // Select all (8 Nov 2026): the same rule as ticking one by one — rolls in list order until the need is covered
    // (the roll that crosses it is the last), or every roll when together they are still short. Again: clear.
    // 12 Dec 2026: on the rolls shown (search / filters / sort), keeping ticks already made; clear takes off the shown ones.
    const shownOn = shown.filter(r => pick.includes(r.id));
    const allOn = shown.length > 0 && shownOn.length > 0 && (covered || shownOn.length === shown.length);
    const selectAll = () => setPick(p => {
        if (allOn) return p.filter(id => !shown.some(r => r.id === id));
        const out = [...p]; let sum = pickedQty;
        for (const r of shown) { if (sum + 1e-9 >= d.open) break; if (!out.includes(r.id)) { out.push(r.id); sum += r.qty; } }
        return out;
    });
    const freeQty = free.reduce((s, r) => s + r.qty, 0);
    const shownQty = shown.reduce((s, r) => s + r.qty, 0);
    const assign = async () => {
        setBusy(true); setError('');
        try { await planningApi.allocateRolls({ order_id: target.orderId, item_id: target.itemId, roll_ids: pick }); onDone(`${pick.length} roll(s) assigned to ${target.orderNo}.`); }
        catch (err) { setError(apiError(err, 'Failed to assign.')); setBusy(false); }
    };
    const giveBack = async () => {
        setBusy(true); setError('');
        try { await planningApi.releaseRolls({ order_id: target.orderId, item_id: target.itemId, roll_ids: [...back], reason: reason.trim() }); onDone(`${back.size} roll(s) given back to free stock.`); }
        catch (err) { setError(apiError(err, 'Failed to un-assign.')); setBusy(false); }
    };
    const u = d?.uom || '';
    return (
        <Modal title={`Assign rolls — ${target.label}`} onClose={onClose}>
            <div className="w-full min-w-0 space-y-4 p-1">
                <ErrorBox text={error} />
                {!d ? (!error && <Loading />) : (<>
                    <div className="flex flex-wrap gap-2 text-xs font-bold">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">Needed {fmt(d.required)} {u}</span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">Held {fmt(d.allocated)} {u} ({d.held.filter(r => r.status === 'IN_STOCK').length} rolls)</span>
                        {d.issued > 0 && <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700">Issued {fmt(d.issued)} {u}</span>}
                        <span className={`px-2.5 py-1 rounded-lg ${d.open > 0 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>{d.open > 0 ? `Still to cover ${fmt(d.open)} ${u}` : 'Covered'}</span>
                    </div>
                    {canAssign && d.open > 0 && (
                        <div>
                            <div className="flex flex-wrap items-center gap-3 mb-1.5">
                                <p className="text-xs font-black uppercase tracking-wider text-slate-500">Free rolls — tick whole rolls ({picked.length} ticked · {fmt(pickedQty)} {u}{covered ? ' · covered — no more' : ''})</p>
                                {shown.length > 0 && <button type="button" onClick={selectAll} className="text-xs font-bold text-indigo-700 hover:underline">{allOn ? (filtered ? 'Clear the shown' : 'Clear') : shownQty + pickedQty + 1e-9 >= d.open ? `Select ${filtered ? 'shown ' : 'all '}(up to the need)` : `Select ${filtered ? 'the' : 'all'} ${shown.length} shown`}</button>}
                            </div>
                            {free.length === 0 ? <p className="text-sm text-slate-500">No free rolls of this fabric in stock.</p> : (<>
                                <div className="flex flex-wrap items-center gap-2 mb-2">
                                    <SearchInput value={f.q} onChange={setFilter('q')} placeholder="Roll no., dye lot, shade, location" />
                                    <FilterSelect label="Dye lot" value={f.lot} onChange={setFilter('lot')} options={opts.lot} u={u} noneText="No dye lot" />
                                    <FilterSelect label="Shade" value={f.shade} onChange={setFilter('shade')} options={opts.shade} u={u} noneText="No shade band" />
                                    <FilterSelect label="Width" value={f.width} onChange={setFilter('width')} options={opts.width} u={u} noneText="No width" />
                                    <FilterSelect label="Location" value={f.loc} onChange={setFilter('loc')} options={opts.loc} u={u} noneText="No location" />
                                    <span className="flex items-center gap-1 text-xs text-slate-500">Length
                                        <input type="number" min="0" step="any" className={`${inputCls} !w-20 !py-1.5`} value={f.min} onChange={e => setFilter('min')(e.target.value)} placeholder="from" aria-label="Length from" />
                                        <input type="number" min="0" step="any" className={`${inputCls} !w-20 !py-1.5`} value={f.max} onChange={e => setFilter('max')(e.target.value)} placeholder="to" aria-label="Length to" /> {u}
                                    </span>
                                    <select className={`${inputCls} !w-auto !py-1.5`} value={f.sort} onChange={e => setFilter('sort')(e.target.value)} aria-label="Sort">
                                        {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>Sort: {s.label}</option>)}
                                    </select>
                                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"><input type="checkbox" className="w-4 h-4" checked={f.ticked} onChange={e => setFilter('ticked')(e.target.checked)} /> Ticked only</label>
                                    {(filtered || f.sort !== 'received') && <button type="button" onClick={() => setF(EMPTY)} className="text-xs font-bold text-slate-500 hover:text-slate-800 hover:underline">Clear filters</button>}
                                </div>
                                {hiddenTicked.length > 0 && <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 mb-2">{hiddenTicked.length} ticked roll{hiddenTicked.length === 1 ? ' is' : 's are'} hidden by the filters ({hiddenTicked.map(r => r.roll_no).join(', ')}) — still ticked, they will be assigned.</p>}
                                <div className="max-h-[38vh] overflow-y-auto border border-slate-200 rounded-xl">
                                    <table className="w-full text-sm"><thead className="bg-slate-50 text-xs text-slate-500 text-left sticky top-0"><tr><th className="px-3 py-2 w-10"><input type="checkbox" className="w-4 h-4" checked={allOn} onChange={selectAll} disabled={!shown.length} aria-label={shownQty + pickedQty + 1e-9 >= d.open ? 'Select the shown rolls up to the need' : 'Select all shown rolls'} title={allOn ? 'Clear the ticks of the shown rolls' : shownQty + pickedQty + 1e-9 >= d.open ? 'Tick the shown rolls in list order until the need is covered' : 'Tick all shown rolls (still short of the need)'} /></th><th className="px-3 py-2">Roll</th><th className="px-3 py-2">Dye lot</th><th className="px-3 py-2">Shade</th><th className="px-3 py-2 text-right">Length</th><th className="px-3 py-2">Width</th><th className="px-3 py-2">Location</th></tr></thead>
                                        <tbody>{shown.length === 0 ? (
                                            <tr><td colSpan={7} className="px-3 py-6 text-center text-sm text-slate-500">No roll matches the search / filters. <button type="button" onClick={() => setF(EMPTY)} className="font-bold text-indigo-700 hover:underline">Clear filters</button></td></tr>
                                        ) : shown.map(r => {
                                            const on = pick.includes(r.id);
                                            const off = !on && covered;
                                            return (
                                                <tr key={r.id} className={`border-t border-slate-100 ${on ? 'bg-indigo-50' : off ? 'opacity-40' : ''}`}>
                                                    <td className="px-3 py-2"><input type="checkbox" className="w-4 h-4" checked={on} disabled={off} onChange={() => toggle(r)} aria-label={`Roll ${r.roll_no}`} /></td>
                                                    <td className="px-3 py-2 font-semibold">{r.roll_no}</td><td className="px-3 py-2">{r.dye_lot || '—'}</td>
                                                    <td className="px-3 py-2">{r.shade_group ? <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-800 text-xs font-bold">{r.shade_group}</span> : '—'}</td>
                                                    <td className="px-3 py-2 text-right tabular-nums">{fmt(r.qty)} {u}</td>
                                                    <td className="px-3 py-2">{widthOf(r) || '—'}{r.measured_width ? <span className="block text-[11px] text-slate-500">measured{r.width && `${r.width} ${r.width_unit || ''}`.trim() !== widthOf(r) ? ` · GRN ${r.width} ${r.width_unit || ''}` : ''}</span> : null}</td>
                                                    <td className="px-3 py-2">{r.location || '—'}</td>
                                                </tr>
                                            );
                                        })}</tbody>
                                        <tfoot className="bg-slate-50 text-xs font-bold text-slate-600 sticky bottom-0"><tr className="border-t-2 border-slate-200">
                                            <td className="px-3 py-2" /><td className="px-3 py-2" colSpan={3}>{filtered ? `${shown.length} of ${free.length}` : free.length} free roll{free.length === 1 ? '' : 's'}{filtered ? ' shown' : ''} · {picked.length} ticked{hiddenTicked.length ? ` (${hiddenTicked.length} hidden)` : ''}</td>
                                            <td className="px-3 py-2 text-right tabular-nums">{fmt(shownQty)} {u}{filtered && <span className="block font-semibold text-slate-500">of {fmt(freeQty)} {u}</span>}<span className="block font-semibold text-indigo-700">{fmt(pickedQty)} {u} ticked</span></td><td className="px-3 py-2" colSpan={2} />
                                        </tr></tfoot></table>
                                </div>
                            </>)}
                            <div className="flex justify-end mt-2"><PrimaryButton onClick={assign} busy={busy} disabled={busy || !pick.length}>Assign {pick.length || ''} roll{pick.length === 1 ? '' : 's'}</PrimaryButton></div>
                        </div>
                    )}
                    <div>
                        <p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-1.5">Rolls held by {target.orderNo}</p>
                        {d.held.length === 0 ? <p className="text-sm text-slate-500">None yet.</p> : (
                            <div className="flex flex-wrap gap-2">{d.held.map(r => {
                                const on = back.has(r.id);
                                const can = canAssign && r.status === 'IN_STOCK';
                                return (
                                    <button key={r.id} type="button" disabled={!can} onClick={() => setBack(b => { const x = new Set(b); if (x.has(r.id)) x.delete(r.id); else x.add(r.id); return x; })}
                                        className={`text-left text-xs font-bold px-2.5 py-1.5 rounded-lg border-2 ${on ? 'bg-rose-600 border-rose-600 text-white' : 'bg-white border-slate-200 text-slate-700'} ${can ? '' : 'cursor-default opacity-70'}`}>
                                        {r.roll_no} · {fmt(r.qty)} {u}{r.dye_lot ? ` · lot ${r.dye_lot}` : ''}
                                    </button>
                                );
                            })}</div>
                        )}
                        {canAssign && back.size > 0 && (
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                                <input className={`${inputCls} !w-80`} value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason for giving the rolls back" maxLength={1000} />
                                <SecondaryButton onClick={giveBack} disabled={busy || !reason.trim()}>Un-assign {back.size} roll{back.size === 1 ? '' : 's'}</SecondaryButton>
                            </div>
                        )}
                    </div>
                </>)}
                <div className="flex justify-end"><SecondaryButton onClick={onClose}>Close</SecondaryButton></div>
            </div>
        </Modal>
    );
}
