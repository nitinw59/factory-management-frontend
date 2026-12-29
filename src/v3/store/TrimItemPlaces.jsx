// One trim item's places in the store (27 Dec 2026, migration 134): its main place (holds the rest of the stock), other places
// with a quantity, what is on the move list for it (a type's home), its history. The trim store moves stock from one place to
// another (recorded at once), corrects the count at another place, or — with no stock — sets where new stock goes.
import { useCallback, useEffect, useState } from 'react';
import Modal from '../../shared/Modal';
import SearchableSelect from '../../shared/SearchableSelect';
import { trimLocationsApi, itemLabel, placeText, locationMatches } from '../api/trimLocationsApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, fmtQty } from '../components/ui';

const KIND = { ALL: 'Everything', PART: 'Moved', SET: 'Recorded', COUNT: 'Count' };
const SOURCE = { TYPE_HOME: "type's home", ITEM: 'own place', SPLIT: '', COUNT: 'count' };
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const TH = 'px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider';
const TD = 'px-3 py-2';

// Location picker with a search box (27 Dec 2026, owner: "add search button to dropdown") — type part of the code or the name
// (K5, K 5 and K-5 all find K-5).
export function LocationSelect({ locations, value, onChange, exclude = [], placeholder = 'Choose a location', allLabel = null }) {
    const options = [...(allLabel ? [{ value: '', label: allLabel }] : []),
        ...locations.filter(l => !exclude.includes(l.id)).map(l => ({ value: l.id, label: `${l.code}${l.name ? ` — ${l.name}` : ''}`, matches: q => locationMatches(l, q) }))];
    return <SearchableSelect value={value || ''} onChange={v => onChange(String(v ?? ''))} options={options} placeholder={placeholder} accentColor="indigo" />;
}

