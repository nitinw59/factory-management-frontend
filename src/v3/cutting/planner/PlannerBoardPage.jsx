// The cutting planner's board (11 Dec 2026, migration 118; backend controllers/v3/cutPlannerController.js): order lines on
// approved, open orders with garments still to cut, and where their plan stands — no plan, a draft, sent back, with the
// cutting manager, approved, approved below the order. The factory's limits (plies a lay, pieces a marker, table length,
// end loss) under it; the cutting manager changes them.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cuttingApi } from '../../api/cuttingApi';
import { apiError } from '../../api/mastersApi';
import { PageHeader, inputCls, PrimaryButton, ErrorBox, Loading, SearchInput, useRowLink } from '../../components/ui';
import { Section, TONE } from '../../components/Section';
import { fmtDate } from '../../salesOrders/SalesOrderStatusBadge';
import { fmt } from '../cutShared';
import { StageBadge } from './plannerShared';

const STAGES = [
    ['ALL', 'All'], ['NONE', 'No plan'], ['DRAFT', 'Draft'], ['RETURNED', 'Sent back'], ['SUBMITTED', 'With cutting manager'], ['APPROVED', 'Approved'], ['BELOW', 'Below the order'],
];

export default function PlannerBoardPage() {
    const [params, setParams] = useSearchParams();
    const stage = params.get('stage') || 'ALL';
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [q, setQ] = useState('');
    const rowLink = useRowLink();
    useEffect(() => { cuttingApi.plannerBoard().then(res => setD(res.data)).catch(err => setError(apiError(err, 'Failed to load the board.'))); }, []);
    const lines = useMemo(() => {
        if (!d) return [];
        const s = q.trim().toLowerCase();
        return d.lines.filter(l => (stage === 'ALL' || (stage === 'BELOW' ? l.below : l.stage === stage))
            && (!s || `${l.order_no} ${l.customer_name} ${l.style_code} ${l.style_name}`.toLowerCase().includes(s)));
    }, [d, stage, q]);
    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    if (!d.ready) return <ErrorBox text="The cutting planner needs the database update (migration 118) first." />;
    const count = (k) => (k === 'ALL' ? d.lines.length : d.lines.filter(l => (k === 'BELOW' ? l.below : l.stage === k)).length);
    const tot = lines.reduce((t, l) => ({ ordered: t.ordered + l.ordered, cut: t.cut + l.cut, to_cut: t.to_cut + l.to_cut, batches: t.batches + l.batches }), { ordered: 0, cut: 0, to_cut: 0, batches: 0 });
    return (
        <div>
            <PageHeader title="Cut planner" subtitle="Plan lays and markers for each order line in a sandbox; the cutting manager approves the plan, and new cut batches start from it." />
            <ErrorBox text={error} />
            <div className="flex flex-wrap items-center gap-2 mb-4">
                {STAGES.map(([k, label]) => (
                    <button key={k} type="button" onClick={() => setParams(k === 'ALL' ? {} : { stage: k })}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${stage === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-300 hover:border-indigo-400'}`}>
                        {label} <span className={stage === k ? 'text-indigo-100' : 'text-slate-400'}>{count(k)}</span>
                    </button>
                ))}
                <div className="ml-auto w-72"><SearchInput value={q} onChange={setQ} placeholder="Order, customer, style…" /></div>
            </div>
            <Section title="Order lines" subtitle="earliest ship date first" tone="indigo">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className={TONE.indigo.head}>
                            <tr className="text-left text-xs uppercase tracking-wide">
                                <th className="px-4 py-2">Order · line</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Style</th><th className="px-3 py-2">Ship</th>
                                <th className="px-3 py-2 text-right">Colours</th><th className="px-3 py-2 text-right">Ordered</th><th className="px-3 py-2 text-right">Cut</th>
                                <th className="px-3 py-2 text-right">To cut</th><th className="px-3 py-2 text-right">Batches</th><th className="px-3 py-2">Plan</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {lines.map(l => (
                                <tr key={l.id} {...rowLink(`/v3/cutting/planner/lines/${l.id}`)} className="cursor-pointer hover:bg-slate-50 focus-visible:bg-indigo-50 focus:outline-none">
                                    <td className="px-4 py-2 font-semibold text-slate-800 whitespace-nowrap">{l.order_no} · {l.line_no}</td>
                                    <td className="px-3 py-2 text-slate-600">{l.customer_name}</td>
                                    <td className="px-3 py-2"><span className="font-semibold">{l.style_code}</span> <span className="text-slate-500">{l.style_name}</span></td>
                                    <td className="px-3 py-2 whitespace-nowrap text-slate-600">{l.ship_date ? fmtDate(l.ship_date) : '—'}</td>
                                    <td className="px-3 py-2 text-right">{l.colours}</td>
                                    <td className="px-3 py-2 text-right">{fmt(l.ordered, 0)}</td>
                                    <td className="px-3 py-2 text-right">{fmt(l.cut, 0)}</td>
                                    <td className="px-3 py-2 text-right font-semibold">{fmt(l.to_cut, 0)}</td>
                                    <td className="px-3 py-2 text-right">{l.batches}</td>
                                    <td className="px-3 py-2">
                                        <div className="flex flex-wrap items-center gap-1">
                                            <StageBadge status={l.stage} />
                                            {l.approved && l.stage !== 'APPROVED' && <span className="text-xs text-slate-500">approved v{l.approved.version_no}</span>}
                                            {l.below && <StageBadge status="BELOW" />}
                                            {l.versions.length > 0 && <span className="text-xs text-slate-400">{l.versions.length} version{l.versions.length === 1 ? '' : 's'}</span>}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {!lines.length && <tr><td colSpan={10} className="px-4 py-6 text-center text-slate-400">No order lines here.</td></tr>}
                        </tbody>
                        <tfoot className={`${TONE.indigo.foot} border-t font-semibold`}>
                            <tr>
                                <td className="px-4 py-2" colSpan={5}>{lines.length} line{lines.length === 1 ? '' : 's'}</td>
                                <td className="px-3 py-2 text-right">{fmt(tot.ordered, 0)}</td><td className="px-3 py-2 text-right">{fmt(tot.cut, 0)}</td>
                                <td className="px-3 py-2 text-right">{fmt(tot.to_cut, 0)}</td><td className="px-3 py-2 text-right">{tot.batches}</td><td />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </Section>
            <FactoryLimits settings={d.settings} canEdit={d.can.settings} onSaved={(s) => setD({ ...d, settings: s })} />
        </div>
    );
}

const LIMITS = [
    ['max_plies', 'Plies a lay, at most', 'the table and the cutting machine — a hard limit'],
    ['min_plies', 'Plies a lay, usually at least', 'below it the plan shows a warning'],
    ['max_garments', 'Pieces a marker, at most', 'a hard limit'],
    ['max_marker_in', 'Table length (in)', 'the longest marker'],
    ['end_loss_cm', 'End loss a ply (cm)', 'added to every ply on top of the marker'],
    ['min_end_bit_m', 'Usable end bit (m)', 'shorter is waste; a plan may change it'],
];

function FactoryLimits({ settings, canEdit, onSaved }) {
    const [f, setF] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const edit = () => setF({ ...Object.fromEntries(LIMITS.map(([k]) => [k, String(settings[k] ?? '')])), require_roll_check: settings.require_roll_check !== false });
    const save = async () => {
        setBusy(true); setError('');
        try { const res = await cuttingApi.savePlannerSettings(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === 'require_roll_check' ? v : Number(v)]))); onSaved(res.data); setF(null); }
        catch (err) { setError(apiError(err, 'Failed to save the limits.')); }
        finally { setBusy(false); }
    };
    return (
        <Section title="Factory limits" subtitle="every plan is checked against these" tone="slate"
            right={canEdit && !f ? <button type="button" onClick={edit} className="text-indigo-700 hover:underline">Change</button> : null}>
            <div className="p-4">
                <ErrorBox text={error} />
                <div className="grid grid-cols-6 gap-4">
                    {LIMITS.map(([k, label, hint]) => (
                        <div key={k}>
                            <div className="text-xs font-semibold text-slate-500">{label}</div>
                            {f ? <input className={`${inputCls} mt-1`} value={f[k]} inputMode="decimal" onChange={e => setF({ ...f, [k]: e.target.value })} />
                                : <div className="text-lg font-bold text-slate-800">{fmt(settings[k], 2)}</div>}
                            <div className="text-[11px] text-slate-400 mt-0.5">{hint}</div>
                        </div>
                    ))}
                </div>
                {/* roll checks (migration 122): a plan is sent only when every roll it uses has its own width and a shade band */}
                <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" disabled={!f} checked={f ? f.require_roll_check : settings.require_roll_check !== false} onChange={e => setF({ ...f, require_roll_check: e.target.checked })} />
                    <span><b>Roll check before sending</b> — a plan goes to the cutting manager only when every roll it uses has its own width and a shade band (the planner requests them)</span>
                </label>
                {f && <div className="flex gap-2 mt-3"><PrimaryButton busy={busy} onClick={save}>Save limits</PrimaryButton><button type="button" className="text-sm text-slate-500" onClick={() => setF(null)}>Cancel</button></div>}
            </div>
        </Section>
    );
}
