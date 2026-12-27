// A trim type's home in the trim store (27 Dec 2026, migration 134). Choosing the place first shows what it does to every item of
// the type: items with no stock are recorded there at once; items with stock elsewhere go on the move list (everything of the
// item, its other places too); items with stock but no place recorded — the store says whether they are already there or go on
// the move list; items with their own place stay, unless "move them too" is ticked.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../shared/Modal';
import { trimLocationsApi, itemLabel, placeText } from '../api/trimLocationsApi';
import { apiError } from '../api/mastersApi';
import { Field, PrimaryButton, SecondaryButton, ErrorBox, Loading, fmtQty } from '../components/ui';
import { LocationSelect } from './TrimItemPlaces';

const BUCKETS = [
    ['move', 'Go on the move list', 'stock kept elsewhere — everything of the item, other places too', 'text-indigo-700'],
    ['unrecorded', 'Stock, no place recorded yet', 'say below whether it is already there', 'text-amber-700'],
    ['no_stock', 'Recorded there at once', 'no stock — nothing to carry', 'text-emerald-700'],
    ['already', 'Already kept there', 'nothing changes', 'text-slate-600'],
    ['own', 'Keep their own place', 'set item by item — tick below to move them too', 'text-slate-600'],
];

export default function TypeHomeModal({ type, locations, onClose, onDone }) {
    const [to, setTo] = useState(type.home_location_id ? String(type.home_location_id) : '');
    const [includeOwn, setIncludeOwn] = useState(false);
    const [unrecorded, setUnrecorded] = useState('');
    const [pv, setPv] = useState(null);
    const [open, setOpen] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);
    const current = type.home_location_id ? String(type.home_location_id) : '';

    useEffect(() => {
        if (!to) { setPv(null); return; }
        let live = true; setPv(undefined); setError('');
        trimLocationsApi.typeHomePreview(type.id, { location_id: to, include_own: includeOwn })
            .then(r => { if (live) setPv(r.data); }).catch(err => { if (live) { setPv(null); setError(apiError(err, 'Failed to work out the moves.')); } });
        return () => { live = false; };
    }, [to, includeOwn, type.id]);

    const save = async (clear = false) => {
        setBusy(true); setError('');
        try { const r = await trimLocationsApi.setTypeHome(type.id, clear ? { location_id: null } : { location_id: to, include_own: includeOwn, unrecorded: unrecorded || undefined }); setDone(r.data); }
        catch (err) { setError(apiError(err, 'Failed to save.')); } finally { setBusy(false); }
    };
    const c = pv?.counts || {};
    const needsAnswer = (c.unrecorded || 0) > 0 && !unrecorded;

    if (done) return (
        <Modal title={`${type.name} — home ${done.home || 'cleared'}`} onClose={onDone}>
            <div className="w-[min(520px,85vw)] space-y-3 text-sm">
                {done.home ? <p>{done.moves} item{done.moves === 1 ? '' : 's'} on the move list, {done.recorded} recorded at {done.home} at once{done.already ? `, ${done.already} already there` : ''}{done.left_own ? `; ${done.left_own} keep their own place` : ''}.</p>
                    : <p>The type has no home now. Items stay where they are{done.cancelled ? `; ${done.cancelled} open move${done.cancelled === 1 ? '' : 's'} cancelled` : ''}.</p>}
                <div className="flex justify-end gap-2">
                    {done.moves > 0 && <Link to="/v3/store/trim-moves" className="inline-flex items-center px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50">Open the move list</Link>}
                    <PrimaryButton onClick={onDone}>Done</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
    return (
        <Modal title={`Home of ${type.name}`} onClose={onClose}>
            <div className="w-[min(720px,90vw)] space-y-4 text-sm">
                {locations.length === 0 ? <p className="text-slate-500">No trim locations yet — add them on <Link className="text-indigo-600 font-semibold" to="/v3/store/trim-locations">Trim locations</Link> first.</p> : (
                    <Field label="Keep this type at" hint="Every item of the type is asked to move there."><LocationSelect locations={locations} value={to} onChange={v => { setTo(v); setUnrecorded(''); }} /></Field>
                )}
                {pv === undefined && <Loading />}
                {pv && (
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {BUCKETS.map(([k, label, hint, cls]) => (
                            <div key={k}>
                                <button type="button" disabled={!c[k]} onClick={() => setOpen(open === k ? '' : k)} className="w-full flex items-baseline gap-3 px-3 py-2 text-left disabled:cursor-default">
                                    <span className={`w-10 text-right font-black tabular-nums ${c[k] ? cls : 'text-slate-300'}`}>{c[k] || 0}</span>
                                    <span className={`font-semibold ${c[k] ? 'text-slate-800' : 'text-slate-400'}`}>{label}</span><span className="text-xs text-slate-500">{hint}</span>
                                    {c[k] > 0 && <span className="ml-auto text-xs text-indigo-600">{open === k ? 'hide' : 'show'}</span>}
                                </button>
                                {open === k && (
                                    <div className="max-h-56 overflow-y-auto px-3 pb-2">
                                        <table className="w-full text-xs"><tbody>{pv.plan[k].map(r => (
                                            <tr key={r.item_id} className="border-t border-slate-50"><td className="py-1 font-semibold text-slate-700">{itemLabel(r)}</td><td className="py-1 text-slate-500">{r.description || ''}</td>
                                                <td className="py-1 text-slate-500">at {placeText(r.from_code)}{r.other_places ? ` + ${r.other_places} other` : ''}</td><td className="py-1 text-right tabular-nums">{fmtQty(r.on_hand)} {r.uom}</td></tr>
                                        ))}</tbody>
                                        <tfoot><tr className="border-t border-slate-200 font-bold"><td className="py-1" colSpan={3}>Total · {c[k]} item{c[k] === 1 ? '' : 's'}{c[k] > pv.plan[k].length ? ` (first ${pv.plan[k].length} shown)` : ''}</td><td className="py-1" /></tr></tfoot></table>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
                {pv && (c.own > 0 || includeOwn) && <label className="flex items-center gap-2"><input type="checkbox" checked={includeOwn} onChange={e => setIncludeOwn(e.target.checked)} /> Move the items with their own place too</label>}
                {pv && c.unrecorded > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-1">
                        <div className="font-semibold text-amber-900">{c.unrecorded} item{c.unrecorded === 1 ? ' has' : 's have'} stock but no place recorded. Where {c.unrecorded === 1 ? 'is it' : 'are they'}?</div>
                        <label className="flex items-center gap-2"><input type="radio" checked={unrecorded === 'THERE'} onChange={() => setUnrecorded('THERE')} /> Already at {pv.location?.code} — record now</label>
                        <label className="flex items-center gap-2"><input type="radio" checked={unrecorded === 'MOVE'} onChange={() => setUnrecorded('MOVE')} /> Somewhere else — put them on the move list</label>
                    </div>
                )}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2">
                    {current && <SecondaryButton disabled={busy} onClick={() => save(true)}>Clear the home</SecondaryButton>}
                    <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
                    <PrimaryButton busy={busy} disabled={busy || !pv || needsAnswer || (to === current && !c.move && !c.unrecorded && !c.no_stock && !(includeOwn && c.own))} onClick={() => save(false)}>Set home</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}
