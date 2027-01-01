// A fabric slip's one table, at every stage of the slip (2 Jan 2027, owner on slip 91: "same problem with this page also" — too much on
// it). Was three lists: a summary by type, the rolls still to pick and the rolls taken. Now one line per fabric, by fabric type: what
// the order needs, what is at cutting, what this slip holds and what became of it (taken, waiting, refused, left in the store,
// returned) — a column shows only when the slip has such rolls. Opening a fabric shows its lots and every roll, the pickup, refusal or
// "left in the store" said once above its rolls.
//   - the cutting manager ticks rolls to take in it (PickRolls: ticks saved as they go, scanner, hand-over bar);
//   - on a draft the fabric store ticks lots or rolls and takes them off with one reason (they stay held for the order).
import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, MinusCircle } from 'lucide-react';
import Modal from '../../shared/Modal';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, Field, inputCls } from '../components/ui';
import { slipRows, groupByType, fmtN, unitsText, widthText } from './issuePrint';
import { usePicking, PickToolbar, HandOverBar, lotsOf, sumQty, plural, pickBtn } from './PickRolls';

const EPS = 0.0005;
const TD = 'px-2.5 py-2 align-top';
const NUM = `${TD} text-right tabular-nums whitespace-nowrap`;
const SUB = 'block text-xs font-normal text-slate-500';
const GREEN = `${pickBtn} block ml-auto mb-1 border-emerald-300 text-emerald-800 bg-white hover:bg-emerald-50`;
const GREY = `${pickBtn} border-slate-300 text-slate-600 bg-white hover:bg-slate-50`;
const ACT = `${TD} sticky right-0 bg-white xl:static xl:bg-transparent text-right whitespace-nowrap`;
const byRollNo = (a, b) => String(a.roll_no || '').localeCompare(String(b.roll_no || ''), undefined, { numeric: true });
const DASH = <span className="text-slate-400">—</span>;

const is = {
    taken: (r) => r.status === 'RECEIVED',
    waiting: (r) => r.status === 'PENDING',
    off: (r) => r.status === 'REJECTED' || r.status === 'LEFT',
};
// what became of a roll, said once above the rolls it is true of
const fateOf = (r) => (r.status === 'REJECTED' ? `Refused${r.reason ? `: ${r.reason}` : ''}` : r.status === 'LEFT' ? 'Left in the store (slip closed)'
    : r.status === 'RECEIVED' ? `Taken by cutting${r.pickup_no ? ` · ${r.pickup_no}` : ''}` : 'Waiting at the store');
const FATE_RANK = { PENDING: 0, RECEIVED: 1, REJECTED: 2, LEFT: 3 };

