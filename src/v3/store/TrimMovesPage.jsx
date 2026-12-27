// Trim move list (27 Dec 2026, migration 134): what the trim store has to carry — a type's new home, an item's own place, part
// of an item's stock to another place. Grouped by where it is now, so one walk clears a rack. The stock shows its old place
// until a move is ticked Moved; each tick is checked on its own (a part that is no longer there is refused, saying why).
// Print it for whoever carries; done and cancelled moves (last 60 days) are the history.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Printer, CheckCheck, MapPin } from 'lucide-react';
import Modal from '../../shared/Modal';
import { trimLocationsApi, itemLabel, placeText } from '../api/trimLocationsApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, fmtQty } from '../components/ui';
import TrimItemPlaces, { LocationSelect } from './TrimItemPlaces';

const TH = 'px-3 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider';
const TD = 'px-3 py-2';
const SOURCE = { TYPE_HOME: "Type's home", ITEM: 'Own place', SPLIT: 'Split' };
const TABS = [['OPEN', 'To move'], ['DONE', 'Moved'], ['CANCELLED', 'Cancelled']];
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const byUnit = (rows) => {
    const m = {}; for (const r of rows) if (r.carry != null) m[r.uom] = (m[r.uom] || 0) + r.carry;
    return Object.entries(m).map(([u, n]) => `${fmtQty(n)} ${u}`).join(' · ') || '—';
};

