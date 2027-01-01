// One fabric or trim slip. Fabric (4 Nov 2026, custody): the store reviews a draft and submits it, can recall or cancel it until cutting
// has taken a roll. Since 17 Dec 2026 (migration 130) the slip is the store's set-aside list: the cutting manager picks rolls off it in
// visits (pickups, each with its note), the stock moving for those rolls only; the store or cutting closes it with rolls left, which
// stay in the store held for the order. Before migration 130: the cutting manager decides each roll (ReceiveRolls). Slip PDF, pick list, roll labels.
// A fabric slip is one table at every stage (SlipFabricTable, 2 Jan 2027): each fabric once, its lots and rolls inside it.
// Fabric left over comes back on a return slip. Trim slips open under Trim kits, read only: their custody is the kit's signature.
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, FileDown, ListChecks, Tag, Send, Undo2, Ban, Pencil, Lock } from 'lucide-react';
import { materialIssueApi } from '../api/materialIssueApi';
import { trimKitsApi } from '../api/trimKitsApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import ItemFilter, { itemMatcher } from '../production/ItemFilter';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { loadLetterhead } from '../components/letterhead';
import ReceiveRolls from './ReceiveRolls';
import SlipFabricTable from './SlipFabricTable';
import CloseSlipDialog from './CloseSlipDialog';
import { statusOf, slipRows, unitsText, when, fmtN, tookText, exportIssueSlip, exportPickList, exportRollLabels, exportPickupNote } from './issuePrint';

// a roll the slip still counts: not refused, not left in the store when the slip was closed
const isLive = (r) => r.status !== 'REJECTED' && r.status !== 'LEFT';
const ACTION = { DRAFT: 'Draft made', CHANGED: 'Draft changed', SUBMITTED: 'Submitted to cutting', RECALLED: 'Recalled', CANCELLED: 'Cancelled', RECEIVED: 'Received', REJECTED: 'Every roll refused', PICKUP: 'Picked up by cutting', CLOSED: 'Closed' };
const printPickup = async (id) => exportPickupNote((await materialIssueApi.getPickup(id)).data, await loadLetterhead());

