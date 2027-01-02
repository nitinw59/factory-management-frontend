// One cut batch: ratio, layer length, numbering; rolls with lays, end bits,
// fabric check (expected vs used); cut / re-cut per roll (operator), pieces
// per colour × part × size with number ranges, the order grid with over-cut
// warnings, finalise (→ numbering check), cancel, history, cut sheet PDF.
// 19 Oct 2026 (phase 3): a roll's end bit becomes the order's end-bit pieces (reserve R / lay L tags shown under the
// roll); the order's lay pieces can be added like rolls (cut whole); what a lay piece leaves is a new lay piece.
// 20 Oct 2026 ("Over-cut and trims"): garments above the order — preview while cutting; above the free limit the
// finalise asks the reason; the merchandiser approves / refuses here or on the Over-cut page.
// 20 Oct 2026 (pocketing / lining): the batch's counted Pocket / Lining pieces — needed, handed with the batch from the
// order's pocket stock (Hand over), replacements.
// 21 Oct 2026 (undo finalise): a finalised batch goes back to cutting (reason) while nothing of it has moved on.
// 21 Oct 2026 (owner: "on finalise … force user to allot pockets mandatorily"): Finalise opens a dialog — fabric
// warnings, over-cut (reason above the free limit) and the batch's pockets / lining from the order's pocket stock: short
// → can't finalise (cut a lay first); otherwise ticked as put with the batch and handed over with the finalise.
// 24 Oct 2026: numbering mode can change while cutting (pieces already cut are renumbered, reason asked); the rolls are
// put in cutting order by dragging ⋮⋮ (or ↑ ↓) in "Rolls on this batch" until finalise — Roll no. follows the order,
// and moving a cut roll renumbers its pieces (reason asked).
// 13 Dec 2026 (owner, batch 57: "drag and drop is very bad UX — give me serial number text box … and option to update
// serial numbers"): drag ⋮⋮ and ↑ ↓ are gone. Each roll has a Serial box (its place in the cutting order, 1…N); type the
// new serials and press Update serial numbers. Typing one roll's new serial alone moves it there and shifts the rest. The Roll no. preview shows the new numbers first.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Scissors, CheckCircle2, Ban, Plus, Trash2, FileDown, Pencil, AlertTriangle, Undo2, Barcode, ListOrdered, Save, RotateCcw } from 'lucide-react';
import BundleLabelsPanel from './BundleLabelsPanel';
import EndBitLabelsPanel from './EndBitLabelsPanel';
import Modal from '../../shared/Modal';
import { cuttingApi } from '../api/cuttingApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { CUT_STATUS, OrderGrid, perLay, layerLabel, LengthField, fmt, useCuttingPermissions, PriorityBadge, PRIORITY, Section, TONE, CakeToggle, cakeText } from './cutShared';
import { exportCutSheet, exportNumberingSheet, exportLaySheet, endBitText } from './cutPrint';
import { ChangeNumbering, NUMBERING, blocksLabel } from '../orders/OrderNumbering';
import { loadLetterhead } from '../components/letterhead';
import { OverCutPanel, OverCutCells } from './overCutShared';

