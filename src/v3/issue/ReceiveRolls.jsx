// The cutting manager receiving a fabric slip (17 Dec 2026; owner on /v3/material-issue/issues/69: "doesnt group by die lot …
// doesnt let user accept or refuse by die lot and color … for each refuse it ask for reason there is 1 reason for all … even user
// accept rolls of single die still it mandatorily ask to check accept mix die lot" → "build both phase"; migration 129).
//   - fabric (garment colours it cuts) → dye lot × shade band → rolls; each lot and each fabric is accepted or refused at once,
//     a roll can still be changed on its own;
//   - one refusal for many rolls: a reason from the list + one note;
//   - metres against the order's need per fabric: at cutting already + accepting now → short / over;
//   - mixed dye lots asked only when the rolls accepted, with the lots already at cutting, really mix — named lot by lot;
//   - the checking is saved as it goes (another PC or a reload carries on); scanning accepts, or refuses in refuse mode, and
//     "Not scanned" lists the rolls not yet scanned; Accept the rest touches only undecided rolls; refusing the whole slip asks first.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck, ChevronDown, ChevronRight, PackageCheck, ScanLine, X, Check, AlertTriangle } from 'lucide-react';
import Modal from '../../shared/Modal';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, Field, inputCls } from '../components/ui';
import { useWedgeScanner, feedback } from '../production/scanShared';
import { groupByType, coloursText, fmtN, unitsText, when, widthText } from './issuePrint';

const lotKey = (p) => `${(p.dye_lot || '').trim()}|${p.shade_group || ''}`;
const lotName = (p) => (p.dye_lot && p.dye_lot.trim()) || '(no lot)';
const sumQty = (list) => list.reduce((a, p) => a + (Number(p.qty) || 0), 0);