export default function TrimMovesPage() {
    const [params, setParams] = useSearchParams();
    const status = params.get('status') || 'OPEN';
    const locId = params.get('location') || '';
    const q = params.get('q') || '';
    const [perm, setPerm] = useState(null);
    const [locations, setLocations] = useState([]);
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [picked, setPicked] = useState(new Set());
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);
    const [cancel, setCancel] = useState(null);
    const [text, setText] = useState(q);
    const [item, setItem] = useState('');

    const set = (patch) => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); } setParams(p, { replace: true }); };
    const load = useCallback(() => {
        setRows(null); setPicked(new Set());
        trimLocationsApi.moves({ status, location_id: locId || undefined, q: q || undefined }).then(r => setRows(r.data)).catch(err => { setRows([]); setError(apiError(err, 'Failed to load the move list.')); });
    }, [status, locId, q]);
    useEffect(() => {
        trimLocationsApi.permissions().then(r => setPerm(r.data)).catch(() => setPerm({ edit: false }));
        trimLocationsApi.locations().then(r => setLocations(r.data.locations)).catch(() => setLocations([]));
    }, []);
    useEffect(() => { load(); }, [load]);

    const open = status === 'OPEN';
    const canTick = open && perm?.edit;
    // grouped by where the stock is now (the list comes sorted that way)
    const groups = useMemo(() => {
        const g = []; for (const r of rows || []) { const k = open ? placeText(r.from_code) : ''; if (!g.length || g[g.length - 1].key !== k) g.push({ key: k, rows: [] }); g[g.length - 1].rows.push(r); }
        return g;
    }, [rows, open]);
    const toggle = (id) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const toggleAll = (list, on) => setPicked(s => { const n = new Set(s); for (const r of list) { if (on) n.add(r.id); else n.delete(r.id); } return n; });

    const markMoved = async () => {
        setBusy(true); setError(''); setResult(null);
        try { const r = await trimLocationsApi.movesDone([...picked]); setResult(r.data); load(); }
        catch (err) { setError(apiError(err, 'Failed to mark the moves.')); } finally { setBusy(false); }
    };
    const doCancel = async () => {
        setBusy(true); setError('');
        try { await trimLocationsApi.cancelMove(cancel.id, cancel.reason); setCancel(null); load(); }
        catch (err) { setError(apiError(err, 'Failed to cancel the move.')); } finally { setBusy(false); }
    };
    const refusedOf = new Map((result?.refused || []).map(x => [x.id, x.error]));
    const cols = canTick ? 10 : 9;

    return (
        <div>
            <PageHeader title="Trim move list" subtitle="What to carry in the trim store. Stock shows its new place only once it is ticked Moved."
                actions={<div className="flex gap-2 print:hidden">
                    <Link to="/v3/store/trim-locations" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"><MapPin size={15} /> Trim locations</Link>
                    <SecondaryButton onClick={() => window.print()}><Printer size={15} /> Print</SecondaryButton>
                </div>} />
            <div className="flex flex-wrap items-center gap-2 mb-3 print:hidden">
                <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
                    {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => set({ status: k === 'OPEN' ? '' : k })} className={`px-3 py-2 text-sm font-semibold ${status === k ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>{l}</button>)}
                </div>
                <div className="w-64"><LocationSelect locations={locations} value={locId} onChange={v => set({ location: v })} placeholder="Every location" allLabel="Every location" /></div>
                <form className="flex gap-2" onSubmit={e => { e.preventDefault(); set({ q: text.trim() }); }}>
                    <div className="w-72"><input className={inputCls} placeholder="Item code, brand, type…" value={text} onChange={e => setText(e.target.value)} /></div>
                    <SecondaryButton type="submit">Search</SecondaryButton>
                </form>
                {canTick && <div className="ml-auto"><PrimaryButton busy={busy} disabled={busy || !picked.size} onClick={markMoved}><CheckCheck size={15} /> Mark {picked.size || ''} moved</PrimaryButton></div>}
            </div>
            <ErrorBox text={error} />
            {result && (
                <div className={`mb-3 rounded-lg border px-3 py-2 text-sm print:hidden ${result.refused.length ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                    {result.done.length} moved.{result.refused.length ? ` ${result.refused.length} refused — see the rows below (they stay on the list).` : ''}
                    {result.refused.length > 0 && <ul className="mt-1 list-disc pl-5">{result.refused.map(x => <li key={x.id}>{x.error}</li>)}</ul>}
                </div>
            )}
            {!rows ? <Loading /> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50"><tr>
                            {canTick && <th className={`${TH} w-10 print:hidden`}><input type="checkbox" aria-label="Tick all" checked={rows.length > 0 && rows.every(r => picked.has(r.id))} onChange={e => toggleAll(rows, e.target.checked)} /></th>}
                            <th className={TH}>From</th><th className={TH}>To</th><th className={TH}>Type</th><th className={TH}>Item</th><th className={TH}>Description</th>
                            <th className={`${TH} text-right`}>Carry</th><th className={TH}>Why</th><th className={TH}>{open ? 'Asked' : status === 'DONE' ? 'Moved' : 'Cancelled'}</th><th className={`${TH} print:hidden`} />
                        </tr></thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-400">{open ? 'Nothing to move.' : 'None in the last 60 days.'}</td></tr>}
                            {groups.map(g => (
                                <FragmentGroup key={g.key || 'all'} g={g} open={open} canTick={canTick} picked={picked} toggleAll={toggleAll} cols={cols}>
                                    {g.rows.map(r => (
                                        <tr key={r.id} className={`border-t border-slate-100 ${refusedOf.has(r.id) ? 'bg-amber-50' : ''}`}>
                                            {canTick && <td className={`${TD} print:hidden`}><input type="checkbox" aria-label={`Tick ${itemLabel(r)}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>}
                                            <td className={`${TD} whitespace-nowrap`}>{placeText(r.from_code)}{r.also_from && <div className="text-xs text-slate-500">also {r.also_from}</div>}</td>
                                            <td className={`${TD} font-bold text-slate-900 whitespace-nowrap`}>{r.to_code}</td>
                                            <td className={`${TD} text-slate-600`}>{r.type_name}</td>
                                            <td className={TD}><button type="button" className="font-semibold text-slate-800 hover:text-indigo-700 hover:underline whitespace-nowrap" onClick={() => setItem(r.item_id)}>{itemLabel(r)}</button></td>
                                            <td className={`${TD} text-slate-500`}>{r.description || ''}</td>
                                            <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>{r.kind === 'ALL' ? <span>everything{r.carry != null ? <> · {fmtQty(r.carry)} {r.uom}</> : ''}</span> : `${fmtQty(r.carry)} ${r.uom}`}</td>
                                            <td className={`${TD} whitespace-nowrap`}>{SOURCE[r.source] || r.source}{r.note && r.source !== 'TYPE_HOME' && <div className="text-xs text-slate-500 whitespace-normal">{r.note}</div>}
                                                {refusedOf.has(r.id) && <div className="text-xs font-semibold text-amber-800">{refusedOf.get(r.id)}</div>}
                                                {r.cancel_reason && <div className="text-xs text-slate-500">{r.cancel_reason}</div>}</td>
                                            <td className={`${TD} text-xs text-slate-500 whitespace-nowrap`}>{open ? `${r.requested_by || ''} ${when(r.requested_at)}` : status === 'DONE' ? `${r.done_by || ''} ${when(r.done_at)}` : `${r.cancelled_by || ''} ${when(r.cancelled_at)}`}</td>
                                            <td className={`${TD} text-right print:hidden`}>{canTick && <button type="button" className="text-xs font-semibold text-rose-600" onClick={() => setCancel({ id: r.id, label: itemLabel(r), reason: '' })}>Cancel</button>}</td>
                                        </tr>
                                    ))}
                                </FragmentGroup>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200"><tr>
                            {canTick && <td className={`${TD} print:hidden`} />}
                            <td className={TD} colSpan={5}>Total · {rows.length} move{rows.length === 1 ? '' : 's'}{open && groups.length > 1 ? ` from ${groups.length} places` : ''}</td>
                            <td className={`${TD} text-right tabular-nums`}>{byUnit(rows)}</td><td className={TD} colSpan={2} /><td className={`${TD} print:hidden`} />
                        </tr></tfoot>
                    </table>
                </div>
            )}

            {item && <TrimItemPlaces itemId={item} canEdit={perm?.edit} onClose={() => setItem('')} onChanged={load} />}
            {cancel && (
                <Modal title={`Cancel the move of ${cancel.label}`} onClose={() => setCancel(null)}>
                    <div className="w-[min(440px,85vw)] space-y-3">
                        <Field label="Why *"><input className={inputCls} value={cancel.reason} onChange={e => setCancel({ ...cancel, reason: e.target.value })} autoFocus maxLength={500} placeholder="e.g. no room on that rack yet" /></Field>
                        <p className="text-xs text-slate-500">The stock stays where it is. A type's home stays set — the item can be moved later from its places.</p>
                        <ErrorBox text={error} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setCancel(null)}>Keep it</SecondaryButton><PrimaryButton busy={busy} disabled={busy || !cancel.reason.trim()} onClick={doCancel}>Cancel the move</PrimaryButton></div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

// A group heading row (where the stock is now) with its own tick-all, then its rows.
function FragmentGroup({ g, open, canTick, picked, toggleAll, cols, children }) {
    return (
        <>
            {open && (
                <tr className="border-t-2 border-slate-200 bg-slate-50/60">
                    {canTick && <td className={`${TD} print:hidden`}><input type="checkbox" aria-label={`Tick all from ${g.key}`} checked={g.rows.every(r => picked.has(r.id))} onChange={e => toggleAll(g.rows, e.target.checked)} /></td>}
                    <td colSpan={canTick ? cols - 1 : cols} className={`${TD} font-black text-slate-700`}>From {g.key} · {g.rows.length} move{g.rows.length === 1 ? '' : 's'}</td>
                </tr>
            )}
            {children}
        </>
    );
}