// Pocket / Lining pieces of a cut batch: handed over with it from the order's pocket stock (Pocketing & lining page).
function PocketsPanel({ b, canManage, onChanged }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [note, setNote] = useState('');
    const [rep, setRep] = useState(null);   // { line, qty, reason }
    if (!b.pockets?.length) return null;
    const short = b.pockets.reduce((a, x) => a + x.short, 0);
    const hand = async () => {
        setBusy(true); setError(''); setNote('');
        try { const r = await cuttingApi.handPockets(b.id); setNote(r.data.short.length ? `Short: ${r.data.short.join(', ')} — cut another pocketing lay.` : ''); onChanged(); }
        catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    const replace = async () => {
        setBusy(true); setError('');
        try { await cuttingApi.replacePocket(b.id, { fabric_item_id: rep.line.fabric_item_id, part_id: rep.line.part_id, size_id: rep.line.size_id, qty: Number(rep.qty), reason: rep.reason }); setRep(null); onChanged(); }
        catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    return (
        <div className={`mb-4 rounded-xl border px-4 py-3 ${short ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <p className="font-black text-slate-800">Pockets & lining with this batch</p>
                <span className="text-xs text-slate-600">{short ? `${short} piece(s) still to hand over` : 'all handed over'}</span>
                <Link to={`/v3/cutting/pocketing?order=${b.order_id}`} className="text-xs font-bold text-indigo-700 hover:underline">Order's pocket stock →</Link>
                {canManage && short > 0 && <PrimaryButton onClick={hand} busy={busy} disabled={busy}>Hand over with the batch</PrimaryButton>}
            </div>
            <ErrorBox text={error} />
            {note && <p className="text-sm font-semibold text-amber-800 mb-1">{note}</p>}
            {(() => {
                // Part × size rows (part merged), one column group per pocketing / lining fabric (21 Oct 2026, owner's layout).
                const fabrics = [...new Map(b.pockets.map(x => [x.fabric_item_id, { id: x.fabric_item_id, label: x.fabric }])).values()];
                const parts = [...new Map(b.pockets.map(x => [x.part_id, { id: x.part_id, name: x.part_name, per: x.per_garment }])).values()];
                const cell = new Map(b.pockets.map(x => [`${x.fabric_item_id}|${x.part_id}|${x.size_id}`, x]));
                const sizesOf = (pid) => [...new Map(b.pockets.filter(x => x.part_id === pid).sort((a, c) => a.size_order - c.size_order).map(x => [x.size_id, { id: x.size_id, name: x.size }])).values()];
                const cols = ['Garments', 'Needed', 'Handed', 'Replaced', 'Short', 'Order stock', ...(canManage ? [''] : [])];
                const th = 'px-2 py-1.5 border border-slate-200';
                const td = 'px-2 py-1.5 border border-slate-200 text-right tabular-nums';
                return (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm border-collapse bg-white">
                            <thead className="text-xs font-bold text-slate-600 uppercase">
                                <tr>
                                    <th rowSpan={2} className={`${th} text-left`}>Part</th><th rowSpan={2} className={`${th} text-left`}>Size</th>
                                    {fabrics.map(f => <th key={f.id} colSpan={cols.length} className={`${th} text-center normal-case text-sm text-slate-800`}>{f.label}</th>)}
                                </tr>
                                <tr>{fabrics.map(f => cols.map((c, i) => <th key={`${f.id}|${i}`} className={`${th} text-right whitespace-nowrap`}>{c}</th>))}</tr>
                            </thead>
                            <tbody>{parts.map(pt => sizesOf(pt.id).map((sz, i, arr) => (
                                <tr key={`${pt.id}|${sz.id}`}>
                                    {i === 0 && <td rowSpan={arr.length} className={`${td} text-left align-middle font-semibold whitespace-nowrap`}>{pt.name}<span className="block text-xs font-normal text-slate-500">{pt.per || 1} per garment</span></td>}
                                    <td className={`${td} font-bold`}>{sz.name}</td>
                                    {fabrics.map(f => {
                                        const x = cell.get(`${f.id}|${pt.id}|${sz.id}`);
                                        if (!x) return cols.map((c, j) => <td key={`${f.id}|${j}`} className={td} />);
                                        return [
                                            <td key="g" className={td}>{x.garments}</td>,
                                            <td key="n" className={td}>{x.need}</td>,
                                            <td key="h" className={`${td} font-semibold`}>{x.handed}</td>,
                                            <td key="r" className={td}>{x.replaced || '—'}</td>,
                                            <td key="s" className={`${td} ${x.short ? 'text-rose-700 font-bold' : 'text-emerald-700'}`}>{x.short || '✓'}</td>,
                                            <td key="o" className={td}>{x.stock_left}</td>,
                                            ...(canManage ? [<td key="b" className={`${td} text-center`}><button type="button" className="text-xs font-bold text-indigo-700 hover:underline" onClick={() => { setError(''); setRep({ line: x, qty: '1', reason: '' }); }}>Replace</button></td>] : []),
                                        ];
                                    })}
                                </tr>
                            )))}</tbody>
                        </table>
                    </div>
                );
            })()}
            {rep && (
                <Modal title={`Replace ${rep.line.part_name} ${rep.line.size} — ${rep.line.fabric}`} onClose={() => setRep(null)}>
                    <div className="space-y-3 w-[min(420px,90vw)]">
                        <p className="text-sm text-slate-600">From the order's pocket stock ({rep.line.stock_left} in stock). None left? Cut a small lay from the pocketing left at cutting first.</p>
                        <Field label="Pieces"><input className={inputCls} type="number" min="1" value={rep.qty} onChange={e => setRep({ ...rep, qty: e.target.value })} /></Field>
                        <Field label="Reason *"><input className={inputCls} value={rep.reason} onChange={e => setRep({ ...rep, reason: e.target.value })} placeholder="torn, missing…" /></Field>
                        <ErrorBox text={error} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setRep(null)}>Back</SecondaryButton><PrimaryButton onClick={replace} busy={busy} disabled={busy || !(Number(rep.qty) > 0) || !rep.reason.trim()}>Replace</PrimaryButton></div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

const EB_TONE = { RESERVE: 'bg-violet-50 text-violet-800 border-violet-300', LAY: 'bg-amber-50 text-amber-800 border-amber-300', OFF: 'bg-slate-50 text-slate-500 border-slate-200 line-through' };
const ebChip = (e, uom) => (
    <span key={e.id} title={e.status === 'WRITTEN_OFF' ? 'Written off (under 0.3 m)' : e.kind === 'RESERVE' ? 'Replacement reserve — tag and keep aside' : 'Lay piece — for the next batch'}
        className={`inline-block whitespace-nowrap mr-1 mt-0.5 text-[10px] font-black px-1.5 py-0.5 rounded border ${e.status === 'WRITTEN_OFF' ? EB_TONE.OFF : EB_TONE[e.kind]} ${e.status === 'USED' || e.status === 'RETURNED' ? 'opacity-60' : ''}`}>{endBitText(e)}{e.status === 'AVAILABLE' ? ` ${uom}` : ''}</span>
);
// This batch's garments per `colour|size` (lays × size ratio of each cut roll) — the "this batch" share in the order grid.
const batchGarments = (b) => {
    const out = {};
    for (const r of b.rolls) {
        if (!r.lays || !r.garment_colour_id) continue;
        for (const x of b.ratios) { const k = `${r.garment_colour_id}|${x.size_id}`; out[k] = (out[k] || 0) + r.lays * x.ratio; }
    }
    return out;
};

// Pieces cut on this batch (20 Oct 2026): one summary row per colour — garments per size, total garments, pieces —
// with a Total row; tap a colour for its parts × size, with the piece numbers.
function BatchPieces({ rows, sizeOrder, showNumbers = true }) {
    const [openColour, setOpenColour] = useState(null);
    if (!rows.length) return <div className="px-4 py-6 text-center text-sm text-slate-400">Nothing cut yet.</div>;
    const t0 = TONE.amber;
    // a cake (21 Dec 2026) reads 34A / 34B: it sits where its size does, cake A before B
    const rank = (x) => { const i = sizeOrder.findIndex(z => x === z || (x.startsWith(z) && /^[A-Z]$/.test(x.slice(z.length)))); return i < 0 ? 9999 : i; };
    const sizes = [...new Set(rows.map(p => p.size))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const colours = [...new Set(rows.map(p => p.colour))];
    const garmentsOf = (c, s) => {   // = the MAIN parts' count (every MAIN part is cut once per garment)
        const list = rows.filter(p => p.colour === c && p.size === s);
        const main = list.filter(p => p.part_type === 'MAIN');
        return Math.max(0, ...(main.length ? main : list).map(p => p.pieces));
    };
    const piecesOf = (c) => rows.filter(p => p.colour === c).reduce((s, p) => s + p.pieces, 0);
    const garmentsTotal = (c) => sizes.reduce((s, z) => s + garmentsOf(c, z), 0);
    const sizeTotal = (z) => colours.reduce((s, c) => s + garmentsOf(c, z), 0);
    const totalG = colours.reduce((s, c) => s + garmentsTotal(c), 0);
    const totalP = rows.reduce((s, p) => s + p.pieces, 0);
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead className={`${t0.head} text-xs font-bold uppercase tracking-wider`}>
                    <tr><th className="px-3 py-2 text-left">Colour</th>{sizes.map(s => <th key={s} className="px-3 py-2 text-right">{s}</th>)}<th className="px-3 py-2 text-right border-l border-slate-200">Garments</th><th className="px-3 py-2 text-right">Pieces</th></tr>
                </thead>
                <tbody>
                    {colours.map(c => {
                        const isOpen = openColour === c;
                        const parts = [...new Map(rows.filter(p => p.colour === c).map(p => [p.part_name, p.part_type])).entries()];
                        return [
                            <tr key={c} className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? 'bg-slate-50' : ''}`} onClick={() => setOpenColour(isOpen ? null : c)}>
                                <td className="px-3 py-2 font-semibold whitespace-nowrap">
                                    <button type="button" className="inline-flex items-center gap-1" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} ${c} parts`}>
                                        <span className={`inline-block text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''}`}>▸</span>{c}
                                    </button>
                                    <span className="block pl-4 text-[11px] font-normal text-slate-400">{parts.length} parts</span>
                                </td>
                                {sizes.map(s => { const g = garmentsOf(c, s); return <td key={s} className="px-3 py-2 text-right tabular-nums">{g ? fmt(g) : <span className="text-slate-300">—</span>}</td>; })}
                                <td className="px-3 py-2 text-right tabular-nums font-bold border-l border-slate-200">{fmt(garmentsTotal(c))}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{fmt(piecesOf(c))}</td>
                            </tr>,
                            ...(isOpen ? parts.map(([part, type]) => {
                                const list = rows.filter(p => p.colour === c && p.part_name === part);
                                const total = list.reduce((s, p) => s + p.pieces, 0);
                                const recut = list.reduce((s, p) => s + (p.recut || 0), 0);
                                return (
                                    <tr key={`${c}-${part}`} className="bg-slate-50 text-xs">
                                        <td className="pl-8 pr-3 py-1 font-semibold text-slate-600 whitespace-nowrap">{part}{type === 'SUPPORTING' && <span className="font-normal text-slate-400"> (supporting)</span>}{recut > 0 && <span className="block font-normal text-rose-700">{recut} re-cut</span>}</td>
                                        {sizes.map(s => { const p = list.find(x => x.size === s); return <td key={s} className="px-3 py-1 text-right tabular-nums">{p ? <>{fmt(p.pieces)}{showNumbers && <span className="block text-[10px] text-slate-400">#{p.first_no}–{p.last_no}</span>}</> : ''}</td>; })}
                                        <td className="px-3 py-1 border-l border-slate-200" />
                                        <td className="px-3 py-1 text-right tabular-nums">{fmt(total)}</td>
                                    </tr>
                                );
                            }) : []),
                        ];
                    })}
                </tbody>
                <tfoot className={`${t0.foot} border-t-2 font-bold`}>
                    <tr>
                        <td className="px-3 py-2">Total garments</td>
                        {sizes.map(s => <td key={s} className="px-3 py-2 text-right tabular-nums">{fmt(sizeTotal(s))}</td>)}
                        <td className="px-3 py-2 text-right tabular-nums border-l border-slate-200">{fmt(totalG)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(totalP)}</td>
                    </tr>
                </tfoot>
            </table>
            <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">Garments per size (= main-part pieces) — tap a colour for each part's pieces and piece numbers.</p>
        </div>
    );
}

// New cutting order from the Serial boxes (13 Dec 2026). `serials` maps roll id → the text typed (missing = unchanged).
// A roll whose serial was changed goes exactly to that place; the unchanged rolls keep their order around it, so typing
// "1" on the last roll moves it to the top and shifts the others down. Returns { ids } or { error }.
export function orderFromSerials(rolls, serials) {
    const n = rolls.length; const bad = []; const taken = new Map();
    const rows = rolls.map((r, i) => {
        const raw = serials[r.id];
        const changed = raw != null && String(raw).trim() !== String(i + 1);
        const t = raw == null ? String(i + 1) : String(raw).trim();
        const v = Number(t);
        if (!/^\d+$/.test(t) || v < 1 || v > n) bad.push(r.roll_no);
        if (changed && /^\d+$/.test(t)) { if (taken.has(v)) taken.get(v).push(r.roll_no); else taken.set(v, [r.roll_no]); }
        return { id: r.id, v, changed, i };
    });
    if (bad.length) return { error: `Serial must be a whole number from 1 to ${n} — check roll ${bad.join(', ')}.` };
    const clash = [...taken.entries()].filter(([, l]) => l.length > 1);
    if (clash.length) return { error: clash.map(([v, l]) => `Serial ${v} is typed on more than one roll (${l.join(', ')})`).join('; ') + ' — give each a different serial.' };
    // Changed rolls go exactly to their serial; the others fill the free places in their present order.
    const out = new Array(n).fill(null);
    rows.filter(x => x.changed).forEach(x => { out[x.v - 1] = x.id; });
    const rest = rows.filter(x => !x.changed).map(x => x.id);
    for (let k = 0; k < n; k++) if (out[k] == null) out[k] = rest.shift();
    return { ids: out };
}

const ACTION = { PRIORITY: 'Priority', CREATED: 'Created', EDITED: 'Edited', ROLL_ADDED: 'Roll added', ROLL_REMOVED: 'Roll removed', ROLL_CUT: 'Roll cut', ROLL_RECUT: 'Roll re-cut', END_BIT: 'End bit', FINALIZED: 'Finalised', CANCELLED: 'Cancelled', OVER_CUT: 'Over-cut', POCKETS: 'Pockets & lining', UNFINALIZED: 'Back to cutting', CLOSED: 'Closed (ship and close)', REOPENED: 'Reopened' };

export default function CutBatchPage() {
    const { id } = useParams();
    const perms = useCuttingPermissions();
    const [b, setB] = useState(null);
    const [error, setError] = useState('');
    const [cut, setCut] = useState(null);       // { roll, lays, end, reason }
    const [edit, setEdit] = useState(null);
    const [add, setAdd] = useState(null);       // { rolls (available), picks }
    const [cancel, setCancel] = useState(null);
    const [prio, setPrio] = useState(null);     // { priority, note }
    const [fin, setFin] = useState(null);       // finalise dialog: { reason, pockets (lines | null while loading), put }
    const [undo, setUndo] = useState(null);     // undo finalise: { plan, reason }
    const [uncut, setUncut] = useState(null);   // undo a roll's cut entered by mistake: { roll, reason } (8 Dec 2026)
    const [bundleLabels, setBundleLabels] = useState(false);   // bundle barcode labels (24 Oct 2026)
    const [endBitLabels, setEndBitLabels] = useState(false);   // end bit labels (28 Oct 2026)
    const [mode, setMode] = useState(null);     // numbering change while cutting: { numbering_mode, reason }
    const [fixLen, setFixLen] = useState(null); // layer length corrected while cutting: { inches, reason } (12 Dec 2026)
    const [serials, setSerials] = useState({}); // Serial boxes being edited: roll id → text (13 Dec 2026)
    const [reorder, setReorder] = useState(null);   // new order that renumbers cut rolls: { ids, touched, reason }
    const [formError, setFormError] = useState('');
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => cuttingApi.batch(id).then(res => setB(res.data)).catch(err => setError(apiError(err, 'Failed to load the batch.'))), [id]);
    useEffect(() => { load(); }, [load]);
    if (!b) return <div>{error ? <ErrorBox text={error} /> : <Loading />}</div>;
    const open = ['DRAFT', 'CUTTING'].includes(b.status);
    const run = async (fn, close) => {
        setBusy(true); setFormError(''); setError('');
        try { setB((await fn()).data); if (close) close(); } catch (err) { (close ? setFormError : setError)(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    // Company letterhead (name + logo) on the cutting documents.
    const printDoc = async (fn) => { const lh = await loadLetterhead(); fn(b, lh.company, { logo: lh.logo }); };
    const numberingSheet = async () => {
        setBusy(true); setError('');
        try {
            const [{ data }, lh] = await Promise.all([cuttingApi.batch(id), loadLetterhead()]);
            setB(data);
            if (data.order_numbering?.given || data.order_numbering?.tentative?.ready) exportNumberingSheet(data, lh.company, { logo: lh.logo });
            else setError(`The batch has changed — no numbering sheet now${data.order_numbering?.tentative?.why ? `: ${data.order_numbering.tentative.why}` : ''}.`);
        } catch (err) { setError(apiError(err, 'Could not make the numbering sheet.')); } finally { setBusy(false); }
    };
    // Before finalise the pieces table shows the tentative numbers; until every roll is cut, none.
    const tentative = !b.order_numbering?.given && b.order_numbering?.tentative?.ready ? b.order_numbering.tentative : null;
    const pieceRows = !tentative ? b.piece_summary : b.piece_summary.map(p => {
        const list = tentative.roll_numbers.filter(n => n.part_name === p.part_name && n.size === p.size && b.rolls.find(r => r.roll_sequence === n.roll_sequence)?.colour === p.colour);
        return { ...p, first_no: Math.min(...list.map(n => n.first_no)), last_no: Math.max(...list.map(n => n.last_no)) };
    });
    // Roll order (24 Oct 2026). Roll nos are handed out again top to bottom; a cut roll whose number or place changes
    // gets its pieces renumbered, so that asks for a reason first.
    const canOrder = perms.manage && open && b.rolls.length > 1;
    const nosSorted = b.rolls.map(r => r.floor_roll_no).sort((x, y) => x - y);
    const touchedBy = (ids) => ids.map((rid, i) => ({ r: b.rolls.find(x => x.id === rid), i }))
        .filter(({ r, i }) => r.lays && (b.rolls[i].id !== r.id || nosSorted[i] !== r.floor_roll_no)).map(({ r, i }) => ({ ...r, new_no: nosSorted[i] }));
    const commitOrder = (ids) => {
        if (ids.every((rid, i) => rid === b.rolls[i].id)) return;
        const touched = touchedBy(ids);
        if (touched.length) { setFormError(''); setReorder({ ids, touched, reason: '' }); }
        else run(() => cuttingApi.reorderRolls(id, ids), () => setSerials({}));
    };
    // Serial boxes: live preview of the new order while typing; Update serial numbers saves it.
    const serialEdited = Object.keys(serials).some(rid => { const i = b.rolls.findIndex(r => r.id === rid); return i >= 0 && String(serials[rid]).trim() !== String(i + 1); });
    const serialPlan = serialEdited ? orderFromSerials(b.rolls, serials) : null;
    const preview = serialPlan?.ids && !serialPlan.ids.every((rid, i) => rid === b.rolls[i].id) ? serialPlan.ids : null;
    const placeOf = preview ? new Map(preview.map((rid, i) => [rid, i])) : null;   // new place of each roll
    const saveSerials = () => {
        if (!serialPlan?.ids) return;
        if (!preview) { setSerials({}); return; }
        commitOrder(serialPlan.ids);
    };

    const openAdd = async () => {
        setFormError('');
        try { const res = await cuttingApi.orderLine(b.order_line_id); setAdd({ rolls: res.data.rolls.filter(r => r.available > 0), ends: res.data.end_bits || [], picks: {}, ebPicks: [] }); } catch (err) { setError(apiError(err, 'Failed.')); }
    };
    return (
        <div>
            <Link to="/v3/cutting?tab=batches" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-indigo-600 mb-3"><ArrowLeft size={15} /> Cut batches</Link>
            <div className="flex flex-wrap items-center gap-3 mb-1">
                <h1 className="text-2xl font-black text-slate-900"><span className="mr-2 px-2 py-0.5 rounded-lg bg-slate-900 text-white" title="Batch number on the pieces">#{b.floor_no}</span>{b.batch_code}</h1>
                <span className={`text-[11px] font-black px-2 py-0.5 rounded border ${CUT_STATUS[b.status].cls}`}>{CUT_STATUS[b.status].label}</span>
                <PriorityBadge p={b.priority} note={b.priority_note} always />
                {perms.priority && b.status !== 'CANCELLED' && <button type="button" className="text-xs font-semibold text-indigo-700 hover:underline" onClick={() => { setFormError(''); setPrio({ priority: String(b.priority), note: b.priority_note || '' }); }}>Set priority</button>}
                {b.priority_note && <span className="text-xs text-slate-500">— {b.priority_note}</span>}
            </div>
            <p className="text-sm text-slate-500 mb-1">{b.line.customer_name} · {b.line.style_code} {b.line.style_name} · {b.order_numbering ? <>numbering: <b className="text-slate-700">{NUMBERING[b.order_numbering.mode].label.toLowerCase()}</b>{b.order_numbering.given ? ` (${blocksLabel(b.order_numbering.blocks)})` : tentative ? <> — <b className="text-amber-800">tentative {blocksLabel(tentative.blocks)}</b>, can change until finalised</> : ' — numbers are given at finalise'}{b.status !== 'CANCELLED' && <> <ChangeNumbering orderId={b.order_id} onChanged={load} /></>}</> : b.numbering_mode === 'MODE_2' ? `numbering continuous across rolls (mode 2)${b.cake_numbering && cakeText(b.ratios.map(r => ({ name: r.size, ratio: r.ratio }))) ? `, each cake separately (${cakeText(b.ratios.map(r => ({ name: r.size, ratio: r.ratio })))})` : ''}` : 'numbering per roll, running on through the sizes (mode 1)'} · layer {layerLabel(b.layer_length_in)} · ratio {b.ratios.map(r => `${r.size}:${r.ratio}`).join('  ')} ({b.ratio_sum}/lay)</p>
            {b.gate_override && <p className="text-sm text-rose-700 mb-1">Created under a release for cutting (order not fully allocated).</p>}
            {b.fabric_warnings?.length > 0 && (
                <div className="my-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <p className="font-bold flex items-center gap-1.5"><AlertTriangle size={14} /> Fabric not accounted for ({fmt(b.totals.unaccounted_m)} {b.totals.uom || ''} in all)</p>
                    {b.fabric_warnings.map(w => <p key={w} className="text-xs">{w}</p>)}
                </div>
            )}
            {b.status === 'CANCELLED' && <p className="text-sm text-slate-600 mb-1"><b>Cancelled:</b> {b.cancelled_reason}</p>}
            <div className="flex flex-wrap gap-2 my-3">
                {perms.manage && b.status === 'DRAFT' && <SecondaryButton onClick={() => { setFormError(''); setEdit({ layer_length_in: String(b.layer_length_in), numbering_mode: b.numbering_mode, cake_numbering: b.numbering_mode === 'MODE_2' ? Boolean(b.cake_numbering) : true, ratio: Object.fromEntries(b.ratios.map(r => [r.size_id, String(r.ratio)])) }); }}><Pencil size={14} /> Ratio / length</SecondaryButton>}
                {perms.manage && b.status === 'CUTTING' && <SecondaryButton onClick={() => { setFormError(''); setFixLen({ inches: String(b.layer_length_in), reason: '' }); }}><Pencil size={14} /> Layer length</SecondaryButton>}
                {perms.manage && b.status === 'CUTTING' && !b.order_numbering && <SecondaryButton onClick={() => { setFormError(''); setMode({ numbering_mode: b.numbering_mode, cake_numbering: b.numbering_mode === 'MODE_2' ? Boolean(b.cake_numbering) : true, reason: '' }); }}><ListOrdered size={14} /> Numbering</SecondaryButton>}
                {perms.manage && open && <SecondaryButton onClick={openAdd}><Plus size={14} /> Add rolls</SecondaryButton>}
                {perms.manage && b.status === 'CUTTING' && <PrimaryButton onClick={async () => {
                    setFormError(''); setFin({ reason: '', pockets: null, put: false });
                    try { const res = await cuttingApi.batchPockets(id); setFin(f => f && { ...f, pockets: res.data.lines }); } catch (err) { setFin(f => f && { ...f, pockets: [] }); setFormError(apiError(err, 'Could not load the pockets for this batch.')); }
                }} busy={busy} disabled={busy}><CheckCircle2 size={14} /> Finalise cutting</PrimaryButton>}
                {perms.manage && b.status === 'DRAFT' && <SecondaryButton onClick={() => { setFormError(''); setCancel(''); }}><Ban size={14} /> Cancel batch</SecondaryButton>}
                {perms.manage && b.status === 'CUT' && <SecondaryButton onClick={async () => {
                    setFormError(''); setError('');
                    try { setUndo({ plan: (await cuttingApi.unfinalizePreview(id)).data, reason: '' }); } catch (err) { setError(apiError(err, 'Failed.')); }
                }}><Undo2 size={14} /> Undo finalise</SecondaryButton>}
                <span className="ml-auto flex gap-2">
                    {/* Lay sheet (A5, 2.0's): for the cutting table — blank boxes before cutting, filled after */}
                    <SecondaryButton onClick={() => printDoc(exportLaySheet)}><FileDown size={14} /> Lay sheet</SecondaryButton>
                    {/* Tentative until the batch is finalised, then the final one (2 Jan 2027). Read again at the click: a page left open may be old. */}
                    {(b.order_numbering?.given || b.order_numbering?.tentative) && <SecondaryButton disabled={busy || (!b.order_numbering.given && !b.order_numbering.tentative.ready)} onClick={numberingSheet}>
                        <FileDown size={14} /> {b.order_numbering.given ? 'Numbering sheet (final)' : `Tentative numbering sheet${b.order_numbering.tentative.ready ? '' : ` — ${b.order_numbering.tentative.why}`}`}</SecondaryButton>}
                    {b.rolls.some(r => r.lays) && <SecondaryButton onClick={() => printDoc(exportCutSheet)}><FileDown size={14} /> Cut sheet</SecondaryButton>}
                    {b.status === 'CUT' && <SecondaryButton onClick={() => setBundleLabels(true)}><Barcode size={14} /> Bundle labels</SecondaryButton>}
                    {b.rolls.some(r => r.end_bits?.length) && <SecondaryButton onClick={() => setEndBitLabels(true)}><Barcode size={14} /> End bit labels</SecondaryButton>}
                </span>
            </div>
            <ErrorBox text={error} />
            {b.stages?.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2 text-xs">{b.stages.map(x => (
                    <span key={x.sequence_no} className={`px-2 py-1 rounded border ${x.status === 'COMPLETED' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : x.status === 'IN_PROGRESS' ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-500'}`}>
                        {x.sequence_no}. {x.name === 'Cutting' ? 'Numbering check' : x.name}: {x.status.toLowerCase().replace('_', ' ')}{x.line ? ` · ${x.line}` : ''}</span>
                ))}{b.recuts?.open > 0 && <span className="px-2 py-1 rounded border bg-rose-50 border-rose-300 text-rose-800">{b.recuts.open} re-cut(s) open</span>}</div>
            )}
            <div className="grid sm:grid-cols-4 gap-3 mb-6">
                {[['Rolls cut', `${b.totals.rolls_cut} / ${b.totals.rolls}`], ['Garments', b.totals.garments], ['Pieces', b.totals.pieces], ['Fabric', `${fmt(b.totals.consumed_m)} ${b.totals.uom || ''} used · ${fmt(b.totals.expected_m)} ${b.totals.uom || ''} by the lays`]].map(([k, v]) => (
                    <div key={k} className="bg-white border border-slate-200 rounded-xl p-3"><p className="text-xs font-bold text-slate-500">{k}</p><p className="font-black text-slate-800">{v}</p></div>
                ))}
            </div>
            <Section tone="indigo" title="Rolls on this batch" subtitle={`${b.totals.rolls_cut} of ${b.totals.rolls} cut · ${fmt(b.totals.metres)} ${b.totals.uom || ''} taken`}>
            <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[980px]">
                    <thead className={`${TONE.indigo.head} text-left text-xs font-bold uppercase tracking-wider`}><tr>{canOrder && <th className="pl-3 pr-0 py-2 w-16" title="Place in the cutting order — type the new serial and press Update serial numbers">Serial</th>}<th className="px-3 py-2">Roll no.</th><th className="px-3 py-2">Store tag</th><th className="px-3 py-2">Colour → parts</th><th className="px-3 py-2 text-right">Taken</th><th className="px-3 py-2 text-right">Lays</th><th className="px-3 py-2 text-right" title="Garments cut from the roll: lays × the size ratio (— for a roll that cuts no main part)">Garments</th><th className="px-3 py-2 text-right">Expected</th><th className="px-3 py-2 text-right">Used</th><th className="px-3 py-2 text-right">End bit</th><th className="px-3 py-2 text-right">Short</th><th className="px-3 py-2 text-right" title="Taken − lays × layer − end bit − short">Unaccounted</th><th className="px-3 py-2" /></tr></thead>
                    <tbody>
                        {b.rolls.map((r, i) => {
                            const at = placeOf ? placeOf.get(r.id) : i;   // place after the typed serials
                            const val = serials[r.id] ?? String(i + 1);
                            const dirty = serials[r.id] != null && String(serials[r.id]).trim() !== String(i + 1);
                            return (
                            <tr key={r.id} className={`border-t border-slate-100 ${placeOf && at !== i ? 'bg-indigo-50/60' : ''}`}>
                                {canOrder && (
                                    <td className="pl-3 pr-0 py-2 align-middle">
                                        <input type="text" inputMode="numeric" aria-label={`Serial of roll ${r.roll_no}`} value={val} disabled={busy}
                                            className={`w-14 rounded-md border px-2 py-1.5 text-center text-base font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-400 ${dirty ? 'border-indigo-400 bg-indigo-50 text-indigo-800' : 'border-slate-300 bg-white text-slate-800'}`}
                                            onFocus={e => e.target.select()}
                                            onChange={e => setSerials({ ...serials, [r.id]: e.target.value.replace(/[^0-9]/g, '') })}
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveSerials(); } if (e.key === 'Escape') setSerials({}); }} />
                                    </td>
                                )}
                                <td className="px-3 py-2 text-lg font-black" title="Number on the pieces">{placeOf && nosSorted[at] !== r.floor_roll_no ? <span className="text-indigo-700">{nosSorted[at]}<span className="block text-[10px] font-semibold text-slate-400 line-through">{r.floor_roll_no}</span></span> : r.floor_roll_no}</td>
                                <td className="px-3 py-2 font-semibold">{r.roll_no}{r.end_bit_id && <span className="ml-1 text-[10px] font-black px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300">lay piece of roll {r.parent_roll_no}</span>}<span className="block text-xs font-normal text-slate-500">{r.dye_lot ? `lot ${r.dye_lot} · ` : ''}{r.fabric_label}</span></td>
                                <td className="px-3 py-2 text-xs">{r.colour}<span className="block text-slate-500">{r.parts.map(p => p.part_name).join(', ')}</span></td>
                                <td className="px-3 py-2 text-right tabular-nums">{fmt(r.metres)} {r.uom}{r.extra_m > 0 && <span className="block text-[11px] font-semibold text-emerald-700" title="The roll had more than its label — entered when cut, or found by re-measuring its end bit">+{fmt(r.extra_m)} extra</span>}</td>
                                <td className="px-3 py-2 text-right tabular-nums font-bold">{r.lays ?? '—'}</td>
                                <td className="px-3 py-2 text-right tabular-nums font-bold">{r.garments || '—'}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{r.expected_m != null ? fmt(r.expected_m) : '—'}</td>
                                <td className={`px-3 py-2 text-right tabular-nums ${r.variance_m != null && Math.abs(r.variance_m) > r.metres * 0.03 ? 'text-amber-700 font-bold' : ''}`}>{r.consumed_m != null ? fmt(r.consumed_m) : '—'}{r.variance_m ? <span className="block text-[11px]">{r.variance_m > 0 ? '+' : ''}{fmt(r.variance_m)} {r.uom}</span> : null}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{r.end_bit_m ? fmt(r.end_bit_m) : '—'}{r.end_bits?.length > 0 && <span className="block">{r.end_bits.map(e => ebChip(e, r.uom))}</span>}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{r.short_m ? fmt(r.short_m) : '—'}</td>
                                <td className={`px-3 py-2 text-right tabular-nums ${r.unaccounted_m != null && r.unaccounted_m > Math.max(0.05, r.metres * 0.03) ? 'text-rose-700 font-bold' : ''}`}>{r.unaccounted_m != null ? <>{fmt(r.unaccounted_m)}{r.unaccounted_pct ? <span className="block text-[11px]">{r.unaccounted_pct} %</span> : null}</> : '—'}</td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                    {perms.cut && open && <button type="button" className="text-sm font-semibold text-indigo-700 hover:underline mr-2" onClick={() => { setFormError(''); setCut({ roll: r, lays: r.lays ? String(r.lays) : '', end: r.lays ? String(r.end_bit_m || 0) : '', ...(r.lays && !perLay(b.layer_length_in, r.uom) ? { kind: r.extra_m > 0 ? 'EXTRA' : 'SHORT', diff: String(r.extra_m > 0 ? r.extra_m : r.short_m || 0), diffAuto: false } : { kind: 'SHORT', diff: '', diffAuto: true }), reason: '', pin: '' }); }}><Scissors size={13} className="inline" /> {r.lays ? 'Re-cut' : 'Cut'}</button>}
                                    {perms.manage && open && r.lays > 0 && <button type="button" className="text-sm font-semibold text-rose-700 hover:underline mr-1" onClick={() => { setFormError(''); setUncut({ roll: r, reason: '' }); }}><Undo2 size={13} className="inline" /> Undo cut</button>}
                                    {perms.manage && open && !r.lays && <button type="button" className="p-1 text-rose-500" aria-label={`Remove roll ${r.roll_no}`} onClick={() => { if (window.confirm(`Remove roll ${r.roll_no} from the batch?`)) run(() => cuttingApi.removeRoll(id, r.id)); }}><Trash2 size={14} /></button>}
                                </td>
                            </tr>
                            );
                        })}
                    </tbody>
                    {b.rolls.length > 1 && (() => {   // totals row (20 Oct 2026) — the batch totals; units when the rolls share one
                        const u = b.totals.uom || '';
                        const lays = b.rolls.reduce((s, r) => s + (r.lays || 0), 0);
                        return (
                            <tfoot className={`${TONE.indigo.foot} border-t-2 font-bold`}>
                                <tr>
                                    <td className="px-3 py-2" colSpan={canOrder ? 4 : 3}>Total · {b.totals.rolls_cut} of {b.totals.rolls} rolls cut</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{fmt(b.totals.metres)} {u}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{lays || '—'}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{b.totals.garments || '—'}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{fmt(b.totals.expected_m)}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{fmt(b.totals.consumed_m)}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{fmt(b.totals.end_bits_m)}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{b.totals.short_m ? fmt(b.totals.short_m) : '—'}</td>
                                    <td className={`px-3 py-2 text-right tabular-nums ${b.totals.unaccounted_m > Math.max(0.05, b.totals.metres * 0.03) ? 'text-rose-700' : ''}`}>{fmt(b.totals.unaccounted_m)}</td>
                                    <td className="px-3 py-2" />
                                </tr>
                            </tfoot>
                        );
                    })()}
                </table>
            </div>
            {canOrder && (
                <div className="flex flex-wrap items-center gap-3 px-3 py-2 border-t border-slate-100">
                    <p className="text-[11px] text-slate-500 flex-1 min-w-[260px]">Cutting order: type each roll's <b>Serial</b> (1 = cut first) and press <b>Update serial numbers</b> (or Enter). Typing one roll's serial alone moves it there and shifts the rest. Roll no. follows the order, top to bottom; moving a cut roll renumbers its pieces — you'll be asked for the reason.</p>
                    {serialPlan?.error && <p className="text-xs font-semibold text-rose-700">{serialPlan.error}</p>}
                    {preview && <p className="text-xs font-semibold text-indigo-700">New order: {preview.map((rid, k) => { const r = b.rolls.find(x => x.id === rid); return `${k + 1}. ${r.roll_no}`; }).join(' · ')}</p>}
                    {serialEdited && <SecondaryButton onClick={() => setSerials({})} disabled={busy}><RotateCcw size={14} /> Reset</SecondaryButton>}
                    <PrimaryButton onClick={saveSerials} busy={busy} disabled={busy || !serialEdited || !serialPlan?.ids}><Save size={14} /> Update serial numbers</PrimaryButton>
                </div>
            )}
            </Section>
            <OverCutPanel oc={b.over_cut} batchId={b.id} canDecide={perms.over_cut} onDecided={() => load()} />
            <PocketsPanel b={b} canManage={perms.manage} onChanged={() => load()} />
            {b.grid.warnings.length > 0 && !(b.over_cut && (!b.over_cut.preview || b.over_cut.free + b.over_cut.approval > 0)) && <div className="mb-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"><p className="font-bold flex items-center gap-1.5"><AlertTriangle size={15} /> Over-cut against the order</p><ul className="list-disc pl-5 text-xs">{b.grid.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
            {/* Full width, one above the other (20 Oct 2026): with 7+ sizes and a Total column side by side was too cramped. */}
            <Section tone="emerald" title={`Order ${b.line.order_no} line ${b.line.line_no} — all batches`} subtitle="Garments cut / planned · tap a colour for the breakdown">
                <OrderGrid grid={b.grid} mine={batchGarments(b)} tone="emerald" bare />
            </Section>
            <Section tone="amber" title={`#${b.floor_no} — pieces cut on this batch`} subtitle={tentative ? `${b.batch_code} · piece numbers are tentative until the batch is finalised` : b.batch_code}>
                <BatchPieces rows={pieceRows} sizeOrder={b.grid.sizes.map(s => s.name)} showNumbers={!b.order_numbering || b.order_numbering.given || Boolean(tentative)} />
            </Section>
            <Section tone="slate" title="History">
            <div className="px-4 py-3">
                {b.history.map(h => <div key={h.id} className="py-1 text-sm"><span className="text-xs text-slate-400 mr-2">{new Date(h.created_at).toLocaleString()}</span><b>{ACTION[h.action] || h.action}</b>{h.user_name ? ` · ${h.user_name}` : ''}{h.reason ? <span className="text-slate-500"> — {h.reason}</span> : null}
                    {h.detail?.summary?.length > 0 && <ul className="ml-6 list-disc text-xs text-slate-600">{h.detail.summary.map((x, i) => <li key={i}>{x}</li>)}</ul>}</div>)}
            </div>
            </Section>

            {prio && (
                <Modal title={`Priority — ${b.batch_code}`} onClose={() => setPrio(null)}>
                    <div className="space-y-3 w-[min(400px,85vw)]">
                        <p className="text-sm text-slate-600">Line loading, the stage check queue and WIP ageing list higher priority batches first, then by ship date.</p>
                        <Field label="Priority"><select className={inputCls} value={prio.priority} onChange={e => setPrio({ ...prio, priority: e.target.value })}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{PRIORITY[n][0]}</option>)}</select></Field>
                        <Field label="Why (optional)"><input className={inputCls} value={prio.note} onChange={e => setPrio({ ...prio, note: e.target.value })} placeholder="e.g. buyer moved the ship date forward" /></Field>
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setPrio(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy} onClick={() => run(() => cuttingApi.setPriority(id, Number(prio.priority), prio.note || undefined), () => setPrio(null))}>Save</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            )}
            {cut && (() => {
                const cutLay = perLay(b.layer_length_in, cut.roll.uom);
                const u = cut.roll.uom;
                const r3 = (x) => Math.round(x * 1000) / 1000;
                // Cut form (16 Dec 2026): lays, then the measured end bit; what is left of the roll's label is worked out
                // as Short (the roll had less) or Extra (it had more). The cutter can overwrite it; "Use worked out" puts it back.
                // 2 Jan 2027 (owner: "we must fix cut and re cut popup"): a re-cut is worked out too (it kept the first cut's short), and a
                // change of lays or end bit always works it out again; what was recorded before is shown and can be put back.
                const worked = (c) => {
                    if (!cutLay || !(Number(c.lays) > 0) || c.end === '' || !Number.isFinite(Number(c.end))) return null;
                    const rem = r3(cut.roll.metres - Number(c.lays) * cutLay - Number(c.end));
                    return { kind: rem < 0 ? 'EXTRA' : 'SHORT', amt: Math.abs(rem) };
                };
                const w = worked(cut);
                const kind = cut.diffAuto ? w?.kind || 'SHORT' : cut.kind;
                const diffText = cut.diffAuto ? (w ? String(w.amt) : '') : cut.diff;
                const diff = Number(diffText) || 0;
                const short = kind === 'SHORT' ? diff : 0;
                const extra = kind === 'EXTRA' ? diff : 0;
                const was = cut.roll.lays ? { kind: cut.roll.extra_m > 0 ? 'EXTRA' : 'SHORT', amt: cut.roll.extra_m > 0 ? cut.roll.extra_m : cut.roll.short_m || 0 } : null;
                const wasDiffers = was && (was.kind !== kind || Math.abs(was.amt - diff) > 0.005) && (was.amt > 0.005 || diff > 0.005);
                const fits = cutLay ? Math.floor(cut.roll.metres / cutLay + 0.001) : null;
                const freeExtra = Math.max(cut.roll.extra_m || 0, r3(cut.roll.metres * 0.05));
                const needPin = extra > freeExtra + 1e-9;
                const offWorked = w && !cut.diffAuto && (w.kind !== kind || Math.abs(w.amt - diff) > 0.005);
                const un = cutLay && Number(cut.lays) > 0 ? r3(cut.roll.metres + extra - Number(cut.lays) * cutLay - (Number(cut.end) || 0) - short) : null;
                return (
                <Modal title={`${cut.roll.lays ? 'Re-cut' : 'Cut'} roll ${cut.roll.floor_roll_no} (tag ${cut.roll.roll_no})`} onClose={() => setCut(null)}>
                    <div className="space-y-3 w-[min(460px,88vw)]">
                        <p className="text-sm text-slate-600">{fmt(cut.roll.metres)} {u} on the label{cutLay ? <> · layer {fmt(cutLay, 2)} {u} → {fits} lays on the label</> : ' · weighed fabric: no lay-length check'}. Parts: {cut.roll.parts.map(p => p.part_name).join(', ')}.</p>
                        <div className="grid grid-cols-3 gap-3">
                            <Field label="Lays made *" hint={Number(cut.lays) > 0 ? `${Number(cut.lays) * b.ratio_sum} garments${cutLay ? ` · ${fmt(Number(cut.lays) * cutLay, 2)} ${u}` : ''}` : ' '}><input className={inputCls} type="number" min="1" step="1" value={cut.lays} onChange={e => setCut({ ...cut, lays: e.target.value, diffAuto: cut.diffAuto || Boolean(cutLay) })} autoFocus /></Field>
                            <Field label={`End bit (${u}) *`} hint={cut.roll.end_bit_id ? 'Measured. Left of the lay piece: a new lay piece (under 0.3 m written off)' : 'Measured, 0 if none. Torn into a replacement reserve + a lay piece, tagged'}><input className={inputCls} type="number" min="0" step="any" value={cut.end} onChange={e => setCut({ ...cut, end: e.target.value, diffAuto: cut.diffAuto || Boolean(cutLay) })} /></Field>
                            <Field label={`${kind === 'EXTRA' ? 'Extra' : 'Short'} (${u})`} hint={<>
                                <span className="block">{kind === 'EXTRA' ? 'Roll had more than its label' : 'Roll had less than its label'}</span>
                                {cut.diffAuto && w && <span className="block font-semibold text-indigo-700">Worked out from lays + end bit</span>}
                                {cutLay && cut.diffAuto && !w && <span className="block text-slate-500">Enter lays and end bit</span>}
                                {offWorked && <span className="block font-semibold text-slate-600">Worked out: {w.kind === 'EXTRA' ? 'extra' : 'short'} {fmt(w.amt, 2)} {u} · <button type="button" className="text-indigo-700 hover:underline" onClick={() => setCut({ ...cut, diffAuto: true })}>Use worked out</button></span>}
                                {wasDiffers && cut.diffAuto && <span className="block text-slate-600">Recorded before: {was.kind === 'EXTRA' ? 'extra' : 'short'} {fmt(was.amt, 3)} {u}</span>}
                            </>}>
                                <div className="flex gap-1">
                                    <select className={`${inputCls} !w-auto !px-1.5`} aria-label="Short or extra" value={kind} onChange={e => setCut({ ...cut, kind: e.target.value, diff: diffText, diffAuto: false })}><option value="SHORT">Short</option><option value="EXTRA">Extra</option></select>
                                    <input className={`${inputCls} min-w-0`} type="number" min="0" step="any" value={diffText} aria-label={kind === 'EXTRA' ? 'Extra' : 'Short'} onChange={e => setCut({ ...cut, kind, diff: e.target.value, diffAuto: false })} />
                                </div>
                            </Field>
                        </div>
                        {needPin && <Field label="Supervisor's override password *" hint={`Extra above 5 % of the label (${fmt(freeExtra, 2)} ${u}) needs a supervisor`}><input className={inputCls} type="password" autoComplete="off" value={cut.pin} onChange={e => setCut({ ...cut, pin: e.target.value })} /></Field>}
                        {cutLay && extra > 0.05 && Number(cut.lays) > fits && <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">Only {fits} lays fit the {fmt(cut.roll.metres)} {u} on the label. Count the lays again. If {cut.lays} is right, the roll had {fmt(extra, 3)} {u} extra.</p>}
                        {cutLay && short > Math.max(0.05, cut.roll.metres * 0.03) && <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{fmt(short, 2)} {u} short is {fmt((short / cut.roll.metres) * 100, 1)} % of the roll. Measure the end bit and count the lays again before saving.</p>}
                        {un != null && un < -0.01 && <p className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">{cut.lays} lays ({fmt(Number(cut.lays) * cutLay, 2)} {u}) + end bit {fmt(Number(cut.end) || 0, 2)} {u}{short ? ` + ${fmt(short, 2)} short` : ''} come to more than the {fmt(cut.roll.metres + extra, 2)} {u} roll{extra ? ' with its extra' : ''}. Check the lays, or enter the extra.</p>}
                        {un != null && un > Math.max(0.05, cut.roll.metres * 0.03) && <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{fmt(un, 2)} {u} not accounted for ({fmt((un / cut.roll.metres) * 100, 1)} % of the roll) — check the end bit, or what the roll was short.</p>}
                        {cut.roll.lays && <Field label="Reason for correcting *"><input className={inputCls} value={cut.reason} onChange={e => setCut({ ...cut, reason: e.target.value })} /></Field>}
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setCut(null)}>Back</SecondaryButton>
                            <PrimaryButton onClick={() => run(() => cuttingApi.cutRoll(id, cut.roll.id, { lays: Number(cut.lays), end_bit_m: Number(cut.end) || 0, short_m: short, extra_m: extra, supervisor_pin: needPin ? cut.pin : undefined, reason: cut.reason || undefined }), () => setCut(null))}
                                busy={busy} disabled={busy || !(Number(cut.lays) > 0) || cut.end === '' || (un != null && un < -0.01) || (needPin && !cut.pin) || (cut.roll.lays && !cut.reason.trim())}>Save</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            ); })()}
            {edit && (
                <Modal title={b.order_numbering ? 'Ratio, layer length' : 'Ratio, layer length, numbering'} onClose={() => setEdit(null)}>
                    <div className="space-y-3 w-[min(480px,88vw)]">
                        <div className="grid grid-cols-2 gap-3">
                            <LengthField value={edit.layer_length_in} onChange={(v) => setEdit({ ...edit, layer_length_in: v })} />
                            {!b.order_numbering && <Field label="Numbering"><select className={inputCls} value={edit.numbering_mode} onChange={e => setEdit({ ...edit, numbering_mode: e.target.value })}><option value="MODE_1">Mode 1 — per roll, through the sizes</option><option value="MODE_2">Mode 2 — per size, across rolls</option></select></Field>}
                        </div>
                        <div className="flex flex-wrap gap-2">{b.grid.sizes.map(s => <label key={s.id} className="text-center text-sm"><span className="block text-xs font-bold">{s.name}</span><input className={`${inputCls} !w-16 text-center`} type="number" min="0" value={edit.ratio[s.id] || ''} onChange={e => setEdit({ ...edit, ratio: { ...edit.ratio, [s.id]: e.target.value } })} aria-label={`Ratio ${s.name}`} /></label>)}</div>
                        <CakeToggle mode={b.order_numbering ? null : edit.numbering_mode} value={edit.cake_numbering} onChange={v => setEdit({ ...edit, cake_numbering: v })} ratios={b.grid.sizes.map(s => ({ name: s.name, ratio: edit.ratio[s.id] }))} />
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setEdit(null)}>Back</SecondaryButton>
                            <PrimaryButton onClick={() => run(() => cuttingApi.update(id, { layer_length_in: Number(edit.layer_length_in), ...(b.order_numbering ? {} : { numbering_mode: edit.numbering_mode, cake_numbering: edit.numbering_mode === 'MODE_2' ? edit.cake_numbering : undefined }), ratios: Object.entries(edit.ratio).filter(([, v]) => Number(v) > 0).map(([size_id, v]) => ({ size_id, ratio: Number(v) })) }), () => setEdit(null))} busy={busy} disabled={busy}>Save</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {fixLen && (() => {
                // Correct the layer length while cutting (12 Dec 2026): pieces and numbers stay; the fabric figures follow.
                const cutRolls = b.rolls.filter(r => r.lays > 0);
                const same = Number(fixLen.inches) === Number(b.layer_length_in);
                return (
                    <Modal title="Correct the layer length" onClose={() => setFixLen(null)}>
                        <div className="space-y-3 w-[min(480px,88vw)]">
                            <p className="text-sm text-slate-600">Now <b>{layerLabel(b.layer_length_in)}</b>. {cutRolls.length} roll{cutRolls.length === 1 ? '' : 's'} already cut.</p>
                            <LengthField label="Correct layer length" required value={fixLen.inches} onChange={(v) => setFixLen({ ...fixLen, inches: v })} autoFocus />
                            <ul className="text-xs text-slate-600 list-disc pl-5 space-y-0.5">
                                <li>The pieces, their numbers and the size ratio don't change.</li>
                                <li>Each roll already cut is checked again: its lays must still fit at the new length.</li>
                                <li>Used and unaccounted fabric on this batch are worked out again; the order's fabric reconciliation will need refreshing.</li>
                            </ul>
                            <Field label="Reason *"><input className={inputCls} value={fixLen.reason} onChange={e => setFixLen({ ...fixLen, reason: e.target.value })} placeholder="e.g. marker is 4.61 m, 227.5 in was typed by mistake" /></Field>
                            <ErrorBox text={formError} />
                            <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setFixLen(null)}>Back</SecondaryButton>
                                <PrimaryButton onClick={() => run(() => cuttingApi.update(id, { layer_length_in: Number(fixLen.inches), reason: fixLen.reason }), () => setFixLen(null))}
                                    busy={busy} disabled={busy || same || !(Number(fixLen.inches) > 0) || !fixLen.reason.trim()}>Save</PrimaryButton></div>
                        </div>
                    </Modal>
                );
            })()}
            {mode && (
                <Modal title="Change numbering while cutting" onClose={() => setMode(null)}>
                    <div className="space-y-3 w-[min(480px,88vw)]">
                        <Field label="Numbering"><select className={inputCls} value={mode.numbering_mode} onChange={e => setMode({ ...mode, numbering_mode: e.target.value })}><option value="MODE_1">Mode 1 — per roll, through the sizes</option><option value="MODE_2">Mode 2 — per size, across rolls</option></select></Field>
                        <CakeToggle mode={mode.numbering_mode} value={mode.cake_numbering} onChange={v => setMode({ ...mode, cake_numbering: v })} ratios={b.ratios.map(r => ({ name: r.size, ratio: r.ratio }))} />
                        {(mode.numbering_mode !== b.numbering_mode || (mode.numbering_mode === 'MODE_2' && mode.cake_numbering !== Boolean(b.cake_numbering))) && b.totals.pieces > 0 && (
                            <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 flex gap-1.5"><AlertTriangle size={15} className="shrink-0 mt-0.5" />
                                <span>The <b>{fmt(b.totals.pieces)} piece(s)</b> already cut on {b.totals.rolls_cut} roll(s) get new numbers. Numbers already written on them change — re-mark them before they leave cutting (print the cut sheet again).</span></p>
                        )}
                        <Field label="Reason *"><input className={inputCls} value={mode.reason} onChange={e => setMode({ ...mode, reason: e.target.value })} placeholder="wrong mode chosen…" /></Field>
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setMode(null)}>Back</SecondaryButton>
                            <PrimaryButton onClick={() => run(() => cuttingApi.update(id, { numbering_mode: mode.numbering_mode, cake_numbering: mode.numbering_mode === 'MODE_2' ? mode.cake_numbering : undefined, reason: mode.reason.trim() }), () => setMode(null))} busy={busy} disabled={busy || (mode.numbering_mode === b.numbering_mode && (mode.numbering_mode !== 'MODE_2' || mode.cake_numbering === Boolean(b.cake_numbering))) || !mode.reason.trim()}>Change numbering</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {b.reorder_result && (b.reorder_result.retagged.length > 0 || b.reorder_result.reprint.length > 0) && (
                <div className="fixed bottom-4 right-4 z-40 max-w-md text-sm bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg shadow-lg px-4 py-3">
                    <p className="font-bold">Roll order saved</p>
                    {b.reorder_result.retagged.length > 0 && <p className="mt-1">End bits renamed: {b.reorder_result.retagged.map(x => `${x.from} → ${x.to}${x.on_batches.length ? ` (on batch ${x.on_batches.join(', ')})` : ''}`).join(', ')}</p>}
                    {b.reorder_result.reprint.length > 0 && <p className="mt-1 font-semibold text-amber-800">Reprint the end-bit label of {b.reorder_result.reprint.join(', ')} and stick it on the end bit.</p>}
                    <button type="button" className="mt-2 text-xs font-bold text-emerald-800 hover:underline" onClick={() => setB({ ...b, reorder_result: null })}>OK</button>
                </div>
            )}
            {reorder && (
                <Modal title="Move cut rolls" onClose={() => setReorder(null)}>
                    <div className="space-y-3 w-[min(480px,88vw)]">
                        <p className="text-sm text-slate-700">New order: {reorder.ids.map((rid, i) => { const r = b.rolls.find(x => x.id === rid); return `#${nosSorted[i]} ${r.roll_no}`; }).join(', ')}</p>
                        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 flex gap-1.5"><AlertTriangle size={15} className="shrink-0 mt-0.5" />
                            <span>Already cut: {reorder.touched.map(r => `roll ${r.roll_no} (#${r.floor_roll_no} → #${r.new_no})`).join(', ')}. Their pieces get new numbers{b.numbering_mode === 'MODE_2' ? ' (mode 2 also carries the count on in the new roll order)' : ''} — re-mark them and print the cut sheet again.</span></p>
                        {(() => {   // their end bits are tagged by the roll no. — the tags follow, also on a batch not finalised yet (5 Dec 2026); refused if a finalised batch has one
                            const tags = reorder.touched.flatMap(r => (r.end_bits || []).filter(e => e.tag.startsWith(`EB-${r.floor_roll_no}-`)).map(e => `${e.tag} → EB-${r.new_no}-${e.tag.slice(`EB-${r.floor_roll_no}-`.length)}`));
                            return tags.length > 0 && <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">End bits get new tags: <b>{tags.join(', ')}</b> — also where one is on another batch (its pieces keep their numbers). Not allowed if a finalised batch has one.</p>;
                        })()}
                        <Field label="Reason *"><input className={inputCls} value={reorder.reason} onChange={e => setReorder({ ...reorder, reason: e.target.value })} placeholder="cut in a different order on the table…" /></Field>
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setReorder(null)}>Back</SecondaryButton>
                            <PrimaryButton onClick={() => run(() => cuttingApi.reorderRolls(id, reorder.ids, reorder.reason.trim()), () => { setReorder(null); setSerials({}); })} busy={busy} disabled={busy || !reorder.reason.trim()}>Save order</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {add && (
                <Modal title="Add rolls issued to cutting" onClose={() => setAdd(null)}>
                    <div className="space-y-3 w-[min(620px,92vw)] max-h-[70vh] overflow-y-auto">
                        {add.rolls.length === 0 && add.ends.length === 0 ? <p className="text-sm text-slate-500">No issued fabric with anything free. Issue more fabric to cutting first.</p> : add.rolls.map(r => {
                            const p = add.picks[r.id];
                            return (
                                <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm border-b border-slate-100 py-1">
                                    <input type="checkbox" checked={Boolean(p)} onChange={e => setAdd({ ...add, picks: e.target.checked ? { ...add.picks, [r.id]: { colour: r.colours.length === 1 ? r.colours[0].id : '' } } : Object.fromEntries(Object.entries(add.picks).filter(([k]) => k !== r.id)) })} aria-label={`Add ${r.roll_no}`} />
                                    <span className="w-56"><b>{r.roll_no}</b> {r.dye_lot ? `lot ${r.dye_lot} · ` : ''}{fmt(r.available)} {r.uom}<span className="block text-xs text-slate-500">{r.fabric_label}</span></span>
                                    {p && r.colours.length > 1 && <select className={`${inputCls} !w-40 !py-1`} value={p.colour} onChange={e => setAdd({ ...add, picks: { ...add.picks, [r.id]: { colour: e.target.value } } })} aria-label="Colour"><option value="">Colour…</option>{r.colours.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
                                </div>
                            );
                        })}
                        {add.ends.length > 0 && <p className="pt-1 text-xs font-black uppercase tracking-wider text-amber-800">End bits of this order — lay pieces (used whole)</p>}
                        {add.ends.map(e => (
                            <label key={e.id} className="flex flex-wrap items-center gap-2 text-sm border-b border-slate-100 py-1">
                                <input type="checkbox" checked={add.ebPicks.includes(e.id)} onChange={ev => setAdd({ ...add, ebPicks: ev.target.checked ? [...add.ebPicks, e.id] : add.ebPicks.filter(x => x !== e.id) })} aria-label={`Add end bit ${e.tag}`} />
                                <span className="w-56"><b>{e.tag}</b> {fmt(e.metres)} {e.uom} · {e.colour}<span className="block text-xs text-slate-500">{e.fabric_label}{perLay(b.layer_length_in, e.uom) ? ` · ${Math.floor(e.metres / perLay(b.layer_length_in, e.uom) + 1e-9)} lays at this layer` : ''}</span></span>
                            </label>
                        ))}
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setAdd(null)}>Back</SecondaryButton>
                            <PrimaryButton onClick={() => run(() => cuttingApi.addRolls(id, [...Object.entries(add.picks).map(([fabric_roll_id, p]) => ({ fabric_roll_id, garment_colour_id: p.colour || undefined })), ...add.ebPicks.map(end_bit_id => ({ end_bit_id }))]), () => setAdd(null))} busy={busy} disabled={busy || !(Object.keys(add.picks).length || add.ebPicks.length)}>Add</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {fin && (() => {
                const lines = fin.pockets || [];
                const pocketShort = lines.map(x => ({ ...x, after: Math.max(0, x.short - x.stock_left) })).filter(x => x.after > 0);
                const needOc = b.over_cut?.approval > 0;
                const ok = fin.pockets !== null && !pocketShort.length && (!lines.length || fin.put) && (!needOc || fin.reason.trim());
                return (
                    <Modal title={`Finalise ${b.batch_code}`} onClose={() => setFin(null)}>
                        <div className="space-y-3 w-[min(960px,88vw)] max-h-[85vh] overflow-y-auto">
                            <p className="text-sm text-slate-700">The pieces go to the numbering check and the batch can't be cut any more (until Undo finalise).</p>
                            {b.fabric_warnings?.length > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"><p className="font-bold">Fabric not accounted for</p>{b.fabric_warnings.map(w => <p key={w} className="text-xs">{w}</p>)}</div>}
                            {b.over_cut?.free > 0 && !needOc && <p className="text-sm text-slate-700">Over-cut: {b.over_cut.free} garment(s) within {b.over_cut.pct} % — their trims come from free stock.</p>}
                            {needOc && (<>
                                <p className="text-sm text-slate-700"><b className="text-rose-700">{b.over_cut.approval}</b> garment(s) are cut above the order beyond the free {b.over_cut.pct} %. Say why; the merchandiser then approves their trims (from free stock) or refuses — refused garments are written off.</p>
                                <OverCutCells cells={b.over_cut.cells} />
                                <Field label="Over-cut reason *"><textarea className={inputCls} rows={2} value={fin.reason} onChange={e => setFin({ ...fin, reason: e.target.value })} /></Field>
                            </>)}
                            {fin.pockets === null ? <Loading /> : lines.length > 0 && (
                                <div className={`rounded-lg border px-3 py-2 ${pocketShort.length ? 'border-rose-300 bg-rose-50' : 'border-indigo-200 bg-indigo-50/50'}`}>
                                    <p className="font-black text-slate-800 mb-1">Pockets & lining go with this batch</p>
                                    {(() => {
                                        // Same layout as "Pockets & lining with this batch" (owner's drawing): part × size rows (part merged),
                                        // one column group per pocketing / lining fabric; Total row per fabric.
                                        const fabrics = [...new Map(lines.map(x => [x.fabric_item_id, { id: x.fabric_item_id, label: x.fabric }])).values()];
                                        const parts = [...new Map(lines.map(x => [x.part_id, { id: x.part_id, name: x.part_name, per: x.per_garment }])).values()];
                                        const cell = new Map(lines.map(x => [`${x.fabric_item_id}|${x.part_id}|${x.size_id}`, x]));
                                        const sizesOf = (pid) => [...new Map(lines.filter(x => x.part_id === pid).sort((p1, p2) => p1.size_order - p2.size_order).map(x => [x.size_id, { id: x.size_id, name: x.size }])).values()];
                                        const cols = ['Garments', 'To hand over', 'Order stock', 'Short'];
                                        const th = 'px-2 py-1.5 border border-slate-200';
                                        const td = 'px-2 py-1.5 border border-slate-200 text-right tabular-nums';
                                        const tot = (fid, fn) => lines.filter(x => x.fabric_item_id === fid).reduce((a2, x) => a2 + fn(x), 0);
                                        const shortOf = (x) => Math.max(0, x.short - x.stock_left);
                                        return (
                                            <div className="overflow-x-auto">
                                                <table className="w-full text-sm border-collapse bg-white">
                                                    <thead className="text-xs font-bold text-slate-600 uppercase">
                                                        <tr>
                                                            <th rowSpan={2} className={`${th} text-left`}>Part</th><th rowSpan={2} className={`${th} text-left`}>Size</th>
                                                            {fabrics.map(f => <th key={f.id} colSpan={cols.length} className={`${th} text-center normal-case text-sm text-slate-800`}>{f.label}</th>)}
                                                        </tr>
                                                        <tr>{fabrics.map(f => cols.map((c, i) => <th key={`${f.id}|${i}`} className={`${th} text-right whitespace-nowrap`}>{c}</th>))}</tr>
                                                    </thead>
                                                    <tbody>{parts.map(pt => sizesOf(pt.id).map((sz, i, arr) => (
                                                        <tr key={`${pt.id}|${sz.id}`}>
                                                            {i === 0 && <td rowSpan={arr.length} className={`${td} text-left align-middle font-semibold whitespace-nowrap`}>{pt.name}<span className="block text-xs font-normal text-slate-500">{pt.per || 1} per garment</span></td>}
                                                            <td className={`${td} font-bold`}>{sz.name}</td>
                                                            {fabrics.map(f => {
                                                                const x = cell.get(`${f.id}|${pt.id}|${sz.id}`);
                                                                if (!x) return cols.map((c, j) => <td key={`${f.id}|${j}`} className={td} />);
                                                                const sh = shortOf(x);
                                                                return [
                                                                    <td key="g" className={td}>{fmt(x.garments)}</td>,
                                                                    <td key="h" className={`${td} font-bold`}>{fmt(x.short)}</td>,
                                                                    <td key="o" className={td}>{fmt(x.stock_left)}</td>,
                                                                    <td key="s" className={`${td} ${sh ? 'text-rose-700 font-black bg-rose-50' : 'text-emerald-700'}`}>{sh ? fmt(sh) : '✓'}</td>,
                                                                ];
                                                            })}
                                                        </tr>
                                                    )))}</tbody>
                                                    <tfoot><tr className="font-black bg-slate-50">
                                                        <td colSpan={2} className={`${td} text-left`}>Total</td>
                                                        {fabrics.map(f => [
                                                            <td key={`${f.id}g`} className={td}>{fmt(tot(f.id, x => x.garments))}</td>,
                                                            <td key={`${f.id}h`} className={td}>{fmt(tot(f.id, x => x.short))}</td>,
                                                            <td key={`${f.id}o`} className={td}>{fmt(tot(f.id, x => x.stock_left))}</td>,
                                                            <td key={`${f.id}s`} className={`${td} ${tot(f.id, shortOf) ? 'text-rose-700' : 'text-emerald-700'}`}>{tot(f.id, shortOf) ? fmt(tot(f.id, shortOf)) : '✓'}</td>,
                                                        ])}
                                                    </tr></tfoot>
                                                </table>
                                            </div>
                                        );
                                    })()}
                                    {pocketShort.length > 0 ? (
                                        <p className="mt-2 text-sm text-rose-800"><b>Can't finalise yet:</b> the order's pocket stock is short for this batch. Cut a pocketing / lining lay first, then finalise. <Link to={`/v3/cutting/pocketing?order=${b.order_id}`} className="font-bold text-indigo-700 hover:underline">Pocketing & lining →</Link></p>
                                    ) : (
                                        <label className="mt-2 flex items-start gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" className="w-4 h-4 mt-0.5" checked={fin.put} onChange={e => setFin({ ...fin, put: e.target.checked })} />
                                            I have counted these pockets / lining pieces and put them with the batch — they are handed over from the order's stock when it is finalised.</label>
                                    )}
                                </div>
                            )}
                            <ErrorBox text={formError} />
                            <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setFin(null)}>Back</SecondaryButton>
                                <PrimaryButton onClick={() => run(() => cuttingApi.finalize(id, { ...(needOc ? { over_cut_reason: fin.reason.trim() } : {}), ...(lines.length ? { hand_pockets: true } : {}) }), () => setFin(null))} busy={busy} disabled={busy || !ok}>
                                    <CheckCircle2 size={14} /> {lines.length ? 'Hand over pockets and finalise' : 'Finalise cutting'}</PrimaryButton></div>
                        </div>
                    </Modal>
                );
            })()}
            {undo && (
                <Modal title={`Undo finalise — ${b.batch_code}`} onClose={() => setUndo(null)}>
                    <div className="space-y-3 w-[min(560px,92vw)]">
                        {undo.plan.allowed ? (<>
                            <p className="text-sm text-slate-700">The batch goes back to <b>cutting</b>: rolls can be re-cut, added or removed, then finalised again. Rolls, lays, pieces and end bits stay.</p>
                            <ul className="text-sm text-slate-700 list-disc pl-5 space-y-0.5">
                                <li>Numbering setup removed: {undo.plan.removes.bundles} bundle(s), {undo.plan.removes.garments} garment record(s) — made again at the next finalise</li>
                                {undo.plan.removes.kits.length > 0 && <li>Trim kit {undo.plan.removes.kits.join(', ')} cancelled — a new kit is made at the next finalise</li>}
                                {undo.plan.removes.pocket_moves > 0 && <li>Pockets / lining: {fmt(undo.plan.removes.pocket_pieces)} piece(s) handed with the batch go back to the order's stock — hand them over again</li>}
                                {undo.plan.removes.fabric_report_run && <li>The order's fabric reconciliation (run {undo.plan.removes.fabric_report_run}) is marked <b>outdated</b> — generate it again after finalising</li>}
                                {undo.plan.removes.over_cut && <li>Over-cut record ({undo.plan.removes.over_cut.toLowerCase()}) removed — worked out again at the next finalise</li>}
                            </ul>
                            <Field label="Reason *"><textarea className={inputCls} rows={2} value={undo.reason} onChange={e => setUndo({ ...undo, reason: e.target.value })} autoFocus /></Field>
                        </>) : (
                            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900">
                                <p className="font-bold">It can't go back to cutting — the batch has moved on:</p>
                                <ul className="list-disc pl-5">{undo.plan.blockers.map(x => <li key={x}>{x}</li>)}</ul>
                            </div>
                        )}
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setUndo(null)}>Back</SecondaryButton>
                            {undo.plan.allowed && <PrimaryButton onClick={() => run(() => cuttingApi.unfinalize(id, undo.reason.trim()), () => setUndo(null))} busy={busy} disabled={busy || !undo.reason.trim()}><Undo2 size={14} /> Back to cutting</PrimaryButton>}</div>
                    </div>
                </Modal>
            )}
            {uncut && (() => {
                const r = uncut.roll;
                const made = r.end_bits || [];
                return (
                    <Modal title={`Undo cut — roll ${r.floor_roll_no} (tag ${r.roll_no})`} onClose={() => setUncut(null)}>
                        <div className="space-y-3 w-[min(520px,92vw)]">
                            <p className="text-sm text-slate-700">For a cut entered by mistake — the fabric was <b>not</b> cut. The roll goes back to <b>not cut</b>; then cut it again or remove it from the batch.</p>
                            <ul className="text-sm text-slate-700 list-disc pl-5 space-y-0.5">
                                <li>{r.lays} lay(s) and {fmt(r.pieces || 0)} piece(s) of this roll are deleted{b.numbering_mode === 'MODE_2' && !b.order_numbering ? ' — later rolls are numbered again to close the gap' : ''}</li>
                                {made.length > 0 && <li>End bit {made.map(e => `${e.tag} (${fmt(e.metres)} ${r.uom})`).join(', ')} made by this cut is cancelled — throw away its slip if one was written</li>}
                                {r.end_bit_id && <li>{r.roll_no} is back on the batch, whole: {fmt(r.metres)} {r.uom}</li>}
                            </ul>
                            <p className="text-xs text-slate-500">If the fabric really was cut and only the lays or end bit are wrong, use Re-cut instead.</p>
                            <Field label="Reason *"><textarea className={inputCls} rows={2} value={uncut.reason} onChange={e => setUncut({ ...uncut, reason: e.target.value })} placeholder="e.g. entered on the wrong batch — the piece is still on the shelf" autoFocus /></Field>
                            <ErrorBox text={formError} />
                            <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setUncut(null)}>Back</SecondaryButton>
                                <PrimaryButton onClick={() => run(() => cuttingApi.undoCut(id, r.id, uncut.reason.trim()), () => setUncut(null))} busy={busy} disabled={busy || !uncut.reason.trim()}><Undo2 size={14} /> Undo cut</PrimaryButton></div>
                        </div>
                    </Modal>
                );
            })()}
            {cancel !== null && (
                <Modal title={`Cancel ${b.batch_code}`} onClose={() => setCancel(null)}>
                    <div className="space-y-3 w-[min(420px,85vw)]">
                        <Field label="Reason *"><input className={inputCls} value={cancel} onChange={e => setCancel(e.target.value)} autoFocus /></Field>
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setCancel(null)}>Back</SecondaryButton><PrimaryButton onClick={() => run(() => cuttingApi.cancel(id, cancel.trim()), () => setCancel(null))} busy={busy} disabled={busy || !cancel.trim()}>Cancel batch</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {bundleLabels && (
                <Modal title={`Bundle labels — batch #${b.floor_no}`} onClose={() => setBundleLabels(false)}>
                    <BundleLabelsPanel batchId={b.id} onClose={() => setBundleLabels(false)} />
                </Modal>
            )}
            {endBitLabels && (
                <Modal title={`End bit labels — batch #${b.floor_no}`} onClose={() => setEndBitLabels(false)}>
                    <EndBitLabelsPanel batchId={b.id} onClose={() => setEndBitLabels(false)} />
                </Modal>
            )}
        </div>
    );
}
