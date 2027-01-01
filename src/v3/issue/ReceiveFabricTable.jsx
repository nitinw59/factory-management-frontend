// Fabric to receive → one order: the one fabric table (2 Jan 2027; owner: "how can we structure page so we do not miss any
// information on page and everything is visible clearly"). Each fabric stands once, with its need, what cutting has (and its lots),
// the rolls ready to pick (lots, then rolls, ticked right here), what is being taken now and what the store has still to issue.
// Grouped by fabric type (owner, 2 Jan 2027: "group fabric by type"), each type with its total; inside a type the fabrics to pick come
// first, then those waiting for the store, then those all at cutting — said by a label on each fabric. One line per fabric (owner:
// "collapse lot line into shell fabric line"): its lots, rolls, widths and slips are written in the line; opening it shows the lots to
// take one by one and their rolls (a fabric with one lot opens straight to the rolls).
import { Fragment } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { TYPE_LABEL, fmtN, unitsText, widthText } from './issuePrint';
import { usePicking, PickToolbar, HandOverBar, lotsOf, sumQty, plural, pickBtn } from './PickRolls';

const EPS = 0.0005;
const TD = 'px-3 py-2 align-top';
const NUM = `${TD} text-right tabular-nums whitespace-nowrap`;
const GREEN = `${pickBtn} border-emerald-300 text-emerald-800 bg-white hover:bg-emerald-50`;
const GREY = `${pickBtn} border-slate-300 text-slate-600 bg-white hover:bg-slate-50`;
// The Take buttons stand one above the other (the table fits a PC screen) and stay in view when a tablet scrolls it sideways.
const ACT = 'px-3 py-2 align-top sticky right-0 bg-white xl:static xl:bg-transparent text-right whitespace-nowrap';
const units = (list, f) => unitsText(list.map(x => ({ uom: x.uom, qty: f(x) })));
const lotRolls = (f) => f.lots_at_cutting.reduce((a, l) => a + l.rolls, 0);
const sub = 'block text-xs font-normal text-slate-500';

