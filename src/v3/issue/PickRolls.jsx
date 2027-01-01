// The cutting manager at the fabric store picking rolls to take to the cutting pool (17 Dec 2026, migration 130; owner: "Fabric
// issued is like pool which cutting manager choose and take for cutting" … "when cutting manager goes to fabric store it list pending
// rolls from issue slip and again pick rolls"; "When cutting manager choose and pick rolls it marks handed to cutting").
//   - the rolls still waiting on the order's slips (or one slip): fabric → dye lot × shade band → rolls; tick a roll, a lot or a
//     fabric, or scan the label;
//   - the ticking is saved as it goes (another PC or a reload carries on); nothing moves until "Hand n rolls to cutting";
//   - the hand-over is one pickup (PK number, pickup note PDF): the stock moves for those rolls only; the rest stay on their slips for
//     the next visit, or the slip is closed and they stay in the store, held for the order.
// No refusing and no mixed-lot question: a roll not wanted is simply not taken; lots are kept apart at the lay.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PackageCheck, ScanLine, CheckSquare, Square } from 'lucide-react';
import Modal from '../../shared/Modal';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, Field, inputCls } from '../components/ui';
import { useWedgeScanner, feedback } from '../production/scanShared';
import { groupByType, unitsText, when } from './issuePrint';

// The parts shared by the two pages that pick (2 Jan 2027): the ticks, the toolbar and the hand-over bar. Each page lists the rolls
// in its own table — the order's (ReceiveFabricTable) and the slip's (SlipFabricTable).
const lotKey = (p) => `${(p.dye_lot || '').trim()}|${p.shade_group || ''}`;
export const lotName = (p) => (p.dye_lot && p.dye_lot.trim()) || '(no lot)';
export const sumQty = (list) => list.reduce((a, p) => a + (Number(p.qty) || 0), 0);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const lotsOf = (list) => {
    const m = new Map();
    for (const p of list) { const k = lotKey(p); if (!m.has(k)) m.set(k, { key: k, lot: lotName(p), band: p.shade_group, rows: [] }); m.get(k).rows.push(p); }
    return [...m.values()].sort((a, b) => a.lot.localeCompare(b.lot, undefined, { numeric: true }) || String(a.band || '').localeCompare(String(b.band || '')));
};
export const pickBtn = 'px-2.5 py-1 rounded-lg text-xs font-bold border disabled:opacity-40';

