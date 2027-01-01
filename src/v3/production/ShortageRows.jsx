// Shortage requests as a list (30 Dec 2026, migration 140) — the shortages page and the trim order page show the same rows
// and actions. Office screens: a table with every column and a total. Tablet (cards): one card per request.
// Values come only to the roles that see prices (the API leaves them out for the floor and the stores).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../shared/Modal';
import { trimShortagesApi } from '../api/trimShortagesApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox } from '../components/ui';
import { SHORTAGE_REASON, SHORTAGE_STEP, qty } from './trimKitShared';

const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const money = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const amount = (r, q = r.qty, u = r.units) => (u ? `${qty(u)} ${r.purchase_uom} = ${qty(q, r.uom)} ${r.uom}` : `${qty(q, r.uom)} ${r.uom}`);
const Step = ({ r }) => { const s = SHORTAGE_STEP[r.step] || SHORTAGE_STEP.STORE; return <span className={`inline-block text-[11px] font-black px-2 py-0.5 rounded border whitespace-nowrap ${s.cls}`}>{s.label}</span>; };
const btn = 'text-xs font-bold px-2 py-1 rounded border whitespace-nowrap';

// perm: GET /trim-shortages/permissions; me: the user's id; onDone() after an action; cards: tablet cards; hideOrder: on the trim order page.
export default function ShortageRows({ rows, perm, me, onDone, cards = false, hideOrder = false }) {
    const [ask, setAsk] = useState(null);   // { row, kind: grant | refuse | withdraw, n, text }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const priced = rows.some(r => r.value !== undefined);
    const mine = (r) => String(r.requested_by_user_id) === String(me);
    const waiting = (r) => ['STORE', 'MERCHANDISER'].includes(r.status);
    const decides = (r) => waiting(r) && !mine(r) && (r.status === 'STORE' ? perm?.store : perm?.approve);
    const open = (row, kind) => { setError(''); setAsk({ row, kind, n: String(row.units ?? row.qty), text: '' }); };
    const act = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); setAsk(null); if (onDone) await onDone(); } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    const save = () => act(() => {
        const { row, kind, n, text } = ask;
        if (kind === 'grant') return trimShortagesApi.grant(row.id, { ...(row.units ? { units: Number(n) } : { qty: Number(n) }), note: text.trim() || undefined });
        return kind === 'refuse' ? trimShortagesApi.refuse(row.id, text.trim()) : trimShortagesApi.withdraw(row.id, text.trim() || undefined);
    });
    const asked = ask ? Number(ask.row.units ?? ask.row.qty) : 0;
    const given = ask ? Number(ask.n) : 0;
    const badGrant = ask?.kind === 'grant' && (!(given > 0) || given > asked || (given < asked && !ask.text.trim()));

    const actions = (r) => (
        <span className="inline-flex flex-wrap gap-1.5">
            {decides(r) && <button type="button" className={`${btn} border-emerald-300 text-emerald-800 hover:bg-emerald-50`} onClick={() => open(r, 'grant')}>{r.status === 'STORE' ? 'Give…' : 'Approve…'}</button>}
            {decides(r) && <button type="button" className={`${btn} border-rose-300 text-rose-800 hover:bg-rose-50`} onClick={() => open(r, 'refuse')}>Refuse…</button>}
            {waiting(r) && mine(r) && <button type="button" className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`} onClick={() => open(r, 'withdraw')}>Withdraw…</button>}
            {perm?.approve && r.reason === 'BOM_LOW' && !r.bom_seen_at && r.status !== 'WITHDRAWN' && !waiting(r) && <button type="button" disabled={busy} className={`${btn} border-violet-300 text-violet-800 hover:bg-violet-50`} onClick={() => act(() => trimShortagesApi.bomSeen(r.id))}>BOM noted</button>}
        </span>
    );
    const freeShort = (r) => ['STORE', 'MERCHANDISER', 'TO_PREPARE'].includes(r.step) && r.free + 1e-9 < r.qty;
    const story = (r) => (
        <>
            {r.kits && <span className="block">kit {r.kits}</span>}
            {r.decided_by_name && <span className="block text-slate-500">{r.status === 'REFUSED' ? 'refused' : r.status === 'WITHDRAWN' ? 'withdrawn' : 'granted'} by {r.decided_by_name} · {when(r.decided_at)}</span>}
            {r.decision_note && <span className="block italic text-slate-600">{r.decision_note}</span>}
        </>
    );

    return (
        <>
            {!ask && <ErrorBox text={error} />}
            {cards ? (
                <div className="space-y-2">{rows.map(r => (
                    <div key={r.id} className="bg-white border-2 border-slate-200 rounded-xl px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2"><Step r={r} />{!hideOrder && <span className="font-black text-slate-900">#{r.floor_no} <span className="font-semibold text-slate-500">{r.batch_code}</span></span>}<span className="ml-auto text-xs text-slate-500">{when(r.requested_at)}</span></div>
                        <div className="mt-1 flex items-start gap-3"><p className="min-w-0 flex-1 font-semibold text-slate-800">{r.label}<span className="block text-sm font-normal text-slate-500">{SHORTAGE_REASON[r.reason]} · {r.production_line_name}{r.note ? ` · ${r.note}` : ''}</span></p>
                            <p className="text-lg font-black tabular-nums text-slate-900 whitespace-nowrap">{amount(r)}</p></div>
                        <div className="mt-1 flex items-end gap-3 text-sm"><div className="flex-1 min-w-0">{r.asked_qty > r.qty && <span className="block text-amber-800">{qty(r.asked_qty, r.uom)} {r.uom} asked</span>}{story(r)}</div>{actions(r)}</div>
                    </div>
                ))}
                    {rows.length > 0 && <p className="px-1 text-sm font-bold text-slate-600">Total · {rows.length} request{rows.length === 1 ? '' : 's'} · {rows.filter(waiting).length} waiting</p>}</div>
            ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1100px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                            {!hideOrder && <th className="px-3 py-2">Batch</th>}<th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Short</th><th className="px-3 py-2">Why · line</th>
                            {priced && <><th className="px-3 py-2 text-right">Value</th><th className="px-3 py-2 text-right" title="The batch's running total when this was asked, this request included">Batch total</th></>}
                            <th className="px-3 py-2 text-right" title="In the store and not reserved for any order">Free stock</th><th className="px-3 py-2">Asked by</th><th className="px-3 py-2">Status</th>
                        </tr></thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={12} className="px-4 py-8 text-center text-slate-400">Nothing here.</td></tr>}
                            {rows.map(r => (
                                <tr key={r.id} className="border-t border-slate-100 align-top">
                                    {!hideOrder && <td className="px-3 py-2 min-w-[170px] max-w-[210px]"><Link to={`/v3/trim-orders/${r.trim_order_id}`} className="font-black text-indigo-700 hover:underline">#{r.floor_no}</Link><span className="block text-xs font-semibold text-slate-600">{r.batch_code}</span><span className="block text-xs text-slate-500">{r.customer_name}</span><span className="block text-xs text-slate-400">{r.trim_order_no}</span></td>}
                                    <td className="px-3 py-2 min-w-[180px]"><span className="font-semibold text-slate-800">{r.label}</span><span className="block text-xs text-slate-500">{r.type_name}</span></td>
                                    <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">{amount(r)}{r.asked_qty > r.qty && <span className="block text-xs font-normal text-amber-800">{qty(r.asked_qty, r.uom)} asked</span>}</td>
                                    <td className="px-3 py-2 text-xs min-w-[140px] max-w-[220px]"><b className={r.reason === 'BOM_LOW' ? 'text-violet-800' : ''}>{SHORTAGE_REASON[r.reason]}</b> · {r.production_line_name}{r.note && <span className="block italic text-slate-600">{r.note}</span>}{r.reason === 'BOM_LOW' && r.bom_seen_at && <span className="block text-slate-500">BOM noted by {r.bom_seen_by_name}</span>}</td>
                                    {priced && <><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{r.value == null ? <span className="text-amber-800">no rate</span> : money(r.value)}{r.rate != null && <span className="block text-xs text-slate-500">₹{Number(r.rate).toLocaleString('en-IN', { maximumFractionDigits: 4 })} a {r.uom}</span>}</td>
                                        <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${r.needs_approval ? 'font-bold' : ''}`}>{r.batch_total == null ? '—' : money(r.batch_total)}<span className="block text-xs font-normal text-slate-500">limit {money(r.limit_value)}</span></td></>}
                                    <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${freeShort(r) ? 'font-bold text-rose-700' : ''}`}>{qty(r.free, r.uom)} {r.uom}</td>
                                    <td className="px-3 py-2 text-xs min-w-[110px]">{r.requested_by_name || '—'}<span className="block text-slate-500">{when(r.requested_at)}</span></td>
                                    <td className="px-3 py-2 text-xs"><Step r={r} />{story(r)}<span className="block mt-1">{actions(r)}</span></td>
                                </tr>
                            ))}
                        </tbody>
                        {rows.length > 0 && <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-700"><td className="px-3 py-2" colSpan={hideOrder ? 3 : 4}>Total · {rows.length} request{rows.length === 1 ? '' : 's'} · {rows.filter(waiting).length} waiting for a decision</td>
                            {priced && <><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{money(rows.filter(r => !['REFUSED', 'WITHDRAWN'].includes(r.status)).reduce((a, r) => a + (r.value || 0), 0))}</td><td className="px-3 py-2 text-xs font-normal text-slate-500">refused and withdrawn left out</td></>}
                            <td colSpan={3} /></tr></tfoot>}
                    </table>
                </div>
            )}
            {ask && (
                <Modal title={{ grant: ask.row.status === 'STORE' ? 'Give the shortage' : 'Approve the shortage', refuse: 'Refuse the shortage', withdraw: 'Withdraw the request' }[ask.kind]} onClose={() => setAsk(null)}>
                    <div className="space-y-3 w-[min(560px,88vw)]">
                        <p className="text-sm text-slate-700"><b>{ask.row.label}</b> — {amount(ask.row)} for batch <b>#{ask.row.floor_no}</b>, {SHORTAGE_REASON[ask.row.reason].replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())} at {ask.row.production_line_name}{ask.row.note ? `: ${ask.row.note}` : ''}.</p>
                        {ask.kind === 'grant' && <>
                            <p className="text-sm text-slate-600">It goes on the trim order as free stock; the store hands it in a kit and the line loader signs — only then the stock moves.</p>
                            <p className={`text-sm ${ask.row.free + 1e-9 < ask.row.qty ? 'font-bold text-rose-700' : 'text-slate-600'}`}>Free stock now (not reserved for any order): {qty(ask.row.free, ask.row.uom)} {ask.row.uom}{ask.row.free + 1e-9 < ask.row.qty ? ' — what is missing waits in Pending to fulfil until stock is free. Nothing is bought by itself.' : ''}</p>
                            <Field label={`Quantity (${ask.row.units ? ask.row.purchase_uom : ask.row.uom}) *`} hint="As asked, or less."><input className={inputCls} type="number" min="0" max={asked} step={ask.row.units || ask.row.uom === 'pcs' ? 1 : 'any'} value={ask.n} onChange={e => setAsk({ ...ask, n: e.target.value })} /></Field>
                        </>}
                        <Field label={{ grant: given < asked ? 'Why less than asked *' : 'Note (optional)', refuse: 'Reason *', withdraw: 'Note (optional)' }[ask.kind]}>
                            <input className={inputCls} value={ask.text} maxLength={500} autoFocus={ask.kind !== 'grant'} onChange={e => setAsk({ ...ask, text: e.target.value })} placeholder={ask.kind === 'withdraw' ? 'e.g. found in the line' : ''} /></Field>
                        <ErrorBox text={error} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setAsk(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy || badGrant || (ask.kind === 'refuse' && !ask.text.trim())} onClick={save}>{{ grant: ask.row.status === 'STORE' ? 'Give' : 'Approve', refuse: 'Refuse', withdraw: 'Withdraw' }[ask.kind]}</PrimaryButton></div>
                    </div>
                </Modal>
            )}
        </>
    );
}