export default function MaterialIssueSlipPage() {
    const { id } = useParams();
    const trimPath = /^\/v3\/trim-(kits|orders)\//.test(useLocation().pathname);   // trim slips: /v3/trim-orders/slips/:id (26 Nov 2026; /v3/trim-kits/slips/:id still opens)
    const [s, setS] = useState(null);
    const [perm, setPerm] = useState({});
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [ask, setAsk] = useState(null);               // 'cancel'
    const [closing, setClosing] = useState(false);
    const [reason, setReason] = useState('');
    const [fq, setFq] = useState('');        // trim slip: item search + trim type (26 Nov 2026, owner: "add search and trim type filter in … /v3/trim-orders/slips/264")
    const [ftype, setFtype] = useState('');
    const load = useCallback(() => (trimPath ? trimKitsApi.slip(id) : materialIssueApi.issue(id)).then(res => setS(res.data)).catch(err => setError(apiError(err, 'Failed to load the slip.'))), [id, trimPath]);
    useEffect(() => { load(); if (!trimPath) materialIssueApi.permissions().then(res => setPerm(res.data)).catch(() => {}); }, [load, trimPath]);
    const canReceive = Boolean(perm.receive) && s?.status === 'SUBMITTED';
    // whole rolls need a shade band before the slip goes to cutting (11 Dec 2026, migration 122)
    const noBand = (s?.planned || []).filter(p => p.status === 'PENDING' && p.shade_needed && !p.shade_group);
    if (!s) return <div>{error ? <ErrorBox text={error} /> : <Loading />}</div>;
    const isTrim = s.lines.some(l => l.kind === 'TRIM');
    if (isTrim && !trimPath) return <Navigate to={`/v3/trim-orders/slips/${id}`} replace />;

    const act = async (fn) => {
        setBusy(true); setError('');
        try { const res = await fn(); if (res?.data) setS(res.data); setAsk(null); setReason(''); } catch (err) {
            setError(apiError(err, 'Failed.'));
            load();
        } finally { setBusy(false); }
    };
    // the cutting manager receiving a fabric slip: its own panel — by fabric, dye lot and shade band (17 Dec 2026)
    const receiving = canReceive && !isTrim;
    const picking = receiving && Boolean(s.receive_context?.pickups);   // migration 130: pick in visits; before it, check and receive
    const allRows = slipRows(s);
    const tMatch = itemMatcher(fq, ftype);
    const tFiltering = isTrim && Boolean(fq.trim() || ftype);
    // a trim slip's list narrowed by the search / trim type
    const rows = tFiltering ? allRows.filter(tMatch) : allRows;
    const live = rows.filter(isLive);
    const noteOf = (r) => (r.returned_qty > 0 ? `${fmtN(r.returned_qty)} returned` : '');
    const mine = Boolean(perm.issue) && !isTrim;
    const b = statusOf(s);
    const taken = s.taken_rolls || 0;
    const gateShut = s.status === 'DRAFT' && s.cutting_gate && !s.cutting_gate.allowed;   // a draft that can't go to cutting says so first (18 Dec 2026)
    const canClose = !isTrim && s.status === 'SUBMITTED' && (perm.receive || perm.issue) && Boolean(s.receive_context?.pickups) && (s.pending_rolls || 0) > 0;
    const pick = picking && (s.pending_rolls || 0) > 0;
    const oldReceive = receiving && !picking;   // before migration 130: check and receive roll by roll
    const note = `${isTrim ? 'mb-2 py-2' : 'mb-1.5 py-1.5'} text-sm rounded-lg border px-3`;
    const notes = (
        <>
            {s.gate_override && <p className={`${note} border-rose-200 bg-rose-50 text-rose-800`}><b>Cutting gate released</b>{s.gate_released_by ? ` by ${s.gate_released_by}` : ''}{s.gate_release_reason ? `: ${s.gate_release_reason}` : ' (order not fully allocated)'}.</p>}
            {s.mixed_lots && <p className={`${note} border-amber-200 bg-amber-50 text-amber-900`}>{s.status === 'SUBMITTED' ? <><b>The store's note on dye lots:</b> {s.lot_reason || '—'}. Keep lots apart in the lay.</> : <><b>Mixed dye lots:</b> {s.lot_reason || 'the rolls taken mix lots'}{s.lots_accepted_by_name ? ` · accepted by ${s.lots_accepted_by_name}` : ''}. Keep lots apart in the lay.</>}</p>}
            {s.backdate_reason && <p className={`${note} border-amber-200 bg-amber-50 text-amber-900`}><b>Dated in the past:</b> {s.backdate_reason}</p>}
            {s.notes && <p className={`${note} border-slate-200 bg-slate-50`}><b>Note:</b> {s.notes}</p>}
            {s.close_reason && <p className={`${note} border-slate-200 bg-slate-50`}><b>Closed</b> by {s.closed_by_name || '—'} on {when(s.closed_at)}: {s.close_reason}{s.left_rolls ? ` · ${s.left_rolls} roll${s.left_rolls === 1 ? '' : 's'} left in the store, held for the order` : ''}.</p>}
            {s.status === 'CANCELLED' && !s.close_reason && <p className={`${note} border-slate-200 bg-slate-50`}><b>Cancelled</b> by {s.cancelled_by_name || '—'} on {when(s.cancelled_at)}: {s.cancel_reason}</p>}
        </>
    );
    // what has happened to the slip: pickups and history side by side, returns above them
    const records = (
        <>
            {s.returns.length > 0 && <div className="bg-white border border-slate-200 rounded-xl p-4 mb-3"><p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">Returns</p>{s.returns.map(r => <p key={r.id} className="text-sm"><span className="text-xs text-slate-400 mr-2">{when(r.created_at)}</span>Line {r.line_no}: {fmtN(r.qty)} back{r.user_name ? ` · ${r.user_name}` : ''} — {r.reason}</p>)}</div>}
            <div className={`grid grid-cols-1 gap-3 mb-3 items-start ${s.pickups?.length && s.history?.length ? 'xl:grid-cols-2' : ''}`}>
            {s.pickups?.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <p className="px-4 pt-3 text-xs font-black uppercase tracking-wider text-slate-500">Picked up by cutting</p>
                    <table className="w-full text-sm min-w-[480px] mt-1">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2">Pickup</th><th className="px-3 py-2">Taken by</th><th className="px-3 py-2 text-right">Rolls</th><th className="px-3 py-2 text-right">Quantity</th><th /></tr></thead>
                        <tbody>{s.pickups.map(k => <tr key={k.id} className="border-t border-slate-100"><td className="px-3 py-2 font-semibold whitespace-nowrap">{k.pickup_no}{k.note && <span className="block text-xs font-normal text-slate-600 whitespace-normal">{k.note}</span>}</td><td className="px-3 py-2 text-xs">{k.picked_by_name || '—'}<span className="block text-slate-500">{when(k.picked_at)}</span></td><td className="px-3 py-2 text-right tabular-nums">{k.rolls}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(k.units)}</td><td className="px-3 py-2 text-right"><button type="button" onClick={() => printPickup(k.id).catch(err => setError(apiError(err, 'The pickup note could not be made.')))} className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap">Note PDF</button></td></tr>)}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className="px-3 py-2" colSpan={2}>Total · {s.pickups.length} pickup{s.pickups.length === 1 ? '' : 's'}</td><td className="px-3 py-2 text-right tabular-nums">{s.pickups.reduce((a, k) => a + k.rolls, 0)}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(s.pickups.flatMap(k => k.units))}</td><td /></tr></tfoot>
                    </table>
                </div>
            )}
            {s.history?.length > 0 && <div className="bg-white border border-slate-200 rounded-xl p-4"><p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">History</p>{s.history.map(h => <p key={h.id} className="text-sm py-0.5"><span className="text-xs text-slate-400 mr-2">{when(h.created_at)}</span><b>{ACTION[h.action] || h.action}</b>{h.user_name ? ` · ${h.user_name}` : ''}{h.reason ? ` · ${h.reason}` : ''}{h.detail ? ` · ${h.detail}` : ''}</p>)}</div>}
            </div>
        </>
    );
    return (
        <div>
            <Link to={isTrim ? '/v3/trim-orders?tab=slips' : '/v3/material-issue?tab=slips'} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-indigo-600 mb-3"><ArrowLeft size={15} /> {isTrim ? 'Trim slips' : 'Fabric slips'}</Link>
            <div className="flex flex-wrap items-center gap-3 mb-3">
                <h1 className="text-2xl font-black text-slate-900">{s.issue_no}</h1>
                <span className={`text-xs font-black px-2 py-1 rounded border ${b.cls || ''}`}>{b.label || s.status}</span>
                <span className="ml-auto flex flex-wrap gap-2">
                    {canClose && <SecondaryButton onClick={() => setClosing(true)} disabled={busy} title="The rolls not taken stay in the store, held for the order"><Lock size={14} /> Close slip…</SecondaryButton>}
                    <SecondaryButton onClick={async () => exportIssueSlip(s, await loadLetterhead())}><FileDown size={14} /> Slip PDF</SecondaryButton>
                    {!isTrim && (s.status === 'DRAFT' || s.status === 'SUBMITTED') && <SecondaryButton onClick={async () => exportPickList(s, await loadLetterhead())}><ListChecks size={14} /> Pick list</SecondaryButton>}
                    {!isTrim && rows.some(r => r.code) && <SecondaryButton onClick={() => exportRollLabels(s)}><Tag size={14} /> Roll labels</SecondaryButton>}
                </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div><p className="text-xs font-bold text-slate-500">Order</p><Link to={`/v3/planning/orders/${s.order_id}`} className="font-semibold text-indigo-700 hover:underline">{s.order_no}</Link><span className="block text-xs text-slate-500">{s.customer_name}{s.cut_batch_code ? ` · batch ${s.cut_batch_code}` : ''}</span></div>
                <div><p className="text-xs font-bold text-slate-500">Goes to</p><span className="font-semibold">{s.stage}</span>{s.sample_request_id && <Link to={`/v3/samples/${s.sample_request_id}`} className="block text-xs font-bold text-violet-700 hover:underline">sample {s.sample_request_no} — handed over by the store</Link>}<span className="block text-xs text-slate-500">dated {fmtDate(s.issue_date)}</span></div>
                <div><p className="text-xs font-bold text-slate-500">{s.submitted_at ? 'Submitted by' : 'Prepared by'}</p><span className="font-semibold">{s.submitted_by_name || s.issued_by_name || '—'}</span><span className="block text-xs text-slate-500">{s.submitted_at ? when(s.submitted_at) : `${when(s.created_at)} · not sent yet`}</span></div>
                <div><p className="text-xs font-bold text-slate-500">{s.status === 'DRAFT' ? 'Cutting' : s.pickups?.length ? 'Taken by cutting' : s.status === 'REJECTED' ? 'Refused by' : 'Received by'}</p><span className="font-semibold">{s.status === 'DRAFT' ? '—' : s.pickups?.length ? [...new Set(s.pickups.map(k => k.picked_by_name).filter(Boolean))].join(', ') || '—' : s.status === 'RECEIVED' || s.status === 'REJECTED' ? (s.received_by_name || s.received_by) : '—'}</span><span className="block text-xs text-slate-500">{s.status === 'DRAFT' ? 'told when the slip is submitted' : s.pickups?.length ? `${s.pickups.length} pickup${s.pickups.length === 1 ? '' : 's'}${s.received_at ? ` · last ${when(s.received_at)}` : ''}` : s.received_at ? `${when(s.received_at)} · took ${tookText(s.submitted_at, s.received_at)}` : ''}</span></div>
            </div>
            {(isTrim || oldReceive) && notes}
            {mine && (s.status === 'DRAFT' || (s.status === 'SUBMITTED' && !taken)) && (
                <div className={`bg-white border rounded-xl px-4 py-3 mb-3 ${s.status === 'DRAFT' ? 'border-indigo-200' : 'border-slate-200'}`}>
                    {gateShut && (
                        <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
                            <p><b>Cutting gate closed — this slip can't go to cutting yet.</b> {s.cutting_gate.reason}{s.cutting_gate.fabric_short || s.cutting_gate.trims_short ? ` (${[s.cutting_gate.fabric_short ? `${s.cutting_gate.fabric_short} fabric` : '', s.cutting_gate.trims_short ? `${s.cutting_gate.trims_short} trim` : ''].filter(Boolean).join(', ')} not allocated)` : ''}</p>
                            <p className="text-xs mt-0.5">Allocate the missing materials, or ask the merchandiser / factory admin to release the order for cutting. <Link to={`/v3/planning/orders/${s.order_id}`} className="font-semibold underline">Order readiness →</Link></p>
                        </div>
                    )}
                    {s.status === 'DRAFT' && s.cutting_gate?.allowed && !s.cutting_gate.ready && <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><b>Cutting gate released</b>{s.cutting_gate.override?.by_name ? ` by ${s.cutting_gate.override.by_name}` : ''}: {s.cutting_gate.override?.reason || s.cutting_gate.reason} — the slip can be submitted; it will say so.</p>}
                    <div className="flex flex-wrap items-center gap-2">
                        {s.status === 'DRAFT' && <PrimaryButton onClick={() => act(() => materialIssueApi.submit(id, {}))} busy={busy} disabled={busy || noBand.length > 0 || gateShut} title={gateShut ? 'The cutting gate is closed' : noBand.length ? 'Enter the shade bands first' : ''}><Send size={15} /> Submit to cutting</PrimaryButton>}
                        {s.status === 'DRAFT' && noBand.length > 0 && <span className="text-sm text-amber-800">{noBand.length} roll{noBand.length === 1 ? '' : 's'} without a shade band ({noBand.slice(0, 8).map(p => p.roll_no).join(', ')}{noBand.length > 8 ? ' …' : ''}) — <Link to={`/v3/material-issue/orders/${s.order_id}`} className="font-semibold underline">enter the bands</Link>; the slip goes to cutting once every roll has one.</span>}
                        {s.status === 'DRAFT' && <Link to={`/v3/material-issue/orders/${s.order_id}`} className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"><Pencil size={14} /> Change rolls</Link>}
                        {s.status === 'SUBMITTED' && <SecondaryButton onClick={() => act(() => materialIssueApi.recall(id))} disabled={busy}><Undo2 size={14} /> Recall to draft</SecondaryButton>}
                        <SecondaryButton onClick={() => { setReason(''); setAsk('cancel'); }} disabled={busy}><Ban size={14} /> Cancel slip</SecondaryButton>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{s.status === 'DRAFT' ? 'Check the rolls below — take any off here, or Change rolls to add. Once submitted they are set aside for cutting and the cutting manager is told; a roll leaves the store only when cutting picks it.' : 'Set aside and waiting for the cutting manager. Recall it to change it.'}</p>
                    {ask && (
                        <div className="mt-3 border-t border-slate-100 pt-3 space-y-2">
                            <Field label="Reason for cancelling *" hint="The number stays, marked cancelled."><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
                            <div className="flex gap-2">
                                <PrimaryButton busy={busy} disabled={busy || !reason.trim()} onClick={() => act(() => materialIssueApi.cancel(id, reason))}>Cancel the slip</PrimaryButton>
                                <SecondaryButton onClick={() => setAsk(null)}>Back</SecondaryButton>
                            </div>
                        </div>
                    )}
                </div>
            )}
            <ErrorBox text={error} />
            {oldReceive && <p className="my-2 text-sm font-semibold text-slate-700">Check the rolls: accept or refuse a lot or a whole fabric at once, or roll by roll — scan a label to accept it.</p>}
            {oldReceive && <ReceiveRolls key={s.id} s={s} onReceived={(d) => { setS(d); setError(''); }} />}
            {oldReceive && records}
            {!isTrim && !oldReceive && (
                <SlipFabricTable key={`${s.id}|${s.status}|${s.planned?.length || 0}|${s.pending_rolls || 0}|${pick}|${mine}`} s={s} pick={pick} canEdit={mine && s.status === 'DRAFT'} notes={notes}
                    toolbarNote={pick ? <>Tick the rolls you take now, then hand them to cutting. The rest wait for your next visit. <Link to={`/v3/material-issue/receive/${s.order_id}`} className="font-semibold text-indigo-700 hover:underline">Pick across every slip of {s.order_no} →</Link></> : null}
                    onChanged={(d) => { setS(d); setError(''); }}
                    onPicked={async (res) => { setError(''); await load(); exportPickupNote(res.pickup, await loadLetterhead()).catch(() => {}); }}>
                    {s.status === 'RECEIVED' && <p className="mb-3 text-xs text-slate-500">Fabric left over comes back on a <Link to="/v3/material-returns" className="font-semibold text-indigo-700 hover:underline">return slip</Link>: the cutting manager drafts it, the fabric store receives it.</p>}
                    {records}
                </SlipFabricTable>
            )}
            {isTrim && <div className="mt-2"><ItemFilter q={fq} setQ={setFq} type={ftype} setType={setFtype} types={[...new Set(allRows.map(r => r.type_name).filter(Boolean))].sort((a, b) => a.localeCompare(b))} shown={rows.length} total={allRows.length} /></div>}
            {isTrim && <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3 mt-2">
                <table className="w-full text-sm min-w-[720px]">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2 w-10">#</th><th className="px-3 py-2">Trim type</th><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Quantity</th><th className="px-3 py-2">Note</th></tr></thead>
                    <tbody>
                        {rows.map((r, i) => (
                            <tr key={r.code || i} className="border-t border-slate-100">
                                <td className="px-3 py-2 text-xs tabular-nums text-slate-500">{r.line_no}</td><td className="px-3 py-2 text-xs whitespace-nowrap">{r.type_name || '—'}</td><td className="px-3 py-2">{r.label}</td>
                                <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">{fmtN(r.qty)} {r.uom}{r.returned_qty > 0 && <span className="block text-[11px] font-normal text-slate-500">{fmtN(r.returned_qty)} returned</span>}</td>
                                <td className="px-3 py-2"><span className="text-xs font-bold text-slate-600">{noteOf(r)}</span></td>
                            </tr>
                        ))}
                    </tbody>
                    {tFiltering && !rows.length && <tbody><tr><td colSpan={5} className="px-3 py-4 text-center text-sm text-slate-400">No item on this slip matches.</td></tr></tbody>}
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className="px-3 py-2" colSpan={3}>{tFiltering ? <span className="text-indigo-700">Showing {rows.length} of {allRows.length} · </span> : null}Total · {live.length} item{live.length === 1 ? '' : 's'}{rows.length > live.length ? ` (${rows.length - live.length} not taken, not counted)` : ''}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(live)}</td><td /></tr></tfoot>
                </table>
            </div>}
            {closing && <CloseSlipDialog slip={{ id: s.id, issue_no: s.issue_no, pending: s.pending_rolls, taken }} onClose={() => setClosing(false)} onClosed={(d) => { setClosing(false); setS(d); setError(''); }} />}
            {isTrim && records}
        </div>
    );
}
