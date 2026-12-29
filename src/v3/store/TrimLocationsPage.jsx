// Trim locations — search by location (27 Dec 2026, migration 134). The trim store's racks and bins (Settings → Stores
// locations, area Trims / All): pick one to see everything kept there (main place, part kept there, the type's home not yet
// confirmed), what is on its way there and what is leaving; or type an item code / brand / description to see where it is.
// 29 Dec 2026 (242 places): the list is grouped by rack, has its own search and scrolls on its own.
// Clicking an item opens its places: change the main place, move part of the stock, correct a count.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, MapPin, ArrowRightLeft, Search, ChevronRight, ChevronDown } from 'lucide-react';
import Modal from '../../shared/Modal';
import { trimLocationsApi, itemLabel, placeText, rackOf, locationMatches } from '../api/trimLocationsApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, fmtQty } from '../components/ui';
import TrimItemPlaces from './TrimItemPlaces';

const TH = 'px-3 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider';
const TD = 'px-3 py-2';
const HOW = {
    MAIN: { label: 'Main place', cls: 'bg-emerald-50 text-emerald-700' },
    OTHER: { label: 'Part kept here', cls: 'bg-sky-50 text-sky-700' },
    EXPECTED: { label: "Type's home — not confirmed", cls: 'bg-amber-50 text-amber-700' },
    ARRIVING: { label: 'Arriving', cls: 'bg-indigo-50 text-indigo-700' },
    LEAVING: { label: 'Leaving', cls: 'bg-rose-50 text-rose-700' },
};
// quantities by unit (pcs and metres never add up together)
const byUnit = (rows, f) => {
    const m = {}; for (const r of rows) { const v = f(r); if (v != null) m[r.uom] = (m[r.uom] || 0) + v; }
    return Object.entries(m).map(([u, n]) => `${fmtQty(n)} ${u}`).join(' · ') || '—';
};

