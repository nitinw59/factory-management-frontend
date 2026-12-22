// One order line's cutting, opened in place on Cutting → Orders to cut (20 Dec 2026, owner: "is there any way to see line
// item wise cutting" → "build it"). Read only, for anyone who sees the cutting page:
//   · colour × size — cut / ordered (the cut allowance is permitted extra, not the plan); tap a colour for each batch's
//     garments and the balance, tap Total for every batch across colours (20 Dec 2026, owner "build both");
//   · the line's batches — rolls cut, lays, garments, pieces, fabric laid, status; closed until tapped (owner 20 Dec);
//   · shell fabric — issued to the order = laid by this line + laid by the order's other lines + end bits + left on rolls.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cuttingApi } from '../api/cuttingApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox, Loading } from '../components/ui';
import { CUT_STATUS, OrderGrid, PriorityBadge, Section, TONE, fmt } from './cutShared';
import { Caret } from '../components/Section';

const dateText = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—');
export const uomText = (list, key = 'qty') => (list && list.length ? list.filter(x => Number(x[key])).map(x => `${fmt(x[key], 2)} ${x.uom}`).join(' · ') || '—' : '—');
// [{ uom, qty }] lists added up per unit
export const addUom = (lists, key = 'qty') => {
    const m = new Map();
    for (const list of lists) for (const x of list || []) m.set(x.uom, (m.get(x.uom) || 0) + Number(x[key] || 0));
    return [...m.entries()].map(([uom, qty]) => ({ uom, qty }));
};

