// DTM needs of an order (3 Nov 2026): each garment colour's need, the real trim item matched to it, and in-house links. The trim
// store links stock that matches the fabric, the merchandiser or factory admin checks the shade and approves; approving makes the
// match and allocates. Otherwise the purchase manager's code on the PO makes the match (backend dtmMatch.js, dtmLinksController.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Search } from 'lucide-react';
import Modal from '../../shared/Modal';
import { planningApi } from '../api/planningApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const fmt = (v, uom) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: uom === 'pcs' ? 0 : 3 });
const STATUS = {
    PENDING: ['Waiting for approval', 'bg-amber-50 text-amber-800 border-amber-300'], APPROVED: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-300'],
    REJECTED: ['Rejected', 'bg-rose-50 text-rose-700 border-rose-300'], CANCELLED: ['Cancelled', 'bg-slate-50 text-slate-500 border-slate-300'],
};
const SOURCE = { PO: 'supplier code on PO', IN_HOUSE: 'in-house' };
const th = 'px-3 py-2';
const when = (ts) => (ts ? new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const colourText = (l) => (l.colours?.length ? l.colours.join(', ') : '');

// 15 Dec 2026 (owner: "on line item there is no mention of garment for which it was approved or even there is no option to revoke
// sent for approval or approved zipper"): what approving does, said before it is done — the garment colours, that the match stays
// for repeat orders of this fabric, and the other colours of the order that already get the same item (SO 0011: light grey linked
// to YKK CNC 156, the navy zipper).
// What approving allocates: the quantity asked, at most what is free now. A shortage doesn't stop the approval (2 Jan 2027, owner):
// the rest stays on the order to buy under the item's code.
const takes = (l) => (l.source_free == null ? l.qty : Math.min(l.qty, l.source_free));
const isShort = (l) => l.status === 'PENDING' && l.qty > 0 && takes(l) < l.qty;
const approveText = (l) => [
    `Approve? You have checked the shade against the fabric${l.dtm_reference ? ` (${l.dtm_reference})` : ''}.`,
    `${l.source_label} becomes the ${l.quality} for ${colourText(l) || 'this need'} garments on ${l.order_no}${isShort(l) ? `. Only ${fmt(takes(l), l.uom)} ${l.uom} is free: that is allocated, the other ${fmt(l.qty - takes(l), l.uom)} ${l.uom} is to buy` : l.qty > 0 ? `, and ${fmt(l.qty, l.uom)} ${l.uom} is allocated` : ` — nothing is allocated (no stock); the whole need is bought under this code`}.`,
    'The match stays for repeat orders of the same fabric.',
    l.also_used_for?.length ? `CAREFUL: ${l.source_label} is already the item for ${l.also_used_for.join(', ')} on this order. After approving, these colours share the same item.` : '',
].filter(Boolean).join('\n\n');
const rejectAsk = (l, run) => ({ title: 'Reject the link', hint: `${l.source_label} for ${l.quality}${colourText(l) ? ` (${colourText(l)} garments)` : ''}. The order then buys this need instead.`, label: 'Reason *', placeholder: 'e.g. shade too dark on the fabric', run });
// Clear (15 Dec 2026): the requisition share goes back to the need; refused while a PO holds it or stock is allocated / issued for it.
const clearAsk = (n, run) => ({ title: `Clear the match of ${n.colour}`, hint: `${n.matched_code} stops being the ${n.quality} for ${n.colour} garments${n.dtm_reference ? ` (${n.dtm_reference})` : ''}; the need goes back to "to match". What is on an open requisition for it moves back to the need on the same requisition. Refused while it is on a purchase order, or allocated or issued for this colour.`, label: 'Reason *', placeholder: 'e.g. wrong shade picked', run });

function ReasonModal({ ask, setAsk, error, busy }) {
    if (!ask) return null;
    return (
        <Modal title={ask.title} onClose={() => setAsk(null)}>
            <div className="space-y-3 w-[min(460px,92vw)]">
                <p className="text-sm text-slate-600">{ask.hint}</p>
                <Field label={ask.label}><input className={inputCls} autoFocus value={ask.reason || ''} onChange={e => setAsk({ ...ask, reason: e.target.value })} placeholder={ask.placeholder} /></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2">
                    <SecondaryButton onClick={() => setAsk(null)}>Back</SecondaryButton>
                    <PrimaryButton disabled={!String(ask.reason || '').trim() || busy} onClick={() => ask.run(String(ask.reason).trim())}>Confirm</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}
const clearedText = (n, r) => `Match cleared: ${n.colour} no longer uses ${r?.code || n.matched_code}.${r?.moved?.length ? ` Moved back to the DTM need: ${r.moved.join('; ')}.` : ''}`;

// On the Order BOM's trim line (15 Dec 2026): a link waiting for approval on the DTM need's line, a match on the real item's line —
// what, for which garment colours, who and when — with Approve / Reject / Cancel and Clear match there, as in the DTM needs panel.
export function DtmLineChips({ it, dtm, onDone }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [ask, setAsk] = useState(null);
    if (!dtm || it.kind !== 'TRIM') return null;
    const id = String(it.item_id);
    const waiting = dtm.links.filter(l => l.status === 'PENDING' && l.dtm_item_id === id);
    const matched = dtm.needs.filter(n => n.matched_item_id === id);
    if (!waiting.length && !matched.length) return null;
    const act = async (fn, msg) => {
        setBusy(true); setError('');
        try { const r = await fn(); setAsk(null); onDone?.(msg ? msg(r?.data) : ''); } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    const btn = 'text-[11px] font-bold hover:underline disabled:opacity-50 ml-2';
    return (
        <>
            {waiting.map(l => (
                <p key={l.id} className="mt-0.5 text-[11px] leading-snug">
                    <span className="inline-block font-black px-2 py-0.5 rounded border bg-violet-100 text-violet-900 border-violet-300">
                        Sent for DTM approval: {l.source_label} · {l.qty > 0 ? `${fmt(l.qty, l.uom)} ${l.uom} to allocate` : 'match only, buy all'}
                    </span>
                    <span className="block text-violet-900 mt-0.5">
                        for {colourText(l) || '—'} garments{l.dtm_reference ? ` (${l.dtm_reference})` : ''} · {l.requested_by_name || '—'}, {when(l.requested_at)}
                        {dtm.can_decide && <>
                            <button type="button" disabled={busy} className={`${btn} text-emerald-700`} onClick={() => { if (window.confirm(approveText(l))) act(() => planningApi.approveDtmLink(l.id), () => `Approved: ${l.source_label} for ${colourText(l)} garments.`); }}>Approve</button>
                            <button type="button" disabled={busy} className={`${btn} text-rose-700`} onClick={() => setAsk(rejectAsk(l, (reason) => act(() => planningApi.rejectDtmLink(l.id, reason), () => `Rejected: ${l.source_label} for ${colourText(l)} garments.`)))}>Reject</button>
                        </>}
                        {(dtm.can_decide || dtm.can_request) && <button type="button" disabled={busy} className={`${btn} text-slate-600`} onClick={() => { if (window.confirm(`Cancel the request? ${l.source_label} for ${colourText(l) || 'this need'} is no longer sent for approval; the need goes back to "to match".`)) act(() => planningApi.cancelDtmLink(l.id), () => `Request cancelled: ${l.source_label} for ${colourText(l)} garments.`); }}>Cancel request</button>}
                    </span>
                    {l.also_used_for?.length > 0 && <span className="block font-bold text-amber-800">Already the item for {l.also_used_for.join(', ')} on this order</span>}
                </p>
            ))}
            {matched.map(n => (
                <p key={n.stand_in_id} className="mt-0.5 text-[11px] leading-snug">
                    <span className="inline-block font-black px-2 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-300">Matched by DTM: {n.colour}{n.dtm_reference ? ` (${n.dtm_reference})` : ''}</span>
                    <span className="block text-slate-600 mt-0.5">
                        {n.quality} → {n.matched_code} · {SOURCE[n.source] || n.source || '—'}{n.matched_by_name ? ` · ${n.matched_by_name}` : ''}{n.matched_at ? `, ${when(n.matched_at)}` : ''}
                        {dtm.can_clear && <button type="button" disabled={busy} className={`${btn} text-rose-700`} onClick={() => setAsk(clearAsk(n, (reason) => act(() => planningApi.clearDtmMatch(n.stand_in_id, reason), (r) => clearedText(n, r))))}>Clear match</button>}
                    </span>
                </p>
            ))}
            {!ask && <ErrorBox text={error} />}
            <ReasonModal ask={ask} setAsk={setAsk} error={error} busy={busy} />
        </>
    );
}

export function DtmLinksPanel({ orderId, tick, onChanged, onLinks }) {
    const [d, setD] = useState(null);
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const [ask, setAsk] = useState(null);   // { title, hint, label, run(reason) }
    const [open, setOpen] = useState(false);   // folded until clicked; the header says what is waiting
    const load = useCallback(() => planningApi.dtmLinks(orderId).then(r => { setD(r.data); onLinks?.(r.data); }).catch(err => setError(apiError(err, 'Failed to load DTM needs.'))), [orderId]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [load, tick]);
    const act = async (id, fn) => {
        setBusy(id); setError('');
        try { await fn(); await load(); onChanged?.(); setAsk(null); } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(null); }
    };
    if (!d?.needs.length && !d?.links.length) return error ? <ErrorBox text={error} /> : null;
    const matched = d.needs.filter(n => n.matched_item_id).length;
    const units = [...new Set(d.needs.map(n => n.uom))];
    const waiting = d.links.filter(l => l.status === 'PENDING').length;
    return (
        <div className="bg-white border border-violet-200 rounded-xl mb-3 overflow-x-auto">
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full text-left flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 hover:bg-violet-50/50 rounded-xl">
                <ChevronRight size={16} className={`text-slate-400 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
                <span className="font-bold text-slate-800">DTM needs: {matched} of {d.needs.length} matched</span>
                {waiting > 0 && <span className="text-[11px] font-black px-2 py-0.5 rounded border bg-violet-100 text-violet-900 border-violet-300">{waiting} waiting for approval</span>}
            </button>
            {!open && <ErrorBox text={error} />}
            {open && <>
            <p className="px-4 pb-2 text-xs text-slate-500">Matched by the purchase manager's code or pick on the PO, or by in-house stock the store or purchase manager links and the merchandiser approves. A match stays for repeat orders of the same fabric.</p>
            <ErrorBox text={error} />
            {d.links.length > 0 && (
                <>
                    <p className="px-4 pt-1 pb-1 text-sm font-bold text-slate-700">In-house links</p>
                    <table className="w-full text-sm min-w-[860px]">
                        <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50">
                            <tr><th className={th}>Need</th><th className={th}>Garment colour</th><th className={th}>Stock item</th><th className={`${th} text-right`}>Asked to allocate</th><th className={th}>Status</th><th className={th}>By</th><th className={`${th} w-44`} /></tr>
                        </thead>
                        <tbody>
                            {d.links.map(l => (
                                <tr key={l.id} className="border-t border-slate-100 align-top">
                                    <td className={th}><span className="font-semibold text-slate-800">{l.quality}</span>{l.dtm_reference && <span className="block text-xs text-slate-500">{l.dtm_reference}</span>}</td>
                                    <td className={th}>{colourText(l) || '—'}</td>
                                    <td className={th}>{l.source_label}{l.note && <span className="block text-xs text-slate-500">{l.note}</span>}{l.also_used_for?.length > 0 && <span className="block text-xs font-bold text-amber-800">Already the item for {l.also_used_for.join(', ')} on this order</span>}</td>
                                    <td className={`${th} text-right tabular-nums whitespace-nowrap`}>{l.qty > 0 ? `${fmt(l.qty, l.uom)} ${l.uom}` : <span className="text-xs font-bold text-amber-800">Match only — buy all</span>}{isShort(l) && <span className="block text-xs font-bold text-amber-800">{fmt(takes(l), l.uom)} free — {fmt(l.qty - takes(l), l.uom)} to buy</span>}</td>
                                    <td className={th}><span className={`text-[11px] font-black px-2 py-0.5 rounded border ${STATUS[l.status][1]}`}>{STATUS[l.status][0]}</span>{l.decision_reason && <span className={`block text-xs mt-0.5 ${l.status === 'APPROVED' ? 'text-amber-800' : 'text-rose-700'}`}>{l.decision_reason}</span>}</td>
                                    <td className={`${th} text-xs text-slate-600`}>{l.requested_by_name || '—'}{l.requested_at && <span className="block text-slate-400">{when(l.requested_at)}</span>}{l.decided_by_name && <span className="block">{l.status === 'CANCELLED' ? 'cancelled by' : 'decided by'} {l.decided_by_name}</span>}</td>
                                    <td className={`${th} text-right whitespace-nowrap`}>
                                        {l.status === 'PENDING' && d.can_decide && <>
                                            <button type="button" disabled={busy === l.id} className="text-xs font-bold text-emerald-700 hover:underline mr-3 disabled:opacity-50" onClick={() => { if (window.confirm(approveText(l))) act(l.id, () => planningApi.approveDtmLink(l.id)); }}>Approve</button>
                                            <button type="button" disabled={busy === l.id} className="text-xs font-bold text-rose-700 hover:underline mr-3 disabled:opacity-50" onClick={() => setAsk(rejectAsk(l, (reason) => act(l.id, () => planningApi.rejectDtmLink(l.id, reason))))}>Reject</button>
                                        </>}
                                        {l.status === 'PENDING' && (d.can_decide || d.can_request) && <button type="button" disabled={busy === l.id} className="text-xs font-bold text-slate-600 hover:underline disabled:opacity-50" onClick={() => act(l.id, () => planningApi.cancelDtmLink(l.id))}>Cancel</button>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                            <td className={th} colSpan={3}>Total · {d.links.length} link(s){waiting ? ` · ${waiting} waiting` : ''}</td>
                            <td className={`${th} text-right tabular-nums whitespace-nowrap`} title="Waiting and approved links; rejected and cancelled are left out">{[...new Set(d.links.map(l => l.uom))].map(u => `${fmt(d.links.filter(l => l.uom === u && l.status !== 'REJECTED' && l.status !== 'CANCELLED').reduce((t, l) => t + l.qty, 0), u)} ${u}`).join(' + ')}</td>
                            <td colSpan={3} />
                        </tr></tfoot>
                    </table>
                    <p className="px-4 pt-3 pb-1 text-sm font-bold text-slate-700">All DTM needs</p>
                </>
            )}
            <table className="w-full text-sm min-w-[860px]">
                <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50">
                    <tr><th className={th}>Quality</th><th className={th}>Garment colour</th><th className={th}>Match to fabric</th><th className={`${th} text-right`}>Needed</th><th className={th}>Trim item</th><th className={`${th} w-24`} /></tr>
                </thead>
                <tbody>
                    {d.needs.map(n => (
                        <tr key={`${n.stand_in_id}-${n.colour}`} className="border-t border-slate-100 align-top">
                            <td className={`${th} font-semibold text-slate-800`}>{n.quality}</td>
                            <td className={th}>{n.colour}</td>
                            <td className={`${th} text-xs text-slate-600`}>{n.dtm_reference}</td>
                            <td className={`${th} text-right tabular-nums whitespace-nowrap`}>{fmt(n.required, n.uom)} {n.uom}</td>
                            <td className={th}>{n.matched_code ? <><b className="text-emerald-800">{n.matched_code}</b><span className="block text-xs text-slate-500">{SOURCE[n.source]}{n.matched_by_name ? ` · ${n.matched_by_name}` : ''}{n.matched_at ? `, ${when(n.matched_at)}` : ''}</span></> : <span className="text-amber-800 font-semibold">To match</span>}</td>
                            <td className={`${th} text-right`}>{n.matched_item_id && d.can_clear && <button type="button" disabled={busy === n.stand_in_id} className="text-xs font-bold text-slate-600 hover:underline disabled:opacity-50"
                                onClick={() => setAsk(clearAsk(n, (reason) => act(n.stand_in_id, () => planningApi.clearDtmMatch(n.stand_in_id, reason))))}>Clear</button>}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                    <td className={th} colSpan={3}>Total · {d.needs.length} need(s)</td>
                    <td className={`${th} text-right tabular-nums whitespace-nowrap`}>{units.map(u => `${fmt(d.needs.filter(n => n.uom === u).reduce((t, n) => t + n.required, 0), u)} ${u}`).join(' + ')}</td>
                    <td colSpan={2} />
                </tr></tfoot>
            </table>
            </>}
            <ReasonModal ask={ask} setAsk={setAsk} error={error} busy={busy != null} />
        </div>
    );
}

// The store or the purchase manager picks the item and how much to allocate. One need, one item: any balance is bought under the same code.
// 7 Dec 2026 (migration 115): items with no free stock are listed too — match only: nothing allocated, the whole need is bought under
// that item's code; whoever plans trims can raise the draft requisition in the same step (it moves to the item on approval).
// 22 Nov 2026: a search (every word typed must be in the name; "tkt120" finds "TKT 120") and same-quality items first (the server
// marks them: every word of the quality in the name). The picked item stays at the top even when the search hides it.
const squash = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const matches = (label, words) => { const l = String(label).toLowerCase(), sq = squash(label); return words.every(w => l.includes(w) || (squash(w) && sq.includes(squash(w)))); };

export function DtmLinkModal({ orderId, item, onClose, onDone }) {
    const [d, setD] = useState(null);
    const [sourceId, setSourceId] = useState('');
    const [qty, setQty] = useState('');
    const [note, setNote] = useState('');
    const [q, setQ] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [raise, setRaise] = useState(true);
    const [drafts, setDrafts] = useState(null);   // open requisitions the balance can go on (as the raise dialog)
    const [target, setTarget] = useState('new');
    const [sent, setSent] = useState(null);   // the answer after sending: { pr, pr_skipped }
    useEffect(() => {
        planningApi.dtmLinkSources({ order_id: orderId, item_id: item.item_id }).then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load the stock.')));
    }, [orderId, item.item_id]);
    // "it must ask which list" (owner, 7 Dec 2026): like the raise dialog — drafts and sent-back production requisitions, the one
    // already holding this order first, then the latest; default the first, else a new requisition.
    useEffect(() => {
        if (!d?.can_raise) return;
        Promise.all([planningApi.prs({ status: 'DRAFT' }), planningApi.prs({ status: 'REJECTED' })])
            .then(([a, b]) => {
                const has = (p) => (d.order_no && String(p.order_nos || '').includes(d.order_no) ? 1 : 0);
                const list = [...new Map([...a.data, ...b.data].map(p => [String(p.id), p])).values()].filter(p => p.purpose !== 'STORE')
                    .sort((x, y) => (has(y) - has(x)) || Number(y.id) - Number(x.id));
                setDrafts(list); setTarget(list.length ? String(list[0].id) : 'new');
            })
            .catch(() => { setDrafts([]); setTarget('new'); });
    }, [d]);
    const draftLabel = (p) => `${p.pr_no}${p.status === 'REJECTED' ? ' (sent back)' : ' (draft)'} · ${p.line_count} line${p.line_count === 1 ? '' : 's'}${p.order_nos ? ` · ${p.order_nos}` : ''}`;
    const noStock = d?.no_stock || [];
    const src = d?.sources.find(s => s.id === sourceId) || noStock.find(s => s.id === sourceId);
    const matchOnly = !!src && !(src.free > 0);
    const most = src ? Math.min(d.required, src.free) : 0;
    // pcs: whole pieces — the need can be fractional (1,680.64), so offer what can really be allocated
    const wholeMost = d?.item.uom === 'pcs' ? Math.floor(most + 1e-9) : most;
    const n = matchOnly ? 0 : Number(qty);
    const bad = !src || (!matchOnly && (!(n > 0) || n > most + 1e-9 || (d.item.uom === 'pcs' && !Number.isInteger(n))));
    const pick = (s) => { setSourceId(s.id); setQty(s.free > 0 ? String(d.item.uom === 'pcs' ? Math.floor(Math.min(d.required, s.free) + 1e-9) : Math.min(d.required, s.free)) : '0'); };
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = useMemo(() => (d?.sources || []).filter(s => matches(s.label, words)), [d, q]); // eslint-disable-line react-hooks/exhaustive-deps
    const shownNo = useMemo(() => noStock.filter(s => matches(s.label, words)), [d, q]); // eslint-disable-line react-hooks/exhaustive-deps
    const NO_CAP = 100;   // a long thread list: type to narrow it
    const hiddenPick = src && !shown.includes(src) && !shownNo.slice(0, NO_CAP).includes(src) ? src : null;
    const offerRaise = matchOnly && d?.can_raise && d?.to_raise > 0;
    const same = shown.filter(s => s.same_quality), other = shown.filter(s => !s.same_quality);
    const grouped = (d?.sources || []).some(s => s.same_quality);
    const qw = (d?.quality_words || []).join(' + ');
    const u = d?.item.uom;
    const total = (list) => list.reduce((t, s) => t + s.free, 0);
    const row = (s, tag, sub) => (
        <tr key={`${tag || ''}${s.id}`} className={`border-t border-slate-100 cursor-pointer ${sourceId === s.id ? 'bg-violet-50' : 'hover:bg-slate-50'}`} onClick={() => pick(s)}>
            <td className="px-3 py-2"><input type="radio" name="dtm-source" checked={sourceId === s.id} onChange={() => pick(s)} aria-label={s.label} /></td>
            <td className="px-3 py-2 font-semibold text-slate-800">{s.label}{tag && <span className="ml-2 text-[11px] font-black px-1.5 py-0.5 rounded border bg-violet-100 text-violet-900 border-violet-300">{tag}</span>}{sub && <span className="ml-2 text-[11px] font-bold px-1.5 py-0.5 rounded border bg-slate-50 text-slate-600 border-slate-300">{sub}</span>}</td>
            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{fmt(s.free, u)} {u}</td>
        </tr>
    );
    const head = (text, list) => (
        <tr className="border-t border-slate-200 bg-slate-50/70"><td colSpan={2} className="px-3 py-1.5 text-xs font-bold text-slate-600">{text} · {list.length}</td>
            <td className="px-3 py-1.5 text-right text-xs font-bold text-slate-500 tabular-nums whitespace-nowrap">{fmt(total(list), u)} {u}</td></tr>
    );
    return (
        <Modal title="Use in-house stock for this DTM need" onClose={onClose}>
            <div className="space-y-3 w-[min(760px,calc(100vw-6rem))]">
                <ErrorBox text={error} />
                {!d ? (!error && <Loading />) : <>
                    <p className="text-sm text-slate-700"><b>{item.label}</b>. Needed: <b>{fmt(d.required, u)} {u}</b>. The merchandiser checks the shade against the fabric. If there is not enough, the balance is bought under the same code.</p>
                    {(d.item.dtm_reference || d.item.colours?.length > 0) && (
                        <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm bg-violet-50/60 border border-violet-200 rounded-lg px-3 py-2">
                            {d.item.dtm_reference && <><span className="text-slate-500">Match to fabric</span><b className="text-slate-800">{d.item.dtm_reference}</b></>}
                            {d.item.colours?.length > 0 && <><span className="text-slate-500">Garment colour</span><b className="text-slate-800">{d.item.colours.join(', ')}</b></>}
                        </div>
                    )}
                    {sent ? (
                        <div className="space-y-2 text-sm">
                            <p className="font-bold text-emerald-800">Sent to the merchandiser for approval.</p>
                            {sent.pr && <p className="text-slate-700">This order's balance {sent.pr.added ? 'added to requisition' : 'raised on a new draft requisition'} <Link to={`/v3/planning/purchase-requisitions/${sent.pr.id}`} className="font-bold text-indigo-700 hover:underline">{sent.pr.pr_no}</Link>. Check the quantity and submit it; it moves to {src?.label} when the match is approved.</p>}
                            {sent.pr_skipped && <p className="text-amber-800">{sent.pr_skipped}</p>}
                            <div className="flex justify-end"><PrimaryButton onClick={onDone}>Done</PrimaryButton></div>
                        </div>
                    ) : <>
                    {d.sources.length === 0 && noStock.length === 0 ? <p className="text-sm text-slate-500 py-3">No item of this trim type and unit in the master. Add it under Trim items first.</p> : <>
                        <div className="relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input className={`${inputCls} pl-9`} value={q} onChange={e => setQ(e.target.value)} placeholder="Search brand, code, shade…" aria-label="Search stock" autoFocus />
                        </div>
                        <div className="max-h-[45vh] overflow-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-sm">
                                <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50 sticky top-0 z-10"><tr><th className="px-3 py-2 w-8" /><th className="px-3 py-2">Stock item</th><th className="px-3 py-2 text-right">Free</th></tr></thead>
                                <tbody>
                                    {hiddenPick && row(hiddenPick, 'Picked')}
                                    {grouped ? <>
                                        {same.length > 0 && head(`Same quality (name has ${qw})`, same)}
                                        {same.map(s => row(s))}
                                        {other.length > 0 && head(`Other ${d.item.type ? d.item.type.toLowerCase() : 'items'} of this unit`, other)}
                                        {other.map(s => row(s))}
                                    </> : shown.map(s => row(s))}
                                    {shownNo.length > 0 && head('No free stock — match only, the whole need is bought under its code', shownNo)}
                                    {shownNo.slice(0, NO_CAP).map(s => row(s, null, s.same_quality ? 'same quality' : null))}
                                    {shownNo.length > NO_CAP && <tr className="border-t border-slate-100"><td colSpan={3} className="px-3 py-2 text-center text-xs text-slate-500">{shownNo.length - NO_CAP} more with no stock — type to narrow the list.</td></tr>}
                                    {shown.length === 0 && shownNo.length === 0 && <tr className="border-t border-slate-100"><td colSpan={3} className="px-3 py-4 text-center text-slate-500">Nothing matches “{q.trim()}”. <button type="button" className="font-bold text-indigo-700 hover:underline" onClick={() => setQ('')}>Clear the search</button></td></tr>}
                                </tbody>
                                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 sticky bottom-0">
                                    <td /><td className="px-3 py-2">{(() => { const all = d.sources.length + noStock.length, now = shown.length + shownNo.length; return words.length ? `Showing ${now} of ${all} item(s)` : `Total ${all} item(s) · ${d.sources.length} with free stock`; })()}</td>
                                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{fmt(total(shown), u)} {u}</td>
                                </tr></tfoot>
                            </table>
                        </div>
                        {!grouped && qw && d.sources.length > 0 && <p className="text-xs text-slate-500">No item in stock is named with {qw}. Every {d.item.type ? d.item.type.toLowerCase() : 'item'} of this unit is listed; match by shade.</p>}
                        {!d.match_only && <p className="text-xs text-slate-500">Items with no stock can be matched once migration 115 has run.</p>}
                    </>}
                    <div className="grid grid-cols-2 gap-3">
                        {matchOnly ? (
                            <div className="text-sm bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                <b className="text-amber-900">Match only — nothing to allocate.</b>
                                <span className="block text-slate-700">{src.label} has no free stock. The whole need ({fmt(d.required, u)} {u}) is bought under its code once the merchandiser approves the shade.</span>
                            </div>
                        ) : (
                            <Field label={`Allocate (${u}) *`} hint={src ? `${src.label}: at most ${fmt(wholeMost, u)} ${u}.` : 'Choose the stock first.'}><input className={inputCls} type="number" min="0" step="any" value={qty} onChange={e => setQty(e.target.value)} /></Field>
                        )}
                        <Field label="Note"><input className={inputCls} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. rack B2, close to the fabric" /></Field>
                    </div>
                    {matchOnly && (offerRaise ? (
                        <div className="space-y-2">
                            <label className="flex items-start gap-2 text-sm text-slate-700">
                                <input type="checkbox" className="mt-0.5" checked={raise} onChange={e => setRaise(e.target.checked)} />
                                <span>Raise the <b>{fmt(d.to_raise, u)} {u}</b> this order still has to buy on a requisition now. You submit it after checking the quantity; it moves to {src.label} when the match is approved.</span>
                            </label>
                            {raise && (drafts === null ? <Loading /> : (
                                <Field label="Put it on">
                                    <select className={inputCls} value={target} onChange={e => setTarget(e.target.value)} aria-label="Requisition to put it on">
                                        {drafts.map(p => <option key={p.id} value={String(p.id)}>{draftLabel(p)}</option>)}
                                        <option value="new">New requisition</option>
                                    </select>
                                </Field>
                            ))}
                        </div>
                    ) : d.to_raise > 0 ? <p className="text-xs text-slate-500">{fmt(d.to_raise, u)} {u} is still to buy — the merchandiser or the trim store raises it from the buy list.</p>
                        : <p className="text-xs text-slate-500">This order's need is already on a requisition or PO — it moves to {src.label} when the match is approved.</p>)}
                    <div className="flex justify-end gap-2">
                        <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
                        <PrimaryButton busy={busy} disabled={busy || bad || (offerRaise && raise && drafts === null)} onClick={save}>{matchOnly ? (offerRaise && raise ? (target === 'new' ? 'Ask to match and raise requisition' : 'Ask to match and add to requisition') : 'Ask to match (buy all)') : 'Send for approval'}</PrimaryButton>
                    </div>
                    </>}
                </>}
            </div>
        </Modal>
    );
    async function save() {
        setBusy(true); setError('');
        try {
            const r = await planningApi.createDtmLink({ order_id: orderId, dtm_item_id: item.item_id, source_item_id: sourceId, qty: n, note: note.trim() || undefined, raise_pr: offerRaise && raise ? true : undefined, pr_id: offerRaise && raise && target !== 'new' ? target : undefined });
            if (r.data?.pr || r.data?.pr_skipped) { setSent(r.data); setBusy(false); } else onDone();
        }
        catch (err) { setError(apiError(err, 'Failed to link the stock.')); setBusy(false); }
    }
}

// One in-house link, on the Approvals page: the merchandiser decides right there, with everything needed to decide.
export function DtmLinkReview({ id, onClose, onDone }) {
    const [l, setL] = useState(null);
    const [reason, setReason] = useState(null);   // null: not rejecting
    const [done, setDone] = useState(null);   // approved with less than asked: say what is left to buy before closing
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { planningApi.dtmLink(id).then(r => setL(r.data)).catch(err => setError(apiError(err, 'Failed to load the request.'))); }, [id]);
    const act = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); onDone(); } catch (err) { setError(apiError(err, 'Failed.')); setBusy(false); }
    };
    const approve = async () => {
        setBusy(true); setError('');
        try { const { data } = await planningApi.approveDtmLink(l.id); if (data.short) { setDone(data); setBusy(false); } else onDone(); } catch (err) { setError(apiError(err, 'Failed.')); setBusy(false); }
    };
    const give = l ? takes(l) : 0;
    const buy = l ? Math.max(0, (l.required ?? l.qty) - give) : 0;
    if (done) return (
        <Modal title="Approved" onClose={onDone}>
            <div className="space-y-3 w-[min(560px,92vw)]">
                <p className="text-sm text-slate-700">{done.source_label} is now the {done.quality} for {l.colours.join(', ') || 'this need'} on {done.order_no}. <b>{fmt(done.allocated, done.uom)} {done.uom} allocated.</b></p>
                <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2"><b>{fmt(Math.max(0, (l.required ?? done.qty) - done.allocated), done.uom)} {done.uom} still to buy.</b> The store raises the requisition for it from <Link to={`/v3/planning/orders/${done.order_id}?tab=TRIM`} className="font-semibold text-indigo-700 hover:underline">the order's BOM</Link> or the buy list.</p>
                <div className="flex justify-end"><PrimaryButton onClick={onDone}>Close</PrimaryButton></div>
            </div>
        </Modal>
    );
    const row = (k, v) => <tr className="border-t border-slate-100 first:border-t-0"><td className="py-1.5 pr-4 text-slate-500 whitespace-nowrap align-top">{k}</td><td className="py-1.5 font-semibold text-slate-800">{v}</td></tr>;
    return (
        <Modal title="DTM from in-house stock" onClose={onClose}>
            <div className="space-y-3 w-[min(560px,92vw)]">
                <ErrorBox text={error} />
                {!l ? (!error && <Loading />) : <>
                    <table className="w-full text-sm"><tbody>
                        {row('Order', <Link to={`/v3/planning/orders/${l.order_id}?tab=TRIM`} className="text-indigo-700 hover:underline">{l.order_no}</Link>)}
                        {row('Quality', l.quality)}
                        {row('Garment colour', l.colours.join(', ') || '—')}
                        {row('Match to fabric', l.dtm_reference || '—')}
                        {row('Stock item', l.source_label)}
                        {row('Needed', `${fmt(l.required, l.uom)} ${l.uom}`)}
                        {row('Asked to allocate', l.qty > 0 ? `${fmt(l.qty, l.uom)} ${l.uom}` : 'Nothing — match only, the whole need is bought under this code')}
                        {row('Free stock of this item', `${fmt(l.source_free, l.uom)} ${l.uom}`)}
                        {row('Asked by', l.requested_by_name || '—')}
                        {l.note && row('Note', l.note)}
                    </tbody></table>
                    {l.status !== 'PENDING' ? <p className="text-sm font-bold text-slate-600">This request is already {l.status.toLowerCase()}.</p> : !l.can_decide ? <p className="text-sm text-slate-600">Waiting for the merchandiser or factory admin.</p> : reason === null ? (
                        <>
                            {isShort(l) && <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2"><b>{give > 0 ? `${fmt(give, l.uom)} ${l.uom} allocated now, ${fmt(buy, l.uom)} ${l.uom} to buy.` : `Nothing is free now: all ${fmt(buy, l.uom)} ${l.uom} to buy.`}</b> The shortage doesn't stop the approval; the store raises the requisition for the rest.</p>}
                            <p className="text-sm text-slate-600">Check the shade against the fabric first. Approving makes {l.source_label} the item for this fabric, on repeat orders too{l.qty > 0 ? `, and allocates ${isShort(l) ? 'what is free' : 'the quantity'} to this order. Any balance is bought under the same code.` : '. Nothing is allocated: the need, and any requisition already raised for it, move to this code to be bought.'}</p>
                            <div className="flex justify-end gap-2">
                                <SecondaryButton onClick={onClose}>Close</SecondaryButton>
                                <SecondaryButton disabled={busy} onClick={() => setReason('')}>Reject</SecondaryButton>
                                <PrimaryButton busy={busy} disabled={busy} onClick={approve}>Approve</PrimaryButton>
                            </div>
                        </>
                    ) : (
                        <>
                            <Field label="Why reject? *" hint="The order then buys this need instead."><input className={inputCls} autoFocus value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. shade too dark on the fabric" /></Field>
                            <div className="flex justify-end gap-2">
                                <SecondaryButton onClick={() => setReason(null)}>Back</SecondaryButton>
                                <PrimaryButton busy={busy} disabled={busy || !reason.trim()} onClick={() => act(() => planningApi.rejectDtmLink(l.id, reason))}>Reject</PrimaryButton>
                            </div>
                        </>
                    )}
                </>}
            </div>
        </Modal>
    );
}
