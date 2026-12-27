// One trim item's places in the store (27 Dec 2026, migration 134): its main place (holds the rest of the stock), other places
// with a quantity (split), what is on the move list for it, its history. The trim store changes the main place, moves part of
// the stock, corrects the count at another place, or puts the item back on its type's home. Nothing shows at a new place until
// store staff tick the move Moved — unless the store says the stock is already there.
import { useCallback, useEffect, useState } from 'react';
import Modal from '../../shared/Modal';
import SearchableSelect from '../../shared/SearchableSelect';
import { trimLocationsApi, itemLabel, placeText } from '../api/trimLocationsApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, fmtQty } from '../components/ui';

const KIND = { ALL: 'Everything', PART: 'Part', SET: 'Recorded', COUNT: 'Count' };
const SOURCE = { TYPE_HOME: "type's home", ITEM: 'own place', SPLIT: 'split', COUNT: 'count' };
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const TH = 'px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider';
const TD = 'px-3 py-2';

// Location picker with a search box (27 Dec 2026, owner: "add search button to dropdown") — type part of the code or the name.
export function LocationSelect({ locations, value, onChange, exclude = [], placeholder = 'Choose a location', allLabel = null }) {
    const options = [...(allLabel ? [{ value: '', label: allLabel }] : []),
        ...locations.filter(l => !exclude.includes(l.id)).map(l => ({ value: l.id, label: `${l.code}${l.name ? ` — ${l.name}` : ''}` }))];
    return <SearchableSelect value={value || ''} onChange={v => onChange(String(v ?? ''))} options={options} placeholder={placeholder} accentColor="indigo" />;
}

export default function TrimItemPlaces({ itemId, onClose, onChanged, canEdit }) {
    const [it, setIt] = useState(null);
    const [locations, setLocations] = useState([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [mainTo, setMainTo] = useState('');
    const [unrecorded, setUnrecorded] = useState('');
    const [part, setPart] = useState({ from: '', to: '', qty: '', note: '', already: false });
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

    const noPlace = !it.location_id && it.main_qty > 0;
    const fromOptions = [{ id: '', code: `${placeText(it.location_code)} (main)`, qty: it.main_qty }, ...it.places.map(p => ({ id: p.location_id, code: p.code, qty: p.qty }))];
    const fromQty = fromOptions.find(f => f.id === part.from)?.qty ?? 0;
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
                    <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                            <div className="font-bold text-slate-700">Main place</div>
                            <LocationSelect locations={locations} value={mainTo} onChange={setMainTo} exclude={it.location_id ? [it.location_id] : []} placeholder="Keep it at…" />
                            {noPlace && mainTo && (
                                <div className="space-y-1 text-xs">
                                    <label className="flex items-center gap-2"><input type="radio" checked={unrecorded === 'THERE'} onChange={() => setUnrecorded('THERE')} /> The stock is already there — record it now</label>
                                    <label className="flex items-center gap-2"><input type="radio" checked={unrecorded === 'MOVE'} onChange={() => setUnrecorded('MOVE')} /> Put it on the move list</label>
                                </div>
                            )}
                            <p className="text-xs text-slate-500">The main stock goes on the move list{it.main_qty > 0 ? '' : ' — no stock: recorded at once'}. Other places stay. The item keeps this place when the type's home changes.</p>
                            <div className="flex gap-2">
                                <PrimaryButton busy={busy} disabled={busy || !mainTo || (noPlace && !unrecorded)} onClick={() => run(() => trimLocationsApi.setItemLocation(it.item_id, { location_id: mainTo, unrecorded: unrecorded || undefined }), () => { setMainTo(''); setUnrecorded(''); })}>Save main place</PrimaryButton>
                                {it.own_location && it.type_home_id && <SecondaryButton disabled={busy} onClick={() => run(() => trimLocationsApi.setItemLocation(it.item_id, { follow_type: true }))}>Back to {it.type_home_code}</SecondaryButton>}
                            </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                            <div className="font-bold text-slate-700">Move part of the stock (split)</div>
                            <div className="grid grid-cols-2 gap-2">
                                <select className={inputCls} value={part.from} onChange={e => setPart({ ...part, from: e.target.value })}>
                                    {fromOptions.map(f => <option key={f.id || 'main'} value={f.id}>From {f.code} · {fmtQty(f.qty)}</option>)}
                                </select>
                                <LocationSelect locations={locations} value={part.to} onChange={v => setPart({ ...part, to: v })} exclude={[part.from || it.location_id].filter(Boolean)} placeholder="To…" />
                                <input className={inputCls} inputMode="decimal" placeholder={`Quantity (${it.uom}), at most ${fmtQty(fromQty)}`} value={part.qty} onChange={e => setPart({ ...part, qty: e.target.value })} />
                                <input className={inputCls} placeholder="Note (optional)" value={part.note} onChange={e => setPart({ ...part, note: e.target.value })} />
                            </div>
                            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={part.already} onChange={e => setPart({ ...part, already: e.target.checked })} /> It is already on that shelf — record it now</label>
                            <PrimaryButton busy={busy} disabled={busy || !part.to || !(Number(part.qty) > 0)}
                                onClick={() => run(() => trimLocationsApi.split(it.item_id, { from_location_id: part.from || null, to_location_id: part.to, qty: Number(part.qty), note: part.note || undefined, already_there: part.already }),
                                    () => setPart({ from: '', to: '', qty: '', note: '', already: false }))}>{part.already ? 'Record' : 'Put on the move list'}</PrimaryButton>
                        </div>
                    </div>
                )}
                <ErrorBox text={error} />

                {it.open_moves.length > 0 && (
                    <div>
                        <div className="font-bold text-slate-700 mb-1">On the move list</div>
                        <ul className="space-y-1">{it.open_moves.map(m => (
                            <li key={m.id} className="rounded-lg bg-indigo-50 px-3 py-1.5 text-indigo-900">{KIND[m.kind]} {m.kind === 'PART' ? `${fmtQty(m.qty)} ${it.uom} ` : ''}from {placeText(m.from_code)} → <b>{m.to_code}</b> · {SOURCE[m.source]} · {m.requested_by} {when(m.requested_at)}</li>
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
                                    <td className={TD}>{h.status === 'CANCELLED' ? <span className="text-slate-400 line-through">{KIND[h.kind]}</span> : KIND[h.kind]} <span className="text-slate-500">· {SOURCE[h.source]}</span>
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
