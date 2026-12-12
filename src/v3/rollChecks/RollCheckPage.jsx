// One roll check request (11 Dec 2026, migration 122). Every roll with where it is now, what the planner asked (width, shade
// band, or both), and its check. The fabric store enters the rolls in stock, the cutting manager the rolls at cutting — into the
// same roll check record as the Group rolls page. A roll is done when saved with what was asked; the request closes when all are.
// Width boxes start empty for a roll asked for its width, so the number comes from a tape, never the fabric's nominal width.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Save, X, CheckCircle2 } from 'lucide-react';
import { rollChecksApi } from '../api/rollChecksApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, inputCls } from '../components/ui';
import { RC_STATUS, when } from './RollChecksPage';

const fmtN = (n, d = 2) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });
const SRC = { MEASURED: 'roll check', GRN: 'GRN', STORE: 'store' };
const asked = (r) => [r.need_width && 'width', r.need_shade && 'shade band'].filter(Boolean).join(' + ');

export default function RollCheckPage() {
    const { id } = useParams();
    const [params] = useSearchParams();
    const [d, setD] = useState(null);
    const [vals, setVals] = useState({});    // roll id → { w, unit, shade, notes }
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [reason, setReason] = useState('');
    const [only, setOnly] = useState(params.get('side') || '');

    const start = (data) => {
        setD(data);
        // a roll asked for its width (or band) and not done yet starts empty; otherwise it shows what the roll has
        setVals(Object.fromEntries(data.rolls.map(r => [r.roll_id, {
            w: !r.done_at && r.need_width ? '' : (r.measured_width ?? '') === '' ? '' : String(r.measured_width),
            unit: r.measured_width_unit || 'in',
            shade: !r.done_at && r.need_shade ? '' : (r.shade_group || ''),
            notes: r.check_notes || '',
        }])));
    };
    const load = useCallback(() => rollChecksApi.get(id).then(r => start(r.data)).catch(err => setError(apiError(err, 'Failed to load the request.'))), [id]);
    useEffect(() => { load(); }, [load]);

    const mine = (r) => (r.side === 'STORE' ? d?.can?.STORE : d?.can?.CUTTING);
    const changedRows = useMemo(() => {
        if (!d) return [];
        return d.rolls.filter(r => mine(r) && d.status === 'OPEN').filter(r => {
            const v = vals[r.roll_id] || {};
            const was = { w: r.measured_width == null ? '' : String(r.measured_width), shade: r.shade_group || '', notes: r.check_notes || '' };
            // a roll not done yet counts once something is typed for it; a done roll when its values change
            return (!r.done_at && (v.w !== '' || v.shade !== '')) || v.w !== was.w || v.shade.toUpperCase() !== was.shade || v.notes !== was.notes || (v.w !== '' && v.unit !== (r.measured_width_unit || 'in'));
        });
    }, [d, vals]);   // eslint-disable-line react-hooks/exhaustive-deps

    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    const set = (rid, k, v) => setVals(prev => ({ ...prev, [rid]: { ...prev[rid], [k]: v } }));
    const shown = d.rolls.filter(r => !only || r.side === only);
    const bands = (r) => (d.shade_bands[r.fabric_item_id] || []).map(b => b.band);
    const incomplete = changedRows.filter(r => !r.done_at && ((r.need_width && !(Number(vals[r.roll_id].w) > 0)) || (r.need_shade && !vals[r.roll_id].shade.trim())));
    const save = async () => {
        setBusy(true); setError(''); setMsg('');
        try {
            const rolls = changedRows.map(r => {
                const v = vals[r.roll_id];
                return { fabric_roll_id: r.roll_id, ...(v.shade.trim() ? { shade_group: v.shade.trim() } : {}), ...(v.w !== '' ? { measured_width: v.w, width_unit: v.unit } : {}), notes: v.notes };
            });
            const res = await rollChecksApi.saveRolls(rolls, d.order_id);
            setMsg(`Saved ${rolls.length} roll${rolls.length === 1 ? '' : 's'}${res.data.done ? ` — ${res.data.done} done` : ''}.${res.data.closed.length ? ` ${res.data.closed.join(', ')} is complete — the planner sees it now.` : ''}`);
            await load();
        } catch (err) { setError(apiError(err, 'Failed to save.')); }
        finally { setBusy(false); }
    };
    const cancel = async () => {
        setBusy(true); setError('');
        try { const res = await rollChecksApi.cancel(id, reason); start(res.data); setCancelling(false); setMsg('Request cancelled.'); }
        catch (err) { setError(apiError(err, 'Failed to cancel.')); }
        finally { setBusy(false); }
    };
    const st = RC_STATUS[d.status] || {};
    const count = (side) => ({ n: d.rolls.filter(r => r.side === side).length, done: d.rolls.filter(r => r.side === side && r.done_at).length });
    const s = count('STORE'), c = count('CUTTING');
    const uoms = [...new Set(shown.map(r => r.uom))];
    return (
        <div>
            <PageHeader title={<span className="flex items-center gap-3">Roll check {d.request_no} <span className={`text-xs font-black px-2 py-0.5 rounded border ${st.cls}`}>{st.label}</span></span>}
                subtitle={`${d.order_no} · line ${d.line_no} · ${d.style_code} ${d.style_name} · ${d.customer_name} · asked by ${d.requested_by_name || '—'} ${when(d.requested_at)}`}
                actions={<Link to="/v3/roll-checks" className="text-sm font-semibold text-indigo-700 hover:underline">All roll checks</Link>} />
            {d.note && <p className="mb-3 text-sm rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-900 px-3 py-2"><b>Planner's note:</b> {d.note}</p>}
            {d.status === 'CANCELLED' && <p className="mb-3 text-sm rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">Cancelled {when(d.closed_at)} by {d.cancelled_by_name || '—'}: {d.cancel_reason}</p>}
            {d.status === 'DONE' && <p className="mb-3 text-sm rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 px-3 py-2"><CheckCircle2 size={14} className="inline mr-1" />Every roll done {when(d.closed_at)}.</p>}
            {d.status === 'OPEN' && (
                <div className="mb-3 text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2">
                    <b>How to measure:</b> the usable width — edge to edge without the selvedge and pin holes — at the start, middle and end of the roll; enter the <b>narrowest</b>. Knits and stretch fabric: after relaxing.
                    {' '}<b>Shade band:</b> compare with the fabric's shade blanket and keep to the bands already used for the fabric.
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2 mb-2 text-sm">
                {[['', `All ${d.rolls.length}`], ['STORE', `In the store ${s.done}/${s.n} done`], ['CUTTING', `At cutting ${c.done}/${c.n} done`]].map(([k, label]) => (
                    <button key={k || 'all'} type="button" onClick={() => setOnly(k)} className={`px-2.5 py-1 rounded-lg border ${only === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-700'}`}>{label}</button>
                ))}
            </div>
            <ErrorBox text={error} />
            {msg && <p className="mb-3 text-sm rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2">{msg}</p>}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-3">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
                        <tr>
                            <th className="px-3 py-2">Roll</th><th className="px-3 py-2">Fabric</th><th className="px-3 py-2">Dye lot</th><th className="px-3 py-2">Where</th><th className="px-3 py-2 text-right">Length</th>
                            <th className="px-3 py-2">Asked</th><th className="px-3 py-2">Width on record</th><th className="px-3 py-2 w-40">Measured width</th><th className="px-3 py-2 w-28">Shade band</th><th className="px-3 py-2">Notes</th><th className="px-3 py-2">Done</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {shown.map(r => {
                            const v = vals[r.roll_id] || {};
                            const edit = mine(r) && d.status === 'OPEN';
                            const needW = !r.done_at && r.need_width, needS = !r.done_at && r.need_shade;
                            return (
                                <tr key={r.roll_id} className={`align-top ${r.done_at ? 'bg-emerald-50/40' : ''}`}>
                                    <td className="px-3 py-2 font-semibold whitespace-nowrap">{r.roll_no}</td>
                                    <td className="px-3 py-2 text-xs">{r.fabric_label}</td>
                                    <td className="px-3 py-2">{r.dye_lot || <span className="text-slate-400">—</span>}</td>
                                    <td className="px-3 py-2 whitespace-nowrap">{r.side === 'STORE' ? 'Store' : 'Cutting'}{r.location && r.side === 'STORE' ? <span className="block text-xs text-slate-500">{r.location}</span> : null}</td>
                                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{r.side === 'STORE' ? `${fmtN(r.qty)} ${r.uom}` : <span className="text-slate-400">issued</span>}</td>
                                    <td className="px-3 py-2 whitespace-nowrap">{asked(r)}{r.had_width_src && r.had_shade ? <span className="block text-xs text-slate-500">check again</span> : null}</td>
                                    <td className="px-3 py-2 text-xs whitespace-nowrap">{r.width_src ? `${fmtN(r.width_src === 'MEASURED' ? r.measured_width : r.width, 1)} ${r.width_src === 'MEASURED' ? r.measured_width_unit : r.width_unit} · ${SRC[r.width_src]}` : <span className="text-amber-700">none{r.item_width ? ` (fabric ${fmtN(r.item_width, 1)} ${r.item_width_unit})` : ''}</span>}</td>
                                    <td className="px-3 py-2">{edit ? (
                                        <div className="flex gap-1">
                                            <input className={`${inputCls} !px-2 !py-1 w-20 ${needW && !(Number(v.w) > 0) ? 'border-amber-400 bg-amber-50' : ''}`} inputMode="decimal" value={v.w} placeholder={needW ? 'measure' : ''}
                                                aria-label={`Measured width of roll ${r.roll_no}`} onChange={e => set(r.roll_id, 'w', e.target.value.replace(/[^0-9.]/g, ''))} />
                                            <select className="border border-slate-300 rounded px-1 text-xs" value={v.unit} onChange={e => set(r.roll_id, 'unit', e.target.value)} aria-label="Unit"><option value="in">in</option><option value="cm">cm</option></select>
                                        </div>
                                    ) : r.measured_width != null ? `${fmtN(r.measured_width, 1)} ${r.measured_width_unit}` : <span className="text-slate-400">—</span>}</td>
                                    <td className="px-3 py-2">{edit ? (
                                        <>
                                            <input className={`${inputCls} !px-2 !py-1 w-20 uppercase ${needS && !v.shade.trim() ? 'border-amber-400 bg-amber-50' : ''}`} maxLength={10} value={v.shade} list={`bands-${r.fabric_item_id}`}
                                                aria-label={`Shade band of roll ${r.roll_no}`} onChange={e => set(r.roll_id, 'shade', e.target.value.toUpperCase())} />
                                            <datalist id={`bands-${r.fabric_item_id}`}>{bands(r).map(b => <option key={b} value={b} />)}</datalist>
                                        </>
                                    ) : r.shade_group ? <b>{r.shade_group}</b> : <span className="text-slate-400">—</span>}</td>
                                    <td className="px-3 py-2">{edit ? <input className={`${inputCls} !px-2 !py-1`} maxLength={500} value={v.notes} onChange={e => set(r.roll_id, 'notes', e.target.value)} aria-label={`Notes for roll ${r.roll_no}`} /> : <span className="text-xs text-slate-600">{r.check_notes || ''}</span>}</td>
                                    <td className="px-3 py-2 text-xs whitespace-nowrap">{r.done_at ? <span className="text-emerald-700 font-semibold">✓ {r.done_by_name || ''}<span className="block font-normal text-slate-500">{when(r.done_at)}</span></span>
                                        : !mine(r) && d.status === 'OPEN' ? <span className="text-slate-500">{r.side === 'STORE' ? 'the fabric store' : 'the cutting manager'}</span> : ''}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                        <tr><td className="px-3 py-2" colSpan={4}>Total · {shown.length} roll{shown.length === 1 ? '' : 's'}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{uoms.length === 1 && shown.some(r => r.side === 'STORE') ? `${fmtN(shown.filter(r => r.side === 'STORE').reduce((t, r) => t + r.qty, 0))} ${uoms[0]}` : ''}</td>
                            <td className="px-3 py-2" colSpan={5}>{shown.filter(r => r.done_at).length} of {shown.length} done</td><td /></tr>
                    </tfoot>
                </table>
            </div>
            {d.status === 'OPEN' && (
                <div className="flex flex-wrap items-center gap-3">
                    {(d.can.STORE || d.can.CUTTING) && <PrimaryButton busy={busy} disabled={busy || !changedRows.length} onClick={save}><Save size={15} /> Save {changedRows.length} roll{changedRows.length === 1 ? '' : 's'}</PrimaryButton>}
                    {incomplete.length > 0 && <span className="text-xs text-amber-700">{incomplete.length} roll{incomplete.length === 1 ? '' : 's'} still miss{incomplete.length === 1 ? 'es' : ''} what was asked — saved as far as entered, done once complete.</span>}
                    {d.can.cancel && !cancelling && <button type="button" className="ml-auto text-sm text-slate-500 hover:text-rose-700" onClick={() => setCancelling(true)}>Cancel request</button>}
                    {cancelling && (
                        <span className="ml-auto flex items-end gap-2">
                            <input autoFocus className={`${inputCls} w-72`} placeholder="Why (needed)" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
                            <SecondaryButton disabled={busy || !reason.trim()} onClick={cancel}><X size={14} /> Cancel request</SecondaryButton>
                            <button type="button" className="text-sm text-slate-500" onClick={() => setCancelling(false)}>Keep it</button>
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