export default function ReceiveFabricTable({ d, orderId, canPick, showSlip, onPicked, children }) {
    const rows = d.pending;
    const picking = usePicking({ orderId, rows, saved: canPick ? d.picks : [], showSlip, enabled: canPick });
    const { ticked, set, nOn, visible, filter, open, toggle, scanned } = picking;
    const rowsOf = (f) => rows.filter(p => p.item_id === f.item_id);
    const takingOf = (f) => sumQty(rowsOf(f).filter(p => ticked.has(p.roll_id)));
    const cols = canPick ? 7 : 5;

    const STATE = {
        pick: { label: canPick ? 'Pick now' : 'Ready at the store', count: canPick ? 'to pick now' : 'ready at the store', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
        store: { label: 'Waiting for the store', count: 'waiting for the store', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
        done: { label: 'All at cutting', count: 'all at cutting', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    };
    const ORDER = ['pick', 'store', 'done'];
    const stateOf = (f) => (f.pending_rolls > 0 ? 'pick' : f.still_to_come > EPS ? 'store' : 'done');
    // the fabrics come sorted by type from the server
    const groups = [...new Set(d.fabrics.map(f => f.role))].map(role => {
        const list = d.fabrics.filter(f => f.role === role);
        return { key: role, label: TYPE_LABEL[role] || role, list: ORDER.flatMap(k => list.filter(f => stateOf(f) === k)),
            counts: ORDER.map(k => [k, list.filter(f => stateOf(f) === k).length]).filter(([, n]) => n).map(([k, n]) => `${n} ${STATE[k].count}`).join(' · ') };
    });

    const totals = (list, label, cls) => {
        const inList = new Set(list.map(f => f.item_id));
        const mine = rows.filter(p => inList.has(p.item_id));
        const owed = list.filter(f => f.still_to_come > EPS);
        const atRolls = list.reduce((a, f) => a + lotRolls(f), 0);
        return (
            <tr key={label} className={cls}>
                <td className={TD}>{label} · {plural(list.length, 'fabric')}</td>
                <td className={NUM}>{units(list, f => f.required)}</td>
                <td className={NUM}>{units(list, f => f.taken)}{atRolls > 0 && <span className={sub}>{plural(atRolls, 'roll')}</span>}</td>
                <td className={NUM}>{mine.length ? <>{unitsText(mine)}<span className={sub}>{plural(mine.length, 'roll')}</span></> : '—'}</td>
                {canPick && <td className={`${NUM} text-emerald-700`}>{nOn(mine) ? <>{unitsText(mine.filter(p => ticked.has(p.roll_id)))}<span className={sub}>{plural(nOn(mine), 'roll')}</span></> : '—'}</td>}
                <td className={NUM}>{owed.length ? units(owed, f => f.still_to_come) : '✓'}</td>
                {canPick && <td />}
            </tr>
        );
    };

    const fabricRow = (f, group) => {
        const mine = rowsOf(f);
        const ids = mine.map(p => p.roll_id);
        const n = nOn(mine);
        const taking = takingOf(f);
        const lots = lotsOf(mine);
        const isOpen = open.has(`F|${f.item_id}`) || filter !== 'all';
        const slips = [...new Set(mine.map(p => p.issue_no).filter(Boolean))];
        const gap = f.required ? f.taken + taking - f.required : null;
        return (
            <tr className="border-t border-slate-200">
                <td className={TD}>
                    {mine.length ? (
                        <button type="button" onClick={() => toggle(`F|${f.item_id}`)} aria-expanded={isOpen} title={isOpen ? 'Fold the lots and rolls' : 'Show the lots and rolls'} className="flex items-start gap-1 text-left font-bold text-slate-900 hover:text-indigo-700">
                            {isOpen ? <ChevronDown size={16} className="mt-0.5 shrink-0" /> : <ChevronRight size={16} className="mt-0.5 shrink-0" />}<span>{f.label}</span>
                        </button>
                    ) : <span className="font-bold text-slate-900">{f.label}</span>}
                    <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5 ${mine.length ? 'pl-5' : ''}`}>{f.colours.length > 0 && <span className="text-xs text-slate-500">{f.colours.join(', ')}</span>}
                    <span className={`inline-block text-[11px] font-bold px-1.5 py-0.5 rounded border ${STATE[group].cls}`}>{STATE[group].label}</span></span>
                </td>
                <td className={NUM}>{f.required > EPS ? `${fmtN(f.required)} ${f.uom}` : <span className="text-xs text-amber-700">not on the BOM</span>}</td>
                <td className={NUM}>
                    {f.taken > EPS ? <span className="font-semibold">{fmtN(f.taken)} {f.uom}</span> : <span className="text-slate-400">0</span>}
                    {f.lots_at_cutting.map(l => <span key={`${l.lot}|${l.band || ''}`} className={sub}>{l.lot} · {plural(l.rolls, 'roll')}{f.lots_at_cutting.length > 1 || Math.abs(l.qty - f.taken) > EPS ? ` · ${fmtN(l.qty)}` : ''}</span>)}
                </td>
                <td className={NUM}>{mine.length ? <><span className="font-semibold">{fmtN(f.pending)} {f.uom}</span>{lots.map(L => <span key={L.key} className={sub}>{L.lot}{L.band ? ` · band ${L.band}` : ''} · {plural(L.rows.length, 'roll')}{lots.length > 1 ? ` · ${fmtN(sumQty(L.rows))}` : ''}</span>)}<span className={sub}>{[widthText(mine), ...slips].filter(Boolean).join(' · ')}</span></> : <span className="text-slate-400">—</span>}</td>
                {canPick && (
                    <td className={NUM}>
                        {group === 'pick' ? <>
                            <span className={n ? 'font-bold text-emerald-700' : 'text-slate-400'}>{n ? `${fmtN(taking)} ${f.uom}` : '0'}</span>
                            {n > 0 && <span className="block text-xs text-emerald-700">{n === ids.length ? `✓ all ${plural(n, 'roll')}` : `${n} of ${ids.length} rolls`}{lots.length > 1 && n < ids.length ? ` · ${lots.filter(L => nOn(L.rows)).map(L => L.lot).join(', ')}` : ''}</span>}
                            {gap != null && <span className={`block text-xs font-semibold ${gap < -EPS ? 'text-amber-700' : 'text-emerald-700'}`}>{gap < -EPS ? `then ${fmtN(-gap)} ${f.uom} short` : gap > EPS ? `${fmtN(gap)} ${f.uom} over the need` : 'covers the need'}</span>}
                        </> : <span className="text-slate-400">—</span>}
                    </td>
                )}
                <td className={`${NUM} font-bold ${f.still_to_come > EPS ? 'text-amber-700' : 'text-emerald-700'}`}>{f.still_to_come > EPS ? `${fmtN(f.still_to_come)} ${f.uom}` : group === 'done' ? '✓' : <span className="text-xs font-semibold">all on slips</span>}</td>
                {canPick && <td className={ACT}>{group === 'pick' && <>
                    <button type="button" className={`${GREEN} block ml-auto mb-1`} disabled={n === ids.length} onClick={() => set(ids, true)}>Take fabric</button>
                    <button type="button" className={GREY} disabled={!n} onClick={() => set(ids, false)}>Clear</button>
                </>}</td>}
            </tr>
        );
    };

    const lotRows = (f, lots = lotsOf(rowsOf(f))) => (open.has(`F|${f.item_id}`) || filter !== 'all') && lots.map(L => {
        const lk = `${f.item_id}|${L.key}`;
        const ids = L.rows.map(p => p.roll_id);
        const n = nOn(L.rows);
        const shown = L.rows.filter(visible);
        if (!shown.length) return null;
        const only = lots.length === 1;   // one lot: its line would only repeat the fabric's
        const isOpen = only || open.has(lk) || filter !== 'all';
        const slips = [...new Set(L.rows.map(p => p.issue_no).filter(Boolean))];
        return (
            <Fragment key={lk}>
                {!only && <tr className={`border-t border-slate-100 ${n === ids.length ? 'bg-emerald-50/60' : 'bg-slate-50/70'}`}>
                    <td className={`${TD} pl-5`} colSpan={3}>
                        <button type="button" onClick={() => toggle(lk)} aria-expanded={isOpen} className="inline-flex items-center gap-1 text-left hover:text-indigo-700">
                            {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}<b>Lot {L.lot}</b>
                            <span className="text-xs text-slate-600">{L.band ? ` · band ${L.band}` : ''}{widthText(L.rows) ? ` · ${widthText(L.rows)}` : ''}{` · ${slips.join(', ')}`}</span>
                        </button>
                    </td>
                    <td className={NUM}>{fmtN(sumQty(L.rows))} {f.uom}<span className={sub}>{plural(L.rows.length, 'roll')}</span></td>
                    {canPick && <td className={NUM}>{n ? <span className="font-semibold text-emerald-700">{fmtN(sumQty(L.rows.filter(p => ticked.has(p.roll_id))))} {f.uom}<span className="block text-xs">{n === ids.length ? '✓ whole lot' : `${n} of ${ids.length} rolls`}</span></span> : <span className="text-xs text-slate-400">none taken</span>}</td>}
                    <td />
                    {canPick && <td className={ACT}>
                        <button type="button" className={`${GREEN} block ml-auto mb-1`} disabled={n === ids.length} onClick={() => set(ids, true)}>Take lot</button>
                        <button type="button" className={GREY} disabled={!n} onClick={() => set(ids, false)}>Clear</button>
                    </td>}
                </tr>}
                {isOpen && shown.map(p => {
                    const on = ticked.has(p.roll_id);
                    return (
                        <tr key={p.roll_id} className={`border-t border-slate-100 ${on ? 'bg-emerald-50/40' : ''} ${canPick ? 'cursor-pointer hover:bg-slate-50' : ''}`} onClick={canPick ? () => set([p.roll_id], !on) : undefined}>
                            <td className="px-3 py-1.5 pl-11" colSpan={3}>
                                <span className="inline-flex items-center gap-2">
                                    {canPick && <input type="checkbox" checked={on} onChange={() => set([p.roll_id], !on)} onClick={e => e.stopPropagation()} aria-label={`Take roll ${p.roll_no}`} />}
                                    <span className="font-semibold">Roll {p.roll_no}</span>
                                    <span className="text-xs text-slate-500">{p.location || 'no location'}{p.width ? ` · ${fmtN(p.width)}${p.width_unit || ''}` : ''}{showSlip && p.issue_no ? ` · ${p.issue_no}` : ''}</span>
                                    {scanned.has(p.roll_id) && <span className="text-[11px] font-bold text-indigo-700">scanned</span>}
                                </span>
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{fmtN(p.qty)} {p.uom}</td>
                            {canPick && <td className="px-3 py-1.5 text-right text-xs">{on ? <span className="font-semibold text-emerald-700">Taking</span> : <span className="text-slate-400">stays</span>}</td>}
                            <td />{canPick && <td />}
                        </tr>
                    );
                })}
            </Fragment>
        );
    });

    return (
        <>
            {canPick && <PickToolbar p={picking} />}
            <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
                <table className={`w-full text-sm ${canPick ? 'min-w-[960px]' : 'min-w-[760px]'}`}>
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                        <th className={`${TD} min-w-[200px] xl:min-w-[250px]`}>Fabric</th><th className={`${TD} text-right`}>Order needs</th><th className={`${TD} text-right`}>At cutting</th><th className={`${TD} text-right`}>Ready to pick</th>
                        {canPick && <th className={`${TD} text-right`}>Taking now</th>}<th className={`${TD} text-right`}>Store still to issue</th>{canPick && <th aria-label="Take" />}
                    </tr></thead>
                    <tbody>
                        {!groups.length && <tr><td colSpan={cols} className="px-4 py-6 text-center text-slate-400">No fabric on this order's BOM.</td></tr>}
                        {groups.map(g => (
                            <Fragment key={g.key}>
                                <tr className="border-t-2 border-slate-300 bg-slate-100 text-slate-800"><td colSpan={cols} className="px-3 py-1.5"><b className="text-xs uppercase tracking-wider">{g.label} · {g.list.length}</b><span className="ml-2 text-xs text-slate-600">{g.counts}</span></td></tr>
                                {g.list.map(f => <Fragment key={f.item_id}>{fabricRow(f, stateOf(f))}{f.pending_rolls > 0 && lotRows(f)}</Fragment>)}
                                {groups.length > 1 && totals(g.list, `${g.label} total`, 'font-bold text-slate-700 bg-slate-50 border-t-2 border-slate-200')}
                            </Fragment>
                        ))}
                    </tbody>
                    {d.fabrics.length > 0 && (
                        <tfoot className="bg-slate-50 border-t-2 border-slate-300">
                            {totals(d.fabrics, 'Total', 'font-black border-t border-slate-200')}
                        </tfoot>
                    )}
                </table>
            </section>
            {/* the slips and pickups come before the bar, so it stays at the bottom of the screen for the whole page */}
            {children}
            {canPick && <HandOverBar p={picking} orderId={orderId} rows={rows} meta={d} showSlip={showSlip} onPicked={onPicked} />}
        </>
    );
}