export default function CuttingLineDetail({ lineId }) {
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [showBatches, setShowBatches] = useState(false);
    useEffect(() => { cuttingApi.lineSummary(lineId).then(res => setD(res.data)).catch(err => setError(apiError(err, 'Failed to load the line.'))); }, [lineId]);
    if (error) return <ErrorBox text={error} />;
    if (!d) return <Loading />;
    const live = d.batches.filter(b => b.status !== 'CANCELLED');
    const sum = (k) => live.reduce((s, b) => s + Number(b[k] || 0), 0);
    const uoms = [...new Set(d.fabric.map(f => f.uom))];
    const fTotal = (uom, k) => d.fabric.filter(f => f.uom === uom).reduce((s, f) => s + Number(f[k] || 0), 0);
    const th = 'px-3 py-2 text-right';
    return (
        <div className="space-y-4">
            <Section title="Colour × size" tone="indigo" className="" subtitle={`cut / ordered${d.grid.allowance_pct > 0 ? ` · up to ${d.grid.allowance_pct}% extra permitted` : ''}`}>
                {d.grid.cells.length ? <OrderGrid grid={d.grid} tone="indigo" bare basis="ordered" byBatch={d.by_batch || []} fabricUse={d.fabric_use || null} /> : <p className="px-4 py-3 text-sm text-slate-400">No quantities on this line.</p>}
            </Section>

            <Section tone="emerald" className=""
                title={<button type="button" onClick={() => setShowBatches(v => !v)} aria-expanded={showBatches} className="inline-flex items-center gap-1.5 uppercase hover:underline"><Caret open={showBatches} />Batches</button>}
                subtitle={`${live.length} batch${live.length === 1 ? '' : 'es'} · ${fmt(sum('garments'), 0)} garments${d.batches.length > live.length ? ` · ${d.batches.length - live.length} cancelled` : ''}`}
                right={<button type="button" onClick={() => setShowBatches(v => !v)} className="text-emerald-800 hover:underline">{showBatches ? 'Hide' : 'Show batches'}</button>}>
                {showBatches && <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[760px]">
                        <thead className={`${TONE.emerald.head} text-left text-xs font-bold uppercase tracking-wider`}>
                            <tr><th className="px-3 py-2">Batch</th><th className="px-3 py-2">Status</th><th className={th}>Rolls cut</th><th className={th}>Lays</th><th className={th}>Garments</th><th className={th}>Pieces</th><th className={th} title="Each roll on the batch less its end bit (a roll not cut yet counts whole)">Fabric laid</th><th className="px-3 py-2">Created</th><th className="px-3 py-2">Finalised</th></tr>
                        </thead>
                        <tbody>
                            {d.batches.length === 0 && <tr><td colSpan={9} className="px-4 py-6 text-center text-slate-400">No batches on this line yet.</td></tr>}
                            {d.batches.map(b => (
                                <tr key={b.id} className={`border-t border-slate-100 ${b.status === 'CANCELLED' ? 'text-slate-400' : ''}`}>
                                    <td className="px-3 py-2 whitespace-nowrap"><Link to={`/v3/cutting/batches/${b.id}`} className="font-semibold text-indigo-700 hover:underline"><b className="text-slate-900">#{b.floor_no}</b> {b.batch_code}</Link> <PriorityBadge p={b.priority} /></td>
                                    <td className="px-3 py-2"><span className={`whitespace-nowrap text-[11px] font-black px-2 py-0.5 rounded border ${CUT_STATUS[b.status]?.cls || ''}`}>{CUT_STATUS[b.status]?.label || b.status}</span></td>
                                    <td className={`${th} tabular-nums ${b.rolls && b.rolls_cut === b.rolls ? 'text-emerald-700 font-semibold' : ''}`}>{b.rolls_cut} / {b.rolls}</td>
                                    <td className={`${th} tabular-nums`}>{fmt(b.lays, 0)}</td>
                                    <td className={`${th} tabular-nums font-semibold`}>{fmt(b.garments, 0)}</td>
                                    <td className={`${th} tabular-nums`}>{fmt(b.pieces, 0)}</td>
                                    <td className={`${th} tabular-nums whitespace-nowrap`}>{uomText(b.fabric)}</td>
                                    <td className="px-3 py-2 whitespace-nowrap">{dateText(b.created_at)}</td>
                                    <td className="px-3 py-2 whitespace-nowrap">{dateText(b.finalized_at)}</td>
                                </tr>
                            ))}
                        </tbody>
                        {live.length > 0 && (
                            <tfoot className={`${TONE.emerald.foot} border-t-2 font-bold`}>
                                <tr>
                                    <td className="px-3 py-2" colSpan={2}>Total · {live.length} batch{live.length === 1 ? '' : 'es'}{d.batches.length > live.length ? ' (not cancelled)' : ''}</td>
                                    <td className={`${th} tabular-nums`}>{sum('rolls_cut')} / {sum('rolls')}</td>
                                    <td className={`${th} tabular-nums`}>{fmt(sum('lays'), 0)}</td>
                                    <td className={`${th} tabular-nums`}>{fmt(sum('garments'), 0)}</td>
                                    <td className={`${th} tabular-nums`}>{fmt(sum('pieces'), 0)}</td>
                                    <td className={`${th} tabular-nums whitespace-nowrap`}>{uomText(addUom(live.map(b => b.fabric)))}</td>
                                    <td colSpan={2} />
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>}
            </Section>

            <Section title="Shell fabric" tone="amber" className="" subtitle="issued to the order = laid by this line + laid by other lines + end bits + left on rolls">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[760px]">
                        <thead className={`${TONE.amber.head} text-left text-xs font-bold uppercase tracking-wider`}>
                            <tr><th className="px-3 py-2">Fabric</th><th className={th}>Rolls left / issued</th><th className={th}>Issued to order</th><th className={th}>This line laid</th><th className={th}>Other lines laid</th><th className={th} title="Ends of rolls cut on this order — on End bits, or returned to the store">End bits</th><th className={th} title="On rolls not yet put on a batch">Left on rolls</th></tr>
                        </thead>
                        <tbody>
                            {d.fabric.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No shell fabric issued to this order yet.</td></tr>}
                            {d.fabric.map(f => (
                                <tr key={f.fabric_item_id} className={`border-t border-slate-100 ${f.this_line ? '' : 'text-slate-400'}`} title={f.this_line ? '' : 'Not used by this line — on the order for its other lines'}>
                                    <td className="px-3 py-2">{f.fabric}</td>
                                    <td className={`${th} tabular-nums`}>{f.rolls_left} / {f.rolls}</td>
                                    <td className={`${th} tabular-nums`}>{fmt(f.issued, 2)} {f.uom}</td>
                                    <td className={`${th} tabular-nums font-semibold`}>{f.this_line ? `${fmt(f.this_line, 2)} ${f.uom}` : '—'}</td>
                                    <td className={`${th} tabular-nums`}>{f.other_lines ? `${fmt(f.other_lines, 2)} ${f.uom}` : '—'}</td>
                                    <td className={`${th} tabular-nums`}>{f.end_bits ? `${fmt(f.end_bits, 2)} ${f.uom}` : '—'}</td>
                                    <td className={`${th} tabular-nums font-semibold ${f.left > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{fmt(f.left, 2)} {f.uom}</td>
                                </tr>
                            ))}
                        </tbody>
                        {d.fabric.length > 0 && (
                            <tfoot className={`${TONE.amber.foot} border-t-2 font-bold`}>
                                {uoms.map(u => (
                                    <tr key={u}>
                                        <td className="px-3 py-2">Total{uoms.length > 1 ? ` (${u})` : ''} · {d.fabric.filter(f => f.uom === u).length} fabric{d.fabric.filter(f => f.uom === u).length === 1 ? '' : 's'}</td>
                                        <td className={`${th} tabular-nums`}>{fTotal(u, 'rolls_left')} / {fTotal(u, 'rolls')}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(fTotal(u, 'issued'), 2)} {u}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(fTotal(u, 'this_line'), 2)} {u}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(fTotal(u, 'other_lines'), 2)} {u}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(fTotal(u, 'end_bits'), 2)} {u}</td>
                                        <td className={`${th} tabular-nums`}>{fmt(fTotal(u, 'left'), 2)} {u}</td>
                                    </tr>
                                ))}
                            </tfoot>
                        )}
                    </table>
                </div>
                <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">Laid = each roll on a batch less its end bit (a roll not cut yet counts whole). The four parts add up to what was issued, give or take a roll's short / extra and end bits sent back to the store (those leave Issued). Pocketing and lining are on Pocketing & lining; sample fabric never reaches cutting.</p>
            </Section>
        </div>
    );
}