export default function TrimLocationsPage() {
    const [params, setParams] = useSearchParams();
    const locId = params.get('location') || '';
    const q = params.get('q') || '';
    const itemOpen = params.get('item') || '';
    const [perm, setPerm] = useState(null);
    const [list, setList] = useState(null);
    const [res, setRes] = useState(null);
    const [error, setError] = useState('');
    const [text, setText] = useState(q);
    const [adding, setAdding] = useState(null);
    const [busy, setBusy] = useState(false);
    const [addError, setAddError] = useState('');
    const detail = useRef(null);

    const set = (patch) => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); } setParams(p, { replace: true }); };
    const loadList = useCallback(() => {
        trimLocationsApi.locations().then(r => setList(r.data)).catch(err => setError(apiError(err, 'Failed to load the locations.')));
    }, []);
    const loadRes = useCallback(() => {
        if (!locId && !q) { setRes(null); return; }
        setRes(undefined);
        // owner 27 Dec 2026: with a rack picked the search only looked in that rack — a search is always over all the trims (a
        // rack picked clears it, and searching clears the rack)
        trimLocationsApi.search(locId ? { location_id: locId } : { q }).then(r => setRes(r.data)).catch(err => { setRes(null); setError(apiError(err, 'Search failed.')); });
    }, [locId, q]);
    useEffect(() => { trimLocationsApi.permissions().then(r => setPerm(r.data)).catch(() => setPerm({ view: false, edit: false })); loadList(); }, [loadList]);
    useEffect(() => { loadRes(); }, [loadRes]);
    useEffect(() => { setText(q); }, [q]);

    const locs = useMemo(() => list?.locations || [], [list]);
    // the details open at the top of the right side: bring it back into view when the page was scrolled down
    const pickLocation = (id) => {
        setText(''); set({ location: id, q: '' });
        if (detail.current?.getBoundingClientRect().top < 56) detail.current.scrollIntoView({ block: 'start' });
    };
    const changed = () => { loadList(); loadRes(); };

    const add = async () => {
        setBusy(true); setAddError('');
        try { const r = await trimLocationsApi.addLocation(adding); setAdding(null); loadList(); set({ location: r.data.id, q: '' }); }
        catch (err) { setAddError(apiError(err, 'Failed to add the location.')); } finally { setBusy(false); }
    };

    if (perm && perm.ready === false) return <div><PageHeader title="Trim locations" /><ErrorBox text="Trim locations need database migration 134 — ask the admin to run it." /></div>;
    return (
        <div>
            <PageHeader title="Trim locations" subtitle="Racks and bins of the trim store: what is kept where, what is on its way. Pick a location, or find an item."
                actions={<div className="flex gap-2">
                    <Link to="/v3/store/trim-moves" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"><ArrowRightLeft size={15} /> Move list{list ? ` (${list.open_moves} open)` : ''}</Link>
                    {perm?.edit && <PrimaryButton onClick={() => { setAddError(''); setAdding({ code: '', name: '' }); }}><Plus size={15} /> Add location</PrimaryButton>}
                </div>} />
            <ErrorBox text={error} />
            {list && (
                <div className="flex flex-wrap gap-2 mb-3 text-sm">
                    <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200">{list.in_stock} trim items in stock</span>
                    <span className={`px-3 py-1.5 rounded-lg border ${list.unplaced_in_stock ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-white border-slate-200'}`}>{list.unplaced_in_stock} in stock with no place recorded</span>
                    <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200">{list.open_moves} on the move list</span>
                </div>
            )}
            <div className="grid grid-cols-[340px_1fr] gap-4 items-start">
                <LocationList list={list} locs={locs} locId={locId} canEdit={perm?.edit} onPick={pickLocation} />

                <div className="min-w-0 scroll-mt-16" ref={detail}>
                    <form className="flex gap-2 mb-3" onSubmit={e => { e.preventDefault(); set({ q: text.trim(), location: '' }); }}>
                        <div className="relative flex-1"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                            <input className={`${inputCls} pl-9`} placeholder="Find an item in all the trim stock: code, brand, description or type…" value={text} onChange={e => setText(e.target.value)} /></div>
                        <PrimaryButton type="submit">Search</PrimaryButton>
                        {(locId || q) && <SecondaryButton type="button" onClick={() => { setText(''); set({ location: '', q: '' }); }}>Clear</SecondaryButton>}
                    </form>
                    {res === undefined ? <Loading /> : !res ? (
                        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">Pick a location on the left, or search for an item to see where it is.</div>
                    ) : res.location ? <LocationRows res={res} onOpen={id => set({ item: id })} /> : <ItemRows items={res.items} onOpen={id => set({ item: id })} onPlace={code => { const l = locs.find(x => x.code === code); if (l) pickLocation(l.id); }} />}
                </div>
            </div>

            {itemOpen && <TrimItemPlaces itemId={itemOpen} canEdit={perm?.edit} onClose={() => set({ item: '' })} onChanged={changed} />}
            {adding && (
                <Modal title="Add a trim location" onClose={() => setAdding(null)}>
                    <div className="w-[min(440px,85vw)] space-y-3">
                        <Field label="Code *" hint="As written on the rack or bin, e.g. T-R03 or T-R03-B2."><input className={inputCls} value={adding.code} onChange={e => setAdding({ ...adding, code: e.target.value.toUpperCase() })} autoFocus maxLength={20} /></Field>
                        <Field label="Name"><input className={inputCls} value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value })} maxLength={80} placeholder="e.g. Trim rack 3, bin 2" /></Field>
                        <ErrorBox text={addError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setAdding(null)}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={busy || !adding.code.trim()} onClick={add}>Add</PrimaryButton></div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

const COUNTS = [['main_items', ''], ['other_items', ''], ['arriving', 'text-indigo-700'], ['leaving', 'text-rose-700']];
const sum = (rows) => Object.fromEntries(COUNTS.map(([k]) => [k, rows.reduce((a, l) => a + l[k], 0)]));
const CountCells = ({ of, zero = '' }) => COUNTS.map(([k, cls]) => <td key={k} className={`${TD} text-right tabular-nums ${cls}`}>{of[k] || zero}</td>);