// The ticks, their saving, the scanner and the filter. enabled: false → nothing to pick (the scanner stays quiet).
export function usePicking({ orderId, issueId, rows, saved, showSlip, enabled = true }) {
    const byId = useMemo(() => new Map(rows.map(p => [p.roll_id, p])), [rows]);
    const [ticked, setTicked] = useState(() => new Set((saved || []).map(d => d.roll_id).filter(id => byId.has(id))));
    const lastSaved = (saved || []).reduce((a, d) => (!a || new Date(d.updated_at) > new Date(a.updated_at) ? d : a), null);
    const [savedAt, setSavedAt] = useState(lastSaved ? { at: lastSaved.updated_at, by: lastSaved.user_name, resumed: true } : null);
    const [saveErr, setSaveErr] = useState('');
    const [open, setOpen] = useState(() => new Set());
    const [filter, setFilter] = useState('all');
    const [scanned, setScanned] = useState(() => new Set());
    const [scanMsg, setScanMsg] = useState(null);

    // saved a second after the last change (only a real change)
    const key = (set) => [...set].sort().join(',');
    const lastSent = useRef(key(ticked));
    useEffect(() => {
        const body = key(ticked);
        if (body === lastSent.current) return undefined;
        const t = setTimeout(() => {
            lastSent.current = body;
            materialIssueApi.savePicks(orderId, [...ticked], issueId).then(res => { setSavedAt({ at: res.data.at }); setSaveErr(''); })
                .catch(err => setSaveErr(apiError(err, 'The picking could not be saved.')));
        }, 1000);
        return () => clearTimeout(t);
    }, [ticked, orderId, issueId]);

    const set = useCallback((ids, on) => setTicked(prev => { const n = new Set(prev); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; }), []);

    useWedgeScanner((code) => {
        const c = String(code).trim().toLowerCase();
        const hits = rows.filter(p => p.code.toLowerCase() === c);
        const found = hits.length ? hits : rows.filter(p => String(p.roll_no).toLowerCase() === c);
        if (found.length !== 1) { feedback('error'); setScanMsg({ ok: false, text: found.length ? `${code}: more than one roll has this number. Scan the roll label.` : `${code} isn't waiting on ${showSlip ? 'a slip of this order' : 'this slip'}.` }); return; }
        const p = found[0];
        setScanned(prev => new Set(prev).add(p.roll_id));
        set([p.roll_id], true); feedback('success');
        setScanMsg({ ok: true, text: `Roll ${p.roll_no} ticked · lot ${lotName(p)}${showSlip ? ` · ${p.issue_no}` : ''}.` });
    }, enabled);

    const visible = (p) => filter === 'all' || (filter === 'ticked' && ticked.has(p.roll_id)) || (filter === 'open' && !ticked.has(p.roll_id)) || (filter === 'unscanned' && !scanned.has(p.roll_id));
    const nOn = (list) => list.filter(p => ticked.has(p.roll_id)).length;
    const chip = (list) => { const n = nOn(list); return n === list.length ? <span className="text-xs font-bold text-emerald-700">✓ all taken</span> : n ? <span className="text-xs font-bold text-emerald-700">{n} of {list.length} taken</span> : <span className="text-xs text-slate-400">none taken</span>; };
    const all = rows.map(p => p.roll_id);
    const picked = rows.filter(p => ticked.has(p.roll_id));
    const toggle = (k) => setOpen(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    return { ticked, set, all, picked, nOn, chip, visible, filter, setFilter, open, toggle, scanned, scanMsg, savedAt, saveErr };
}

export function PickToolbar({ p }) {
    const { all, picked, set, filter, setFilter, scanned, scanMsg, savedAt } = p;
    return (
        <>
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <SecondaryButton onClick={() => set(all, true)} disabled={picked.length === all.length}><CheckSquare size={14} /> Take all ({all.length})</SecondaryButton>
                <SecondaryButton onClick={() => set(all, false)} disabled={!picked.length}><Square size={14} /> Clear</SecondaryButton>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600"><ScanLine size={14} /> Scan a roll label to tick it</span>
                <span className="ml-auto flex flex-wrap gap-1">
                    {[['all', 'All', all.length], ['ticked', 'Taking', picked.length], ['open', 'Not taking', all.length - picked.length], ['unscanned', 'Not scanned', all.filter(id => !scanned.has(id)).length]].map(([k, label, n]) => (
                        <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`px-3 py-1 rounded-full text-xs font-semibold border ${filter === k ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'}`}>{label} <span className="tabular-nums">{n}</span></button>
                    ))}
                </span>
            </div>
            {scanMsg && <p className={`mb-2 text-sm font-semibold rounded-lg px-3 py-2 border ${scanMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>{scanMsg.text}</p>}
            {savedAt?.resumed && <p className="mb-2 text-xs text-slate-600 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">Carrying on from the picking saved {savedAt.by ? `by ${savedAt.by} ` : ''}{when(savedAt.at)}.</p>}
        </>
    );
}

// The hand-over: one bar at the bottom of the screen, then one confirmation.
export function HandOverBar({ p, orderId, rows, meta, showSlip, onPicked }) {
    const { all, picked, ticked, savedAt, saveErr } = p;
    const types = useMemo(() => groupByType(meta, rows), [meta, rows]);
    const [confirm, setConfirm] = useState(false);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    // index.css hides the body's sideways overflow, which makes the body its own scroll box, so nothing on the page can stick. "clip"
    // cuts the overflow the same way without that; only while this bar is on the page.
    useEffect(() => {
        const was = document.body.style.overflowX;
        document.body.style.overflowX = 'clip';
        return () => { document.body.style.overflowX = was; };
    }, []);
    const handOver = async () => {
        setBusy(true); setError('');
        try {
            const res = await materialIssueApi.pickup({ order_id: orderId, roll_ids: picked.map(p => p.roll_id), note: note.trim() || undefined });
            setConfirm(false); onPicked(res.data);
        } catch (err) { setError(apiError(err, 'The rolls could not be handed over.')); setConfirm(false); } finally { setBusy(false); }
    };

    return (
        <>
            <div className="sticky bottom-0 z-10 bg-white/95 backdrop-blur border border-indigo-200 rounded-xl p-3 pr-20 shadow-lg space-y-2">
                {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
                <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm tabular-nums"><b className="text-emerald-700">Taking {picked.length}</b> of {all.length} roll{all.length === 1 ? '' : 's'}{picked.length > 0 && <span className="text-emerald-700 font-semibold"> · {unitsText(picked)}</span>}
                        {picked.length < all.length && <span className="text-slate-500"> · {all.length - picked.length} stay{showSlip ? ' on their slips' : ' on the slip'} for the next visit</span>}
                    </p>
                    <span className="ml-auto text-[11px] text-slate-500">{saveErr ? <span className="text-rose-700">{saveErr}</span> : savedAt ? `Picking saved ${when(savedAt.at)}` : 'Picking is saved as you go.'}</span>
                    <PrimaryButton onClick={() => setConfirm(true)} disabled={busy || !picked.length}><PackageCheck size={15} /> Hand {picked.length || ''} roll{picked.length === 1 ? '' : 's'} to cutting</PrimaryButton>
                </div>
                <p className="text-[11px] text-slate-500">The stock moves to cutting for the rolls you take — nothing else. The rest stay in the store, held for the order, until the next visit or until the slip is closed.</p>
            </div>

            {confirm && (
                <Modal title={`Hand ${plural(picked.length, 'roll')} to cutting?`} onClose={() => setConfirm(false)}>
                    <div className="space-y-3 w-full max-w-xl">
                        <table className="w-full text-sm">
                            <thead className="text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="py-1">Fabric</th><th className="py-1">Lots</th><th className="py-1 text-right">Rolls</th><th className="py-1 text-right">Qty</th></tr></thead>
                            <tbody>
                                {types.flatMap(t => t.fabrics).map(g => { const mine = g.rows.filter(p => ticked.has(p.roll_id)); if (!mine.length) return null; return <tr key={g.key} className="border-t border-slate-100"><td className="py-1 pr-2">{g.label}</td><td className="py-1 pr-2 text-xs">{[...new Set(mine.map(lotName))].join(', ')}</td><td className="py-1 text-right tabular-nums">{mine.length}</td><td className="py-1 text-right tabular-nums whitespace-nowrap">{unitsText(mine)}</td></tr>; })}
                            </tbody>
                            <tfoot className="border-t-2 border-slate-200 font-black"><tr><td className="py-1" colSpan={2}>Total</td><td className="py-1 text-right tabular-nums">{picked.length}</td><td className="py-1 text-right tabular-nums whitespace-nowrap">{unitsText(picked)}</td></tr></tfoot>
                        </table>
                        <Field label="Note (optional)" hint="On the pickup note — e.g. trolley 3, for lay 12."><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} maxLength={500} /></Field>
                        <p className="text-xs text-slate-600">One pickup number for this visit; the pickup note PDF is offered next for the store's signature.</p>
                        <div className="flex gap-2"><PrimaryButton onClick={handOver} busy={busy} disabled={busy}><PackageCheck size={15} /> Hand over</PrimaryButton><SecondaryButton onClick={() => setConfirm(false)}>Back</SecondaryButton></div>
                    </div>
                </Modal>
            )}
        </>
    );
}
