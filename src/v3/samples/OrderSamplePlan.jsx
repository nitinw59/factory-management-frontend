// The order's Samples tab — the sample plan (27 Nov 2026, migration 94; backend controllers/v3/samplePlanController.js).
// The merchandiser (or the factory admin) plans each order line's samples: type, garments per colour × size, needed by,
// and "approved before cutting" (PP and size set by default). Each round is a sample request raised from here (trims and
// fabric as any sample); the buyer's verdict is recorded on the request. A "before cutting" sample not approved holds the
// line's cut batches until approved — or until the factory admin releases the order for cutting (planning).
// Phase 2 (28 Nov 2026, migration 95): what the planned samples still need is on the buy list (bought into free stock,
// never allocated) — the "Material for planned samples" table shows how each item is covered; SampleMaterial below.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Pencil, Ban, Send, Lock, AlertTriangle, ShoppingCart } from 'lucide-react';
import Modal from '../../shared/Modal';
import { samplesApi } from '../api/samplesApi';
import { apiError } from '../api/mastersApi';
import { useV3Live } from '../live';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { PlanChip, Rounds, LineGate, CellsGrid, cellsOut, cellsIn, day, SampleMaterial, qtyFmt } from './samplePlanShared';

export default function OrderSamplePlan({ orderId, orderStatus, onCount }) {
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [types, setTypes] = useState([]);
    const [error, setError] = useState('');
    const [form, setForm] = useState(null);     // add / edit: { plan?, line_id, sample_type_id, gates, needed_by, notes, cells, grid, reason }
    const [drop, setDrop] = useState(null);     // { plan, reason }
    const [noSample, setNoSample] = useState(null);   // "no sample needed" (30 Dec 2026): { line, withdraw, reason }
    const [busy, setBusy] = useState(false);
    const [formError, setFormError] = useState('');
    const load = useCallback(() => samplesApi.plan(orderId).then(r => { setData(r.data); onCount?.(r.data.lines.filter(p => p.status === 'PLANNED').length); })
        .catch(err => setError(apiError(err, 'Failed to load the sample plan.'))), [orderId, onCount]);
    useEffect(() => { load(); samplesApi.types().then(r => setTypes(r.data.filter(t => t.issues_material))).catch(() => {}); }, [load]);
    useV3Live(() => { if (!form && !drop && !noSample) load(); });
    if (!data) return error ? <ErrorBox text={error} /> : <Loading />;
    if (!data.ready) return <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6 text-center">The sample plan needs the database update (migration 94).</p>;
    const can = data.can || {};
    const open = !['CANCELLED', 'CLOSED'].includes(orderStatus);
    const editable = can.plan && open;

    const openAdd = async (lineId) => {
        setFormError('');
        const f = { plan: null, line_id: lineId, sample_type_id: '', gates: false, needed_by: '', notes: '', cells: new Map(), grid: null, reason: '' };
        setForm(f);
        try { const g = (await samplesApi.lineGrid(lineId)).data; setForm(x => x && ({ ...x, grid: g })); } catch (err) { setFormError(apiError(err, 'Failed to load the line\'s colours and sizes.')); }
    };
    const openEdit = async (p) => {
        setFormError('');
        setForm({ plan: p, line_id: p.order_line_id, sample_type_id: p.sample_type_id, gates: p.gates_cutting, needed_by: p.needed_by || '', notes: p.notes || '', cells: cellsIn(p.cells), grid: null, reason: '' });
        try { const g = (await samplesApi.lineGrid(p.order_line_id)).data; setForm(x => x && ({ ...x, grid: g })); } catch (err) { setFormError(apiError(err, 'Failed.')); }
    };
    const run = async (fn, close) => {
        setBusy(true); setFormError('');
        try { await fn(); close(); await load(); } catch (err) { setFormError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    const raise = async (p) => {
        setBusy(true); setError('');
        try { const r = await samplesApi.requestFromPlan(p.id); navigate(`/v3/samples/${r.data.id}`); } catch (err) { setError(apiError(err, 'Failed to raise the round.')); setBusy(false); }
    };
    const saveForm = () => run(() => {
        const cells = cellsOut(form.cells);
        if (form.plan) return samplesApi.updatePlan(form.plan.id, { gates_cutting: form.gates, needed_by: form.needed_by || null, notes: form.notes.trim() || null, cells, reason: form.reason.trim() || null });
        return samplesApi.addPlan({ order_line_id: form.line_id, sample_type_id: form.sample_type_id, gates_cutting: form.gates, needed_by: form.needed_by || null, notes: form.notes.trim() || null, cells });
    }, () => setForm(null));

    const all = data.lines;
    const planned = all.filter(p => p.status === 'PLANNED');
    const formLine = form && data.order_lines.find(l => l.id === String(form.line_id));
    const gateOffLocked = form?.plan?.gates_cutting && !can.admin;   // only the factory admin takes the gate off
    const total = form ? cellsOut(form.cells).reduce((a, c) => a + c.qty, 0) : 0;

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600">Samples this order needs, line by line. A sample marked <b>before cutting</b> must be approved by the buyer before the line can be cut. Each round is a sample request. Planned samples go on the buy list; their trims and fabric are bought into free stock and issued from it, never reserved from the order's bulk. Samples raised outside the plan don't hold cutting and aren't bought for.</p>
            <ErrorBox text={error} />
            {data.order_lines.length === 0 && <p className="text-sm text-slate-400">No active lines.</p>}
            {data.order_lines.map(l => {
                const rows = all.filter(p => p.order_line_id === l.id);
                return (
                    <div key={l.id} className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 border-b border-slate-100">
                            <b className="text-slate-800">Line {l.line_no} · {l.style_code}</b><span className="text-sm text-slate-500">{l.style_name}</span>
                            <LineGate blockers={l.blockers} released={l.released} needsPlan={l.needs_plan} waiver={l.waiver} />
                            {editable && <span className="ml-auto flex gap-2">
                                {l.needs_plan && <SecondaryButton onClick={() => { setFormError(''); setNoSample({ line: l, withdraw: false, reason: '' }); }}><Ban size={14} /> No sample needed</SecondaryButton>}
                                <SecondaryButton onClick={() => openAdd(l.id)}><Plus size={14} /> Plan a sample</SecondaryButton></span>}
                        </div>
                        {l.waiver && (
                            <p className="px-4 py-2 text-sm bg-emerald-50 border-b border-emerald-100 text-emerald-900"><b>No sample needed</b> — {l.waiver.reason}
                                <span className="text-xs text-emerald-800"> · {l.waiver.by_name || '—'}, {day(new Date(l.waiver.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))}</span>
                                {editable && <button type="button" onClick={() => { setFormError(''); setNoSample({ line: l, withdraw: true, reason: '' }); }} className="ml-3 text-xs font-bold text-indigo-700 hover:underline">Withdraw</button>}</p>
                        )}
                        {rows.length === 0 ? <p className="px-4 py-3 text-sm text-slate-400">{l.needs_plan ? `No samples planned yet — the line can't be cut until the PP / size set is planned, or “no sample needed” is recorded${editable ? '' : ' by the merchandiser'}.` : l.waiver ? 'No samples planned. Planning one replaces “no sample needed”.' : l.cut_started ? 'No samples were planned before cutting started.' : `No samples planned for this line${editable ? ' — add the PP / size set the buyer needs.' : '.'}`}</p> : (
                            <table className="w-full text-sm min-w-[1000px]">
                                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                                    <th className="px-4 py-2">Sample</th><th className="px-3 py-2 text-right">Garments</th><th className="px-3 py-2">Needed by</th><th className="px-3 py-2">Before cutting</th>
                                    <th className="px-3 py-2">Rounds</th><th className="px-3 py-2">Where it stands</th><th className="px-3 py-2" /></tr></thead>
                                <tbody>{rows.map(p => {
                                    const late = p.status === 'PLANNED' && p.state !== 'APPROVED' && p.needed_by && p.needed_by < new Date().toISOString().slice(0, 10);
                                    const canRaise = editable && p.status === 'PLANNED' && ['NOT_STARTED', 'REJECTED'].includes(p.state);
                                    const need = (data.material?.needs || []).find(n => n.plan_line_id === p.id);
                                    return (
                                        <tr key={p.id} className={`border-t border-slate-100 align-top ${p.status === 'DROPPED' ? 'text-slate-400' : ''}`}>
                                            <td className="px-4 py-2"><b>{p.type_name}</b>{p.notes && <span className="block text-xs text-slate-500">{p.notes}</span>}</td>
                                            <td className="px-3 py-2 text-right tabular-nums">{p.garments}</td>
                                            <td className={`px-3 py-2 whitespace-nowrap ${late ? 'font-bold text-rose-700' : ''}`}>{day(p.needed_by)}{late ? ' · late' : ''}</td>
                                            <td className="px-3 py-2">{p.gates_cutting ? <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700"><Lock size={12} /> yes</span> : <span className="text-xs text-slate-500">no</span>}</td>
                                            <td className="px-3 py-2"><Rounds rounds={p.rounds} /></td>
                                            <td className="px-3 py-2"><PlanChip state={p.state} /><span className="block text-xs text-slate-500 mt-0.5 max-w-[260px]">{p.state_text}</span>
                                                {need?.problem && <span className="mt-1 flex items-start gap-1 text-xs font-semibold text-amber-800 max-w-[280px]"><AlertTriangle size={12} className="mt-0.5 shrink-0" /> Not on the buy list: {need.problem}</span>}
                                                {need && !need.problem && need.items.length > 0 && (
                                                    <span className="block text-xs text-slate-500 mt-0.5 max-w-[280px]" title={need.items.map(i => `${i.label}: ${qtyFmt(i.open, i.uom)} ${i.uom}`).join('\n')}>
                                                        Material for round {need.round_no}: {need.items.length} item(s) {need.basis === 'REQUEST' ? `still to hand over (${need.request_no})` : 'to source'}</span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-right whitespace-nowrap">
                                                {canRaise && <button type="button" disabled={busy} onClick={() => raise(p)} className="inline-flex items-center gap-1 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded px-2 py-1 mr-2 disabled:opacity-50"><Send size={12} /> Raise round {p.next_round}</button>}
                                                {editable && p.status === 'PLANNED' && <button type="button" onClick={() => openEdit(p)} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline mr-2"><Pencil size={12} /> Edit</button>}
                                                {editable && p.status === 'PLANNED' && p.state !== 'APPROVED' && (!p.gates_cutting || can.admin) && <button type="button" onClick={() => { setFormError(''); setDrop({ plan: p, reason: '' }); }} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-700"><Ban size={12} /> Drop</button>}
                                            </td>
                                        </tr>
                                    );
                                })}</tbody>
                                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold">
                                    <td className="px-4 py-2">Total · {rows.filter(p => p.status === 'PLANNED').length} planned{rows.some(p => p.status === 'DROPPED') ? ` · ${rows.filter(p => p.status === 'DROPPED').length} dropped` : ''}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{rows.filter(p => p.status === 'PLANNED').reduce((a, p) => a + p.garments, 0)}</td><td />
                                    <td className="px-3 py-2">{rows.filter(p => p.status === 'PLANNED' && p.gates_cutting).length} before cutting</td><td />
                                    <td className="px-3 py-2">{rows.filter(p => p.state === 'APPROVED').length} approved · {l.blockers.filter(b => !b.covered).length} holding cutting</td><td /></tr></tfoot>
                            </table>
                        )}
                    </div>
                );
            })}
            {data.material?.ready && planned.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 border-b border-slate-100">
                        <b className="text-slate-800">Material for planned samples</b>
                        <span className="text-sm text-slate-500">What their open rounds still need — bought on the buy list, issued from free stock</span>
                        {data.material.items.some(i => i.to_raise > 0) && <Link to={`/v3/planning/buy-list?order=${orderId}`} className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"><ShoppingCart size={13} /> Buy list for this order</Link>}
                    </div>
                    <SampleMaterial items={data.material.items} />
                </div>
            )}
            {planned.length > 0 && <p className="text-xs text-slate-500">{planned.length} sample(s) planned · {planned.filter(p => p.state === 'APPROVED').length} approved · {data.order_lines.reduce((a, l) => a + l.blockers.filter(b => !b.covered).length, 0)} holding cutting.</p>}

            {form && (
                <Modal title={form.plan ? `${form.plan.type_name} — line ${form.plan.line_no}` : `Plan a sample — line ${formLine?.line_no} · ${formLine?.style_code}`} onClose={() => setForm(null)}>
                    <div className="space-y-3 w-[min(900px,94vw)] max-h-[80vh] overflow-y-auto">
                        <div className="grid sm:grid-cols-3 gap-3">
                            {!form.plan && (
                                <Field label="Sample type *">
                                    <select className={inputCls} value={form.sample_type_id} onChange={e => { const t = types.find(x => x.id === e.target.value); setForm({ ...form, sample_type_id: e.target.value, gates: Boolean(t?.gates_cutting) }); }}>
                                        <option value="">— pick —</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}{t.gates_cutting ? ' (before cutting)' : ''}</option>)}
                                    </select>
                                </Field>
                            )}
                            <Field label="Needed by"><input className={inputCls} type="date" value={form.needed_by} onChange={e => setForm({ ...form, needed_by: e.target.value })} /></Field>
                            <Field label="Note"><input className={inputCls} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="e.g. with wash, buyer's fit model" /></Field>
                        </div>
                        <label className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${form.gates ? 'border-rose-300 bg-rose-50' : 'border-slate-200'}`}>
                            <input type="checkbox" className="mt-1" checked={form.gates} disabled={gateOffLocked && form.gates} onChange={e => setForm({ ...form, gates: e.target.checked })} />
                            <span><b>Buyer must approve before cutting</b><span className="block text-xs text-slate-600">No cut batch on this line until this sample is approved{gateOffLocked ? ' — only the factory admin can take this off' : ''}.</span></span>
                        </label>
                        {form.plan && form.plan.gates_cutting !== form.gates && <Field label="Why change it"><input className={inputCls} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="e.g. buyer waived the PP for this style" /></Field>}
                        {!form.grid ? <Loading /> : <CellsGrid grid={form.grid} cells={form.cells} setCells={(fn) => setForm(x => ({ ...x, cells: typeof fn === 'function' ? fn(x.cells) : fn }))} />}
                        {form.plan?.rounds?.length > 0 && <p className="text-xs text-slate-500">Changing the garments applies to the next round; rounds already raised keep theirs.</p>}
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setForm(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy || !form.grid || total === 0 || (!form.plan && !form.sample_type_id)} onClick={saveForm}>{form.plan ? 'Save' : 'Plan sample'} — {total} garment(s)</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {noSample && (
                <Modal title={`${noSample.withdraw ? 'Withdraw “no sample needed”' : 'No sample needed'} — line ${noSample.line.line_no} · ${noSample.line.style_code}`} onClose={() => setNoSample(null)}>
                    <div className="space-y-3 w-[min(460px,85vw)]">
                        <p className="text-sm text-slate-600">{noSample.withdraw ? (noSample.line.cut_started ? 'Cutting has already started on this line; it carries on.' : 'The line can\'t be cut again until a sample is planned or this is recorded anew.') : 'The line can be cut without an approved sample. Your name and the reason stay on the order.'}</p>
                        <Field label="Reason *"><textarea className={`${inputCls} min-h-[80px]`} value={noSample.reason} onChange={e => setNoSample({ ...noSample, reason: e.target.value })} autoFocus maxLength={1000} placeholder={noSample.withdraw ? 'e.g. buyer now asks for a PP' : 'e.g. repeat order — PP approved on order 0013'} /></Field>
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setNoSample(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy || !noSample.reason.trim()} onClick={() => run(() => (noSample.withdraw ? samplesApi.noSampleWithdraw : samplesApi.noSample)(noSample.line.id, noSample.reason.trim()), () => setNoSample(null))}>{noSample.withdraw ? 'Withdraw' : 'Record — no sample needed'}</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {drop && (
                <Modal title={`Drop ${drop.plan.type_name} — line ${drop.plan.line_no}`} onClose={() => setDrop(null)}>
                    <div className="space-y-3 w-[min(440px,85vw)]">
                        <p className="text-sm text-slate-600">{drop.plan.gates_cutting ? 'This sample holds cutting; dropping it lets the line be cut without it.' : 'The sample is no longer needed.'} Rounds already raised stay on record.</p>
                        <Field label="Reason *"><textarea className={`${inputCls} min-h-[80px]`} value={drop.reason} onChange={e => setDrop({ ...drop, reason: e.target.value })} autoFocus placeholder="e.g. buyer approved on the earlier style" /></Field>
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setDrop(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy || !drop.reason.trim()} onClick={() => run(() => samplesApi.dropPlan(drop.plan.id, drop.reason.trim()), () => setDrop(null))}>Drop sample</PrimaryButton></div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