// The places, rack by rack in shelf order. A rack opens on a click; the picked place's rack and what a search finds are open.
function LocationList({ list, locs, locId, canEdit, onPick }) {
    const [find, setFind] = useState('');
    const [open, setOpen] = useState(() => new Set());
    const pickedRack = useMemo(() => { const l = locs.find(x => x.id === locId); return l ? rackOf(l.code) : ''; }, [locs, locId]);
    useEffect(() => { if (pickedRack) setOpen(o => (o.has(pickedRack) ? o : new Set(o).add(pickedRack))); }, [pickedRack]);
    const finding = !!find.trim();
    const shown = useMemo(() => locs.filter(l => locationMatches(l, find)), [locs, find]);
    const racks = useMemo(() => {
        const m = new Map(); for (const l of shown) { const k = rackOf(l.code); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
        return [...m].map(([rack, rows]) => ({ rack, rows, total: sum(rows) }));
    }, [shown]);
    const allOpen = racks.length > 0 && racks.every(r => open.has(r.rack));
    const toggle = (rack) => setOpen(o => { const n = new Set(o); if (n.has(rack)) n.delete(rack); else n.add(rack); return n; });

    if (!list) return <div className="bg-white border border-slate-200 rounded-xl"><Loading /></div>;
    if (!locs.length) return <div className="bg-white border border-slate-200 rounded-xl"><p className="p-6 text-sm text-slate-500">No trim locations yet. {canEdit ? 'Add the racks and bins first (e.g. T-R03 — Trim rack 3).' : 'The trim store adds them.'}</p></div>;
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col sticky top-[4.5rem] max-h-[max(20rem,calc(100vh-16rem))]">
            <div className="p-2 border-b border-slate-200 flex items-center gap-2">
                <div className="relative flex-1"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                    <input className={`${inputCls} pl-9`} placeholder="Find a location, e.g. K5" value={find} onChange={e => setFind(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter' && shown.length === 1) onPick(shown[0].id); if (e.key === 'Escape') setFind(''); }} /></div>
                {!finding && <button type="button" className="text-xs font-semibold text-indigo-600 whitespace-nowrap px-1" onClick={() => setOpen(allOpen ? new Set() : new Set(racks.map(r => r.rack)))}>{allOpen ? 'Close all' : 'Open all'}</button>}
            </div>
            <div className="overflow-y-auto min-h-0 flex-1">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 sticky top-0 z-10"><tr><th className={TH}>Location</th><th className={`${TH} text-right`} title="Items whose main place it is">Main</th><th className={`${TH} text-right`} title="Items with part of their stock here">Part</th><th className={`${TH} text-right`}>In</th><th className={`${TH} text-right`}>Out</th></tr></thead>
                    <tbody>
                        {racks.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No location matches “{find.trim()}”.</td></tr>}
                        {racks.map(({ rack, rows, total }) => {
                            const isOpen = finding || open.has(rack);
                            return (
                                <Fragment key={rack}>
                                    <tr onClick={() => { if (!finding) toggle(rack); }} className={`border-t border-slate-200 bg-slate-50/60 font-semibold ${finding ? '' : 'cursor-pointer hover:bg-slate-100'}`}>
                                        <td className={TD}><button type="button" aria-expanded={isOpen} disabled={finding} className="flex items-center gap-1.5 text-slate-800">{isOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}{rack}<span className="text-xs font-normal text-slate-500">{rows.length} {rows.length === 1 ? 'place' : 'places'}</span></button></td>
                                        <CountCells of={total} />
                                    </tr>
                                    {isOpen && rows.map(l => (
                                        <tr key={l.id} onClick={() => onPick(l.id)} className={`border-t border-slate-100 cursor-pointer ${l.id === locId ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
                                            <td className={`${TD} pl-8`}><div className="font-semibold text-slate-800 flex items-center gap-1.5"><MapPin size={13} className="text-slate-400" />{l.code}</div>
                                                {(l.name || l.home_of) && <div className="text-xs text-slate-500">{l.name}{l.name && l.home_of ? ' · ' : ''}{l.home_of ? `home of ${l.home_of}` : ''}</div>}</td>
                                            <CountCells of={l} />
                                        </tr>
                                    ))}
                                </Fragment>
                            );
                        })}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold sticky bottom-0 z-10 shadow-[0_-1px_0_0_#cbd5e1]"><tr><td className={TD}>Total · {finding ? `${shown.length} of ${locs.length}` : locs.length}</td><CountCells of={sum(shown)} zero="0" /></tr></tfoot>
                </table>
            </div>
        </div>
    );
}

function LocationRows({ res, onOpen }) {
    const [empty, setEmpty] = useState(false);
    // nothing on the shelf (no stock, nothing moving): hidden unless asked — the bin's label list, not its contents
    const isEmpty = (r) => r.how === 'MAIN' && !(r.qty_here > 0);
    const all = res.rows;
    const rows = empty ? all : all.filter(r => !isEmpty(r));
    const hidden = all.length - rows.length;
    const here = rows.filter(r => ['MAIN', 'OTHER'].includes(r.how));
    const groups = []; for (const r of rows) { if (!groups.length || groups[groups.length - 1].type !== r.type_name) groups.push({ type: r.type_name, rows: [] }); groups[groups.length - 1].rows.push(r); }
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-baseline gap-x-3">
                <span className="text-lg font-black text-slate-800">{res.location.code}</span>{res.location.name && <span className="text-slate-500">{res.location.name}</span>}
                {res.home_of.length > 0 && <span className="text-xs text-slate-500">Home of {res.home_of.map(h => h.name).join(', ')}</span>}
                {(hidden > 0 || empty) && <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={empty} onChange={e => setEmpty(e.target.checked)} /> Show items with no stock{!empty ? ` (${hidden})` : ''}</label>}
            </div>
            <table className="w-full text-sm">
                <thead className="bg-slate-50"><tr><th className={TH}>Item</th><th className={TH}>Description</th><th className={TH}>Kept here as</th><th className={`${TH} text-right`}>Here</th><th className={`${TH} text-right`}>On hand</th></tr></thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">{hidden ? 'Only items with no stock are kept here.' : 'Nothing is kept here yet.'}</td></tr>}
                    {groups.map(g => [
                        <tr key={`g-${g.type}`} className="border-t-2 border-slate-200 bg-slate-50/60"><td colSpan={5} className={`${TD} text-xs font-black uppercase tracking-wider text-slate-600`}>{g.type} · {g.rows.length}</td></tr>,
                        ...g.rows.map((r, i) => (
                            <tr key={`${r.item_id}-${r.how}-${r.move_id || i}`} onClick={() => onOpen(r.item_id)} className="border-t border-slate-100 cursor-pointer hover:bg-slate-50">
                                <td className={`${TD} font-semibold text-slate-800`}>{itemLabel(r)}</td>
                                <td className={`${TD} text-slate-500`}>{r.description || ''}</td>
                                <td className={`${TD} whitespace-nowrap`}><span className={`px-2 py-0.5 rounded-md text-xs font-semibold ${HOW[r.how].cls}`}>{HOW[r.how].label}</span>
                                    {r.how === 'OTHER' && <span className="ml-1 text-xs text-slate-500">main at {placeText(r.other_code)}</span>}
                                    {r.how === 'ARRIVING' && <span className="ml-1 text-xs text-slate-500">from {placeText(r.other_code)}</span>}
                                    {r.how === 'LEAVING' && <span className="ml-1 text-xs text-slate-500">to {r.other_code}</span>}</td>
                                <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>{r.qty_here != null ? `${fmtQty(r.qty_here)} ${r.uom}` : (['ARRIVING', 'LEAVING'].includes(r.how) ? 'everything' : '—')}</td>
                                <td className={`${TD} text-right tabular-nums whitespace-nowrap text-slate-600`}>{fmtQty(r.on_hand)} {r.uom}</td>
                            </tr>
                        )),
                    ])}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200"><tr><td className={TD} colSpan={3}>Total · {here.length} kept here{rows.length > here.length ? `, ${rows.length - here.length} expected / on the move list` : ''}{hidden ? ` · ${hidden} with no stock not shown` : ''}</td>
                    <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>{byUnit(here, r => r.qty_here)}</td><td className={TD} /></tr></tfoot>
            </table>
        </div>
    );
}

function ItemRows({ items, onOpen, onPlace }) {
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
                <thead className="bg-slate-50"><tr><th className={TH}>Item</th><th className={TH}>Description</th><th className={TH}>Main place</th><th className={`${TH} text-right`}>There</th><th className={TH}>Other places</th><th className={`${TH} text-right`}>On hand</th></tr></thead>
                <tbody>
                    {items.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No trim item matches.</td></tr>}
                    {items.map(r => (
                        <tr key={r.item_id} onClick={() => onOpen(r.item_id)} className="border-t border-slate-100 cursor-pointer hover:bg-slate-50">
                            <td className={TD}><div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{r.type_name}</div><div className="font-semibold text-slate-800">{itemLabel(r)}</div></td>
                            <td className={`${TD} text-slate-500`}>{r.description || ''}</td>
                            <td className={`${TD} whitespace-nowrap`}>{r.location_code
                                ? <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={e => { e.stopPropagation(); onPlace(r.location_code); }}>{r.location_code}</button>
                                : <span className="text-amber-700 font-semibold">not recorded</span>}
                                {r.open_moves > 0 && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-semibold">{r.open_moves} to move</span>}
                                {!r.location_code && r.type_home_code && <div className="text-xs text-slate-500">type's home {r.type_home_code}</div>}</td>
                            <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>{fmtQty(r.main_qty)} {r.uom}</td>
                            <td className={`${TD} text-slate-600 whitespace-nowrap`}>{r.other_places.map(p => `${p.code} ${fmtQty(p.qty)}`).join(', ')}{r.over_counted && <span className="ml-1 text-amber-700 font-semibold">count again</span>}</td>
                            <td className={`${TD} text-right tabular-nums whitespace-nowrap text-slate-600`}>{fmtQty(r.on_hand)} {r.uom}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200"><tr><td className={TD} colSpan={2}>Total · {items.length} item{items.length === 1 ? '' : 's'}{items.length === 200 ? ' (first 200)' : ''}</td>
                    <td className={`${TD} whitespace-nowrap`}>{items.filter(r => !r.location_code && r.on_hand > 0).length} in stock not recorded</td><td className={`${TD} text-right tabular-nums whitespace-nowrap`}>{byUnit(items, r => r.main_qty)}</td><td className={TD} />
                    <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>{byUnit(items, r => r.on_hand)}</td></tr></tfoot>
            </table>
        </div>
    );
}
