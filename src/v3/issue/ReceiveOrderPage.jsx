// Cutting → Fabric to receive → one order (17 Dec 2026, migration 130). The cutting manager at the fabric store:
//   - a strip of four figures: what the order needs, what is at cutting, what is ready to pick, what the store has still to issue —
//     with Ping fabric store (owner: "ping button which on click send message to fabric store manager in sales order chatbox"): a
//     message on the order's chat tagging the fabric store managers, once an hour per order;
//   - one fabric table (ReceiveFabricTable, 2 Jan 2027): each fabric once, its lots at cutting and the rolls to pick inside its row;
//   - the slips (each open one can be closed by store or cutting: its rolls not taken stay in the store, held for the order) and the
//     pickups (each with its pickup note), side by side;
//   - the hand-over bar at the bottom: the ticked rolls go to cutting in one pickup.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BellRing, FileDown, Lock, MessageSquare } from 'lucide-react';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { loadLetterhead } from '../components/letterhead';
import OrderChat from '../components/OrderChat';
import ReceiveFabricTable from './ReceiveFabricTable';
import CloseSlipDialog from './CloseSlipDialog';
import { STATUS, unitsText, when, exportPickupNote } from './issuePrint';

const TH = 'px-2.5 py-2';
const HEAD = 'bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider';
const FOOT = 'bg-slate-50 border-t-2 border-slate-200 font-black';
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
    const canPick = d.pickups_ready && d.can.pick && d.pending.length > 0;
    const openSlips = d.slips.filter(x => x.status === 'SUBMITTED').length;
    const atCutting = sumBy(d.fabrics, f => f.taken);
    const needed = sumBy(d.fabrics, f => f.required);
    const pct = needed.length === 1 && atCutting.length === 1 && needed[0].qty > 0 ? Math.floor((atCutting[0].qty / needed[0].qty) * 100) : null;
    const rollsAt = d.fabrics.reduce((n, f) => n + f.lots_at_cutting.reduce((m, l) => m + l.rolls, 0), 0);
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const notePdf = (id) => printPickup(id).catch(err => setError(apiError(err, 'The pickup note could not be made.')));
    const tile = (label, value, sub, cls = 'text-slate-900', extra = null) => (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</p>
            <p className={`text-xl font-black tabular-nums ${cls}`}>{value}</p>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">{sub}</p>{extra}</div>
        </div>
    );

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

            {/* 1. Where the order stands */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                {tile('Order needs', unitsText(needed), plural(d.fabrics.length, 'fabric'))}
                {tile('At cutting', unitsText(atCutting), `${plural(rollsAt, 'roll')}${pct != null ? ` · ${pct} % of the need` : ''}`, 'text-emerald-700')}
                {tile('Ready to pick', d.pending.length ? unitsText(d.pending) : '—', d.pending.length ? `${plural(d.pending.length, 'roll')} on ${plural(openSlips, 'slip')}` : 'no rolls waiting', 'text-indigo-700')}
                {tile('Store still to issue', owed.length ? unitsText(sumBy(owed, f => f.still_to_come)) : '✓', owed.length ? plural(owed.length, 'fabric') : 'nothing', owed.length ? 'text-amber-700' : 'text-emerald-700',
                    d.can.ping && owed.length > 0 && <SecondaryButton onClick={ping} disabled={pingBusy || resting} title={resting ? `Pinged at ${hhmm(lp.created_at)} — again after ${hhmm(lp.next_at)}` : 'Message the fabric store managers on this order\'s chat'}><BellRing size={14} /> Ping fabric store</SecondaryButton>)}
            </div>
            {(lp || pinged) && (
                <p className="mb-3 text-xs rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-1.5 text-slate-700">
                    <MessageSquare size={12} className="inline -mt-0.5 mr-1 text-indigo-600" />
                    {pinged ? <>Sent on the order chat{pinged.tagged.length ? `, tagged ${pinged.tagged.join(', ')}` : ' (no fabric store manager to tag)'}.</> : <>Last ping by {lp.user_name || '—'} at {when(lp.created_at)}.</>}
                    {resting && <span className="text-slate-500"> Ping again after {hhmm(lp.next_at)}.</span>}
                </p>
            )}

            {/* 2. The fabrics, with the rolls to pick; 3. the slips and pickups; then the hand-over bar */}
            <ReceiveFabricTable key={d.pending.map(p => p.roll_id).join(',')} d={d} orderId={orderId} canPick={canPick} showSlip={openSlips > 1}
                onPicked={(res) => { setDone(res); window.scrollTo({ top: 0, behavior: 'smooth' }); load(); }}>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mb-3 items-start">
                    <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <p className="px-3 py-2 font-black text-slate-800">Slips from the store</p>
                        {!d.slips.length ? <p className="px-3 pb-3 text-sm text-slate-400">No slip yet.</p> : (
                            <table className="w-full text-sm min-w-[480px]">
                                <thead className={HEAD}><tr><th className={TH}>Slip</th><th className={TH}>Status</th><th className={`${TH} text-right`}>Rolls</th><th className={`${TH} text-right`}>Taken</th><th aria-label="Close" /></tr></thead>
                                <tbody>{d.slips.map(s => { const b = STATUS[s.status] || {}; const part = s.status === 'SUBMITTED' && s.taken > 0; return (
                                    <tr key={s.id} className="border-t border-slate-100">
                                        <td className={TH}><Link to={`/v3/material-issue/issues/${s.id}`} className="font-semibold text-indigo-700 hover:underline whitespace-nowrap">{s.issue_no}</Link><span className="block text-xs text-slate-500">{s.submitted_by_name || ''}</span>{s.submitted_at && <span className="block text-xs text-slate-500 whitespace-nowrap">{when(s.submitted_at)}</span>}</td>
                                        <td className={`${TH} text-xs`}><span className={`inline-block font-black px-1.5 py-0.5 rounded border whitespace-nowrap ${part ? 'bg-sky-50 text-sky-800 border-sky-300' : b.cls || ''}`}>{part ? 'Partly taken' : b.label || s.status}</span>{s.pending > 0 && <span className="block text-amber-700">{s.pending} waiting</span>}{s.left_rolls > 0 && <span className="block text-slate-500">{s.left_rolls} left in store</span>}{s.refused > 0 && <span className="block text-rose-700">{s.refused} refused</span>}</td>
                                        <td className={`${TH} text-right tabular-nums`}>{s.taken}/{s.planned || s.taken}</td>
                                        <td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{s.taken ? unitsText(s.taken_units) : '—'}</td>
                                        <td className={`${TH} text-right`}>{s.status === 'SUBMITTED' && d.can.close && d.pickups_ready && <button type="button" onClick={() => setClosing(s)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-rose-700 whitespace-nowrap"><Lock size={12} /> Close…</button>}</td>
                                    </tr>); })}</tbody>
                                <tfoot className={FOOT}><tr><td className={TH} colSpan={2}>Total · {plural(d.slips.length, 'slip')}</td><td className={`${TH} text-right tabular-nums`}>{d.slips.reduce((n, s) => n + s.taken, 0)}/{d.slips.reduce((n, s) => n + (s.planned || s.taken), 0)}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(d.slips.flatMap(s => s.taken_units))}</td><td /></tr></tfoot>
                            </table>
                        )}
                    </section>
                    <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <p className="px-3 py-2 font-black text-slate-800">Pickups by cutting</p>
                        {!d.pickups.length ? <p className="px-3 pb-3 text-sm text-slate-400">No pickup yet.</p> : (
                            <table className="w-full text-sm min-w-[480px]">
                                <thead className={HEAD}><tr><th className={TH}>Pickup</th><th className={TH}>Taken by</th><th className={`${TH} text-right`}>Rolls</th><th className={`${TH} text-right`}>Qty</th><th aria-label="Pickup note" /></tr></thead>
                                <tbody>{d.pickups.map(k => (
                                    <tr key={k.id} className="border-t border-slate-100">
                                        <td className={TH}><b className="whitespace-nowrap">{k.pickup_no}</b><span className="block text-xs text-slate-500">{k.slips.join(', ')}</span></td>
                                        <td className={`${TH} text-xs`}>{k.picked_by_name || '—'}<span className="block text-slate-500 whitespace-nowrap">{when(k.picked_at)}</span></td>
                                        <td className={`${TH} text-right tabular-nums`}>{k.rolls}</td>
                                        <td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(k.units)}</td>
                                        <td className={`${TH} text-right`}><button type="button" onClick={() => notePdf(k.id)} className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap">Note PDF</button></td>
                                    </tr>))}</tbody>
                                <tfoot className={FOOT}><tr><td className={TH} colSpan={2}>Total · {plural(d.pickups.length, 'pickup')}</td><td className={`${TH} text-right tabular-nums`}>{d.pickups.reduce((n, k) => n + k.rolls, 0)}</td><td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{unitsText(d.pickups.flatMap(k => k.units))}</td><td /></tr></tfoot>
                            </table>
                        )}
                    </section>
                </div>
            </ReceiveFabricTable>

            {closing && <CloseSlipDialog slip={closing} onClose={() => setClosing(null)} onClosed={() => { setClosing(null); load(); }} />}
            <OrderChat orderId={o.id} orderNo={o.order_no} />
        </div>
    );
}
