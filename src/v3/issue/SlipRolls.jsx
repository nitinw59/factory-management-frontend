// A fabric slip's rolls on screen (18 Dec 2026, owner on slip 236: "find ui and ux problems" → "build both phase"): by fabric type →
// fabric → dye lot · band, one heading per lot on every fabric (band shown once there, not on each roll), rolls by roll number with
// width and quantity on one line, location only when a roll has one; a lot of more than 10 rolls starts folded. On a draft the
// fabric store ticks rolls or whole lots and takes them off with one reason (they stay held for the order).
import { useState } from 'react';
import { ChevronDown, ChevronRight, MinusCircle } from 'lucide-react';
import Modal from '../../shared/Modal';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, Field, inputCls } from '../components/ui';
import { groupByType, coloursText, fmtN, unitsText, widthText } from './issuePrint';

const FOLD = 10;
const isLive = (r) => r.status !== 'REJECTED' && r.status !== 'LEFT';
const lotOf = (r) => (r.dye_lot || '').trim();
const byRollNo = (a, b) => String(a.roll_no || '').localeCompare(String(b.roll_no || ''), undefined, { numeric: true });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const lotsOf = (rows) => {
    const m = new Map();
    for (const r of rows) { const k = `${lotOf(r)}|${r.shade_group || ''}`; if (!m.has(k)) m.set(k, { key: k, lot: lotOf(r), band: r.shade_group || '', rows: [] }); m.get(k).rows.push(r); }
    return [...m.values()].sort((a, b) => (!a.lot) - (!b.lot) || a.lot.localeCompare(b.lot, undefined, { numeric: true }) || a.band.localeCompare(b.band))
        .map(L => ({ ...L, rows: [...L.rows].sort(byRollNo) }));
};

