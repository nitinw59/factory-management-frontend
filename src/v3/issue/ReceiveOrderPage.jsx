// Cutting → Fabric to receive → one order (17 Dec 2026, migration 130). The cutting manager at the fabric store:
//   - "Fabric yet to receive": per fabric the order's need, what cutting has taken, what is on slips waiting, what is still to come
//     from the store — with Ping fabric store (owner: "ping button which on click send message to fabric store manager in sales
//     order chatbox"): a message on the order's chat tagging the fabric store managers, once an hour per order;
//   - "Fabric issued so far": the lots at cutting, the slips and the pickups (each with its pickup note) — never a blank page;
//   - the rolls waiting on the order's slips, to pick and hand to cutting in one pickup (PickRolls);
//   - each slip still open can be closed (store or cutting): its rolls not taken stay in the store, held for the order.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BellRing, FileDown, Info, Lock, MessageSquare } from 'lucide-react';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { loadLetterhead } from '../components/letterhead';
import OrderChat from '../components/OrderChat';
import PickRolls from './PickRolls';
import CloseSlipDialog from './CloseSlipDialog';
import { STATUS, fmtN, unitsText, when, exportPickupNote } from './issuePrint';

const TH = 'px-3 py-2';
const hhmm = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const sumBy = (list, f) => { const m = new Map(); for (const x of list) m.set(x.uom, (m.get(x.uom) || 0) + (Number(f(x)) || 0)); return [...m.entries()].map(([uom, qty]) => ({ uom, qty })); };

export const printPickup = async (id) => exportPickupNote((await materialIssueApi.getPickup(id)).data, await loadLetterhead());