// s: the slip · pick: the cutting manager can take rolls · canEdit: a draft the fabric store can change · notes / children: what the
// page shows between the figures and the table / under the table (the hand-over bar stays last, at the bottom of the screen)
export default function SlipFabricTable({ s, pick, canEdit, onPicked, onChanged, notes, toolbarNote, children }) {
    const returnedOf = new Map((s.lines || []).flatMap(l => (l.rolls || []).map(r => [r.roll_id, r.returned_qty])));
    const rows = slipRows(s).map(r => ({ ...r, returned_qty: r.returned_qty ?? returnedOf.get(r.roll_id) ?? 0 }));
    const waiting = rows.filter(is.waiting);
    const picking = usePicking({ orderId: s.order_id, issueId: s.id, rows: pick ? waiting : [], saved: pick ? (s.receive_draft || []).filter(d => d.status === 'RECEIVED') : [], showSlip: false, enabled: Boolean(pick) });
    const { ticked, set, visible, filter, scanned } = picking;
    const groups = groupByType(s, rows);
    const fabrics = groups.flatMap(t => t.fabrics);
    const [open, setOpen] = useState(() => new Set(canEdit ? fabrics.map(g => `F|${g.key}`) : []));   // a draft is there to check its rolls
    const [sel, setSel] = useState(() => new Set());   // a draft's rolls to take off
    const [ask, setAsk] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const toggle = (k) => setOpen(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    const choose = (ids, on) => setSel(prev => { const n = new Set(prev); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; });
    const chosen = rows.filter(r => sel.has(r.roll_id));
    const filtering = pick && filter !== 'all';

    const takeOff = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try { const res = await materialIssueApi.removeRolls(s.id, chosen.map(r => r.roll_id), reason.trim()); setAsk(false); setSel(new Set()); setReason(''); onChanged(res.data); } catch (err) { setError(apiError(err, 'The rolls could not be taken off.')); } finally { setBusy(false); }
    };

    // the order's side of each fabric: known while the slip is a draft or waiting
    const orderOf = new Map();
    for (const [k, f] of Object.entries(s.receive_context?.fabrics || {})) orderOf.set(String(k), { required: f.required, at_cutting: f.at_cutting, lots: f.lots_at_cutting || [] });
    for (const c of s.coverage || []) orderOf.set(String(c.item_id), { ...orderOf.get(String(c.item_id)), ...c });
    const hasGap = Boolean(s.coverage?.length);

    const taken = rows.filter(is.taken);
    const off = rows.filter(is.off);
    const back = rows.filter(r => r.returned_qty > EPS);
    const mixed = taken.length > 0 && taken.length < rows.length;   // some taken, some not: say how many of each
    const inHand = rows.filter(r => ticked.has(r.roll_id));
    const noBand = (list) => (canEdit ? list.filter(r => r.shade_needed && !r.shade_group).length : 0);
    const returnedUnits = (list) => list.map(r => ({ uom: r.uom, qty: r.returned_qty }));
    const offText = (list) => [[list.filter(r => r.status === 'REJECTED').length, 'refused'], [list.filter(r => r.status === 'LEFT').length, 'left in store']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ');

    // a quantity with its lots (a fabric) or its rolls (a lot, a total)
    const qty = (list, level) => (!list.length ? DASH : (
        <><span className={level === 'total' ? '' : 'font-semibold'}>{unitsText(list)}</span>
            {level === 'fabric' || level === 'names' ? lotsOf(list).map((L, i, all) => <span key={L.key} className={SUB}>{L.lot}{L.band && level === 'fabric' ? ` · band ${L.band}` : ''} · {plural(L.rows.length, 'roll')}{all.length > 1 ? ` · ${fmtN(sumQty(L.rows))}` : ''}</span>)
                : <span className={SUB}>{plural(list.length, 'roll')}</span>}</>
    ));
    // every column names its lots; the band goes in the column where the work is, and "On this slip" gives rolls once the others split them
    const main = pick ? 'wait' : mixed || off.length ? 'taken' : 'slip';
    const lv = (key, level) => (level !== 'fabric' || key === main ? level : key === 'slip' ? 'lot' : 'names');
    const COLS = [
        orderOf.size && { key: 'need', head: 'Order needs',
            fabric: (g, o) => (o?.required ? `${fmtN(o.required)} ${g.rows[0].uom}` : DASH), total: (list) => unitsText(list.map(g => ({ uom: g.rows[0].uom, qty: orderOf.get(String(g.key))?.required || 0 }))) },
        orderOf.size && { key: 'at', head: 'At cutting', hint: 'From every slip of the order',
            fabric: (g, o) => {
                if (!o) return DASH;
                const here = sumQty(g.rows.filter(is.taken));
                return <>{o.at_cutting > EPS ? <span className="font-semibold">{fmtN(o.at_cutting)} {g.rows[0].uom}</span> : <span className="text-slate-400">0</span>}
                    {Math.abs(here - o.at_cutting) > EPS && (o.lots || []).map(l => <span key={l.lot} className={SUB}>{l.lot} · {plural(l.rolls, 'roll')}</span>)}
                    {o.other_slips > EPS && <span className={SUB}>+ {fmtN(o.other_slips)} on{String(o.other_slip_nos || 'other slips').split(', ').map(x => <span key={x} className="block">{x}</span>)}</span>}</>;
            },
            total: (list) => unitsText(list.map(g => ({ uom: g.rows[0].uom, qty: orderOf.get(String(g.key))?.at_cutting || 0 }))) },
        { key: 'slip', head: 'On this slip', part: (list, level) => qty(list, lv('slip', level)), roll: () => true },
        (mixed || off.length > 0 || (pick && taken.length > 0)) && { key: 'taken', head: 'Taken by cutting', part: (list, level) => qty(list.filter(is.taken), lv('taken', level)), roll: is.taken },
        (pick || (mixed && waiting.length > 0)) && { key: 'wait', head: pick ? 'Ready to pick' : 'Waiting at the store', part: (list, level) => qty(list.filter(is.waiting), lv('wait', level)), roll: is.waiting },
        off.length > 0 && { key: 'off', head: 'Not taken', part: (list, level) => { const x = list.filter(is.off); return x.length ? <><span className="font-semibold text-rose-700">{unitsText(x)}</span><span className="block text-xs font-normal text-rose-700">{offText(x)}</span>{level === 'fabric' && lotsOf(x).map(L => <span key={L.key} className={SUB}>{L.lot} · {plural(L.rows.length, 'roll')}</span>)}</> : DASH; }, roll: is.off },
        back.length > 0 && { key: 'back', head: 'Returned', part: (list) => (list.some(r => r.returned_qty > EPS) ? <span className="font-semibold">{unitsText(returnedUnits(list))}</span> : DASH) },
        hasGap && !pick && { key: 'after', head: 'After this slip',
            fabric: (g, o) => (o?.gap == null ? DASH : <span className={`font-bold ${o.gap < -EPS ? 'text-amber-700' : 'text-emerald-700'}`}>{o.gap < -EPS ? `${fmtN(-o.gap)} ${g.rows[0].uom} short` : o.gap > EPS ? `${fmtN(o.gap)} ${g.rows[0].uom} over` : 'covers the need'}</span>),
            total: (list) => { const short = list.map(g => ({ uom: g.rows[0].uom, gap: orderOf.get(String(g.key))?.gap })).filter(x => x.gap != null && x.gap < -EPS); return short.length ? <span className="text-amber-700">{unitsText(short.map(x => ({ uom: x.uom, qty: -x.gap })))} short</span> : <span className="text-emerald-700">covers the need</span>; } },
        pick && { key: 'taking', head: 'Taking now',
            fabric: (g, o) => {
                const w = g.rows.filter(is.waiting); const on = w.filter(r => ticked.has(r.roll_id)); const uom = g.rows[0].uom;
                if (!w.length) return DASH;
                const gap = o?.required ? o.at_cutting + sumQty(on) - o.required : null;
                return <><span className={on.length ? 'font-bold text-emerald-700' : 'text-slate-400'}>{on.length ? `${fmtN(sumQty(on))} ${uom}` : '0'}</span>
                    {on.length > 0 && <span className="block text-xs text-emerald-700">{on.length === w.length ? `✓ all ${plural(on.length, 'roll')}` : `${on.length} of ${w.length} rolls`}</span>}
                    {gap != null && <span className={`block text-xs font-semibold ${gap < -EPS ? 'text-amber-700' : 'text-emerald-700'}`}>{gap < -EPS ? `then ${fmtN(-gap)} ${uom} short` : gap > EPS ? `${fmtN(gap)} ${uom} over the need` : 'covers the need'}</span>}</>;
            },
            part: (list) => { const on = list.filter(r => ticked.has(r.roll_id)); return on.length ? <span className="text-emerald-700"><b>{unitsText(on)}</b><span className="block text-xs font-normal">{plural(on.length, 'roll')}</span></span> : DASH; } },
    ].filter(Boolean);
    const span = COLS.length + 1 + (pick ? 1 : 0);
    const statusCols = COLS.some(c => ['taken', 'wait', 'off'].includes(c.key));

    const takeButtons = (list, what) => {
        const ids = list.filter(is.waiting).map(r => r.roll_id);
        const n = ids.filter(id => ticked.has(id)).length;
        return <td className={ACT}>{ids.length > 0 && <>
            <button type="button" className={GREEN} disabled={n === ids.length} onClick={() => set(ids, true)}>Take {what}</button>
            <button type="button" className={GREY} disabled={!n} onClick={() => set(ids, false)}>Clear</button>
        </>}</td>;
    };
    const totalRow = (list, label, cls) => {
        const all = list.flatMap(g => g.rows);
        return <tr key={label} className={cls}><td className={TD}>{label} · {plural(list.length, 'fabric')}</td>{COLS.map(c => <td key={c.key} className={NUM}>{c.total ? c.total(list) : c.part(all, 'total')}</td>)}{pick && <td />}</tr>;
    };
    const rollRow = (r) => {
        const on = ticked.has(r.roll_id);
        const canTick = pick && is.waiting(r);
        return (
            <tr key={r.code || r.roll_no || r.item_id} className={`border-t border-slate-100 ${on ? 'bg-emerald-50/40' : sel.has(r.roll_id) ? 'bg-rose-50/40' : ''} ${is.off(r) ? 'text-slate-400' : ''} ${canTick ? 'cursor-pointer hover:bg-slate-50' : ''}`} onClick={canTick ? () => set([r.roll_id], !on) : undefined}>
                <td className="px-2.5 py-1.5 pl-11">
                    <span className="inline-flex flex-wrap items-center gap-x-2">
                        {canTick && <input type="checkbox" checked={on} onChange={() => set([r.roll_id], !on)} onClick={e => e.stopPropagation()} aria-label={`Take roll ${r.roll_no}`} />}
                        {canEdit && <input type="checkbox" checked={sel.has(r.roll_id)} onChange={e => choose([r.roll_id], e.target.checked)} aria-label={`Choose roll ${r.roll_no}`} />}
                        <span className="font-semibold">{r.roll_no ? `Roll ${r.roll_no}` : 'No roll recorded'}</span>
                        <span className="text-xs text-slate-500">{[r.location, r.width ? `${fmtN(r.width)}${r.width_unit || ''}` : ''].filter(Boolean).join(' · ')}</span>
                        {scanned.has(r.roll_id) && <span className="text-[11px] font-bold text-indigo-700">scanned</span>}
                        {noBand([r]) > 0 && <span className="text-xs font-semibold text-amber-700">no shade band</span>}
                    </span>
                </td>
                {COLS.map(c => (
                    <td key={c.key} className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {c.key === 'taking' ? (canTick ? <span className={`text-xs ${on ? 'font-semibold text-emerald-700' : 'text-slate-400'}`}>{on ? 'Taking' : 'stays'}</span> : null)
                            : c.key === 'back' ? (r.returned_qty > EPS ? `${fmtN(r.returned_qty)} ${r.uom}` : null)
                                : c.key === 'slip' && statusCols ? null
                                    : c.roll?.(r) ? `${fmtN(r.qty)} ${r.uom}` : null}
                    </td>
                ))}
                {pick && <td />}
            </tr>
        );
    };
    const rollsOf = (list, k) => {
        const m = new Map();
        for (const r of [...list].sort((a, b) => FATE_RANK[a.status] - FATE_RANK[b.status] || byRollNo(a, b))) { const t = fateOf(r); if (!m.has(t)) m.set(t, []); m.get(t).push(r); }
        // nothing to tell apart on a slip where no roll was decided, or every one went without a pickup number (older slips)
        const say = taken.some(r => r.pickup_no) || off.length > 0 || mixed;
        return [...m.entries()].map(([t, rs]) => <Fragment key={`${k}|${t}`}>
            {say && <tr className="border-t border-slate-100"><td colSpan={span} className="px-2.5 pt-2 pb-1 pl-11 text-xs font-bold text-slate-600">{t} · {plural(rs.length, 'roll')}</td></tr>}
            {rs.map(rollRow)}
        </Fragment>);
    };

    const fabricBlock = (g) => {
        const fk = `F|${g.key}`;
        const inView = filtering ? g.rows.filter(r => is.waiting(r) && visible(r)) : g.rows;
        const isOpen = open.has(fk) || filtering;
        const lots = lotsOf(inView);
        const w = g.rows.filter(is.waiting);
        const bare = noBand(g.rows);
        return (
            <Fragment key={g.key}>
                <tr className="border-t border-slate-200">
                    <td className={TD}>
                        <button type="button" onClick={() => toggle(fk)} aria-expanded={isOpen} title={isOpen ? 'Fold the lots and rolls' : 'Show the lots and rolls'} className="flex items-start gap-1 text-left font-bold text-slate-900 hover:text-indigo-700">
                            {isOpen ? <ChevronDown size={16} className="mt-0.5 shrink-0" /> : <ChevronRight size={16} className="mt-0.5 shrink-0" />}<span>{g.label}</span>
                        </button>
                        <span className={`${SUB} pl-5`}>{[g.colours.join(', '), widthText(g.rows)].filter(Boolean).join(' · ')}</span>
                        {bare > 0 && <span className="block pl-5 text-xs font-semibold text-amber-700">{plural(bare, 'roll')} without a shade band</span>}
                        {pick && !w.length && <span className="block pl-5 text-xs font-semibold text-emerald-700">nothing left to pick</span>}
                    </td>
                    {COLS.map(c => <td key={c.key} className={NUM}>{c.fabric ? c.fabric(g, orderOf.get(String(g.key))) : c.part(g.rows, 'fabric')}</td>)}
                    {pick && takeButtons(g.rows, 'fabric')}
                </tr>
                {isOpen && (lots.length === 1 && !canEdit ? rollsOf(inView, fk) : lots.map(L => {
                    const lk = `${g.key}|${L.key}`;
                    const lotOpen = open.has(lk) || filtering;
                    const ids = L.rows.map(r => r.roll_id).filter(Boolean);
                    const nSel = ids.filter(id => sel.has(id)).length;
                    return (
                        <Fragment key={lk}>
                            <tr className="border-t border-slate-100 bg-slate-50/70">
                                <td className={`${TD} pl-7`}>
                                    <span className="inline-flex items-center gap-1.5">
                                        {canEdit && <input type="checkbox" aria-label={`Choose lot ${L.lot}`} checked={nSel === ids.length && ids.length > 0} ref={el => { if (el) el.indeterminate = nSel > 0 && nSel < ids.length; }} onChange={e => choose(ids, e.target.checked)} />}
                                        <button type="button" onClick={() => toggle(lk)} aria-expanded={lotOpen} className="inline-flex items-center gap-1 text-left hover:text-indigo-700">
                                            {lotOpen ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}<span><b>Lot {L.lot}</b><span className="text-xs text-slate-600">{[L.band && ` · band ${L.band}`, widthText(L.rows) && ` · ${widthText(L.rows)}`].filter(Boolean).join('')}</span></span>
                                        </button>
                                    </span>
                                    {noBand(L.rows) > 0 && <span className="block pl-5 text-xs font-semibold text-amber-700">no shade band</span>}
                                </td>
                                {COLS.map(c => <td key={c.key} className={NUM}>{c.part ? c.part(L.rows, 'lot') : null}</td>)}
                                {pick && takeButtons(L.rows, 'lot')}
                            </tr>
                            {lotOpen && rollsOf(L.rows, lk)}
                        </Fragment>
                    );
                }))}
            </Fragment>
        );
    };

    const everyKey = fabrics.flatMap(g => [`F|${g.key}`, ...lotsOf(g.rows).map(L => `${g.key}|${L.key}`)]);
    const shortNow = (s.coverage || []).filter(c => c.gap != null && c.gap < -EPS).map(c => ({ uom: fabrics.find(g => String(g.key) === String(c.item_id))?.rows[0].uom || 'm', qty: -c.gap }));
    const tiles = [
        ['On this slip', unitsText(rows), `${plural(rows.length, 'roll')} · ${plural(fabrics.length, 'fabric')}`, 'text-slate-900'],
        (taken.length > 0 || pick) && ['Taken by cutting', taken.length ? unitsText(taken) : '—', taken.length ? plural(taken.length, 'roll') : 'nothing yet', 'text-emerald-700'],
        waiting.length > 0 && s.status === 'SUBMITTED' && [pick ? 'Ready to pick' : 'Waiting for cutting', unitsText(waiting), plural(waiting.length, 'roll'), 'text-indigo-700'],
        pick && ['Taking now', inHand.length ? unitsText(inHand) : '0', `${inHand.length} of ${plural(waiting.length, 'roll')}`, inHand.length ? 'text-emerald-700' : 'text-slate-400'],
        off.length > 0 && ['Not taken', unitsText(off), offText(off), 'text-rose-700'],
        back.length > 0 && ['Returned', unitsText(returnedUnits(back)), `from ${plural(back.length, 'roll')}`, 'text-slate-900'],
        hasGap && !pick && ['After this slip', shortNow.length ? `${unitsText(shortNow)} short` : '✓', shortNow.length ? `${plural(shortNow.length, 'fabric')} still short of the need` : 'covers the order\'s need', shortNow.length ? 'text-amber-700' : 'text-emerald-700'],
    ].filter(Boolean);
    const link = 'text-xs font-semibold text-indigo-700 hover:underline';

    return (
        <>
            <div className="grid grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3 mb-3">
                {tiles.map(([label, value, note, cls]) => (
                    <div key={label} className="bg-white border border-slate-200 rounded-xl px-4 py-2.5">
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</p><p className={`text-xl font-black tabular-nums ${cls}`}>{value}</p><p className="text-xs text-slate-500">{note}</p>
                    </div>
                ))}
            </div>
            {notes}
            {pick && <PickToolbar p={picking} />}
            <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
                <div className="px-2.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 text-xs text-slate-600">
                    <span className="mr-auto">{toolbarNote || 'Click a fabric to see its lots and rolls.'}</span>
                    {canEdit && sel.size > 0 && <span className="font-semibold text-slate-700">{sel.size} chosen · {unitsText(chosen)} <button type="button" onClick={() => setSel(new Set())} className="ml-1 font-normal text-slate-500 underline">clear</button></span>}
                    {canEdit && <SecondaryButton onClick={() => { setError(''); setAsk(true); }} disabled={!sel.size}><MinusCircle size={14} /> Take {sel.size || ''} off the slip…</SecondaryButton>}
                    <button type="button" onClick={() => setOpen(new Set(everyKey))} className={link}>Show every roll</button>
                    <button type="button" onClick={() => setOpen(new Set())} className={link}>Fold all</button>
                </div>
                <table className={`w-full text-sm ${COLS.length > 4 ? 'min-w-[960px]' : 'min-w-[640px]'}`}>
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                        <th className={`${TD} min-w-[200px]`}>Fabric</th>{COLS.map(c => <th key={c.key} title={c.hint} className={`${TD} text-right`}>{c.head}</th>)}{pick && <th aria-label="Take" />}
                    </tr></thead>
                    <tbody>
                        {!groups.length && <tr><td colSpan={span} className="px-4 py-6 text-center text-slate-400">No rolls on this slip.</td></tr>}
                        {groups.map(t => (
                            <Fragment key={t.key}>
                                <tr className="border-t-2 border-slate-300 bg-slate-100 text-slate-800"><td colSpan={span} className="px-2.5 py-1.5"><b className="text-xs uppercase tracking-wider">{t.label} · {t.fabrics.length}</b></td></tr>
                                {t.fabrics.map(fabricBlock)}
                                {groups.length > 1 && t.fabrics.length > 1 && totalRow(t.fabrics, `${t.label} total`, 'font-bold text-slate-700 bg-slate-50 border-t-2 border-slate-200')}
                            </Fragment>
                        ))}
                    </tbody>
                    {fabrics.length > 0 && <tfoot className="bg-slate-50 border-t-2 border-slate-300">{totalRow(fabrics, 'Total', 'font-black')}</tfoot>}
                </table>
            </section>
            {children}
            {pick && <HandOverBar p={picking} orderId={s.order_id} rows={waiting} meta={s} showSlip={false} onPicked={onPicked} />}
            {ask && (
                <Modal title={`Take ${plural(chosen.length, 'roll')} off ${s.issue_no}?`} onClose={() => setAsk(false)}>
                    <form className="space-y-3 w-full max-w-lg" onSubmit={takeOff}>
                        <p className="text-sm text-slate-700">{unitsText(chosen)} — rolls {[...chosen].sort(byRollNo).slice(0, 15).map(r => r.roll_no).join(', ')}{chosen.length > 15 ? ' …' : ''}. They stay in the store, held for {s.order_no}; the slip keeps the other {plural(rows.length - chosen.length, 'roll')}.</p>
                        <Field label="Why *" hint="e.g. hole at 20 m, shade off, kept for the next lay — it goes in the slip's history."><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} autoFocus /></Field>
                        {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
                        <div className="flex gap-2"><PrimaryButton type="submit" busy={busy} disabled={busy || !reason.trim()}><MinusCircle size={14} /> Take off</PrimaryButton><SecondaryButton type="button" onClick={() => setAsk(false)}>Back</SecondaryButton></div>
                    </form>
                </Modal>
            )}
        </>
    );
}