// The refusal: one reason from the list + one note, for every roll chosen.
function RefuseDialog({ ask, reasons, onClose, onRefuse }) {
    const [code, setCode] = useState(ask.preset?.reason_code || '');
    const [note, setNote] = useState(ask.preset?.reason || '');
    const bad = !code || (code === 'OTHER' && !note.trim());
    return (
        <Modal title={ask.title} onClose={onClose}>
            <form className="space-y-3 w-full max-w-xl" onSubmit={e => { e.preventDefault(); if (!bad) onRefuse({ reason_code: code, reason: note.trim() }); }}>
                <p className="text-sm text-slate-600">{ask.scan ? 'Every roll you scan now is refused with this reason, until you switch back to accepting.' : `${ask.ids.length} roll${ask.ids.length === 1 ? '' : 's'} · ${ask.qtyText}. They stay in the store, held for the order.`}</p>
                <div className="grid sm:grid-cols-2 gap-1.5">
                    {reasons.map(r => (
                        <label key={r.code} className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${code === r.code ? 'border-rose-400 bg-rose-50 font-semibold text-rose-900' : 'border-slate-200 hover:border-rose-200'}`}>
                            <input type="radio" name="refuse-reason" checked={code === r.code} onChange={() => setCode(r.code)} /> {r.label}
                        </label>
                    ))}
                </div>
                <Field label={code === 'OTHER' ? 'What is wrong *' : 'Note (optional)'} hint="One note for all of them — e.g. darker than lot 2231, holes every 5 m.">
                    <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} maxLength={400} autoFocus />
                </Field>
                <div className="flex gap-2">
                    <PrimaryButton type="submit" disabled={bad}><X size={15} /> {ask.scan ? 'Scan to refuse' : `Refuse ${ask.ids.length} roll${ask.ids.length === 1 ? '' : 's'}`}</PrimaryButton>
                    <SecondaryButton type="button" onClick={onClose}>Back</SecondaryButton>
                </div>
            </form>
        </Modal>
    );
}

export default function ReceiveRolls({ s, onReceived }) {
    const ctx = s.receive_context || { reasons: [], fabrics: {} };
    const reasons = ctx.reasons?.length ? ctx.reasons : Object.entries(s.refuse_reasons || {}).map(([code, label]) => ({ code, label }));
    const reasonLabel = (c) => reasons.find(r => r.code === c)?.label || c;
    const pending = useMemo(() => (s.planned || []).filter(p => p.status === 'PENDING'), [s]);
    const byId = useMemo(() => new Map(pending.map(p => [p.roll_id, p])), [pending]);
    const [decide, setDecide] = useState(() => Object.fromEntries((s.receive_draft || []).filter(d => byId.has(d.roll_id)).map(d => [d.roll_id, { status: d.status, reason_code: d.reason_code, reason: d.reason || '' }])));
    const draftFrom = (s.receive_draft || []).reduce((a, d) => (!a || new Date(d.updated_at) > new Date(a.updated_at) ? d : a), null);
    const [saved, setSaved] = useState(draftFrom ? { at: draftFrom.updated_at, by: draftFrom.user_name, resumed: true } : null);
    const [saveErr, setSaveErr] = useState('');
    const [open, setOpen] = useState(() => new Set());
    const [filter, setFilter] = useState('all');
    const [scanned, setScanned] = useState(() => new Set());
    const [scanRefuse, setScanRefuse] = useState(null);   // { reason_code, reason } while scanning refuses
    const [ask, setAsk] = useState(null);                 // refuse dialog
    const [confirmAll, setConfirmAll] = useState(false);
    const [acceptLots, setAcceptLots] = useState(false);
    const [scanMsg, setScanMsg] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const lastRefusal = useRef(null);

    // saved as it goes (migration 129): a second after the last change
    const lastSent = useRef(JSON.stringify(decide));   // only a real change is saved (not the first render)
    useEffect(() => {
        if (!ctx.saves_draft) return undefined;
        const body = JSON.stringify(decide);
        if (body === lastSent.current) return undefined;
        const t = setTimeout(() => {
            lastSent.current = body;
            const rolls = Object.entries(decide).map(([roll_id, d]) => ({ roll_id, ...d }));
            materialIssueApi.saveReceiveDraft(s.id, rolls).then(res => { setSaved({ at: res.data.at, by: null }); setSaveErr(''); })
                .catch(err => setSaveErr(apiError(err, 'The checking could not be saved.')));
        }, 1000);
        return () => clearTimeout(t);
    }, [decide, ctx.saves_draft, s.id]);

    const setRolls = useCallback((ids, value) => setDecide(prev => { const n = { ...prev }; for (const id of ids) { if (value) n[id] = value; else delete n[id]; } return n; }), []);
    const accept = (ids) => setRolls(ids, { status: 'RECEIVED' });
    const askRefuse = (ids, title) => setAsk({ ids, title, qtyText: unitsText(ids.map(id => byId.get(id))), preset: lastRefusal.current });

    useWedgeScanner((code) => {
        const c = String(code).trim().toLowerCase();
        const hits = pending.filter(p => p.code.toLowerCase() === c);
        const found = hits.length ? hits : pending.filter(p => String(p.roll_no).toLowerCase() === c);
        if (found.length !== 1) { feedback('error'); setScanMsg({ ok: false, text: found.length ? `${code}: more than one roll has this number. Scan the roll label.` : `${code} isn't on this slip.` }); return; }
        const p = found[0];
        setScanned(prev => new Set(prev).add(p.roll_id));
        if (scanRefuse) { setRolls([p.roll_id], { status: 'REJECTED', ...scanRefuse }); feedback('success'); setScanMsg({ ok: false, text: `Roll ${p.roll_no} refused — ${reasonLabel(scanRefuse.reason_code)}.` }); return; }
        setRolls([p.roll_id], { status: 'RECEIVED' }); feedback('success'); setScanMsg({ ok: true, text: `Roll ${p.roll_no} accepted · lot ${lotName(p)}.` });
    }, true);

    // fabric type → fabric → lot × band
    const types = useMemo(() => groupByType(s, pending), [s, pending]);
    const stateOf = (id) => decide[id]?.status || null;
    const visible = (p) => filter === 'all' || (filter === 'open' && !stateOf(p.roll_id)) || (filter === 'refused' && stateOf(p.roll_id) === 'REJECTED') || (filter === 'unscanned' && !scanned.has(p.roll_id));
    const lotsOf = (rows) => {
        const m = new Map();
        for (const p of rows) { const k = lotKey(p); if (!m.has(k)) m.set(k, { key: k, lot: lotName(p), band: p.shade_group, rows: [] }); m.get(k).rows.push(p); }
        return [...m.values()].sort((a, b) => a.lot.localeCompare(b.lot, undefined, { numeric: true }) || String(a.band || '').localeCompare(String(b.band || '')));
    };
    const counts = (rows) => ({ n: rows.length, ok: rows.filter(p => stateOf(p.roll_id) === 'RECEIVED').length, no: rows.filter(p => stateOf(p.roll_id) === 'REJECTED').length });
    const chip = (c) => (c.ok === c.n ? <span className="text-xs font-bold text-emerald-700">✓ all accepted</span>
        : c.no === c.n ? <span className="text-xs font-bold text-rose-700">✕ all refused</span>
            : <span className="text-xs text-slate-600">{c.ok ? <b className="text-emerald-700">{c.ok} accepted</b> : null}{c.ok && c.no ? ' · ' : ''}{c.no ? <b className="text-rose-700">{c.no} refused</b> : null}{(c.ok || c.no) && c.n - c.ok - c.no ? ' · ' : ''}{c.n - c.ok - c.no ? `${c.n - c.ok - c.no} to check` : ''}</span>);

    // mixed dye lots: per fabric, lots accepted now with the lots already at cutting
    const mixed = useMemo(() => {
        const out = [];
        for (const t of types) for (const g of t.fabrics) {
            const taken = g.rows.filter(p => decide[p.roll_id]?.status === 'RECEIVED');
            if (!taken.length) continue;
            const lots = new Map();
            for (const p of taken) { const l = lotName(p); const x = lots.get(l) || { lot: l, now: 0, cutting: 0 }; x.now += Number(p.qty) || 0; lots.set(l, x); }
            for (const c of ctx.fabrics?.[g.key]?.lots_at_cutting || []) { const x = lots.get(c.lot) || { lot: c.lot, now: 0, cutting: 0 }; x.cutting += c.qty; lots.set(c.lot, x); }
            if (lots.size > 1) out.push({ label: g.label, uom: taken[0].uom, lots: [...lots.values()] });
        }
        return out;
    }, [types, decide, ctx.fabrics]);

    const all = pending.map(p => p.roll_id);
    const decidedN = all.filter(id => decide[id]?.status).length;
    const refusedIds = all.filter(id => decide[id]?.status === 'REJECTED');
    const acceptedIds = all.filter(id => decide[id]?.status === 'RECEIVED');
    const noReason = refusedIds.filter(id => { const d = decide[id]; const note = (d.reason || '').trim(); return (!d.reason_code && !note) || (d.reason_code === 'OTHER' && !note); });
    const ready = decidedN === all.length && !noReason.length && (!mixed.length || acceptLots);
    useEffect(() => { if (!mixed.length) setAcceptLots(false); }, [mixed.length]);

    const receive = async () => {
        setBusy(true); setError('');
        try {
            const res = await materialIssueApi.receive(s.id, { rolls: all.map(id => ({ roll_id: id, ...decide[id] })), accept_mixed_lots: mixed.length > 0 && acceptLots });
            setConfirmAll(false); onReceived(res.data);
        } catch (err) { setError(apiError(err, 'Failed to receive the slip.')); setConfirmAll(false); } finally { setBusy(false); }
    };
    const toggle = (k) => setOpen(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    const btn = 'px-2.5 py-1 rounded-lg text-xs font-bold border disabled:opacity-40';

    return (
        <div className="mt-2">
            {/* tools */}
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <SecondaryButton onClick={() => accept(all.filter(id => !decide[id]))} disabled={decidedN === all.length}><CheckCheck size={14} /> Accept the rest ({all.length - decidedN})</SecondaryButton>
                <span className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-semibold" role="group" aria-label="What scanning does">
                    <button type="button" onClick={() => setScanRefuse(null)} className={`px-2.5 py-1.5 inline-flex items-center gap-1 ${!scanRefuse ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'}`}><ScanLine size={13} /> Scan accepts</button>
                    <button type="button" onClick={() => setAsk({ scan: true, title: 'Scan to refuse — the reason', ids: [], preset: lastRefusal.current })} className={`px-2.5 py-1.5 inline-flex items-center gap-1 ${scanRefuse ? 'bg-rose-600 text-white' : 'bg-white text-slate-600'}`}><ScanLine size={13} /> Scan refuses{scanRefuse ? `: ${reasonLabel(scanRefuse.reason_code)}` : ''}</button>
                </span>
                <span className="ml-auto flex flex-wrap gap-1">
                    {[['all', 'All', all.length], ['open', 'To check', all.length - decidedN], ['refused', 'Refused', refusedIds.length], ['unscanned', 'Not scanned', all.filter(id => !scanned.has(id)).length]].map(([k, label, n]) => (
                        <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`px-3 py-1 rounded-full text-xs font-semibold border ${filter === k ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'}`}>{label} <span className="tabular-nums">{n}</span></button>
                    ))}
                </span>
            </div>
            {scanMsg && <p className={`mb-2 text-sm font-semibold rounded-lg px-3 py-2 border ${scanMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>{scanMsg.text}</p>}
            {saved?.resumed && <p className="mb-2 text-xs text-slate-600 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">Carrying on from the checking saved {saved.by ? `by ${saved.by} ` : ''}{when(saved.at)}.</p>}

            {types.map(t => (
                <div key={t.key} className="mb-3">
                    {types.length > 1 && <p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-1">{t.label}</p>}
                    {t.fabrics.map(g => {
                        const fc = ctx.fabrics?.[g.key];
                        const uom = g.rows[0]?.uom || '';
                        const takeQty = sumQty(g.rows.filter(p => stateOf(p.roll_id) === 'RECEIVED'));
                        const after = fc ? fc.at_cutting + takeQty : null;
                        const gap = fc && fc.required ? after - fc.required : null;
                        const gc = counts(g.rows);
                        const ids = g.rows.map(p => p.roll_id);
                        const lots = lotsOf(g.rows);
                        return (
                            <section key={g.key} className="bg-white border border-slate-200 rounded-xl mb-2 overflow-hidden">
                                <div className="px-3 py-2 bg-indigo-50/70 border-b border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <div className="min-w-0">
                                        <p className="font-black text-slate-900">{g.label}</p>
                                        <p className="text-xs text-slate-600">{coloursText(g)} · {g.rows.length} roll{g.rows.length === 1 ? '' : 's'} · {fmtN(sumQty(g.rows))} {uom} · {lots.length} lot{lots.length === 1 ? '' : 's'}</p>
                                    </div>
                                    <span className="ml-auto flex items-center gap-2">
                                        {chip(gc)}
                                        <button type="button" className={`${btn} border-emerald-300 text-emerald-800 bg-white hover:bg-emerald-50`} disabled={gc.ok === gc.n} onClick={() => accept(ids)}><Check size={12} className="inline -mt-0.5" /> Accept fabric</button>
                                        <button type="button" className={`${btn} border-rose-300 text-rose-800 bg-white hover:bg-rose-50`} disabled={gc.no === gc.n} onClick={() => askRefuse(ids, `Refuse ${g.label} — every roll`)}><X size={12} className="inline -mt-0.5" /> Refuse fabric…</button>
                                    </span>
                                    {fc && (
                                        <p className="basis-full text-xs text-slate-700 tabular-nums">
                                            Order needs <b>{fmtN(fc.required)} {uom}</b> · at cutting already <b>{fmtN(fc.at_cutting)}</b>{fc.lots_at_cutting.length ? ` (lot ${fc.lots_at_cutting.map(l => l.lot).join(', ')})` : ''} · accepting now <b>{fmtN(takeQty)}</b>
                                            {gap != null && <span className={`ml-1 font-bold ${gap < -0.0005 ? 'text-rose-700' : 'text-emerald-700'}`}>→ {gap < -0.0005 ? `${fmtN(-gap)} ${uom} short after this slip` : gap > 0.0005 ? `${fmtN(gap)} ${uom} over the need` : 'covers the need'}</span>}
                                        </p>
                                    )}
                                </div>
                                <table className="w-full text-sm min-w-[760px]">
                                    <tbody>
                                        {lots.map(L => {
                                            const lk = `${g.key}|${L.key}`;
                                            const lc = counts(L.rows);
                                            const lids = L.rows.map(p => p.roll_id);
                                            const shown = L.rows.filter(visible);
                                            const isOpen = open.has(lk) || filter !== 'all';
                                            if (filter !== 'all' && !shown.length) return null;
                                            const refusedWhy = [...new Set(L.rows.filter(p => stateOf(p.roll_id) === 'REJECTED').map(p => [reasonLabel(decide[p.roll_id].reason_code), decide[p.roll_id].reason].filter(Boolean).join(': ')))];
                                            return [
                                                <tr key={lk} className={`border-t border-slate-200 ${lc.ok === lc.n ? 'bg-emerald-50/60' : lc.no === lc.n ? 'bg-rose-50/60' : 'bg-slate-50'}`}>
                                                    <td className="px-3 py-2 w-8"><button type="button" onClick={() => toggle(lk)} className="text-slate-500 hover:text-indigo-700" aria-label={isOpen ? 'Fold the rolls' : 'Show the rolls'}>{isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button></td>
                                                    <td className="px-2 py-2"><b className="text-slate-900">Lot {L.lot}</b>{L.band && <span className="ml-2 text-xs font-semibold text-slate-600">band {L.band}</span>}
                                                        {refusedWhy.length > 0 && <span className="block text-xs font-semibold text-rose-700">✕ {refusedWhy.join(' · ')}</span>}</td>
                                                    <td className="px-2 py-2 text-right tabular-nums text-xs text-slate-600 whitespace-nowrap">{L.rows.length} roll{L.rows.length === 1 ? '' : 's'}{widthText(L.rows) ? ` · ${widthText(L.rows)}` : ''}</td>
                                                    <td className="px-2 py-2 text-right tabular-nums font-bold whitespace-nowrap">{fmtN(sumQty(L.rows))} {uom}</td>
                                                    <td className="px-2 py-2 whitespace-nowrap">{chip(lc)}</td>
                                                    <td className="px-3 py-2 text-right whitespace-nowrap">
                                                        <button type="button" className={`${btn} mr-1 border-emerald-300 text-emerald-800 bg-white hover:bg-emerald-50`} disabled={lc.ok === lc.n} onClick={() => accept(lids)}>Accept lot</button>
                                                        <button type="button" className={`${btn} border-rose-300 text-rose-800 bg-white hover:bg-rose-50`} disabled={lc.no === lc.n} onClick={() => askRefuse(lids, `Refuse lot ${L.lot}${L.band ? ` · band ${L.band}` : ''} — ${g.label}`)}>Refuse lot…</button>
                                                    </td>
                                                </tr>,
                                                ...(isOpen ? shown.map(p => {
                                                    const d = decide[p.roll_id];
                                                    return (
                                                        <tr key={p.roll_id} className={`border-t border-slate-100 text-sm ${d?.status === 'RECEIVED' ? 'bg-emerald-50/30' : d?.status === 'REJECTED' ? 'bg-rose-50/40' : ''}`}>
                                                            <td />
                                                            <td className="px-2 py-1.5 pl-6"><span className="font-semibold">Roll {p.roll_no}</span>{scanned.has(p.roll_id) && <span className="ml-2 text-[11px] font-bold text-indigo-700">scanned</span>}<span className="block text-xs text-slate-500">{p.location || 'no location'}</span></td>
                                                            <td className="px-2 py-1.5 text-right text-xs tabular-nums text-slate-600">{p.width ? `${fmtN(p.width)}${p.width_unit || ''}` : ''}</td>
                                                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{fmtN(p.qty)} {p.uom}</td>
                                                            <td className="px-2 py-1.5 text-xs">{d?.status === 'REJECTED' ? <span className="font-semibold text-rose-700">{reasonLabel(d.reason_code) || 'Refused'}{d.reason ? `: ${d.reason}` : ''}</span> : d?.status === 'RECEIVED' ? <span className="font-semibold text-emerald-700">Accepted</span> : <span className="text-slate-400">to check</span>}</td>
                                                            <td className="px-3 py-1.5 text-right whitespace-nowrap">
                                                                <button type="button" title="Accept" aria-label={`Accept roll ${p.roll_no}`} onClick={() => accept([p.roll_id])} className={`p-1.5 rounded-lg border mr-1 ${d?.status === 'RECEIVED' ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 text-slate-500 hover:border-emerald-400'}`}><Check size={14} /></button>
                                                                <button type="button" title="Refuse" aria-label={`Refuse roll ${p.roll_no}`} onClick={() => askRefuse([p.roll_id], `Refuse roll ${p.roll_no} — lot ${L.lot}`)} className={`p-1.5 rounded-lg border mr-1 ${d?.status === 'REJECTED' ? 'bg-rose-600 border-rose-600 text-white' : 'border-slate-300 text-slate-500 hover:border-rose-400'}`}><X size={14} /></button>
                                                                {d && <button type="button" title="Undecide" onClick={() => setRolls([p.roll_id], null)} className="text-[11px] text-slate-500 hover:text-slate-800 underline">clear</button>}
                                                            </td>
                                                        </tr>
                                                    );
                                                }) : []),
                                            ];
                                        })}
                                    </tbody>
                                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs font-black text-slate-700">
                                        <tr><td /><td className="px-2 py-1.5">Total · {lots.length} lot{lots.length === 1 ? '' : 's'}</td><td className="px-2 py-1.5 text-right tabular-nums">{g.rows.length} rolls</td><td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{fmtN(sumQty(g.rows))} {uom}</td><td className="px-2 py-1.5">{chip(gc)}</td><td /></tr>
                                    </tfoot>
                                </table>
                            </section>
                        );
                    })}
                </div>
            ))}

            {/* decide and receive — stays at the bottom of the screen */}
            <div className="sticky bottom-0 z-10 bg-white/95 backdrop-blur border border-indigo-200 rounded-xl p-3 shadow-lg space-y-2">
                {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
                {mixed.length > 0 && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        <p className="font-bold flex items-center gap-1"><AlertTriangle size={15} /> The rolls you are accepting mix dye lots</p>
                        {mixed.map(m => <p key={m.label} className="text-xs mt-0.5">{m.label}: {m.lots.map(l => `lot ${l.lot} — ${[l.now ? `${fmtN(l.now)} ${m.uom} now` : '', l.cutting ? `${fmtN(l.cutting)} ${m.uom} at cutting` : ''].filter(Boolean).join(', ')}`).join(' · ')}</p>)}
                        <label className="mt-1.5 flex items-center gap-2 font-semibold"><input type="checkbox" checked={acceptLots} onChange={e => setAcceptLots(e.target.checked)} /> I accept these lots together and will keep them apart in the lay.</label>
                        <p className="text-[11px] mt-0.5">Or refuse the other lot — then nothing is asked.</p>
                    </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm tabular-nums"><b>{decidedN}</b> of {all.length} checked · <span className="text-emerald-700 font-semibold">{acceptedIds.length} accepted{acceptedIds.length ? ` (${unitsText(acceptedIds.map(id => byId.get(id)))})` : ''}</span>{refusedIds.length > 0 && <span className="text-rose-700 font-semibold"> · {refusedIds.length} refused</span>}
                        {decidedN < all.length && <button type="button" onClick={() => setFilter('open')} className="ml-2 text-xs font-semibold text-indigo-700 underline">show the {all.length - decidedN} to check</button>}
                        {noReason.length > 0 && <span className="ml-2 text-xs font-semibold text-rose-700">{noReason.length} refused without a reason</span>}
                    </p>
                    <span className="ml-auto text-[11px] text-slate-500">{!ctx.saves_draft ? 'Checking is not saved until you receive (database migration 129).' : saveErr ? <span className="text-rose-700">{saveErr}</span> : saved ? `Checking saved ${when(saved.at)}` : 'Checking is saved as you go.'}</span>
                    {acceptedIds.length > 0 || decidedN < all.length
                        ? <PrimaryButton onClick={receive} busy={busy} disabled={busy || !ready}><PackageCheck size={15} /> Receive {acceptedIds.length} roll{acceptedIds.length === 1 ? '' : 's'}</PrimaryButton>
                        : <button type="button" onClick={() => setConfirmAll(true)} disabled={busy || !ready} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-bold disabled:opacity-50">Refuse the whole slip…</button>}
                </div>
                <p className="text-[11px] text-slate-500">Accepted rolls leave the store when you receive. Refused rolls stay in the store, held for the order.</p>
            </div>

            {ask && <RefuseDialog ask={ask} reasons={reasons} onClose={() => setAsk(null)} onRefuse={(r) => {
                lastRefusal.current = r;
                if (ask.scan) setScanRefuse(r); else setRolls(ask.ids, { status: 'REJECTED', ...r });
                setAsk(null);
            }} />}
            {confirmAll && (
                <Modal title={`Refuse every roll of ${s.issue_no}?`} onClose={() => setConfirmAll(false)}>
                    <div className="space-y-3 max-w-lg">
                        <p className="text-sm text-slate-700">All {all.length} rolls ({unitsText(pending)}) go back to the store's list, held for {s.order_no}; nothing comes to cutting. The store sees why each was refused.</p>
                        <div className="flex gap-2"><button type="button" onClick={receive} disabled={busy} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-bold disabled:opacity-50">Refuse the whole slip</button><SecondaryButton onClick={() => setConfirmAll(false)}>Back</SecondaryButton></div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
