// One fabric or trim slip. Fabric (4 Nov 2026, custody): the store reviews a draft and submits it, can recall or cancel it until cutting
// has taken a roll. Since 17 Dec 2026 (migration 130) the slip is the store's set-aside list: the cutting manager picks rolls off it in
// visits (pickups, each with its note), the stock moving for those rolls only; the store or cutting closes it with rolls left, which
// stay in the store held for the order. Before migration 130: the cutting manager decides each roll (ReceiveRolls). Slip PDF, pick list, roll labels.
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
import PickRolls from './PickRolls';
import CloseSlipDialog from './CloseSlipDialog';
import SlipRolls from './SlipRolls';
import { statusOf, slipRows, groupByType, coloursText, unitsText, when, fmtN, tookText, exportIssueSlip, exportPickList, exportRollLabels, exportPickupNote } from './issuePrint';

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
    // a trim slip's list narrowed by the search / trim type; while picking, the table lists the rolls already taken (or left) and the
    // picker the ones still waiting
    const rows = tFiltering ? allRows.filter(tMatch) : picking ? allRows.filter(r => r.status !== 'PENDING') : allRows;
    const live = rows.filter(isLive);
    // Fabric slips (23 Nov 2026): by fabric type (shell, pocketing …), each fabric inside it — was by garment colour (8 Nov).
    const types = isTrim ? null : groupByType(s, rows);
    const groups = types ? types.flatMap(t => t.fabrics.map((g, i) => ({ ...g, type: t, firstOfType: i === 0, lastOfType: i === t.fabrics.length - 1 }))) : null;
    const nTypes = types ? types.length : 0;
    // No status per roll unless it says something (owner, 23 Nov 2026: "not needed and confusing"): the slip's status is in the
    // header. The receiver checking the slip keeps the decisions and "checked x of y"; after that only refused / returned rolls show.
    const noteOf = (r) => [r.status === 'REJECTED' ? `Refused${r.reason ? `: ${r.reason}` : ''}` : '', r.status === 'LEFT' ? 'Left in the store (slip closed)' : '',
        r.pickup_no ? `Taken · ${r.pickup_no}` : '', s.status === 'SUBMITTED' && s.taken_rolls > 0 && r.status === 'PENDING' ? 'Waiting at the store' : '', r.returned_qty > 0 ? `${fmtN(r.returned_qty)} returned` : ''].filter(Boolean).join(' · ');
    const showState = rows.some(r => r.status === 'REJECTED' || r.status === 'LEFT');
    const showNote = isTrim || rows.some(r => noteOf(r));
    const stateText = (list) => [[list.filter(r => r.status === 'REJECTED').length, 'refused'], [list.filter(r => r.status === 'LEFT').length, 'left in store']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ');
    const mine = Boolean(perm.issue) && !isTrim;
    const b = statusOf(s);
    const taken = s.taken_rolls || 0;
    const gateShut = s.status === 'DRAFT' && s.cutting_gate && !s.cutting_gate.allowed;   // a draft that can't go to cutting says so first (18 Dec 2026)
    const cov = new Map((s.coverage || []).map(c => [c.item_id, c]));
    const canClose = !isTrim && s.status === 'SUBMITTED' && (perm.receive || perm.issue) && Boolean(s.receive_context?.pickups) && (s.pending_rolls || 0) > 0;
    const pendingRows = (s.planned || []).filter(p => p.status === 'PENDING').map(p => ({ ...p, issue_no: s.issue_no }));
    const need = Object.fromEntries(Object.entries(s.receive_context?.fabrics || {}).map(([k, f]) => [k, { required: f.required, taken: f.at_cutting, lots_at_cutting: f.lots_at_cutting }]));
    return (
        <div>
            <Link to={isTrim ? '/v3/trim-orders?tab=slips' : '/v3/material-issue?tab=slips'} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-indigo-600 mb-3"><ArrowLeft size={15} /> {isTrim ? 'Trim slips' : 'Fabric slips'}</Link>
            <div className="flex flex-wrap items-center gap-3 mb-3">
                <h1 className="text-2xl font-black text-slate-900">{s.issue_no}</h1>
                <span className={`text-xs font-black px-2 py-1 rounded border ${b.cls || ''}`}>{b.label || s.status}</span>
                <span className="ml-auto flex flex-wrap gap-2">
                    <SecondaryButton onClick={async () => exportIssueSlip(s, await loadLetterhead())}><FileDown size={14} /> Slip PDF</SecondaryButton>
                    {!isTrim && (s.status === 'DRAFT' || s.status === 'SUBMITTED') && <SecondaryButton onClick={async () => exportPickList(s, await loadLetterhead())}><ListChecks size={14} /> Pick list</SecondaryButton>}
                    {!isTrim && rows.some(r => r.code) && <SecondaryButton onClick={() => exportRollLabels(s)}><Tag size={14} /> Roll labels</SecondaryButton>}
                </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div><p className="text-xs font-bold text-slate-500">Order</p><Link to={`/v3/planning/orders/${s.order_id}`} className="font-semibold text-indigo-700 hover:underline">{s.order_no}</Link><span className="block text-xs text-slate-500">{s.customer_name}{s.cut_batch_code ? ` · batch ${s.cut_batch_code}` : ''}</span></div>
                <div><p className="text-xs font-bold text-slate-500">Goes to</p><span className="font-semibold">{s.stage}</span>{s.sample_request_id && <Link to={`/v3/samples/${s.sample_request_id}`} className="block text-xs font-bold text-violet-700 hover:underline">sample {s.sample_request_no} — handed over by the store</Link>}<span className="block text-xs text-slate-500">dated {fmtDate(s.issue_date)}</span></div>
                <div><p className="text-xs font-bold text-slate-500">{s.submitted_at ? 'Submitted by' : 'Prepared by'}</p><span className="font-semibold">{s.submitted_by_name || s.issued_by_name || '—'}</span><span className="block text-xs text-slate-500">{s.submitted_at ? when(s.submitted_at) : `${when(s.created_at)} · not sent yet`}</span></div>
                <div><p className="text-xs font-bold text-slate-500">{s.status === 'DRAFT' ? 'Cutting' : s.pickups?.length ? 'Taken by cutting' : s.status === 'REJECTED' ? 'Refused by' : 'Received by'}</p><span className="font-semibold">{s.status === 'DRAFT' ? '—' : s.pickups?.length ? [...new Set(s.pickups.map(k => k.picked_by_name).filter(Boolean))].join(', ') || '—' : s.status === 'RECEIVED' || s.status === 'REJECTED' ? (s.received_by_name || s.received_by) : '—'}</span><span className="block text-xs text-slate-500">{s.status === 'DRAFT' ? 'told when the slip is submitted' : s.pickups?.length ? `${taken} roll${taken === 1 ? '' : 's'} in ${s.pickups.length} pickup${s.pickups.length === 1 ? '' : 's'}${s.pending_rolls ? ` · ${s.pending_rolls} still waiting` : ''}${s.received_at ? ` · last ${when(s.received_at)}` : ''}` : s.received_at ? `${when(s.received_at)} · took ${tookText(s.submitted_at, s.received_at)}` : ''}</span></div>
            </div>
            {s.gate_override && <p className="mb-2 text-sm rounded-lg border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2"><b>Cutting gate released</b>{s.gate_released_by ? ` by ${s.gate_released_by}` : ''}{s.gate_release_reason ? `: ${s.gate_release_reason}` : ' (order not fully allocated)'}.</p>}
            {s.mixed_lots && <p className="mb-2 text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2">{s.status === 'SUBMITTED' ? <><b>The store's note on dye lots:</b> {s.lot_reason || '—'}. Keep lots apart in the lay.</> : <><b>Mixed dye lots:</b> {s.lot_reason || 'the rolls taken mix lots'}{s.lots_accepted_by_name ? ` · accepted by ${s.lots_accepted_by_name}` : ''}. Keep lots apart in the lay.</>}</p>}
            {s.backdate_reason && <p className="mb-2 text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2"><b>Dated in the past:</b> {s.backdate_reason}</p>}
            {s.notes && <p className="mb-2 text-sm rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><b>Note:</b> {s.notes}</p>}
            {s.close_reason && <p className="mb-2 text-sm rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><b>Closed</b> by {s.closed_by_name || '—'} on {when(s.closed_at)}: {s.close_reason}{s.left_rolls ? ` · ${s.left_rolls} roll${s.left_rolls === 1 ? '' : 's'} left in the store, held for the order` : ''}.</p>}
            {s.status === 'CANCELLED' && !s.close_reason && <p className="mb-2 text-sm rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><b>Cancelled</b> by {s.cancelled_by_name || '—'} on {when(s.cancelled_at)}: {s.cancel_reason}</p>}
            {mine && (s.status === 'DRAFT' || s.status === 'SUBMITTED') && (
                <div className={`bg-white border rounded-xl p-4 mb-3 ${s.status === 'DRAFT' ? 'border-indigo-200' : 'border-slate-200'}`}>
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
                        {s.status === 'SUBMITTED' && !taken && <SecondaryButton onClick={() => act(() => materialIssueApi.recall(id))} disabled={busy}><Undo2 size={14} /> Recall to draft</SecondaryButton>}
                        {!taken && <SecondaryButton onClick={() => { setReason(''); setAsk('cancel'); }} disabled={busy}><Ban size={14} /> Cancel slip</SecondaryButton>}
                        {canClose && !receiving && <SecondaryButton onClick={() => setClosing(true)} disabled={busy}><Lock size={14} /> Close slip…</SecondaryButton>}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{s.status === 'DRAFT' ? 'Check the rolls below — take any off here, or Change rolls to add. Once submitted they are set aside for cutting and the cutting manager is told; a roll leaves the store only when cutting picks it.' : taken ? `Cutting has taken ${taken} roll${taken === 1 ? '' : 's'}; ${s.pending_rolls} still wait. Close the slip to leave them in the store.` : 'Set aside and waiting for the cutting manager. Recall it to change it.'}</p>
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
            {canClose && receiving && (
                <div className="my-2 flex flex-wrap items-center gap-2 text-sm">
                    <SecondaryButton onClick={() => setClosing(true)}><Lock size={14} /> Close slip…</SecondaryButton>
                    <span className="text-xs text-slate-500">{s.pending_rolls} roll{s.pending_rolls === 1 ? '' : 's'} not taken stay in the store, held for the order{taken ? `; the ${taken} taken stay taken` : ''}.</span>
                </div>
            )}
            {picking && pendingRows.length > 0 && (
                <>
                    <p className="my-2 text-sm font-semibold text-slate-700">Tick the rolls you take now — a roll, a lot, a whole fabric, or scan the label — then hand them to cutting. The rest wait for your next visit. <Link to={`/v3/material-issue/receive/${s.order_id}`} className="font-semibold text-indigo-700 hover:underline">Pick across every slip of {s.order_no} →</Link></p>
                    <PickRolls key={`${s.id}|${pendingRows.length}`} orderId={s.order_id} issueId={s.id} rows={pendingRows} meta={s} need={need} saved={(s.receive_draft || []).filter(d => d.status === 'RECEIVED')}
                        onPicked={async (res) => { setError(''); await load(); exportPickupNote(res.pickup, await loadLetterhead()).catch(() => {}); }} />
                </>
            )}
            {receiving && !picking && <p className="my-2 text-sm font-semibold text-slate-700">Check the rolls: accept or refuse a lot or a whole fabric at once, or roll by roll — scan a label to accept it.</p>}
            {receiving && !picking && <ReceiveRolls key={s.id} s={s} onReceived={(d) => { setS(d); setError(''); }} />}
            {types && !receiving && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3 mt-2">
                    <p className="px-3 pt-2.5 pb-1 text-xs font-black uppercase tracking-wider text-slate-500">Summary by fabric type</p>
                    <table className="w-full text-sm min-w-[720px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2">Fabric</th><th className="px-3 py-2">Garment colours</th><th className="px-3 py-2">Dye lots</th><th className="px-3 py-2 text-right">Rolls</th><th className="px-3 py-2 text-right">Quantity</th>{cov.size > 0 && <><th className="px-3 py-2 text-right">Order needs</th><th className="px-3 py-2 text-right">After this slip</th></>}{showState && <th className="px-3 py-2">{canReceive ? 'Checked' : 'Not taken'}</th>}</tr></thead>
                        {types.map(t => {
                            const tl = t.rows.filter(isLive);
                            return (
                                <tbody key={t.key}>
                                    <tr className="border-t-2 border-slate-200 bg-slate-100 font-black text-slate-800">
                                        <td className="px-3 py-2" colSpan={3}>{t.label} <span className="text-xs font-semibold text-slate-500">· {t.fabrics.length} fabric{t.fabrics.length === 1 ? '' : 's'}</span></td>
                                        <td className="px-3 py-2 text-right tabular-nums">{tl.length}</td>
                                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(tl)}</td>
                                        {cov.size > 0 && <><td /><td /></>}
                                        {showState && <td className="px-3 py-2 text-xs">{stateText(t.rows)}</td>}
                                    </tr>
                                    {t.fabrics.map(g => {
                                        const gl = g.rows.filter(isLive);
                                        const lots = [...new Set(g.rows.map(r => r.dye_lot || '—'))];
                                        const c = cov.get(String(g.key));
                                        const uom = g.rows[0]?.uom || '';
                                        const sent = c ? c.at_cutting + c.other_slips : 0;
                                        return (
                                            <tr key={g.key} className="border-t border-slate-100">
                                                <td className="px-3 py-2 pl-6 font-semibold text-slate-800">{g.label}</td>
                                                <td className="px-3 py-2 text-xs text-slate-600">{coloursText(g)}</td>
                                                <td className="px-3 py-2 text-xs" title={lots.length > 1 ? 'Cutting keeps the lots apart at the lay' : undefined}>{lots.join(', ')}{lots.length > 1 && <span className="block text-[11px] text-slate-500">{lots.length} lots · kept apart at the lay</span>}</td>
                                                <td className="px-3 py-2 text-right tabular-nums">{gl.length}</td>
                                                <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">{unitsText(gl)}</td>
                                                {cov.size > 0 && (c ? <>
                                                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{c.required ? `${fmtN(c.required)} ${uom}` : '—'}{sent > 0.0005 && <span className="block text-[11px] text-slate-500">{c.at_cutting ? `${fmtN(c.at_cutting)} at cutting` : ''}{c.at_cutting && c.other_slips ? ' · ' : ''}{c.other_slips ? `${fmtN(c.other_slips)} on ${c.other_slip_nos}` : ''}</span>}</td>
                                                    <td className={`px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap ${c.gap == null ? 'text-slate-400' : c.gap < -0.0005 ? 'text-amber-700' : 'text-emerald-700'}`}>{c.gap == null ? '—' : c.gap < -0.0005 ? `${fmtN(-c.gap)} ${uom} short` : c.gap > 0.0005 ? `${fmtN(c.gap)} ${uom} over` : 'covers the need'}</td>
                                                </> : <><td /><td /></>)}
                                                {showState && <td className="px-3 py-2 text-xs">{stateText(g.rows)}</td>}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            );
                        })}
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className="px-3 py-2" colSpan={2}>Total · {groups.length} fabric{groups.length === 1 ? '' : 's'} in {nTypes} type{nTypes === 1 ? '' : 's'}</td><td className="px-3 py-2 text-xs">{new Set(rows.map(r => `${r.item_id}|${r.dye_lot || '—'}`)).size} lot(s)</td><td className="px-3 py-2 text-right tabular-nums">{live.length}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(live)}</td>{cov.size > 0 && (() => {
                            const uomOf = (fid) => rows.find(r => String(r.item_id) === fid)?.uom || 'm';
                            const list = [...cov.values()];
                            const short = list.filter(c => c.gap != null && c.gap < -0.0005);
                            return <><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(list.map(c => ({ uom: uomOf(c.item_id), qty: c.required })))}</td><td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${short.length ? 'text-amber-700' : 'text-emerald-700'}`}>{short.length ? `${unitsText(short.map(c => ({ uom: uomOf(c.item_id), qty: -c.gap })))} short` : 'covers the need'}</td></>;
                        })()}{showState && <td className="px-3 py-2 text-xs">{stateText(rows)}</td>}</tr></tfoot>
                    </table>
                </div>
            )}
            {isTrim && <div className="mt-2"><ItemFilter q={fq} setQ={setFq} type={ftype} setType={setFtype} types={[...new Set(allRows.map(r => r.type_name).filter(Boolean))].sort((a, b) => a.localeCompare(b))} shown={rows.length} total={allRows.length} /></div>}
            {picking && rows.length > 0 && <p className="mt-3 text-xs font-black uppercase tracking-wider text-slate-500">Taken so far</p>}
            {!isTrim && (!receiving || (picking && rows.length > 0)) && <SlipRolls key={`${s.id}|${s.planned?.length || 0}`} s={s} rows={rows} noteOf={noteOf} canEdit={mine && s.status === 'DRAFT'} onChanged={(d) => { setS(d); setError(''); }} />}
            {isTrim && <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3 mt-2">
                <table className="w-full text-sm min-w-[720px]">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>{isTrim ? <><th className="px-3 py-2 w-10">#</th><th className="px-3 py-2">Trim type</th><th className="px-3 py-2">Item</th></> : <><th className="px-3 py-2">Roll</th><th className="px-3 py-2">Lot · shade band</th><th className="px-3 py-2">Location</th></>}<th className="px-3 py-2 text-right">Quantity</th>{showNote && <th className="px-3 py-2">{canReceive ? 'Decision' : 'Note'}</th>}</tr></thead>
                    {(groups || [{ key: 'all', rows }]).map(g => <tbody key={g.key}>
                        {groups && g.firstOfType && (
                            <tr className="border-t-2 border-slate-300 bg-slate-200/70">
                                <td className="px-3 py-2 text-xs font-black uppercase tracking-wider text-slate-800" colSpan={showNote ? 5 : 4}>{g.type.label}</td>
                            </tr>
                        )}
                        {groups && (
                            <tr className="border-t border-slate-200 bg-indigo-50/60">
                                <td className="px-3 py-2" colSpan={showNote ? 5 : 4}><b className="text-slate-900">{g.label}</b><span className="ml-2 text-xs text-slate-600">{coloursText(g)}</span></td>
                            </tr>
                        )}
                        {(isTrim ? g.rows : [...g.rows].sort((a, b) => String(a.dye_lot || '').localeCompare(String(b.dye_lot || ''), undefined, { numeric: true }))).map((r, i, list) => {
                            // fabric: rolls by dye lot, each lot headed with its rolls and quantity (17 Dec 2026, owner: "it doesnt group by die lot")
                            const lotOf = (x) => `${x.dye_lot || ''}|${x.shade_group || ''}`;
                            const lotRows = !isTrim && (i === 0 || lotOf(list[i - 1]) !== lotOf(r)) ? list.filter(x => lotOf(x) === lotOf(r)) : null;
                            const lotLive = lotRows ? lotRows.filter(isLive) : null;
                            return [
                                lotRows && new Set(list.map(lotOf)).size > 1 && <tr key={`lot-${lotOf(r)}`} className="border-t border-slate-200 bg-slate-50 text-xs"><td className="px-3 py-1.5 font-bold text-slate-700" colSpan={3}>Lot {r.dye_lot || '(not recorded)'}{r.shade_group ? ` · band ${r.shade_group}` : ''} · {lotLive.length} roll{lotLive.length === 1 ? '' : 's'}</td><td className="px-3 py-1.5 text-right tabular-nums font-bold whitespace-nowrap">{unitsText(lotLive)}</td>{showNote && <td />}</tr>,
                                <tr key={r.code || i} className={`border-t border-slate-100 ${r.status === 'REJECTED' ? 'bg-rose-50/50' : ''}`}>
                                    {isTrim ? <><td className="px-3 py-2 text-xs tabular-nums text-slate-500">{r.line_no}</td><td className="px-3 py-2 text-xs whitespace-nowrap">{r.type_name || '—'}</td><td className="px-3 py-2">{r.label}</td></>
                                        : <><td className="px-3 py-2 font-semibold">{r.roll_no || '—'}</td><td className="px-3 py-2">{r.dye_lot || <span className="text-amber-700">not recorded</span>}{r.shade_needed && <span className={`block text-xs ${r.shade_group ? 'text-slate-600' : 'font-semibold text-amber-700'}`}>{r.shade_group ? `band ${r.shade_group}` : 'no shade band'}</span>}</td><td className="px-3 py-2">{r.location || '—'}</td></>}
                                    <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">{fmtN(r.qty)} {r.uom}{r.returned_qty > 0 && <span className="block text-[11px] font-normal text-slate-500">{fmtN(r.returned_qty)} returned</span>}</td>
                                    {showNote && <td className="px-3 py-2"><span className={`text-xs font-bold ${r.status === 'REJECTED' ? 'text-rose-700' : 'text-slate-600'}`}>{noteOf(r)}</span></td>}
                                </tr>,
                            ];
                        })}
                        {groups && groups.length > 1 && (() => {
                            const gl = g.rows.filter(isLive);
                            return <tr className="border-t border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-700"><td className="px-3 py-1.5" colSpan={3}>{g.label} · {gl.length} roll{gl.length === 1 ? '' : 's'}</td><td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{unitsText(gl)}</td>{showNote && <td />}</tr>;
                        })()}
                        {groups && nTypes > 1 && g.lastOfType && (() => {
                            const tl = g.type.rows.filter(isLive);
                            return <tr className="border-t border-slate-300 bg-slate-100 text-xs font-black text-slate-800"><td className="px-3 py-1.5" colSpan={3}>{g.type.label} · {tl.length} roll{tl.length === 1 ? '' : 's'}</td><td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{unitsText(tl)}</td>{showNote && <td />}</tr>;
                        })()}
                    </tbody>)}
                    {tFiltering && !rows.length && <tbody><tr><td colSpan={showNote ? 5 : 4} className="px-3 py-4 text-center text-sm text-slate-400">No item on this slip matches.</td></tr></tbody>}
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className="px-3 py-2" colSpan={3}>{tFiltering ? <span className="text-indigo-700">Showing {rows.length} of {allRows.length} · </span> : null}Total · {live.length} {isTrim ? 'item' : 'roll'}{live.length === 1 ? '' : 's'}{rows.length > live.length ? ` (${rows.length - live.length} not taken, not counted)` : ''}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(live)}</td>{showNote && <td />}</tr></tfoot>
                </table>
            </div>}
            {!isTrim && s.status === 'RECEIVED' && <p className="mb-3 text-xs text-slate-500">Fabric left over comes back on a <Link to="/v3/material-returns" className="font-semibold text-indigo-700 hover:underline">return slip</Link>: the cutting manager drafts it, the fabric store receives it.</p>}
            {s.pickups?.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
                    <p className="px-4 pt-3 text-xs font-black uppercase tracking-wider text-slate-500">Picked up by cutting</p>
                    <table className="w-full text-sm min-w-[560px] mt-1">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2">Pickup</th><th className="px-3 py-2">Taken by</th><th className="px-3 py-2 text-right">Rolls</th><th className="px-3 py-2 text-right">Quantity</th><th className="px-3 py-2">Note</th><th /></tr></thead>
                        <tbody>{s.pickups.map(k => <tr key={k.id} className="border-t border-slate-100"><td className="px-3 py-2 font-semibold">{k.pickup_no}</td><td className="px-3 py-2 text-xs">{k.picked_by_name || '—'}<span className="block text-slate-500">{when(k.picked_at)}</span></td><td className="px-3 py-2 text-right tabular-nums">{k.rolls}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(k.units)}</td><td className="px-3 py-2 text-xs text-slate-600">{k.note || ''}</td><td className="px-3 py-2 text-right"><button type="button" onClick={() => printPickup(k.id).catch(err => setError(apiError(err, 'The pickup note could not be made.')))} className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap">Pickup note PDF</button></td></tr>)}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className="px-3 py-2" colSpan={2}>Total · {s.pickups.length} pickup{s.pickups.length === 1 ? '' : 's'}</td><td className="px-3 py-2 text-right tabular-nums">{s.pickups.reduce((a, k) => a + k.rolls, 0)}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{unitsText(s.pickups.flatMap(k => k.units))}</td><td colSpan={2} /></tr></tfoot>
                    </table>
                </div>
            )}
            {closing && <CloseSlipDialog slip={{ id: s.id, issue_no: s.issue_no, pending: s.pending_rolls, taken }} onClose={() => setClosing(false)} onClosed={(d) => { setClosing(false); setS(d); setError(''); }} />}
            {s.returns.length > 0 && <div className="bg-white border border-slate-200 rounded-xl p-4 mb-3"><p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">Returns</p>{s.returns.map(r => <p key={r.id} className="text-sm"><span className="text-xs text-slate-400 mr-2">{when(r.created_at)}</span>Line {r.line_no}: {fmtN(r.qty)} back{r.user_name ? ` · ${r.user_name}` : ''} — {r.reason}</p>)}</div>}
            {s.history?.length > 0 && <div className="bg-white border border-slate-200 rounded-xl p-4"><p className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">History</p>{s.history.map(h => <p key={h.id} className="text-sm py-0.5"><span className="text-xs text-slate-400 mr-2">{when(h.created_at)}</span><b>{ACTION[h.action] || h.action}</b>{h.user_name ? ` · ${h.user_name}` : ''}{h.reason ? ` · ${h.reason}` : ''}{h.detail ? ` · ${h.detail}` : ''}</p>)}</div>}
        </div>
    );
}