// s: the slip · rows: slipRows(s), already narrowed · noteOf(row) → text · canEdit: a draft the fabric store can change
export default function SlipRolls({ s, rows, noteOf, canEdit, onChanged }) {
    const types = groupByType(s, rows);
    const nTypes = types.length;
    const [toggled, setToggled] = useState(() => new Map());   // lot key → open (true) / folded (false), by hand
    const [sel, setSel] = useState(() => new Set());
    const [ask, setAsk] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const hasLoc = rows.some(r => r.location);
    const showNote = rows.some(r => noteOf(r));
    const cols = 3 + (canEdit ? 1 : 0) + (hasLoc ? 1 : 0) + (showNote ? 1 : 0);
    const isOpen = (k, n) => (toggled.has(k) ? toggled.get(k) : n <= FOLD);
    const allLots = types.flatMap(t => t.fabrics.flatMap(g => lotsOf(g.rows).map(L => `${g.key}|${L.key}`)));
    const setAll = (v) => setToggled(new Map(allLots.map(k => [k, v])));
    const pick = (ids, on) => setSel(prev => { const n = new Set(prev); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; });
    const chosen = rows.filter(r => sel.has(r.roll_id));
    const live = rows.filter(isLive);
    const qtyCell = (list) => unitsText(list.filter(isLive));

    const takeOff = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try { const res = await materialIssueApi.removeRolls(s.id, chosen.map(r => r.roll_id), reason.trim()); setAsk(false); setSel(new Set()); setReason(''); onChanged(res.data); } catch (err) { setError(apiError(err, 'The rolls could not be taken off.')); } finally { setBusy(false); }
    };

    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3 mt-2">
            <div className="px-3 py-2 flex flex-wrap items-center gap-2 border-b border-slate-100">
                <p className="text-xs font-black uppercase tracking-wider text-slate-500 mr-auto">Rolls · {plural(live.length, 'roll')} · {unitsText(live)}</p>
                {canEdit && sel.size > 0 && <span className="text-xs font-semibold text-slate-700">{sel.size} chosen · {unitsText(chosen)}</span>}
                {canEdit && sel.size > 0 && <button type="button" onClick={() => setSel(new Set())} className="text-xs text-slate-500 underline">clear</button>}
                {canEdit && <SecondaryButton onClick={() => { setError(''); setAsk(true); }} disabled={!sel.size}><MinusCircle size={14} /> Take {sel.size || ''} off the slip…</SecondaryButton>}
                <button type="button" onClick={() => setAll(true)} className="text-xs font-semibold text-indigo-700 hover:underline">Open every lot</button>
                <button type="button" onClick={() => setAll(false)} className="text-xs font-semibold text-indigo-700 hover:underline">Fold every lot</button>
            </div>
            <table className="w-full text-sm min-w-[640px]">
                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <tr>{canEdit && <th className="px-3 py-2 w-8" />}<th className="px-3 py-2">Roll</th><th className="px-3 py-2 text-right">Width</th>{hasLoc && <th className="px-3 py-2">Location</th>}<th className="px-3 py-2 text-right">Quantity</th>{showNote && <th className="px-3 py-2">Note</th>}</tr>
                </thead>
                {types.map(t => (
                    <tbody key={t.key}>
                        {nTypes > 1 && <tr className="border-t-2 border-slate-300 bg-slate-200/70"><td colSpan={cols} className="px-3 py-2 text-xs font-black uppercase tracking-wider text-slate-800">{t.label}</td></tr>}
                        {t.fabrics.map(g => {
                            const lots = lotsOf(g.rows);
                            const gl = g.rows.filter(isLive);
                            return [
                                <tr key={`f-${g.key}`} className="border-t border-slate-200 bg-indigo-50/60">
                                    <td colSpan={cols} className="px-3 py-2"><b className="text-slate-900">{g.label}</b><span className="ml-2 text-xs text-slate-600">{coloursText(g)} · {plural(gl.length, 'roll')} · {unitsText(gl)} · {plural(lots.length, 'lot')}</span></td>
                                </tr>,
                                ...lots.flatMap(L => {
                                    const k = `${g.key}|${L.key}`;
                                    const openNow = isOpen(k, L.rows.length);
                                    const ids = L.rows.filter(r => r.roll_id).map(r => r.roll_id);
                                    const nSel = ids.filter(id => sel.has(id)).length;
                                    const noBand = L.rows.some(r => r.shade_needed && !r.shade_group);
                                    return [
                                        <tr key={`l-${k}`} className="border-t border-slate-200 bg-slate-50 text-xs">
                                            {canEdit && <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Choose lot ${L.lot || 'no lot'}`} checked={nSel === ids.length && ids.length > 0} ref={el => { if (el) el.indeterminate = nSel > 0 && nSel < ids.length; }} onChange={e => pick(ids, e.target.checked)} /></td>}
                                            <td className="px-3 py-1.5" colSpan={1}>
                                                <button type="button" onClick={() => setToggled(m => new Map(m).set(k, !openNow))} className="inline-flex items-center gap-1 font-bold text-slate-800 hover:text-indigo-700" aria-expanded={openNow}>
                                                    {openNow ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{L.lot ? `Lot ${L.lot}` : 'No dye lot'}{L.band ? ` · band ${L.band}` : ''}
                                                </button>
                                                {noBand && <span className="ml-2 font-semibold text-amber-700">no shade band</span>}
                                                <span className="ml-2 text-slate-500">{plural(L.rows.length, 'roll')}</span>
                                            </td>
                                            <td className="px-3 py-1.5 text-right tabular-nums text-slate-600 whitespace-nowrap">{widthText(L.rows)}</td>
                                            {hasLoc && <td className="px-3 py-1.5 text-slate-600">{[...new Set(L.rows.map(r => r.location).filter(Boolean))].slice(0, 3).join(', ')}</td>}
                                            <td className="px-3 py-1.5 text-right tabular-nums font-bold whitespace-nowrap">{qtyCell(L.rows)}</td>
                                            {showNote && <td />}
                                        </tr>,
                                        ...(openNow ? L.rows.map(r => {
                                            const note = noteOf(r);
                                            return (
                                                <tr key={r.code || r.roll_no} className={`border-t border-slate-100 ${isLive(r) ? '' : 'text-slate-400'} ${sel.has(r.roll_id) ? 'bg-rose-50/40' : ''}`}>
                                                    {canEdit && <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Choose roll ${r.roll_no}`} checked={sel.has(r.roll_id)} onChange={e => pick([r.roll_id], e.target.checked)} /></td>}
                                                    <td className="px-3 py-1.5 pl-8 font-semibold">{r.roll_no || '—'}</td>
                                                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-600 whitespace-nowrap">{r.width ? `${fmtN(r.width)}${r.width_unit || ''}` : '—'}</td>
                                                    {hasLoc && <td className="px-3 py-1.5 text-slate-600">{r.location || '—'}</td>}
                                                    <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{fmtN(r.qty)} {r.uom}{r.returned_qty > 0 && <span className="block text-[11px] text-slate-500">{fmtN(r.returned_qty)} returned</span>}</td>
                                                    {showNote && <td className={`px-3 py-1.5 text-xs font-semibold ${r.status === 'REJECTED' ? 'text-rose-700' : 'text-slate-600'}`}>{note}</td>}
                                                </tr>
                                            );
                                        }) : []),
                                    ];
                                }),
                                (types.length > 1 || t.fabrics.length > 1) && (
                                    <tr key={`ft-${g.key}`} className="border-t border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-700">
                                        <td className="px-3 py-1.5" colSpan={cols - 1 - (showNote ? 1 : 0)}>{g.label} · {plural(gl.length, 'roll')}</td>
                                        <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{unitsText(gl)}</td>{showNote && <td />}
                                    </tr>
                                ),
                            ];
                        })}
                    </tbody>
                ))}
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black">
                    <tr><td className="px-3 py-2" colSpan={cols - 1 - (showNote ? 1 : 0)}>Total · {plural(live.length, 'roll')}{rows.length > live.length ? ` (${rows.length - live.length} not taken, not counted)` : ''}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(live)}</td>{showNote && <td />}</tr>
                </tfoot>
            </table>
            {ask && (
                <Modal title={`Take ${plural(chosen.length, 'roll')} off ${s.issue_no}?`} onClose={() => setAsk(false)}>
                    <form className="space-y-3 w-full max-w-lg" onSubmit={takeOff}>
                        <p className="text-sm text-slate-700">{unitsText(chosen)} — rolls {chosen.map(r => r.roll_no).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).slice(0, 15).join(', ')}{chosen.length > 15 ? ' …' : ''}. They stay in the store, held for {s.order_no}; the slip keeps the other {plural(rows.length - chosen.length, 'roll')}.</p>
                        <Field label="Why *" hint="e.g. hole at 20 m, shade off, kept for the next lay — it goes in the slip's history."><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} autoFocus /></Field>
                        {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
                        <div className="flex gap-2"><PrimaryButton type="submit" busy={busy} disabled={busy || !reason.trim()}><MinusCircle size={14} /> Take off</PrimaryButton><SecondaryButton type="button" onClick={() => setAsk(false)}>Back</SecondaryButton></div>
                    </form>
                </Modal>
            )}
        </div>
    );
}