export default function TrimItemPlaces({ itemId, onClose, onChanged, canEdit }) {
    const [it, setIt] = useState(null);
    const [locations, setLocations] = useState([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [mainTo, setMainTo] = useState('');
    const [part, setPart] = useState({ from: '', to: '', qty: '', note: '' });
    const [count, setCount] = useState(null);   // { location_id, code, qty }

    const load = useCallback(() => {
        trimLocationsApi.item(itemId).then(res => setIt(res.data)).catch(err => setError(apiError(err, 'Failed to load the item.')));
    }, [itemId]);
    useEffect(() => { load(); trimLocationsApi.locations().then(res => setLocations(res.data.locations)).catch(() => setLocations([])); }, [load]);

    const run = async (fn, after) => {
        setBusy(true); setError('');
        try { await fn(); after?.(); load(); onChanged?.(); } catch (err) { setError(apiError(err, 'Failed to save.')); } finally { setBusy(false); }
    };
    if (!it) return <Modal title="Item places" onClose={onClose}><div className="w-[min(860px,90vw)]">{error ? <ErrorBox text={error} /> : <Loading />}</div></Modal>;

    // Owner 27 Dec 2026: "move must be simple transition of moving from 1 place to other" — from a place, to a place, how much
    // (all of it by default), recorded at once. The main place emptied → the new place is the main place (backend settleMain).
    const fromOptions = [...(it.main_qty > 0 ? [{ id: '', code: it.location_code ? `${it.location_code} (main)` : 'not recorded', qty: it.main_qty }] : []),
        ...it.places.map(p => ({ id: p.location_id, code: p.code, qty: p.qty }))];
    const fromSel = fromOptions.some(f => f.id === part.from) ? part.from : (fromOptions[0]?.id ?? '');
    const fromQty = fromOptions.find(f => f.id === fromSel)?.qty ?? 0;
    const moveQty = part.qty === '' ? fromQty : Number(part.qty);
    const total = it.main_qty + it.elsewhere;

    return (
        <Modal title={`${it.type_name} · ${itemLabel(it)}`} onClose={onClose}>
            <div className="w-[min(860px,90vw)] space-y-4 text-sm">
                {it.description && <p className="text-slate-500 -mt-2">{it.description}</p>}
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-600">
                    <span>On hand <b className="text-slate-900 tabular-nums">{fmtQty(it.on_hand)} {it.uom}</b></span>
                    <span>Main place <b className="text-slate-900">{placeText(it.location_code)}</b>{it.own_location ? ' (its own)' : it.location_code ? " (the type's home)" : ''}</span>
                    <span>Type's home <b className="text-slate-900">{it.type_home_code || 'none'}</b></span>
                </div>
                {it.over_counted && <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-800">The other places hold more ({fmtQty(it.elsewhere)}) than is on hand ({fmtQty(it.on_hand)}) — count them again.</p>}

                <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-50"><tr><th className={TH}>Place</th><th className={TH}>Kept as</th><th className={`${TH} text-right`}>Quantity</th><th className={TH} /></tr></thead>
                    <tbody>
                        <tr className="border-t border-slate-100"><td className={`${TD} font-semibold`}>{placeText(it.location_code)}</td><td className={TD}>Main place — the rest</td>
                            <td className={`${TD} text-right tabular-nums`}>{fmtQty(it.main_qty)} {it.uom}</td><td className={TD} /></tr>
                        {it.places.map(p => (
                            <tr key={p.location_id} className="border-t border-slate-100"><td className={`${TD} font-semibold`}>{p.code}</td>
                                <td className={`${TD} text-slate-500`}>Other place · {p.updated_by || ''} {when(p.updated_at)}</td>
                                <td className={`${TD} text-right tabular-nums`}>{fmtQty(p.qty)} {it.uom}</td>
                                <td className={`${TD} text-right`}>{canEdit && <button type="button" className="text-xs font-semibold text-indigo-600" onClick={() => setCount({ location_id: p.location_id, code: p.code, qty: String(p.qty) })}>Correct count</button>}</td></tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200"><tr><td className={TD}>Total · {1 + it.places.length} place{it.places.length ? 's' : ''}</td><td className={TD} />
                        <td className={`${TD} text-right tabular-nums`}>{fmtQty(total)} {it.uom}</td><td className={TD} /></tr></tfoot>
                </table>

                {count && (
                    <div className="flex items-end gap-2 rounded-lg border border-slate-200 p-3">
                        <Field label={`Counted at ${count.code} (${it.uom}) — 0 = none there`}><input className={`${inputCls} w-40`} inputMode="decimal" value={count.qty} onChange={e => setCount({ ...count, qty: e.target.value })} autoFocus /></Field>
                        <PrimaryButton busy={busy} disabled={busy || count.qty === ''} onClick={() => run(() => trimLocationsApi.countPlace(it.item_id, count.location_id, { qty: Number(count.qty) }), () => setCount(null))}>Save count</PrimaryButton>
                        <SecondaryButton onClick={() => setCount(null)}>Cancel</SecondaryButton>
                    </div>
                )}

                {canEdit && (
                    <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                        <div className="font-bold text-slate-700">{fromOptions.length ? 'Move stock' : 'Where new stock goes'}</div>
                        {fromOptions.length ? (<>
                            <div className="grid grid-cols-[1.2fr_1fr_170px_1fr_auto] gap-2 items-start">
                                <select className={inputCls} value={fromSel} onChange={e => setPart({ ...part, from: e.target.value, qty: '' })}>
                                    {fromOptions.map(f => <option key={f.id || 'main'} value={f.id}>From {f.code} · {fmtQty(f.qty)}</option>)}
                                </select>
                                <LocationSelect locations={locations} value={part.to} onChange={v => setPart({ ...part, to: v })} exclude={[fromSel || it.location_id].filter(Boolean)} placeholder="To…" />
                                <input className={inputCls} inputMode="decimal" placeholder={`All ${fmtQty(fromQty)} ${it.uom}`} value={part.qty} onChange={e => setPart({ ...part, qty: e.target.value })} />
                                <input className={inputCls} placeholder="Note (optional)" value={part.note} onChange={e => setPart({ ...part, note: e.target.value })} />
                                <PrimaryButton busy={busy} disabled={busy || !part.to || !(moveQty > 0) || moveQty > fromQty + 1e-9}
                                    onClick={() => run(() => trimLocationsApi.split(it.item_id, { from_location_id: fromSel || null, to_location_id: part.to, qty: moveQty, note: part.note || undefined, already_there: true }),
                                        () => setPart({ from: '', to: '', qty: '', note: '' }))}>Move {moveQty > 0 ? `${fmtQty(moveQty)} ${it.uom}` : ''}</PrimaryButton>
                            </div>
                            <p className="text-xs text-slate-500">Recorded at once. Leave the quantity empty to move all of it. When nothing is left at the main place, the new place becomes the main place (new stock goes there).</p>
                        </>) : (
                            <div className="flex items-start gap-2">
                                <div className="w-72"><LocationSelect locations={locations} value={mainTo} onChange={setMainTo} exclude={it.location_id ? [it.location_id] : []} placeholder="Keep it at…" /></div>
                                <PrimaryButton busy={busy} disabled={busy || !mainTo} onClick={() => run(() => trimLocationsApi.setItemLocation(it.item_id, { location_id: mainTo }), () => setMainTo(''))}>Save</PrimaryButton>
                                <p className="text-xs text-slate-500 self-center">No stock now — the place new stock goes to.</p>
                            </div>
                        )}
                    </div>
                )}
                <ErrorBox text={error} />

                {it.open_moves.length > 0 && (
                    <div>
                        <div className="font-bold text-slate-700 mb-1">On the move list</div>
                        <ul className="space-y-1">{it.open_moves.map(m => (
                            <li key={m.id} className="rounded-lg bg-indigo-50 px-3 py-1.5 text-indigo-900">{KIND[m.kind]} {m.kind === 'PART' ? `${fmtQty(m.qty)} ${it.uom} ` : ''}from {placeText(m.from_code)} → <b>{m.to_code}</b> · {SOURCE[m.source] || 'part'} · {m.requested_by} {when(m.requested_at)}</li>
                        ))}</ul>
                    </div>
                )}
                <div>
                    <div className="font-bold text-slate-700 mb-1">History</div>
                    {it.history.length === 0 ? <p className="text-slate-400">Nothing yet.</p> : (
                        <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
                            <thead className="bg-slate-50"><tr><th className={TH}>When</th><th className={TH}>What</th><th className={TH}>From → to</th><th className={`${TH} text-right`}>Quantity</th><th className={TH}>Who</th></tr></thead>
                            <tbody>{it.history.map(h => (
                                <tr key={h.id} className="border-t border-slate-100">
                                    <td className={`${TD} whitespace-nowrap`}>{when(h.done_at || h.cancelled_at)}</td>
                                    <td className={TD}>{h.status === 'CANCELLED' ? <span className="text-slate-400 line-through">{KIND[h.kind]}</span> : KIND[h.kind]} {SOURCE[h.source] && <span className="text-slate-500">· {SOURCE[h.source]}</span>}
                                        {h.status === 'CANCELLED' && <div className="text-xs text-slate-500">Cancelled: {h.cancel_reason}</div>}{h.note && <div className="text-xs text-slate-500">{h.note}</div>}</td>
                                    <td className={TD}>{h.kind === 'COUNT' ? h.from_code : `${placeText(h.from_code)} → ${h.to_code}`}</td>
                                    <td className={`${TD} text-right tabular-nums`}>{h.qty != null ? fmtQty(h.qty) : ''}</td>
                                    <td className={TD}>{h.done_by || h.cancelled_by || h.requested_by}</td>
                                </tr>
                            ))}</tbody>
                            <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200"><tr><td className={TD} colSpan={5}>Total · {it.history.length} change{it.history.length === 1 ? '' : 's'}</td></tr></tfoot>
                        </table>
                    )}
                </div>
            </div>
        </Modal>
    );
}