export default function ReceiveOrderPage() {
    const { orderId } = useParams();
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);      // the pickup just made
    const [pinged, setPinged] = useState(null);
    const [pingBusy, setPingBusy] = useState(false);
    const [closing, setClosing] = useState(null);
    const [, tick] = useState(0);
    const load = useCallback(() => materialIssueApi.receiveOrder(orderId).then(res => { setD(res.data); }).catch(err => setError(apiError(err, 'Failed to load the order.'))), [orderId]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);   // the ping's rest runs out
    if (!d) return <div>{error ? <ErrorBox text={error} /> : <Loading />}</div>;

    const o = d.order;
    const owed = d.fabrics.filter(f => f.still_to_come > 0.0005);
    const lp = d.last_ping;
    const resting = lp && new Date(lp.next_at) > new Date();
    const ping = async () => {
        setPingBusy(true); setError('');
        try { const res = await materialIssueApi.pingStore(orderId); setPinged(res.data); setD(x => ({ ...x, last_ping: res.data.last_ping })); } catch (err) {
            setError(apiError(err, 'The ping could not be sent.'));
            if (err?.response?.data?.last_ping) setD(x => ({ ...x, last_ping: err.response.data.last_ping }));
        } finally { setPingBusy(false); }
    };
    const need = Object.fromEntries(d.fabrics.map(f => [f.item_id, { required: f.required, taken: f.taken, lots_at_cutting: f.lots_at_cutting }]));
    const open = d.slips.filter(s => s.status === 'SUBMITTED');
    const history = d.slips.filter(s => s.taken > 0 || s.status !== 'SUBMITTED');
    const lotsAt = d.fabrics.filter(f => f.lots_at_cutting.length);

    return (
        <div>
            <Link to="/v3/material-issue?tab=receive" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-indigo-600 mb-3"><ArrowLeft size={15} /> Fabric to receive</Link>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
                <h1 className="text-2xl font-black text-slate-900">{o.order_no}</h1>
                <span className="text-sm text-slate-600">{o.customer_name}{o.ship_date ? ` · ships ${fmtDate(o.ship_date)}` : ''}</span>
                {o.status !== 'APPROVED' && <span className="text-xs font-bold px-2 py-0.5 rounded border bg-slate-100 text-slate-600">{o.status.toLowerCase()}</span>}
            </div>
            <ErrorBox text={error} />
            {!d.pickups_ready && <p className="mb-3 text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2">Picking rolls from the store needs database migration 130 — ask the admin to run it. Until then each slip is received on its own page.</p>}
            {done && (
                <div className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex flex-wrap items-center gap-3">
                    <p><b>{done.pickup.pickup_no}</b>: {done.pickup.rolls.length} roll{done.pickup.rolls.length === 1 ? '' : 's'} · {unitsText(done.pickup.rolls)} handed to cutting.{done.finished.length ? ` ${done.finished.join(', ')} fully taken.` : ''}</p>
                    <SecondaryButton onClick={() => loadLetterhead().then(lh => exportPickupNote(done.pickup, lh)).catch(err => setError(apiError(err, 'The pickup note could not be made.')))}><FileDown size={14} /> Pickup note PDF</SecondaryButton>
                </div>
            )}

            <div className="space-y-3 mb-3">
                {/* 1. Yet to receive + ping */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <div className="px-4 pt-3 flex flex-wrap items-start gap-2">
                        <div className="mr-auto"><p className="font-black text-slate-800 flex items-center gap-1.5"><Info size={15} className="text-indigo-600" /> Fabric yet to receive</p>
                            <p className="text-xs text-slate-500">The order's need, what cutting has, what waits on slips, and what the store has still to issue.</p></div>
                        {d.can.ping && owed.length > 0 && (
                            <SecondaryButton onClick={ping} disabled={pingBusy || resting} title={resting ? `Pinged at ${hhmm(lp.created_at)} — again after ${hhmm(lp.next_at)}` : 'Message the fabric store managers on this order\'s chat'}><BellRing size={14} /> Ping fabric store</SecondaryButton>
                        )}
                    </div>
                    {(lp || pinged) && (
                        <p className="mx-4 mt-2 text-xs rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-1.5 text-slate-700">
                            <MessageSquare size={12} className="inline -mt-0.5 mr-1 text-indigo-600" />
                            {pinged ? <>Sent on the order chat{pinged.tagged.length ? `, tagged ${pinged.tagged.join(', ')}` : ' (no fabric store manager to tag)'}.</> : <>Last ping by {lp.user_name || '—'} at {when(lp.created_at)}.</>}
                            {resting && <span className="text-slate-500"> Ping again after {hhmm(lp.next_at)}.</span>}
                        </p>
                    )}
                    <table className="w-full text-sm min-w-[760px] mt-2">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className={TH}>Fabric</th><th className={`${TH} text-right`}>Order needs</th><th className={`${TH} text-right`}>At cutting</th><th className={`${TH} text-right`}>On slips</th><th className={`${TH} text-right`}>Still to come</th></tr></thead>
                        <tbody>
                            {d.fabrics.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">No fabric on this order's BOM.</td></tr>}
                            {d.fabrics.map(f => (
                                <tr key={f.item_id} className="border-t border-slate-100">
                                    <td className={TH}><span className="font-semibold text-slate-800">{f.label}</span><span className="block text-xs text-slate-500">{f.role.toLowerCase()}{f.colours.length ? ` · ${f.colours.length <= 3 ? f.colours.join(', ') : `${f.colours.length} colours`}` : ''}</span></td>
                                    <td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{fmtN(f.required)} {f.uom}</td>
                                    <td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{fmtN(f.taken)}</td>
                                    <td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{f.pending ? <>{fmtN(f.pending)}<span className="block text-[11px] text-slate-500">{f.pending_rolls} roll{f.pending_rolls === 1 ? '' : 's'}</span></> : '—'}</td>
                                    <td className={`${TH} text-right tabular-nums whitespace-nowrap font-bold ${f.still_to_come > 0.0005 ? 'text-amber-700' : 'text-emerald-700'}`}>{f.still_to_come > 0.0005 ? `${fmtN(f.still_to_come)} ${f.uom}` : '✓'}</td>
                                </tr>
                            ))}
                        </tbody>
                        {d.fabrics.length > 0 && <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className={TH}>Total · {d.fabrics.length} fabric{d.fabrics.length === 1 ? '' : 's'}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(sumBy(d.fabrics, f => f.required))}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(sumBy(d.fabrics, f => f.taken))}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(sumBy(d.fabrics.filter(f => f.pending), f => f.pending))}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{owed.length ? unitsText(sumBy(owed, f => f.still_to_come)) : '✓'}</td></tr></tfoot>}
                    </table>
                    {owed.length > 0 && !d.pending.length && <p className="px-4 py-2 text-xs text-amber-800">Nothing is on a slip for you yet — the store has not issued this fabric. Ping the store to ask for it.</p>}
                </section>

                {/* 2. Issued so far */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <div className="px-4 pt-3"><p className="font-black text-slate-800 flex items-center gap-1.5"><Info size={15} className="text-indigo-600" /> Fabric issued so far</p>
                        <p className="text-xs text-slate-500">What cutting has taken, lot by lot, and every slip and pickup of this order.</p></div>
                    {!history.length && !d.pickups.length ? <p className="px-4 py-3 text-sm text-slate-400">Nothing issued to cutting yet.</p> : (
                        <>
                            {lotsAt.length > 0 && (
                                <table className="w-full text-sm min-w-[480px] mt-2">
                                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className={TH}>At cutting</th><th className={TH}>Dye lots</th><th className={`${TH} text-right`}>Rolls</th><th className={`${TH} text-right`}>Qty</th></tr></thead>
                                    <tbody>{lotsAt.map(f => <tr key={f.item_id} className="border-t border-slate-100"><td className={TH}>{f.label}</td><td className={`${TH} text-xs`}>{f.lots_at_cutting.map(l => `${l.lot} (${l.rolls})`).join(', ')}</td><td className={`${TH} text-right tabular-nums`}>{f.lots_at_cutting.reduce((a, l) => a + l.rolls, 0)}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{fmtN(f.lots_at_cutting.reduce((a, l) => a + l.qty, 0))} {f.uom}</td></tr>)}</tbody>
                                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className={TH} colSpan={2}>Total</td><td className={`${TH} text-right tabular-nums`}>{lotsAt.reduce((a, f) => a + f.lots_at_cutting.reduce((b, l) => b + l.rolls, 0), 0)}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(lotsAt.map(f => ({ uom: f.uom, qty: f.lots_at_cutting.reduce((b, l) => b + l.qty, 0) })))}</td></tr></tfoot>
                                </table>
                            )}
                            {d.pickups.length > 0 && (
                                <table className="w-full text-sm min-w-[480px] mt-3">
                                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className={TH}>Pickup</th><th className={TH}>Taken by</th><th className={`${TH} text-right`}>Rolls</th><th className={`${TH} text-right`}>Qty</th><th /></tr></thead>
                                    <tbody>{d.pickups.map(k => <tr key={k.id} className="border-t border-slate-100"><td className={TH}><b>{k.pickup_no}</b><span className="block text-xs text-slate-500">{k.slips.join(', ')}</span></td><td className={`${TH} text-xs`}>{k.picked_by_name || '—'}<span className="block text-slate-500">{when(k.picked_at)}</span></td><td className={`${TH} text-right tabular-nums`}>{k.rolls}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(k.units)}</td><td className={`${TH} text-right`}><button type="button" onClick={() => printPickup(k.id).catch(err => setError(apiError(err, 'The pickup note could not be made.')))} className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap">Note PDF</button></td></tr>)}</tbody>
                                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className={TH} colSpan={2}>Total · {d.pickups.length} pickup{d.pickups.length === 1 ? '' : 's'}</td><td className={`${TH} text-right tabular-nums`}>{d.pickups.reduce((a, k) => a + k.rolls, 0)}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(d.pickups.flatMap(k => k.units))}</td><td /></tr></tfoot>
                                </table>
                            )}
                            <table className="w-full text-sm min-w-[480px] mt-3">
                                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className={TH}>Slip</th><th className={TH}>Status</th><th className={`${TH} text-right`}>Rolls taken</th><th className={`${TH} text-right`}>Qty taken</th></tr></thead>
                                <tbody>{d.slips.map(s => { const b = STATUS[s.status] || {}; return <tr key={s.id} className="border-t border-slate-100"><td className={TH}><Link to={`/v3/material-issue/issues/${s.id}`} className="font-semibold text-indigo-700 hover:underline">{s.issue_no}</Link><span className="block text-xs text-slate-500">{s.submitted_by_name || ''}{s.submitted_at ? ` · ${when(s.submitted_at)}` : ''}</span></td><td className={`${TH} text-xs`}><span className={`inline-block font-black px-1.5 py-0.5 rounded border ${s.status === 'SUBMITTED' && s.taken ? 'bg-sky-50 text-sky-800 border-sky-300' : b.cls || ''}`}>{s.status === 'SUBMITTED' && s.taken ? 'Partly taken' : b.label || s.status}</span>{s.pending > 0 && <span className="block text-amber-700">{s.pending} waiting</span>}{s.left_rolls > 0 && <span className="block text-slate-500">{s.left_rolls} left in store</span>}{s.refused > 0 && <span className="block text-rose-700">{s.refused} refused</span>}</td><td className={`${TH} text-right tabular-nums`}>{s.taken}/{s.planned || s.taken}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{s.taken ? unitsText(s.taken_units) : '—'}</td></tr>; })}</tbody>
                                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black"><tr><td className={TH} colSpan={2}>Total · {d.slips.length} slip{d.slips.length === 1 ? '' : 's'}</td><td className={`${TH} text-right tabular-nums`}>{d.slips.reduce((a, s) => a + s.taken, 0)}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(d.slips.flatMap(s => s.taken_units))}</td></tr></tfoot>
                            </table>
                        </>
                    )}
                </section>
            </div>

            {/* 3. Open slips */}
            {open.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl px-4 py-3 mb-3">
                    <p className="font-black text-slate-800 mb-1">Slips waiting for cutting</p>
                    <div className="flex flex-wrap gap-2">
                        {open.map(s => (
                            <span key={s.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                                <Link to={`/v3/material-issue/issues/${s.id}`} className="font-semibold text-indigo-700 hover:underline">{s.issue_no}</Link>
                                <span className="text-xs text-slate-500">{s.pending} waiting{s.taken ? ` · ${s.taken} taken` : ''}</span>
                                {d.can.close && d.pickups_ready && <button type="button" onClick={() => setClosing(s)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-rose-700"><Lock size={12} /> Close…</button>}
                            </span>
                        ))}
                    </div>
                </section>
            )}

            {/* 4. Pick */}
            {d.pending.length > 0 && d.pickups_ready && d.can.pick && (
                <>
                    <p className="my-2 text-sm font-semibold text-slate-700">Rolls waiting at the store — tick what you take now (a roll, a lot, a whole fabric, or scan the label), then hand them to cutting.</p>
                    <PickRolls key={d.pending.map(p => p.roll_id).join(',')} orderId={orderId} rows={d.pending} meta={d} need={need} saved={d.picks} showSlip={open.length > 1}
                        onPicked={(res) => { setDone(res); window.scrollTo({ top: 0, behavior: 'smooth' }); load(); }} />
                </>
            )}
            {d.pending.length > 0 && d.pickups_ready && !d.can.pick && <p className="my-2 text-sm text-slate-600">{d.pending.length} roll{d.pending.length === 1 ? '' : 's'} waiting at the store for the cutting manager to pick.</p>}

            {closing && <CloseSlipDialog slip={closing} onClose={() => setClosing(null)} onClosed={() => { setClosing(null); load(); }} />}
            <OrderChat orderId={o.id} orderNo={o.order_no} />
        </div>
    );
}
