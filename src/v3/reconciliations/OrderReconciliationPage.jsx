// Sales order reconciliation (2 Dec 2026). Owner: "combine both fabric and trims reco report in 1 page and give complete access
// to accountant with all details including prices" → "build reco report with complete drilldown with all detailed calculations and
// investigative report for accountant user".
// One page per sales order: the material cost (fabric issued + trims net handed, a garment planned and actual), the
// investigation (findings largest ₹ first, each opening the rows behind it), the fabric (from the order's fabric report, or worked
// out now) and the trims (every kit added up per item). Every figure opens its rows — roll, end bit, issue slip, kit line, colour ×
// size — with the working; every ₹ opens quantity × rate, and every rate opens the GRN / PO / standard rate behind it.
// Quantities for everyone who sees reconciliations; rates, values and ₹ findings for the price roles only (the API leaves them out).
// 22 Dec 2026 (owner, SO3/2026-27/0008: "fabric consumed is of ₹7,46,950.58 but grn and invoice of fabric is invoice 62" → "build
// all five"): BOM a garment without the cut allowance; extra found on the rolls at ₹0; rates from this order's invoices (GRN rate
// while not billed); a Received → billed → consumed table with the GRN and invoice links and what is not billed; shell and
// pocketing apart; trims not counted said on the Material tile; Fabric column frozen with the garment colours.
// 22 Dec 2026, same day (owner: "whatever fabric was assigned to cutting from fabric store is final number we take as our cost" →
// "issued in issue slip" → "build it"): the fabric cost is the issue slips cutting received − returns, × the landed rate; no laid /
// consumed / short / end-bit columns here (Cutting → the order line keeps them for the production team).
// 22 Dec 2026, phase 1 of the redesign (owner: "only values, no explanation, no trail" → "build phase 1 first"): header chips, In
// short, cost sheet (planned = BOM × PO rate), where the difference came from, actions by department; the tables below are the detail.
// 23 Dec 2026, phase 4 ("build phase 4"): approved as at — the price roles' approver (factory admin, merchandiser, accountant)
// approves the figures on screen; the server keeps them whole (refused if they moved since the page opened). The live page shows the
// approval and whether its figures still match; an approved copy opens read-only (?copy=id) with the same drill-downs, Excel and
// print. Print is now an A4 PDF (orderReconPdf.js) — letterhead, the answer, the trail, sign-off boxes, stamped unless approved.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { AlertTriangle, CheckCircle2, Download, Printer } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { downloadOrderReconPdf } from './orderReconPdf';
import { reconciliationsApi } from '../api/reconciliationsApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useSeesPrices } from '../V3Access';
import { fmt, money, when } from './recShared';
import { Drill, DrillPanel } from './DrillDown';
import { TrimsSection, addTrimSheets } from './OrderTrimsPage';

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const SEV = { high: ['High', 'bg-rose-100 text-rose-800 border-rose-300'], medium: ['Medium', 'bg-amber-50 text-amber-800 border-amber-300'], low: ['Low', 'bg-slate-50 text-slate-600 border-slate-300'] };
// the figure a finding opens (the panel puts the item's name in front)
const FIG = { material_value: 'Material cost', fabric_value: 'Fabric issued ₹', slips: 'Issued on the slips', cost_value: 'Fabric cost ₹', per_garment: 'Issued a garment', over_under_value: 'Over / under the BOM ₹', trim_value: 'Trims net handed ₹', cost_per_garment: 'Cost a garment', over_value: 'Over the BOM ₹', unaccounted: 'Not accounted', short: 'Short', written_off: 'Written off', not_cut: 'Not cut', end_bits_in_cutting: 'End bits in cutting', consumption: 'Consumed',
    rate: 'Rate', variance: 'Over / under', not_handed: 'Not handed', handed: 'Handed' };
// figures whose rows are a list to search (open on the flagged ones); the rest are workings, shown whole
const ROW_LISTS = ['unaccounted', 'short', 'written_off', 'handed', 'not_handed'];
const perG = (v) => (v == null ? '—' : `₹${fmt(v, 2)}`);

export default function OrderReconciliationPage() {
    const prices = useSeesPrices();
    const [params, setParams] = useSearchParams();
    const orderId = params.get('order') || '';
    const assume = params.get('assume') === '1';
    const copyId = params.get('copy') || '';   // an approved copy, read-only (23 Dec 2026)
    const { user } = useAuth();
    const [orders, setOrders] = useState(null);
    const [data, setData] = useState(null);
    const [detail, setDetail] = useState(null);
    const [copy, setCopy] = useState(null);     // the approved copy shown (its approval record)
    const [live, setLive] = useState(null);     // with a copy shown: the live answer, to compare
    const [perm, setPerm] = useState(null);
    const [tick, setTick] = useState(0);        // reload after approving / withdrawing
    const [printing, setPrinting] = useState(false);
    const [error, setError] = useState('');
    const [drill, setDrill] = useState(null);   // { part, section, col, title, flagged }
    const set = (o, a, c) => setParams({ ...(o ? { order: o } : {}), ...(a ? { assume: '1' } : {}), ...(c ? { copy: c } : {}) });
    useEffect(() => { reconciliationsApi.materialOrders().then(r => setOrders(r.data)).catch(err => setError(apiError(err, 'Failed to load the orders.'))); }, [tick]);
    useEffect(() => { reconciliationsApi.permissions().then(r => setPerm(r.data)).catch(() => setPerm({})); }, []);
    useEffect(() => {
        setData(null); setDetail(null); setError(''); setDrill(null); setCopy(null); setLive(null);
        if (!orderId) return;
        if (copyId) {
            reconciliationsApi.orderApproval(orderId, copyId).then(r => {
                setCopy(r.data.approval); setData(r.data.material); setDetail(r.data.detail || { failed: true });
                reconciliationsApi.orderMaterial(orderId, r.data.approval.assume_kits).then(x => setLive(x.data)).catch(() => {});
            }).catch(err => setError(apiError(err, 'Failed to load the approved copy.')));
            return;
        }
        reconciliationsApi.orderMaterial(orderId, assume).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
        reconciliationsApi.orderMaterialDetail(orderId, assume).then(r => setDetail(r.data)).catch(() => setDetail({ failed: true }));
    }, [orderId, assume, copyId, tick]);
    const print = async () => {
        setPrinting(true);
        try { await downloadOrderReconPdf({ data, detail, prices, copy, approval: copy ? null : data.approval, assume: copy ? copy.assume_kits : assume, printedBy: user?.name || user?.email || '' }); }
        catch (e) { setError(`Could not make the PDF: ${e.message}`); } finally { setPrinting(false); }
    };
    const open = (part) => (section, col, title, flagged) => setDrill({ part, section, col, title: title || FIG[col] || col, flagged });
    const D = (part) => (detail && !detail.failed ? detail[part] : null);
    const m = data?.money;
    return (
        <div>
            <PageHeader title="Sales order reconciliation" subtitle="Fabric and trims of one order on one page — the material cost, what to look into, and the rows and working behind every figure." />
            <div className="flex flex-wrap items-center gap-2 mb-3 print:hidden">
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[340px]" value={orderId} onChange={e => set(e.target.value, assume)} aria-label="Sales order">
                    <option value="">{orders ? '— pick a sales order —' : 'Loading…'}</option>
                    {(orders || []).map(o => <option key={o.id} value={o.id}>{o.order_no} · {o.customer} · {o.batches} batch(es), {o.kits} kit(s){o.fabric_report ? ` · fabric report ${o.fabric_report.toLowerCase().replace('_', ' ')}` : ''}{o.cost_approved_version ? ` · cost approved v${o.cost_approved_version}` : ''}</option>)}
                </select>
                {!copyId && <label className="inline-flex items-center gap-1.5 text-sm text-slate-700" title="For trim kits never handed in 3.0 (trims given out another way): handed = the kit. A report only — nothing is saved, no stock moves.">
                    <input type="checkbox" checked={assume} onChange={e => set(orderId, e.target.checked)} /> Count kits not handed in 3.0 as handed in full</label>}
                {data && <div className="ml-auto flex items-center gap-3">
                    <button type="button" onClick={print} disabled={printing} className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700 disabled:opacity-50" title="A4 PDF for the file — the approved copy, or the live figures stamped as not approved"><Printer size={15} /> {printing ? 'Making the PDF…' : 'Print (A4 PDF)'}</button>
                    <button type="button" onClick={() => download(data, detail, prices, copy)} className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel{detail && !detail.failed ? ' (with every row)' : ''}</button>
                </div>}
            </div>
            <ErrorBox text={error} />
            {!orderId ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-8 text-center">Pick a sales order.</p> : !data ? (!error && <Loading />) : (<>
                <OrderHeader data={data} detail={detail} assume={copy ? copy.assume_kits : assume} copy={copy} />
                <ApprovalBar key={`${orderId}:${copyId}:${tick}`} data={data} detail={detail} copy={copy} live={live} prices={prices} canApprove={Boolean(perm?.approve_cost)} assume={assume} orderId={orderId}
                    onChanged={() => setTick(t => t + 1)} openCopy={(id) => set(orderId, false, id)} toLive={() => set(orderId, copy?.assume_kits)} />
                <nav className="sticky top-0 z-10 -mx-1 px-1 py-1.5 mb-3 bg-slate-50/95 backdrop-blur flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold text-indigo-700 print:hidden">
                    {prices && data.story && <a href="#in-short">In short</a>}{prices && data.cost_sheet && <a href="#cost-sheet">Cost sheet</a>}<a href="#actions">Actions{detail?.investigation ? ` (${detail.investigation.findings.length})` : ''}</a>{data.by_colour?.rows?.length > 0 && <a href="#by-colour">By colour</a>}{data.trail && Object.keys(data.trail).length > 0 && <a href="#trail">Trail</a>}{data.flow?.stages?.length > 0 && <a href="#flow">Cut → dispatched</a>}<a href="#fabric">Fabric ({data.fabric.fabrics.length})</a>{data.fabric.supply && Object.keys(data.fabric.supply).length > 0 && <a href="#billing">Received → billed → issued</a>}<a href="#trims">Trims ({data.trims.items.length})</a>
                </nav>

                {prices && data.story && <InShort data={data} inv={detail && !detail.failed ? detail.investigation : null} />}
                {prices && data.cost_sheet && <CostSheet data={data} detail={D('order')} onOpen={open('order')} />}
                {prices && data.fabric.fabrics.length > 0 && <Variance data={data} />}
                {data.by_colour?.rows?.length > 0 && <ByColour data={data} prices={prices} />}
                {m?.unpriced_items > 0 && prices && <p className="mb-5 -mt-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{m.unpriced_items} item(s) have no rate and are left out of the money — the cost is understated. <Link to="/v3/masters/trim-rates" className="font-bold underline">Trim rates</Link></p>}

                <section id="actions" className="mb-6"><h2 className="text-lg font-black text-slate-900">Actions by department</h2>
                    <p className="mb-2 text-sm text-slate-500">Who has to do what for this order's figures to be final. <b className="text-slate-700">Open ₹</b> is money that can still come back — a supplier claim, fabric to return, trims unaccounted; over the BOM is already in the cost's difference, so it is not added again.</p>
                    {!detail ? <Loading /> : detail.failed ? <p className="text-sm text-rose-700">Could not load.</p> : <Actions inv={detail.investigation} prices={prices} onOpen={(f) => setDrill({ part: f.ref.part, section: f.ref.section, col: f.ref.col, title: FIG[f.ref.col] || f.ref.col, flagged: ROW_LISTS.includes(f.ref.col) })} />}
                </section>

                {data.trail && Object.keys(data.trail).length > 0 && <Trail data={data} prices={prices} />}
                {data.flow?.stages?.length > 0 && <Onward data={data} prices={prices} />}

                <p className="mt-2 mb-3 text-xs font-black uppercase tracking-widest text-slate-400 border-t border-slate-200 pt-4">The detail behind the figures</p>
                <section id="fabric" className="mb-5"><H>Fabric</H>
                    <FabricSection f={data.fabric} prices={prices} detail={D('fabric')} onOpen={open('fabric')} />
                </section>

                {data.fabric.supply && Object.keys(data.fabric.supply).length > 0 && <section id="billing" className="mb-5"><H>Fabric received → billed → issued</H>
                    <SupplySection f={data.fabric} prices={prices} detail={D('fabric')} onOpen={open('fabric')} />
                </section>}

                <section id="trims" className="mb-5"><H>Trims</H>
                    <TrimsSection data={data.trims} prices={prices} assume={assume} detail={D('trims')} onOpen={open('trims')} />
                </section>
                <p className="text-xs text-slate-500 print:hidden">Underlined figures open the rows behind them; a red dot marks flagged rows. Every ₹ opens quantity × rate; a rate opens the GRN / PO / standard rate it comes from.</p>
            </>)}
            {drill && D(drill.part) && <DrillPanel detail={D(drill.part)} open={drill} onClose={() => setDrill(null)} />}
        </div>
    );
}

const H = ({ children }) => <p className="text-xs font-black uppercase tracking-widest text-slate-500 mb-2">{children}</p>;

// ── Phase 1 of the page redesign (22 Dec 2026, owner: "only values, no explanation, no trail … do deep research how can we present
// this data" → "build phase 1 first"): the answer first — header chips (how final), In short (sentences from the API), the cost sheet
// (planned = BOM × PO rate against actual), where the difference came from (usage per fabric + rate), and actions by department
// (who does what; open ₹ = money that can still come back, the over-BOM variance not added twice). The tables below stay as the detail.
const inr = (v) => (v == null ? '—' : `₹${Math.round(Number(v)).toLocaleString('en-IN')}`);
const inrS = (v) => (v == null ? '—' : `${v > 0.5 ? '+' : v < -0.5 ? '−' : ''}₹${Math.round(Math.abs(Number(v))).toLocaleString('en-IN')}`);
const pctS = (v) => (v == null ? '—' : `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 1 })} %`);
const diffTone = (v) => (v > 0.5 ? 'text-orange-700' : v < -0.5 ? 'text-sky-700' : 'text-slate-500');
const Chip = ({ tone, title, children }) => <span title={title} className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${tone === 'amber' ? 'bg-amber-50 text-amber-900 border-amber-200' : tone === 'green' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-white text-slate-700 border-slate-200'}`}>{children}</span>;

function OrderHeader({ data, detail, assume, copy }) {
    const o = data.order, f = data.fabric;
    const kits = data.trims.batches || [];
    const counted = (data.trims.items || []).length > 0;   // money (trims_counted) is left out for the stores
    const trims = !counted ? (kits.length ? 'Trims: not counted — no kit handed in 3.0' : 'Trims: no kits') : kits.some(b => b.source === 'ASSUMED') ? 'Trims: estimate — kits counted as handed in full' : 'Trims: kits handed, less returns';
    const rep = f.report;
    // the cutting manager's fabric report — its own approval, not the order's cost approval below (23 Dec 2026: said apart)
    const approval = !rep ? 'Cutting fabric report: not generated' : rep.outdated ? `Cutting fabric report run ${rep.run_no} outdated` : rep.status === 'APPROVED' ? `Cutting fabric report run ${rep.run_no} approved` : `Cutting fabric report run ${rep.run_no} ${rep.status === 'SENT_BACK' ? 'sent back' : 'waiting for approval'}`;
    return (
        <div className="mb-3">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <h2 className="text-2xl font-black text-slate-900">{o.order_no} — material cost</h2>
                <span className="text-sm text-slate-600">{o.customer}{o.style ? ` · ${o.style}` : ''}{o.order_date ? ` · ordered ${new Date(o.order_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''} · {(o.colours || []).length} colour(s) · {fmt(o.ordered, 0)} garments · {o.status?.toLowerCase()}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
                {f.provisional.length > 0 ? <Chip tone="amber" title={f.provisional.join('\n')}>Provisional — {f.provisional.length} thing(s) will still change it</Chip> : <Chip tone="green">Nothing open that changes the fabric</Chip>}
                <Chip tone={o.cut < o.ordered ? 'amber' : null}>Cut {fmt(o.cut, 0)} of {fmt(o.ordered, 0)}</Chip>
                <Chip>Fabric: issue slips, invoice rates</Chip>
                <Chip tone={!counted || assume ? 'amber' : null}>{trims}</Chip>
                <Chip tone={!rep || rep.outdated || rep.status !== 'APPROVED' ? 'amber' : 'green'}>{approval}</Chip>
                <span className="text-xs text-slate-500">{copy ? `Figures as at ${when(copy.approved_at)} (approved copy)` : detail?.live_at ? `Worked out ${when(detail.live_at)}` : !detail ? 'loading the rows behind the figures…' : ''}{detail?.failed ? <span className="text-rose-700"> the rows behind the figures could not be loaded</span> : ''}</span>
            </div>
        </div>);
}

// ── Phase 4 (23 Dec 2026, owner: "build phase 4"): approved as at. Live page — the approval and whether the live figures still
// match it, Approve as at now / Withdraw, the approved copies; an approved copy — what it is, and how the live figures differ now.
const who = (a) => `${a.approved_by || '—'}${a.role_label ? ` (${a.role_label})` : ''}`;
function ApprovalBar({ data, detail, copy, live, prices, canApprove, assume, orderId, onChanged, openCopy, toLive }) {
    const [mode, setMode] = useState(null);   // 'approve' | 'withdraw'
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);     // { text, reload }
    const [hist, setHist] = useState(null);   // the order's approvals, when opened
    const showHist = () => (hist ? setHist(null) : reconciliationsApi.orderApprovals(orderId).then(r => setHist(r.data)).catch(e => setErr({ text: apiError(e, 'Failed to load the approvals.') })));
    const act = async (fn) => {
        setBusy(true); setErr(null);
        try { await fn(); onChanged(); } catch (e) { setErr({ text: apiError(e, 'Failed.'), reload: e?.response?.status === 409 }); } finally { setBusy(false); }
    };
    const btn = 'px-3 py-1.5 rounded-lg text-xs font-bold border';
    const actualOf = (d) => d?.cost_sheet?.total?.actual_value;
    const Hist = () => hist && (
        <div className="mt-2 bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
                <thead className="text-[10px] font-bold uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-1.5 text-left">Copy</th><th className="px-3 py-1.5 text-left">Approved</th><th className="px-3 py-1.5 text-left">By</th>
                    {prices && <th className="px-3 py-1.5 text-right">Material ₹</th>}<th className="px-3 py-1.5 text-right">Cut</th><th className="px-3 py-1.5 text-left">Note · since</th><th className="px-3 py-1.5" /></tr></thead>
                <tbody>{hist.map(h => (
                    <tr key={h.id} className="border-t border-slate-100 align-top">
                        <td className="px-3 py-1.5 font-bold text-slate-800">v{h.version_no} <span className={`ml-1 text-[10px] font-black px-1.5 py-0.5 rounded ${h.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : h.status === 'WITHDRAWN' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'}`}>{h.status.toLowerCase()}</span></td>
                        <td className="px-3 py-1.5">{when(h.approved_at)}</td><td className="px-3 py-1.5">{who(h)}</td>
                        {prices && <td className="px-3 py-1.5 text-right tabular-nums">{inr(h.totals?.money?.actual)}</td>}
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(h.totals?.cut, 0)}</td>
                        <td className="px-3 py-1.5 whitespace-normal min-w-[220px] text-slate-600">{h.note || '—'}{h.status === 'WITHDRAWN' && <span className="block text-rose-700">withdrawn {when(h.withdrawn_at)} by {h.withdrawn_by || '—'}: {h.withdrawn_reason}</span>}{h.status === 'SUPERSEDED' && <span className="block text-slate-500">superseded {when(h.superseded_at)}</span>}</td>
                        <td className="px-3 py-1.5 text-right">{copy?.id === h.id ? <span className="text-slate-400">shown</span> : <button type="button" onClick={() => openCopy(h.id)} className="font-bold text-indigo-700 hover:underline">Open</button>}</td>
                    </tr>))}
                    {!hist.length && <tr><td colSpan={7} className="px-3 py-3 text-center text-slate-400">No approved copies yet.</td></tr>}</tbody>
                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-700"><td className="px-3 py-1.5" colSpan={prices ? 7 : 6}>{hist.length} cop{hist.length === 1 ? 'y' : 'ies'} · {hist.filter(h => h.status === 'APPROVED').length} approved now</td></tr></tfoot>
            </table>
        </div>);
    const Err = () => err && <p className="mt-2 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err.text}{err.reload && <button type="button" onClick={onChanged} className="ml-2 font-bold underline">Reload</button>}</p>;

    // ── an approved copy
    if (copy) {
        const la = live?.approval, same = la && la.id === copy.id && la.same;
        const d = prices && live && actualOf(live) != null && copy.totals?.money?.actual != null ? r2(actualOf(live) - copy.totals.money.actual) : null;
        const tone = copy.status === 'APPROVED' ? 'bg-indigo-50 border-indigo-200' : copy.status === 'WITHDRAWN' ? 'bg-rose-50 border-rose-200' : 'bg-slate-100 border-slate-300';
        return (
            <div className={`mb-4 border rounded-xl px-4 py-3 ${tone} print:hidden`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="text-sm text-slate-800">
                        <p className="font-black text-slate-900">Approved copy v{copy.version_no}{copy.status !== 'APPROVED' ? ` — ${copy.status.toLowerCase()}` : ''}: the figures as they stood on {when(copy.approved_at)}, approved by {who(copy)}.</p>
                        {copy.note && <p className="text-slate-600">Note: {copy.note}</p>}
                        {copy.status === 'SUPERSEDED' && <p className="text-slate-600">Superseded {when(copy.superseded_at)} by a later approval.</p>}
                        {copy.status === 'WITHDRAWN' && <p className="text-rose-800 font-semibold">Withdrawn {when(copy.withdrawn_at)} by {copy.withdrawn_by || '—'}: {copy.withdrawn_reason}</p>}
                        {copy.assume_kits && <p className="text-amber-800">The trims in this copy are an estimate — kits not handed in 3.0 counted as handed in full.</p>}
                        <p className="mt-1 text-slate-600">{!live ? 'Comparing with the live figures…' : same ? 'The live figures still match this copy.'
                            : d != null ? <>The live figures have moved since: {inr(actualOf(live))} now against {inr(copy.totals.money.actual)} here (<b className={diffTone(d)}>{inrS(d)}</b>), {fmt(live.order?.cut, 0)} garments cut against {fmt(copy.totals.cut, 0)}.</>
                                : 'The live figures have moved since this copy.'} Nothing on this page changes — it is the copy, with its own rows behind every figure.</p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                        <button type="button" onClick={toLive} className={`${btn} bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50`}>Back to the live figures</button>
                        <button type="button" onClick={showHist} className={`${btn} bg-white text-slate-700 border-slate-300 hover:bg-slate-50`}>{hist ? 'Hide' : 'All'} approved copies</button>
                    </div>
                </div>
                <Hist /><Err />
            </div>);
    }

    // ── the live figures
    if (!data.approvals_ready) return null;   // migration 132 not run yet
    const a = data.approval;
    const inv = detail && !detail.failed ? detail.investigation : null;
    const warn = [
        ...(data.fabric.provisional || []).map(x => `Provisional: ${x}`),
        ...(prices && inv?.at_risk > 0 ? [`Money still open: ${inr(inv.at_risk)} (${inv.findings.filter(x => x.counts && x.value > 0).length} action(s) — supplier claims, fabric to return, trims unaccounted)`] : []),
        ...(assume ? ['The trims are an estimate — kits not handed in 3.0 counted as handed in full'] : []),
    ];
    const d = prices && a && a.totals?.money?.actual != null && actualOf(data) != null ? r2(actualOf(data) - a.totals.money.actual) : null;
    const tone = !a ? 'bg-white border-slate-200' : a.same ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200';
    const t = data.cost_sheet?.total;
    return (
        <div className={`mb-4 border rounded-xl px-4 py-3 ${tone} print:hidden`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="text-sm text-slate-800">
                    {!a ? <p><b className="text-slate-900">Material cost not approved.</b> <span className="text-slate-600">The figures here are live — every slip, return, invoice and check moves them. Approving keeps a copy that stays put{data.approvals_count ? ` (${data.approvals_count} earlier cop${data.approvals_count === 1 ? 'y' : 'ies'}, none standing)` : ''}.</span></p>
                        : <><p className="font-black text-slate-900 flex items-center gap-1.5">{a.same && <CheckCircle2 size={16} className="text-emerald-700" />}Approved v{a.version_no} as at {when(a.approved_at)} by {who(a)}{a.same ? ' — the live figures still match.' : '.'}</p>
                            {!a.same && <p className="text-amber-900">{a.assume_differs ? (a.assume_kits ? 'It was approved with kits not handed in 3.0 counted as handed in full — tick that box to compare.' : 'It was approved without the kit estimate — untick that box to compare.')
                                : d != null && Math.abs(d) >= 0.5 ? <>The live figures have moved since: {inr(actualOf(data))} now against {inr(a.totals.money.actual)} approved (<b>{inrS(d)}</b>).</> : 'The live figures have moved since (garments through the stages, quantities or rates) — open the copy to see what was approved.'}</p>}
                            {a.note && <p className="text-slate-600">Note: {a.note}</p>}</>}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                    {a && <button type="button" onClick={() => openCopy(a.id)} className={`${btn} bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50`}>Open the approved copy</button>}
                    {canApprove && (!a || !a.same) && !a?.assume_differs && <button type="button" onClick={() => { setMode(mode === 'approve' ? null : 'approve'); setErr(null); }} className={`${btn} bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800`}>{a ? 'Approve the live figures' : 'Approve as at now'}</button>}
                    {canApprove && a && <button type="button" onClick={() => { setMode(mode === 'withdraw' ? null : 'withdraw'); setErr(null); setNote(''); }} className={`${btn} bg-white text-rose-700 border-rose-300 hover:bg-rose-50`}>Withdraw</button>}
                    {data.approvals_count > 0 && <button type="button" onClick={showHist} className={`${btn} bg-white text-slate-700 border-slate-300 hover:bg-slate-50`}>{hist ? 'Hide' : 'All'} approved copies ({data.approvals_count})</button>}
                </div>
            </div>
            {mode === 'approve' && <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-sm font-bold text-slate-900">You approve the figures on this screen, as at now.</p>
                <p className="text-xs text-slate-600">Later slips, returns, invoices and checks will not change the approved copy; this page will show them as a difference. If the figures move before you press Approve, you are asked to reload.</p>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm tabular-nums">
                    {prices && t && <><span>Actual <b>{inr(t.actual_value)}</b></span><span>Planned <b>{inr(t.planned_value)}</b></span><span>Against plan <b className={diffTone(t.diff_value)}>{inrS(t.diff_value)} · {pctS(t.diff_pct)}</b></span></>}
                    <span>Cut <b>{fmt(data.order.cut, 0)}</b> of {fmt(data.order.ordered, 0)}</span><span>Dispatched <b>{fmt(data.flow?.total?.dispatched || 0, 0)}</b></span>
                    {inv && <span>Actions <b>{inv.findings.length}</b>{inv.counts?.high ? ` (${inv.counts.high} high)` : ''}</span>}
                </div>
                {warn.length > 0 && <ul className="mt-2 text-sm text-amber-900 list-disc pl-5">{warn.map((w, i) => <li key={i}>{w}</li>)}</ul>}
                <label className="block mt-2 text-xs font-bold text-slate-700">Note {warn.length ? <span className="text-rose-700">— required: say why you approve now</span> : <span className="font-normal text-slate-500">(optional)</span>}
                    <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000} className="mt-1 w-full px-3 py-2 text-sm font-normal border border-slate-300 rounded-lg" placeholder={warn.length ? 'e.g. interim sign-off for the month end; LT GREY bill chased by purchasing' : ''} /></label>
                <div className="mt-2 flex gap-2">
                    <button type="button" disabled={busy || !detail || (warn.length > 0 && !note.trim())} onClick={() => act(() => reconciliationsApi.approveOrder(orderId, { fingerprint: data.fingerprint, assume, note: note.trim() || undefined }))}
                        className="px-4 py-2 rounded-lg text-sm font-bold bg-emerald-700 text-white disabled:opacity-40">{busy ? 'Approving…' : !detail ? 'Loading the rows…' : 'Approve'}</button>
                    <button type="button" onClick={() => setMode(null)} className="px-4 py-2 rounded-lg text-sm font-bold text-slate-600">Cancel</button>
                </div>
            </div>}
            {mode === 'withdraw' && a && <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-sm font-bold text-slate-900">Withdraw approval v{a.version_no}?</p>
                <p className="text-xs text-slate-600">The copy is kept (marked withdrawn); the order then has no approved figures until someone approves again.</p>
                <label className="block mt-2 text-xs font-bold text-slate-700">Reason <span className="text-rose-700">— required</span>
                    <input value={note} onChange={e => setNote(e.target.value)} maxLength={1000} className="mt-1 w-full px-3 py-2 text-sm font-normal border border-slate-300 rounded-lg" placeholder="e.g. invoice 62 corrected by the supplier" /></label>
                <div className="mt-2 flex gap-2">
                    <button type="button" disabled={busy || !note.trim()} onClick={() => act(() => reconciliationsApi.withdrawOrderApproval(orderId, a.id, note.trim()))} className="px-4 py-2 rounded-lg text-sm font-bold bg-rose-700 text-white disabled:opacity-40">{busy ? 'Withdrawing…' : 'Withdraw'}</button>
                    <button type="button" onClick={() => setMode(null)} className="px-4 py-2 rounded-lg text-sm font-bold text-slate-600">Cancel</button>
                </div>
            </div>}
            <Hist /><Err />
        </div>);
}

function InShort({ data, inv }) {
    const t = data.cost_sheet.total;
    const open = inv ? inv.findings.filter(x => x.counts && x.value > 0) : null;
    const TONE = { over: 'border-orange-400', under: 'border-sky-500', warn: 'border-amber-400', info: 'border-slate-300' };
    return (
        <section id="in-short" className="mb-6 bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
                <H>In short</H>
                <div className="space-y-2">{data.story.map((x, i) => <p key={i} className={`pl-3 border-l-4 ${TONE[x.tone] || TONE.info} ${i === 0 ? 'text-[16px] font-semibold text-slate-900' : x.tone === 'info' ? 'text-[13px] text-slate-500' : 'text-[14px] text-slate-700'}`}>{x.text}</p>)}</div>
            </div>
            <div className="lg:border-l lg:border-slate-200 lg:pl-5 space-y-3">
                <div><p className="text-xs text-slate-500">Actual {data.cost_sheet.trims_counted ? 'material' : 'fabric'}</p><p className="text-2xl font-black text-slate-900 tabular-nums">{inr(t.actual_value)}</p><p className="text-xs text-slate-500">{perG(t.per_garment_actual)} a garment</p></div>
                <div><p className="text-xs text-slate-500">Planned (BOM × PO rate{data.cost_sheet.trims_counted ? '; trims at the kit' : ''})</p><p className="text-lg font-bold text-slate-800 tabular-nums">{inr(t.planned_value)}</p><p className="text-xs text-slate-500">{perG(t.per_garment_planned)} a garment</p></div>
                <div><p className="text-xs text-slate-500">Against plan</p><p className={`text-lg font-black tabular-nums ${diffTone(t.diff_value)}`}>{inrS(t.diff_value)} · {pctS(t.diff_pct)}</p></div>
                <div><p className="text-xs text-slate-500">Open actions — money that can still come back</p><p className="text-base font-bold text-slate-800 tabular-nums">{!inv ? '…' : `${open.length} — ${inr(inv.at_risk)}`}</p></div>
            </div>
        </section>);
}

function CostSheet({ data, detail, onOpen }) {
    const cs = data.cost_sheet, f = data.fabric, tr = data.trims;
    const slips = [...new Set(f.fabrics.flatMap(x => (x.slips || []).map(sl => sl.issue_no)))];
    const sub = {
        shell: `${f.fabrics.filter(x => !x.support).length} fabric(s) · ${slips.length} issue slip(s)`,
        support: `${f.fabrics.filter(x => x.support).length} fabric(s)`,
        trims: `${tr.items.length} item(s) · ${(tr.batches || []).filter(b => b.source === 'ASSUMED').length ? `${(tr.batches || []).filter(b => b.source === 'ASSUMED').length} kit(s) counted as handed in full` : `${(tr.batches || []).length} kit(s)`}${tr.money.unpriced_items ? ` · ${tr.money.unpriced_items} without a rate` : ''}`,
    };
    const drillCol = { shell: 'fabric_value', support: 'fabric_value', trims: 'trim_value' };
    const q = (v, u) => (v == null ? '—' : `${fmt(v, 1)} ${u || ''}`);
    const td = 'px-3 py-2';
    return (
        <section id="cost-sheet" className="mb-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2"><h2 className="text-lg font-black text-slate-900">Cost sheet — planned against actual</h2>
                <p className="text-xs text-slate-500">Planned = BOM + wastage a garment × garments cut × PO rate. Actual = issued − returned × invoice rate.{cs.trims_counted ? ' Trims: the kit against net handed.' : ' Trims are not in it.'}</p></div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-[13px] min-w-[1100px] whitespace-nowrap">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr>
                        <th className="px-3 py-2 text-left w-[24%]">Material</th><th className="px-3 py-2">Planned qty</th><th className="px-3 py-2">Actual qty</th><th className="px-3 py-2">Planned ₹</th><th className="px-3 py-2">Actual ₹</th><th className="px-3 py-2">Difference ₹</th><th className="px-3 py-2">%</th><th className="px-3 py-2">₹ a garment</th><th className="px-3 py-2">Planned a garment</th>
                    </tr></thead>
                    <tbody>{cs.rows.map(r => (
                        <tr key={r.key} className="border-t border-slate-100 text-right tabular-nums">
                            <td className={`${td} text-left`}><p className="font-bold text-slate-800">{r.label}{r.key === 'trims' && (tr.batches || []).some(b => b.source === 'ASSUMED') && <span className="ml-1.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 align-middle">estimate</span>}</p><p className="text-xs text-slate-500 whitespace-normal">{sub[r.key]}</p></td>
                            <td className={td}>{r.key === 'trims' ? `${(tr.batches || []).length} kit(s)` : q(r.planned_qty, r.uom)}</td>
                            <td className={td}>{r.key === 'trims' ? ((tr.batches || []).some(b => b.source === 'ASSUMED') ? <span className="text-amber-800">not measured</span> : 'net handed') : q(r.actual_qty, r.uom)}</td>
                            <td className={td}>{inr(r.planned_value)}</td>
                            <td className={`${td} font-bold`}><Drill detail={detail} section="order" col={drillCol[r.key]} onOpen={onOpen}>{inr(r.actual_value)}</Drill></td>
                            <td className={`${td} font-bold ${diffTone(r.diff_value)}`}>{inrS(r.diff_value)}</td>
                            <td className={`${td} ${diffTone(r.diff_value)}`}>{pctS(r.diff_pct)}</td>
                            <td className={td}>{perG(r.per_garment_actual)}</td><td className={`${td} text-slate-500`}>{perG(r.per_garment_planned)}</td>
                        </tr>))}</tbody>
                    <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 text-right tabular-nums"><tr>
                        <td className={`${td} text-left`}>{cs.trims_counted ? 'Material' : 'Fabric'} · {fmt(cs.garments_cut, 0)} garments cut</td><td className={td} /><td className={td} />
                        <td className={td}>{inr(cs.total.planned_value)}</td><td className={td}><Drill detail={detail} section="order" col="material_value" onOpen={onOpen}>{inr(cs.total.actual_value)}</Drill></td>
                        <td className={`${td} ${diffTone(cs.total.diff_value)}`}>{inrS(cs.total.diff_value)}</td><td className={`${td} ${diffTone(cs.total.diff_value)}`}>{pctS(cs.total.diff_pct)}</td>
                        <td className={td}><Drill detail={detail} section="order" col="cost_per_garment" onOpen={onOpen}>{perG(cs.total.per_garment_actual)}</Drill></td><td className={td}>{perG(cs.total.per_garment_planned)}</td>
                    </tr></tfoot>
                </table>
            </div>
        </section>);
}

// Where the fabric difference came from: each shell fabric's metres over / under the BOM at the PO rate, pocketing together, and
// the rate (invoice − PO) as one row — a diverging bar from zero; planned and actual as the ends. Adds up to actual − planned.
function Variance({ data }) {
    const f = data.fabric, fm = f.money;
    const name = (x) => (x.colours ? x.colours.split(', ').map(c => c.split(' · ')[0]).join(', ') : x.label);
    const priced = f.fabrics.filter(x => x.rate != null);
    const rows = [...priced.filter(x => !x.support).map(x => ({ key: x.item_id, label: `${name(x)} · metres`, sub: `${signed(x.over_under, (v) => fmt(v, 1))} ${x.uom} × ₹${fmt(x.plan_rate, 2)}`, v: x.usage_value || 0 }))];
    const sup = priced.filter(x => x.support);
    if (sup.length) rows.push({ key: 'support', label: 'Pocketing · metres', sub: `${sup.length} fabric(s), ${signed(r2(sup.reduce((s, x) => s + (x.over_under || 0), 0)), (v) => fmt(v, 1))} ${sup[0].uom}`, v: r2(sup.reduce((s, x) => s + (x.usage_value || 0), 0)) });
    if (Math.abs(fm.rate_value || 0) >= 0.5) rows.push({ key: 'rate', label: 'Invoice rate against PO rate', sub: 'charges on the bills, rate changes', v: fm.rate_value });
    const list = rows.filter(r => Math.abs(r.v) >= 0.5).sort((a, b) => b.v - a.v);
    const max = Math.max(1, ...list.map(r => Math.abs(r.v)));
    const diff = r2(fm.cost_value - fm.bom_value);
    return (
        <section className="mb-6 bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-lg font-black text-slate-900">Where the {inrS(diff)} of fabric came from</h2>
            <p className="mb-3 text-xs text-slate-500">Fabric only. Metres: (issued − BOM quantity) × PO rate. Rate: (invoice rate − PO rate) × metres issued. The rows add up to actual − planned.</p>
            <div className="grid gap-x-3 gap-y-2 items-center text-[13px]" style={{ gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr) 110px' }}>
                <span className="font-semibold text-slate-700">Planned fabric</span><span className="text-xs text-slate-500">BOM + wastage × garments cut × PO rate</span><span className="text-right font-bold tabular-nums">{inr(fm.bom_value)}</span>
                {list.map(r => (<div key={r.key} className="contents" title={`${r.label}: ${inrS(r.v)} — ${r.sub}`}>
                    <span><span className="text-slate-800">{r.label}</span><span className="block text-[11px] text-slate-500">{r.sub}</span></span>
                    <div className="flex h-3.5" aria-hidden="true">
                        <div className="w-1/2 flex justify-end border-r border-slate-400">{r.v < 0 && <div className="h-full rounded-l" style={{ width: `${Math.abs(r.v) / max * 100}%`, background: '#3B82D6' }} />}</div>
                        <div className="w-1/2">{r.v > 0 && <div className="h-full rounded-r" style={{ width: `${r.v / max * 100}%`, background: '#E8833A' }} />}</div>
                    </div>
                    <span className={`text-right tabular-nums font-semibold ${diffTone(r.v)}`}>{inrS(r.v)}</span>
                </div>))}
                <span className="font-black text-slate-900 pt-2 border-t border-slate-200">Actual fabric</span><span className="text-xs text-slate-500 pt-2 border-t border-slate-200">issued − returned × invoice rate</span><span className="text-right font-black tabular-nums pt-2 border-t border-slate-200">{inr(fm.cost_value)}</span>
            </div>
            <p className="mt-3 text-xs text-slate-500"><span className="inline-block w-2.5 h-2.5 rounded-sm align-middle mr-1.5" style={{ background: '#E8833A' }} />more than planned<span className="inline-block w-2.5 h-2.5 rounded-sm align-middle ml-4 mr-1.5" style={{ background: '#3B82D6' }} />less than planned</p>
        </section>);
}

function Actions({ inv, prices, onOpen }) {
    const [openDept, setOpenDept] = useState({});
    if (!inv.findings.length) return <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">Nothing to act on — every figure is within the BOM and accounted for.</p>;
    const SHOW = 4;
    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(inv.by_dept || []).map(d => {
                const all = inv.findings.filter(x => x.dept === d.dept);
                const list = openDept[d.dept] ? all : all.slice(0, SHOW);
                return (
                    <div key={d.dept} className="bg-white border border-slate-200 rounded-xl">
                        <div className="flex items-baseline justify-between gap-2 px-4 py-2.5 border-b border-slate-100">
                            <p className="font-black text-slate-900">{d.dept} <span className="text-xs font-semibold text-slate-500">· {d.count} action(s){d.high ? <span className="text-rose-700"> · {d.high} high</span> : ''}</span></p>
                            {prices && d.open_value > 0 && <p className="text-xs text-slate-600">open <b className="text-slate-900 tabular-nums">{inr(d.open_value)}</b></p>}
                        </div>
                        <ul className="divide-y divide-slate-100">{list.map((x, i) => (
                            <li key={i} className="px-4 py-2.5 flex gap-3">
                                <span className={`mt-1.5 shrink-0 w-2 h-2 rounded-full ${x.severity === 'high' ? 'bg-rose-500' : x.severity === 'medium' ? 'bg-amber-400' : 'bg-slate-300'}`} title={SEV[x.severity][0]} />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline justify-between gap-3">
                                        <p className="font-semibold text-slate-800 text-[13px]">{x.title}</p>
                                        <p className="shrink-0 text-right text-[13px] tabular-nums whitespace-nowrap">{x.qty != null && <span className="text-slate-600">{fmt(x.qty)} {x.uom || ''}</span>}
                                            {prices && x.value != null && <span className={`ml-2 font-bold ${x.counts ? 'text-slate-900' : 'text-slate-500'}`} title={x.counts ? 'Open — can still come back' : 'Not added to open ₹ (already in the difference against plan, an estimate, or a cost still to come)'}>{inr(x.value)}</span>}</p>
                                    </div>
                                    <p className="text-xs text-slate-600">{x.text}</p>
                                    <p className="text-xs mt-0.5">{x.action && <span className="text-slate-800">→ {x.action}</span>}{x.counts && prices && <span className="ml-1.5 text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">OPEN ₹</span>}
                                        {x.ref && <button type="button" onClick={() => onOpen(x)} className="ml-2 font-bold text-indigo-700 hover:underline print:hidden">Show rows</button>}</p>
                                </div>
                            </li>))}</ul>
                        {all.length > SHOW && <button type="button" onClick={() => setOpenDept(o => ({ ...o, [d.dept]: !o[d.dept] }))} className="w-full px-4 py-2 text-xs font-bold text-indigo-700 border-t border-slate-100 hover:bg-slate-50 print:hidden">{openDept[d.dept] ? 'Show fewer' : `Show all ${all.length}`}</button>}
                    </div>);
            })}
        </div>);
}

// ── Phase 2 (22 Dec 2026, owner: "The trail — need → bought → billed → issued → cut … this trail i need" → "build phase 2"):
// per fabric, each step is a document — need, requisition, PO, GRN, invoice, store reservation, issue slip, cut — with the gap to
// the step before. Click a fabric for its chain: who did each step and when, each opening its document.
const D3 = (v) => fmt(v, 1);
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const Doc = ({ to, children }) => <Link to={to} className="font-semibold text-indigo-700 hover:underline whitespace-nowrap">{children}</Link>;
// PO3/2026-27/0032 → PO3/…/0032 in the table (the full number on hover and in the chain)
const shortNo = (no) => <span title={no}>{String(no || '').replace(/\/\d{4}-\d{2}\//, '/…/')}</span>;
const Gap = ({ v, uom, more, less, warnMore }) => (v == null || Math.abs(v) < 0.5 ? null
    : <span className={`block text-[11px] ${v < 0 ? 'text-orange-700' : warnMore ? 'text-orange-700' : 'text-slate-500'}`}>{D3(Math.abs(v))} {uom} {v < 0 ? less : more}</span>);
const docs = (list, fn) => list.map((x, i) => <span key={i} className="block text-[11px]">{fn(x)}</span>);

function Trail({ data, prices }) {
    const [open, setOpen] = useState(null);
    const T = data.trail;
    const rows = data.fabric.fabrics.map(f => T[f.item_id]).filter(Boolean);
    const groups = [['Shell', rows.filter(t => !t.support)], ['Pocketing / lining', rows.filter(t => t.support)]].filter(([, l]) => l.length);
    const td = 'px-2 py-1.5 align-top';
    const one = (list) => new Set(list.map(t => t.uom)).size === 1;
    const S = (list, k, fn = (t) => t.totals[k], only = () => true) => { const l = list.filter(only);
        return one(list) && l.some(t => fn(t) != null) ? `${D3(l.reduce((s, t) => s + (fn(t) || 0), 0))} ${list[0].uom}` : '—'; };
    const bought = (t) => t.basis !== 'STOCK';
    const totalRow = (label, list, cls) => (
        <tr className={`${cls} whitespace-nowrap`}>
            <td className={`${sticky} px-3 py-1.5 text-left border-r border-slate-100 ${cls.includes('bg-slate-100') ? 'bg-slate-100' : 'bg-slate-50'}`}>{label}</td>
            <td className={td}>{S(list, 'need')}</td><td className={td}>{S(list, 'requisitioned')}</td><td className={td}>{S(list, 'bought')}</td>
            <td className={td}>{S(list, 'received_for_order', undefined, bought)}</td><td className={td}>{S(list, 'billed', undefined, bought)}</td>
            <td className={td}>{S(list, 'reserved')}</td><td className={td}>{S(list, 'net')}</td><td className={td} /><td className={td} />
        </tr>);
    return (
        <section id="trail" className="mb-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2"><h2 className="text-lg font-black text-slate-900">The trail — need → bought → received → billed → issued → cut</h2>
                <p className="text-xs text-slate-500">Every number is a document; the line under it is the gap to the step before. Click a fabric to open its chain.</p></div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-[13px] min-w-[1130px]">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr>
                        <th className={`${sticky} bg-white px-3 py-2 text-left min-w-[200px] border-r border-slate-100`}>Fabric · for colours</th>
                        <th className="px-2 py-2" title="Planned garments × consumption × (1 + wastage), the order's requirement now">Needed</th><th className="px-2 py-2">Requisitioned</th><th className="px-2 py-2" title="This order's share of the PO line">On PO</th>
                        <th className="px-2 py-2">Received</th><th className="px-2 py-2">Billed</th><th className="px-2 py-2" title="Set aside for the order by the fabric store">Reserved</th><th className="px-2 py-2">Issued − returned</th>
                        <th className="px-2 py-2">Garments cut</th><th className="px-2 py-2" title="Net issued ÷ garments cut, against BOM + wastage">A garment</th>
                    </tr></thead>
                    {groups.map(([name, list]) => (
                        <tbody key={name}>
                            <tr className="bg-slate-50 border-t border-slate-200"><td colSpan={10} className="px-3 py-1 text-[11px] font-black uppercase tracking-widest text-slate-500"><span className={`${sticky} bg-slate-50 pr-2`}>{name}</span></td></tr>
                            {list.map(t => { const x = t.totals, g = t.gaps, u = t.uom, stock = t.basis === 'STOCK';
                                const late = t.need && t.prs.length && t.need.calculated_at && x.requisitioned < x.need - 0.5 && new Date(t.need.calculated_at) > new Date(t.prs[t.prs.length - 1].at);
                                return (
                                <tr key={t.item_id} className={`border-t border-slate-100 text-right tabular-nums ${open === t.item_id ? 'bg-indigo-50/40' : ''}`}>
                                    <td className={`${sticky} ${open === t.item_id ? 'bg-indigo-50' : 'bg-white'} px-3 py-1.5 text-left border-r border-slate-100 align-top`}>
                                        <button type="button" onClick={() => setOpen(open === t.item_id ? null : t.item_id)} className="text-left font-semibold text-indigo-700 hover:underline">{t.label}</button>
                                        {t.colours && <p className="text-xs text-slate-600">for {t.colours}</p>}</td>
                                    <td className={td}>{x.need != null ? `${D3(x.need)} ${u}` : '—'}<span className="block text-[11px] text-slate-500">{x.planned != null ? `${fmt(x.planned, 0)} planned × ${fmt(x.bom_per_garment, 3)}` : ''}</span></td>
                                    <td className={td}>{x.requisitioned != null ? `${D3(x.requisitioned)} ${u}` : <span className="text-slate-400">none</span>}
                                        {docs(t.prs, p => <Doc to={`/v3/planning/purchase-requisitions/${p.pr_id}`}>{shortNo(p.pr_no)}</Doc>)}
                                        {x.requisitioned != null && <Gap v={r2(x.requisitioned - x.need)} uom={u} less={late ? `below — the need grew on ${day(t.need.calculated_at)}` : 'below the need'} more="above the need" />}
                                        {stock && <span className="block text-[11px] text-slate-500">from stock</span>}</td>
                                    <td className={td}>{x.bought != null ? `${D3(x.bought)} ${u}` : <span className="text-slate-400">—</span>}
                                        {docs(t.pos, p => <><Doc to={`/v3/purchasing/orders/${p.po_id}`}>{shortNo(p.po_no)}</Doc>{p.shared && <span className="text-slate-500"> · of {D3(p.line_qty)}</span>}</>)}
                                        <Gap v={g.bought_vs_need} uom={u} less="below the need" more="above the need" /></td>
                                    <td className={td}>{stock ? <span className="text-slate-500">{D3(x.received)} {u}</span> : `${D3(x.received_for_order)} ${u}`}
                                        {docs(t.grns, gr => <><Doc to={`/v3/purchasing/grns/${gr.grn_id}`}>{shortNo(gr.grn_no)}</Doc>{!gr.for_order && <span className="text-slate-500"> · stock</span>}</>)}
                                        {stock ? <span className="block text-[11px] text-slate-500">on the GRN; this order took {D3(x.net)}</span> : <Gap v={g.received_vs_bought} uom={u} less="below the PO" more="above the PO" warnMore />}</td>
                                    <td className={td}>{stock ? <span className="text-slate-500">{D3(x.billed)} {u}</span> : `${D3(x.billed)} ${u}`}
                                        {docs(t.invoices, i => <Doc to={`/v3/purchasing/invoices/${i.id}`}><span title={i.invoice_no} className="inline-block max-w-[130px] truncate align-bottom">{i.invoice_no}</span></Doc>)}
                                        {x.unbilled > 0.0005 && <span className="block text-[11px] font-semibold text-rose-700">{D3(x.unbilled)} {u} not billed</span>}
                                        {x.over_billed > 0.0005 && <span className="block text-[11px] font-semibold text-rose-700">{D3(x.over_billed)} {u} billed over</span>}</td>
                                    <td className={td}>{D3(x.reserved)} {u}{t.reserved.first_at && <span className="block text-[11px] text-slate-500">{day(t.reserved.first_at)}{t.reserved.last_at && day(t.reserved.last_at) !== day(t.reserved.first_at) ? ` – ${day(t.reserved.last_at)}` : ''}</span>}
                                        {x.released > 0.0005 && <span className="block text-[11px] text-slate-500">{D3(x.released)} released</span>}</td>
                                    <td className={`${td} font-bold`}>{D3(x.net)} {u}
                                        {docs(t.slips, sl => <Doc to={`/v3/material-issue/issues/${sl.issue_id}`}>{shortNo(sl.issue_no)}</Doc>)}
                                        {x.returned > 0.0005 && <span className="block text-[11px] font-normal text-slate-500">{D3(x.returned)} returned</span>}
                                        {!stock && <Gap v={g.issued_vs_received} uom={u} less="left in the store" more="more than received" warnMore />}</td>
                                    <td className={td}>{fmt(x.garments_cut, 0)}{x.ordered_colours > 0 && x.cut_colours < x.ordered_colours && <span className="block text-[11px] text-orange-700">{fmt(x.ordered_colours - x.cut_colours, 0)} not cut</span>}</td>
                                    <td className={`${td} font-bold ${x.per_garment > x.bom_per_garment + 1e-9 ? 'text-orange-700' : 'text-sky-700'}`}>{fmt(x.per_garment, 3)}<span className="block text-[11px] font-normal text-slate-500">BOM {fmt(x.bom_per_garment, 3)}</span>
                                        {x.at_cutting > 0.0005 && <span className="block text-[11px] font-normal text-slate-500">{D3(x.at_cutting)} {u} at cutting</span>}</td>
                                </tr>); })}
                            {groups.length > 1 && totalRow(`${name} · ${list.length} fabric(s)`, list, 'border-t border-slate-200 bg-slate-50/60 font-bold text-slate-700 text-right tabular-nums')}
                        </tbody>))}
                    <tfoot>{totalRow(`Total · ${rows.length} fabric(s)`, rows, 'bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 text-right tabular-nums')}</tfoot>
                </table>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">Received and billed totals count the GRNs of POs raised for this order; fabric from stock shows its GRN (which may hold more than this order took) in grey. Quantities in the fabric's unit.</p>
            {open && T[open] && <Chain t={T[open]} flow={data.flow} prices={prices} onClose={() => setOpen(null)} />}
        </section>);
}

// One fabric's chain, step by step: what, how much, when, who, the document — and the gap that needs explaining.
function Chain({ t, flow, prices, onClose }) {
    const x = t.totals, g = t.gaps, u = t.uom;
    const q = (v) => (v == null ? '—' : `${D3(v)} ${u}`);
    const Step = ({ n, name, value, hot, dashed, children }) => (
        <div className={`rounded-xl p-3 flex flex-col gap-1 ${hot ? 'border-2 border-orange-400' : dashed ? 'border border-dashed border-slate-300' : 'border border-slate-200'}`}>
            <span className={`text-[11px] font-black uppercase tracking-widest ${hot ? 'text-orange-800' : 'text-slate-500'}`}>{n} · {name}</span>
            <b className="text-base text-slate-900 tabular-nums">{value}</b>
            <div className="text-xs text-slate-600 leading-snug space-y-0.5">{children}</div>
        </div>);
    const warn = (cond, text) => cond && <p className="text-orange-700">{text}</p>;
    const stock = t.basis === 'STOCK';
    return (
        <div id="chain" className="mt-3 bg-white border border-indigo-200 rounded-xl p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h3 className="text-base font-black text-slate-900">{t.label} — the chain, opened{t.colours ? <span className="ml-2 text-sm font-semibold text-slate-500">for {t.colours}</span> : null}</h3>
                <button type="button" onClick={onClose} className="text-xs font-bold text-indigo-700 hover:underline print:hidden">Close</button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <Step n={1} name="Need" value={q(x.need)}>{t.need && <><p>{fmt(t.need.planned, 0)} planned ({fmt(t.need.ordered, 0)} ordered) × {fmt(t.need.bom_per_garment, 3)} {u} a garment</p><p className="text-slate-500">requirement worked out {day(t.need.calculated_at)}</p></>}</Step>
                <Step n={2} name="Requisitioned" value={stock ? 'from stock' : q(x.requisitioned)} dashed={stock}>
                    {t.prs.map(p => <p key={p.pr_line_id}><Doc to={`/v3/planning/purchase-requisitions/${p.pr_id}`}>{p.pr_no}</Doc> · {fmt(p.qty, 2)} {u} · {day(p.at)}{p.approved_by ? ` · approved by ${p.approved_by}` : ''}{p.other_orders ? ` · shared with ${p.other_orders} other order(s)` : ''}</p>)}
                    {stock && <p>No requisition for this order — the store issued stock bought on other POs.</p>}
                    {warn(x.requisitioned != null && x.requisitioned < x.need - 0.5, `${D3(x.need - x.requisitioned)} ${u} below the need${t.need?.calculated_at && t.prs.length && new Date(t.need.calculated_at) > new Date(t.prs[t.prs.length - 1].at) ? ` — the requirement was worked out again on ${day(t.need.calculated_at)}, after the PR` : ''}`)}</Step>
                <Step n={3} name="Bought" value={x.bought != null ? `${q(x.bought)}${prices && t.pos[0]?.rate != null ? ` × ₹${fmt(t.pos[0].rate, 2)}` : ''}` : '—'} dashed={stock}>
                    {t.pos.map(p => <p key={p.po_line_id}><Doc to={`/v3/purchasing/orders/${p.po_id}`}>{p.po_no}</Doc> · {day(p.po_date)} · {p.supplier}{p.issued_by ? ` · issued by ${p.issued_by}` : ''}{p.shared ? ` · this order's share of ${D3(p.line_qty)}` : ''}</p>)}
                    {warn(g.bought_vs_need != null && g.bought_vs_need < -0.5, `${D3(-g.bought_vs_need)} ${u} below the need`)}</Step>
                <Step n={4} name="Received" value={stock ? q(x.received) : q(x.received_for_order)}>
                    {t.grns.map(gr => <p key={gr.grn_line_id}><Doc to={`/v3/purchasing/grns/${gr.grn_id}`}>{gr.grn_no}</Doc> · {day(gr.received_date)} · {gr.rolls} roll(s){gr.received_by ? ` · by ${gr.received_by}` : ''}{!gr.for_order ? ` · stock (${gr.po_no}), this order took ${D3(gr.issued_to_order)}` : ''}</p>)}
                    {!stock && warn(g.received_vs_bought != null && Math.abs(g.received_vs_bought) >= 0.5, `${D3(Math.abs(g.received_vs_bought))} ${u} ${g.received_vs_bought < 0 ? 'below' : 'above'} the PO`)}</Step>
                <Step n={5} name="Billed" value={q(x.billed)}>
                    {t.invoices.map(i => <p key={i.id}><Doc to={`/v3/purchasing/invoices/${i.id}`}>{i.invoice_no}</Doc> · {day(i.invoice_date)} · {D3(i.qty)} {u}{prices && i.landed != null ? ` · ₹${fmt(i.landed, 0)} landed` : ''} · {String(i.approval_status || '').toLowerCase()}</p>)}
                    {!t.invoices.length && <p className="text-rose-700">no supplier invoice yet</p>}
                    {x.unbilled > 0.0005 && <p className="text-rose-700 font-semibold">{D3(x.unbilled)} {u} received, not billed</p>}</Step>
                <Step n={6} name="Reserved" value={q(x.reserved)}><p>set aside by the fabric store{t.reserved.first_at ? ` ${day(t.reserved.first_at)}${t.reserved.last_at && day(t.reserved.last_at) !== day(t.reserved.first_at) ? ` – ${day(t.reserved.last_at)}` : ''}` : ''}</p>{x.released > 0.0005 && <p>{D3(x.released)} {u} released again</p>}</Step>
                <Step n={7} name="Issued" value={q(x.net)}>
                    {t.slips.map(sl => <p key={sl.issue_id}><Doc to={`/v3/material-issue/issues/${sl.issue_id}`}>{sl.issue_no}</Doc> · {day(sl.at)} · {sl.rolls} roll(s){sl.received_by ? ` · received by ${sl.received_by}` : ''}{sl.returned > 0 ? ` · ${D3(sl.returned)} returned` : ' · 0 returned'}</p>)}
                    {!stock && warn(g.issued_vs_received != null && g.issued_vs_received < -0.5, `${D3(-g.issued_vs_received)} ${u} of the GRN still in the store`)}</Step>
                <Step n={8} name="Cut" value={`${fmt(x.garments_cut, 0)} garments`} hot={x.per_garment > x.bom_per_garment + 1e-9}>
                    <p>{fmt(x.per_garment, 3)} {u} a garment against the BOM's {fmt(x.bom_per_garment, 3)}</p>
                    {x.at_cutting > 0.0005 && <p>{D3(x.at_cutting)} {u} still at cutting (end bits, rolls not cut)</p>}
                    {(() => { const cc = flow?.stages?.[0], ids = new Set((t.cut?.colours || []).map(c => c.colour_id));
                        const n = cc ? (flow.colours || []).filter(c => ids.has(c.colour_id)).reduce((a, c) => a + (c.stages[cc.id]?.done || 0), 0) : null;
                        return cc && cc.recorded_anywhere && n < x.garments_cut ? <p>{fmt(n, 0)} through the {cc.name.toLowerCase()} check</p> : null; })()}
                    {t.cut.colours.filter(c => c.cut < c.ordered).map(c => <p key={c.colour_id} className="text-orange-700">{c.colour}: {fmt(c.cut, 0)} of {fmt(c.ordered, 0)} cut</p>)}</Step>
                <ChainOnward t={t} flow={flow} Step={Step} />
            </div>
        </div>);
}

// ── Phase 3 (22 Dec 2026, owner: "this trail i need from fabric issued to cut to sewn stages to despatched" → "build phase 3"):
// the order by colour (shell and pocketing a garment against the BOM, fabric ₹ a garment against plan, why), and the trail onward —
// garments through each stage of the route, packed, dispatched, and where the order's fabric ₹ is now (garments at a place × that
// colour's fabric ₹ a garment, so the places add up to the fabric cost). A stage nobody checks in 3.0 says so instead of showing 0.
const pgTone = (a, b) => (a == null || !b ? '' : a > b * 1.03 ? 'text-orange-700' : a < b * 0.97 ? 'text-sky-700' : 'text-slate-700');
const perG2 = (a, b, u) => (a == null ? '—' : <>{fmt(a, 3)}<span className="block text-[11px] font-normal text-slate-500">BOM {fmt(b, 3)}{u ? ` ${u}` : ''}</span></>);

function ByColour({ data, prices }) {
    const { rows, total } = data.by_colour;
    const th = 'px-2 py-2 text-right';
    return (
        <section id="by-colour" className="mb-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2"><h2 className="text-lg font-black text-slate-900">By colour</h2>
                <p className="text-xs text-slate-500">Shell and pocketing a garment against the BOM + wastage{prices ? '; fabric ₹ a garment against plan' : ''}. The reasons are worked out from the figures.</p></div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-[13px] min-w-[1100px] [&_td]:whitespace-nowrap [&_td:first-child]:whitespace-normal [&_td:last-child]:whitespace-normal">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr>
                        <th className="px-3 py-2 text-left min-w-[230px]">Colour · shell fabric</th><th className={th}>Ordered</th><th className={th}>Cut</th><th className={`${th} whitespace-nowrap`}>Not cut / extra</th>
                        <th className={th} title="Net issued ÷ garments cut">Shell a garment</th><th className={th} title="Pocketing / lining issued ÷ garments cut of the colours using it">Pocketing a garment</th>
                        {prices && <><th className={th} title="Shell + pocketing cost ÷ garments cut">Fabric ₹ a garment</th><th className={th} title="BOM + wastage × PO rate, a garment">Planned ₹</th></>}
                        <th className="px-3 py-2 text-left min-w-[260px]">Why</th>
                    </tr></thead>
                    <tbody>{rows.map(r => (
                        <tr key={r.colour_id} className="border-t border-slate-100 align-top tabular-nums">
                            <td className="px-3 py-1.5"><p className="font-semibold text-slate-900">{r.colour}</p>
                                {r.shells.map(sh => <p key={sh.item_id} className="text-xs text-slate-500">{sh.label}{prices && sh.rate != null ? ` · ₹${fmt(sh.rate, 2)}` : ''}</p>)}</td>
                            <td className="px-2 py-1.5 text-right">{fmt(r.ordered, 0)}</td><td className="px-2 py-1.5 text-right">{fmt(r.cut, 0)}</td>
                            <td className={`px-2 py-1.5 text-right font-semibold ${r.diff < 0 ? 'text-orange-700' : 'text-slate-600'}`}>{r.diff === 0 ? '—' : r.diff < 0 ? `${fmt(-r.diff, 0)} not cut` : `${fmt(r.diff, 0)} extra`}</td>
                            <td className={`px-2 py-1.5 text-right font-bold ${pgTone(r.shells[0]?.per_garment, r.shells[0]?.bom_per_garment)}`}>{r.shells.length ? perG2(r.shells[0].per_garment, r.shells[0].bom_per_garment) : '—'}</td>
                            <td className={`px-2 py-1.5 text-right font-bold ${pgTone(r.supports[0]?.per_garment, r.supports[0]?.bom_per_garment)}`}>{r.supports.length ? perG2(r.supports.reduce((x, y) => x + (y.per_garment || 0), 0), r.supports.reduce((x, y) => x + (y.bom_per_garment || 0), 0)) : '—'}
                                {r.supports.some(y => y.shared) && <span className="block text-[11px] font-normal text-slate-500">shared fabric</span>}</td>
                            {prices && <><td className={`px-2 py-1.5 text-right font-bold ${pgTone(r.value_per_garment, r.planned_per_garment_value)}`}>{r.value_per_garment != null ? fmt(r.value_per_garment, 2) : '—'}{r.value_diff_pct != null && <span className="block text-[11px] font-normal">{pctS(r.value_diff_pct)}</span>}</td>
                                <td className="px-2 py-1.5 text-right text-slate-600">{r.planned_per_garment_value != null ? fmt(r.planned_per_garment_value, 2) : '—'}</td></>}
                            <td className="px-3 py-1.5 text-xs text-slate-600">{r.why.length ? r.why.join('; ') : '—'}</td>
                        </tr>))}</tbody>
                    <tfoot><tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 tabular-nums align-top">
                        <td className="px-3 py-1.5">Order · {rows.length} colour(s)</td><td className="px-2 py-1.5 text-right">{fmt(total.ordered, 0)}</td><td className="px-2 py-1.5 text-right">{fmt(total.cut, 0)}</td>
                        <td className={`px-2 py-1.5 text-right ${total.diff < 0 ? 'text-orange-700' : ''}`}>{total.diff === 0 ? '—' : total.diff < 0 ? `${fmt(-total.diff, 0)} not cut` : `${fmt(total.diff, 0)} extra`}</td>
                        <td className={`px-2 py-1.5 text-right ${pgTone(total.shell?.per_garment, total.shell?.bom_per_garment)}`}>{total.shell ? perG2(total.shell.per_garment, total.shell.bom_per_garment) : '—'}</td>
                        <td className={`px-2 py-1.5 text-right ${pgTone(total.support?.per_garment, total.support?.bom_per_garment)}`}>{total.support ? perG2(total.support.per_garment, total.support.bom_per_garment) : '—'}</td>
                        {prices && <><td className={`px-2 py-1.5 text-right ${pgTone(total.value_per_garment, total.planned_per_garment_value)}`}>{total.value_per_garment != null ? fmt(total.value_per_garment, 2) : '—'}</td><td className="px-2 py-1.5 text-right">{total.planned_per_garment_value != null ? fmt(total.planned_per_garment_value, 2) : '—'}</td></>}
                        <td className="px-3 py-1.5" />
                    </tr></tfoot>
                </table>
            </div>
        </section>);
}

const stageHead = (s, i) => (i === 0 ? `${s.name} check` : s.name);
function Onward({ data, prices }) {
    const fl = data.flow, st = fl.stages, T = fl.total;
    const NOTE = { warn: 'border-amber-400 text-slate-800', info: 'border-slate-300 text-slate-600' };
    const anyPacked = T.packed > 0 || fl.places.some(p => p.key === 'packed' && !p.not_recorded);
    const cell = (s, x) => (!s.recorded_anywhere ? <span className="text-[11px] text-slate-400" title={`Nobody checks ${s.name.toLowerCase()} in 3.0 yet — for any order`}>not recorded</span>
        : <>{fmt(x.done, 0)}{x.rework > 0 && <span className="block text-[11px] text-orange-700">{fmt(x.rework, 0)} in rework</span>}{x.repaired > 0 && <span className="block text-[11px] text-slate-500">{fmt(x.repaired, 0)} repaired</span>}</>);
    const places = fl.places.filter(p => p.garments > 0 || p.key === 'dispatched' || (p.key === 'unplaced' && p.value > 0));
    const max = Math.max(1, ...places.map(p => (prices ? p.value || 0 : p.garments)));
    const shown = places.reduce((a, p) => a + (prices ? p.value || 0 : p.garments), 0);
    return (
        <section id="flow" className="mb-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2"><h2 className="text-lg font-black text-slate-900">The trail, onward — issued → cut → sewn → dispatched</h2>
                <p className="text-xs text-slate-500">Garments through each stage (approved + repaired; a garment counts at a piece stage once all its parts are through). Small line: now in rework · repaired on the way.</p></div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-[13px] min-w-[1150px] [&_td]:whitespace-nowrap">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr>
                        <th className="px-3 py-2 text-left min-w-[170px]">Colour</th><th className="px-2 py-2" title="Shell fabric, issued − returned">Fabric issued</th><th className="px-2 py-2">Ordered</th><th className="px-2 py-2">Cut</th>
                        {st.map((s, i) => <th key={s.id} className="px-2 py-2" title={s.first_at ? `Checks on this order ${day(s.first_at)} – ${day(s.last_at)}` : 'No check on this order yet'}>{stageHead(s, i)}</th>)}
                        {anyPacked && <th className="px-2 py-2">Packed</th>}<th className="px-2 py-2">Dispatched</th>
                        {prices && <th className="px-2 py-2" title="Garments not dispatched × the colour's fabric ₹ a garment">Fabric ₹ in WIP</th>}
                    </tr></thead>
                    <tbody>{fl.colours.map(c => (
                        <tr key={c.colour_id} className="border-t border-slate-100 text-right tabular-nums align-top">
                            <td className="px-3 py-1.5 text-left font-semibold text-slate-900 !whitespace-normal">{c.colour.split(' · ')[0]}<span className="block text-[11px] font-normal text-slate-500">{c.colour.split(' · ').slice(1).join(' · ')}</span></td>
                            <td className="px-2 py-1.5">{c.fabric_issued.length ? c.fabric_issued.map(x => <span key={x.item_id} className="block">{D3(x.qty)} {x.uom}</span>) : '—'}</td>
                            <td className="px-2 py-1.5">{fmt(c.ordered, 0)}</td>
                            <td className="px-2 py-1.5 font-semibold">{fmt(c.cut, 0)}{c.cut < c.ordered && <span className="block text-[11px] font-normal text-orange-700">{fmt(c.ordered - c.cut, 0)} not cut</span>}</td>
                            {st.map(s => <td key={s.id} className="px-2 py-1.5">{cell(s, c.stages[s.id])}</td>)}
                            {anyPacked && <td className="px-2 py-1.5">{fmt(c.packed, 0)}</td>}
                            <td className="px-2 py-1.5 font-semibold">{fmt(c.dispatched, 0)}{c.ordered > 0 && <span className="block text-[11px] font-normal text-slate-500">of {fmt(c.ordered, 0)}</span>}</td>
                            {prices && <td className="px-2 py-1.5 font-semibold">{c.wip_value != null ? fmt(c.wip_value, 0) : '—'}</td>}
                        </tr>))}</tbody>
                    <tfoot><tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 text-right tabular-nums align-top">
                        <td className="px-3 py-1.5 text-left">Order<span className="block text-[11px] font-normal text-slate-500">shell + pocketing</span></td>
                        <td className="px-2 py-1.5">{T.fabric_issued != null ? `${D3(T.fabric_issued)} ${T.uom}` : '—'}</td><td className="px-2 py-1.5">{fmt(T.ordered, 0)}</td><td className="px-2 py-1.5">{fmt(T.cut, 0)}</td>
                        {st.map(s => <td key={s.id} className="px-2 py-1.5">{cell(s, T.stages[s.id])}</td>)}
                        {anyPacked && <td className="px-2 py-1.5">{fmt(T.packed, 0)}</td>}<td className="px-2 py-1.5">{fmt(T.dispatched, 0)}</td>
                        {prices && <td className="px-2 py-1.5">{T.wip_value != null ? fmt(T.wip_value, 0) : '—'}</td>}
                    </tr></tfoot>
                </table>
            </div>
            <div className="mt-3 grid grid-cols-1 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4">
                    <h3 className="font-black text-slate-900">{prices && T.value != null ? `Where the ${inr(T.value)} of fabric is now` : 'Where the garments are now'}</h3>
                    <p className="mb-2 text-xs text-slate-500">Each cut garment at the furthest stage it has cleared{prices ? ' × its colour\'s fabric ₹ a garment (shell + pocketing, issue-slip basis)' : ''}.</p>
                    <div className="grid gap-x-3 gap-y-1.5 items-center text-[13px]" style={{ gridTemplateColumns: 'minmax(200px, 1.3fr) minmax(0, 1fr) 70px' + (prices ? ' 90px' : '') }}>
                        {places.map(p => (<div key={p.key} className="contents" title={`${p.label}: ${fmt(p.garments, 0)} garments${prices && p.value != null ? `, ${inr(p.value)}` : ''}`}>
                            <span className={p.not_recorded ? 'text-slate-500 italic' : 'text-slate-800'}>{p.label}</span>
                            <div className="h-3 bg-slate-50 rounded-sm" aria-hidden="true"><div className="h-full rounded-r" style={{ width: `${(prices ? p.value || 0 : p.garments) / max * 100}%`, background: p.key === 'dispatched' ? '#0F9F6E' : p.not_recorded ? 'repeating-linear-gradient(45deg, #94A3B8 0 3px, #E2E8F0 3px 6px)' : '#4F6BD8' }} /></div>
                            <span className="text-right tabular-nums text-slate-600">{fmt(p.garments, 0)}</span>
                            {prices && <span className="text-right tabular-nums font-semibold text-slate-900">{inr(p.value)}</span>}
                        </div>))}
                        <span className="font-black text-slate-900 pt-1.5 border-t border-slate-200">Total</span><span className="pt-1.5 border-t border-slate-200" />
                        <span className="text-right tabular-nums font-black pt-1.5 border-t border-slate-200">{fmt(places.reduce((a, p) => a + p.garments, 0), 0)}</span>
                        {prices && <span className="text-right tabular-nums font-black pt-1.5 border-t border-slate-200">{inr(shown)}</span>}
                    </div>
                </div>
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4">
                    <h3 className="font-black text-slate-900">{fl.dispatches.length ? 'Dispatch notes' : 'What the trail can\'t see'}</h3>
                    {fl.dispatches.length > 0 && <ul className="mt-1 mb-2 text-xs divide-y divide-slate-100">{fl.dispatches.map(d => <li key={d.id} className="py-1 flex justify-between gap-2">
                        <span><b className="text-slate-800">{d.dispatch_no}</b> · {day(d.dispatch_date)}{d.vehicle_no ? ` · ${d.vehicle_no}` : ''}{d.lr_no ? ` · LR ${d.lr_no}` : ''}{d.status !== 'DISPATCHED' ? ` · ${String(d.status).toLowerCase()}` : ''}</span><span className="tabular-nums font-semibold">{fmt(d.qty, 0)}</span></li>)}
                        <li className="py-1 flex justify-between font-black text-slate-800"><span>{fl.dispatches.length} note(s)</span><span className="tabular-nums">{fmt(fl.dispatches.reduce((a, d) => a + d.qty, 0), 0)}</span></li></ul>}
                    <div className="space-y-1.5">{fl.notes.map((n, i) => <p key={i} className={`pl-2.5 border-l-4 text-[13px] ${NOTE[n.tone] || NOTE.info}`}>{n.text}</p>)}</div>
                </div>
            </div>
        </section>);
}

// The chain carried on past cutting: each stage of the route for this fabric's colours, then the dispatch notes.
function ChainOnward({ t, flow, Step }) {
    if (!flow?.stages?.length) return null;
    const ids = new Set((t.cut?.colours || []).map(c => c.colour_id));
    const cols = flow.colours.filter(c => ids.has(c.colour_id));
    if (!cols.length) return null;
    const cut = cols.reduce((a, c) => a + c.cut, 0), ordered = cols.reduce((a, c) => a + c.ordered, 0);
    const sum = (sid, k) => cols.reduce((a, c) => a + (c.stages[sid]?.[k] || 0), 0);
    const out = cols.reduce((a, c) => a + c.dispatched, 0);
    const notes = flow.dispatches.map(d => ({ ...d, mine: Object.entries(d.by_colour || {}).filter(([k]) => ids.has(k)).reduce((a, [, n]) => a + n, 0) })).filter(d => d.mine > 0);
    return (<>
        {flow.stages.slice(1).map((s, i) => { const done = sum(s.id, 'done'), rw = sum(s.id, 'rework'), rp = sum(s.id, 'repaired');
            return (<Step key={s.id} n={9 + i} name={s.name} value={!s.recorded_anywhere ? '—' : `${fmt(done, 0)} of ${fmt(cut, 0)}`} dashed={!s.recorded_anywhere}>
                {!s.recorded_anywhere ? <p>not recorded in 3.0 — for any order</p> : <>
                    {cut - done > 0 && <p>{fmt(cut - done, 0)} not through yet</p>}
                    {rw > 0 && <p className="text-orange-700">{fmt(rw, 0)} in rework</p>}{rp > 0 && <p>{fmt(rp, 0)} repaired on the way</p>}
                    {s.first_at && <p className="text-slate-500">checks on the order {day(s.first_at)} – {day(s.last_at)}</p>}</>}
            </Step>); })}
        <Step n={8 + flow.stages.length} name="Dispatched" value={`${fmt(out, 0)} of ${fmt(ordered, 0)}`} dashed={!notes.length}>
            {notes.length ? notes.map(d => <p key={d.id}>{d.dispatch_no} · {day(d.dispatch_date)} · {fmt(d.mine, 0)}{d.vehicle_no ? ` · ${d.vehicle_no}` : ''}{d.lr_no ? ` · LR ${d.lr_no}` : ''}</p>) : <p>no dispatch note yet</p>}
            {flow.dispatched_unchecked && <p className="text-orange-700">{fmt(flow.dispatched_unchecked.garments, 0)} on the order left without the {flow.dispatched_unchecked.stage.toLowerCase()} check</p>}
        </Step>
    </>);
}

const sticky = 'sticky left-0 z-[1]';
const ouTone = (v) => (v > 0.0005 ? 'text-rose-700 font-semibold' : v < -0.0005 ? 'text-emerald-700' : '');
const signed = (v, f = fmt) => (v == null ? '—' : `${v > 0.0005 ? '+' : ''}${f(v)}`);
// The fabric cost (22 Dec 2026, owner): issued on the slips cutting received − returned to the store, × the landed rate.
// Shell first, then pocketing / lining, each with its own subtotal (the same unit adds up; ₹ always).
function FabricSection({ f, prices, detail, onOpen }) {
    const fm = f.money || {};   // left out for the stores
    if (!f.fabrics.length) return <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-6 text-center">No fabric issued or cut on this order in 3.0.</p>;
    const groups = [['Shell', f.fabrics.filter(x => !x.support), fm.shell], ['Pocketing / lining', f.fabrics.filter(x => x.support), fm.support]].filter(([, list]) => list.length);
    const sumOf = (list, k) => r2(list.reduce((s, x) => s + (x[k] || 0), 0));
    const qtySum = (list, k, sign) => (new Set(list.map(x => x.uom)).size === 1 ? `${sign ? signed(sumOf(list, k)) : fmt(sumOf(list, k))} ${list[0].uom}` : 'mixed units');
    const allowance = (f.allowance || []).filter(a => a.pct > 0);
    const cols = prices ? 13 : 9;
    const td = 'px-2 py-1.5';
    return (<>
        <p className="mb-2 text-sm text-slate-600">The cost is what the fabric store issued to cutting on the issue slips, less what came back on return slips — at the invoice rate.
            {f.provisional.length > 0 && <span className="ml-1 text-amber-800">Will still change: {f.provisional.join('; ')}.</span>}</p>
        <p className="mb-1.5 text-xs text-slate-500">BOM a garment = consumption × (1 + wastage); planned ₹ = BOM quantity × the PO rate.{allowance.length > 0 && <> The cut allowance ({allowance.map(a => `line ${a.line_no}: ${fmt(a.pct, 2)} %`).join(', ')}) is a cutting ceiling, not in the BOM.</>} What cutting laid, end bits and short are on Cutting → the order line.</p>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-[13px] min-w-[1140px] whitespace-nowrap">
                <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr>
                    <th className={`${sticky} bg-white px-3 py-2 text-left min-w-[280px] border-r border-slate-100`}>Fabric · for colours</th>
                    <th className="px-2 py-2 text-left">Issue slip(s)</th><th className="px-2 py-2">Issued</th><th className="px-2 py-2" title="Back to the fabric store on return slips">Returned</th><th className="px-2 py-2">Net issued</th>
                    <th className="px-2 py-2">Garments cut</th><th className="px-2 py-2" title="Net issued ÷ garments cut">A garment</th><th className="px-2 py-2" title="Consumption × (1 + wastage) — the cut allowance is not in it">BOM + wastage</th>
                    <th className="px-2 py-2" title="Net issued − BOM + wastage × garments cut">Over / under</th>
                    {prices && <><th className="px-2 py-2">Rate</th><th className="px-2 py-2">Cost ₹</th><th className="px-2 py-2" title="BOM quantity × the PO rate">Planned ₹</th><th className="px-2 py-2" title="Cost − planned = metres over / under the BOM × PO rate + (invoice − PO rate) × metres issued">Against plan ₹</th></>}
                </tr></thead>
                {groups.map(([name, list, gm]) => (
                    <tbody key={name}>
                        <tr className="bg-slate-50 border-t border-slate-200"><td colSpan={cols} className="px-3 py-1 text-[11px] font-black uppercase tracking-widest text-slate-500"><span className={`${sticky} bg-slate-50 pr-2`}>{name}</span></td></tr>
                        {list.map(x => (
                            <tr key={x.item_id} className="border-t border-slate-100 text-right tabular-nums align-top">
                                <td className={`${sticky} bg-white px-3 py-1.5 text-left whitespace-normal min-w-[280px] border-r border-slate-100`}><p className="font-semibold text-slate-800">{x.label}</p>
                                    {x.colours && <p className="text-xs text-slate-700">for {x.colours}</p>}</td>
                                <td className={`${td} text-left`}>{(x.slips || []).length ? x.slips.map(sl => <p key={sl.issue_id}><Link to={`/v3/material-issue/issues/${sl.issue_id}`} className="font-semibold text-indigo-700 hover:underline">{sl.issue_no}</Link> <span className="text-xs text-slate-500">· {sl.rolls} roll(s)</span></p>) : <span className="text-xs text-rose-700">none</span>}</td>
                                <td className={td}><Drill detail={detail} section={x.item_id} col="slips" onOpen={(s, c) => onOpen(s, c, 'Issued on the slips')}>{fmt(x.slip_issued)}</Drill></td>
                                <td className={`${td} ${x.slip_returned > 0 ? '' : 'text-slate-400'}`}>{fmt(x.slip_returned)}</td>
                                <td className={`${td} font-bold`}>{fmt(x.cost_qty)} <span className="text-[10px] font-normal text-slate-500">{x.uom}</span></td>
                                <td className={td}>{x.garments_cut}</td>
                                <td className={`${td} font-bold ${x.cost_not_used || !x.cost_within ? 'text-rose-700' : 'text-emerald-700'}`}><Drill detail={detail} section={x.item_id} col="per_garment" onOpen={(s, c) => onOpen(s, c, 'Issued a garment')}>{fmt(x.per_garment, 4)}</Drill></td>
                                <td className={td}>{fmt(x.bom_per_garment, 4)}</td>
                                <td className={`${td} ${ouTone(x.over_under)}`}>{signed(x.over_under)}</td>
                                {prices && <>
                                    <td className={td}><Drill detail={detail} section={x.item_id} col="rate" onOpen={(s, c) => onOpen(s, c, 'Rate')}>{x.rate != null ? `₹${fmt(x.rate, 4)}` : 'no rate'}</Drill><span className="block text-[10px] text-slate-500">{x.rate_source_label}</span></td>
                                    <td className={`${td} font-bold`}><Drill detail={detail} section={x.item_id} col="cost_value" onOpen={(s, c) => onOpen(s, c, 'Fabric cost ₹')}>{money(x.cost_value)}</Drill></td>
                                    <td className={td}><Drill detail={detail} section={x.item_id} col="bom_value" onOpen={(s, c) => onOpen(s, c, 'Planned ₹')}>{money(x.bom_value)}</Drill></td>
                                    <td className={`${td} ${ouTone(x.over_under_value)}`}><Drill detail={detail} section={x.item_id} col="over_under_value" onOpen={(s, c) => onOpen(s, c, 'Cost against plan ₹')}>{signed(x.over_under_value, money)}</Drill></td>
                                </>}
                            </tr>))}
                        {groups.length > 1 && <tr className="border-t border-slate-200 bg-slate-50/60 font-bold text-slate-700 text-right tabular-nums">
                            <td className={`${sticky} bg-slate-50 px-3 py-1.5 text-left border-r border-slate-100`}>{name} · {list.length} fabric(s)</td><td />
                            <td className={td}>{qtySum(list, 'slip_issued')}</td><td className={td}>{qtySum(list, 'slip_returned')}</td><td className={td}>{qtySum(list, 'cost_qty')}</td><td /><td /><td />
                            <td className={`${td} ${ouTone(sumOf(list, 'over_under'))}`}>{qtySum(list, 'over_under', true)}</td>
                            {prices && <><td /><td className={td}>{money(gm?.cost_value)}</td><td className={td}>{money(gm?.bom_value)}</td><td className={`${td} ${ouTone(gm?.over_under_value)}`}>{signed(gm?.over_under_value, money)}</td></>}</tr>}
                    </tbody>))}
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 text-right tabular-nums"><tr><td className={`${sticky} bg-slate-100 px-3 py-2 text-left border-r border-slate-200`}>Total · {f.fabrics.length} fabric(s)</td><td />
                    <td className="px-2 py-2">{qtySum(f.fabrics, 'slip_issued')}</td><td className="px-2 py-2">{qtySum(f.fabrics, 'slip_returned')}</td><td className="px-2 py-2">{qtySum(f.fabrics, 'cost_qty')}</td><td className="px-2 py-2">{fm.garments_cut ?? f.order?.cut}</td><td /><td />
                    <td className={`px-2 py-2 ${ouTone(sumOf(f.fabrics, 'over_under'))}`}>{qtySum(f.fabrics, 'over_under', true)}</td>
                    {prices && <><td /><td className="px-2 py-2">{money(fm.cost_value)}</td><td className="px-2 py-2">{money(fm.bom_value)}</td><td className={`px-2 py-2 ${ouTone(fm.over_under_value)}`}>{signed(fm.over_under_value, money)}</td></>}</tr></tfoot>
            </table>
        </div>
        {f.samples.length > 0 && <div className="mt-3 bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <p className="px-4 pt-3 text-xs font-black uppercase tracking-widest text-slate-500">Sample fabric (its own line — not in the cost)</p>
            <table className="w-full text-sm"><thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className="px-3 py-2 text-left">Fabric</th><th className="px-3 py-2 text-left">Requests</th><th className="px-3 py-2">Issued</th><th className="px-3 py-2">Returned</th><th className="px-3 py-2">Net</th>{prices && <><th className="px-3 py-2">Rate</th><th className="px-3 py-2">₹</th></>}</tr></thead>
                <tbody>{f.samples.map(x => <tr key={x.item_id} className="border-t border-slate-100 text-right tabular-nums"><td className="px-3 py-1.5 text-left">{x.label}</td><td className="px-3 py-1.5 text-left text-xs">{x.requests}</td><td className="px-3 py-1.5">{fmt(x.issued)}</td><td className="px-3 py-1.5">{fmt(x.returned)}</td><td className="px-3 py-1.5 font-semibold">{fmt(x.net)} {x.uom}</td>{prices && <><td className="px-3 py-1.5">{x.rate == null ? '—' : `₹${fmt(x.rate, 4)}`}</td><td className="px-3 py-1.5">{money(x.net_value)}</td></>}</tr>)}</tbody>
                {prices && <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-right"><tr><td className="px-3 py-2 text-left" colSpan={6}>Total</td><td className="px-3 py-2">{money(fm.sample_value)}</td></tr></tfoot>}
            </table></div>}
        {f.warnings.length > 0 && <ul className="mt-2 text-sm text-amber-900 list-disc pl-6">{f.warnings.map((w, i) => <li key={i}><AlertTriangle size={13} className="inline -mt-0.5" /> {w}</li>)}</ul>}
    </>);
}

// Received → billed → issued (22 Dec 2026): per fabric, the GRN lines its issued rolls came in on and their supplier invoices,
// what is received but not billed (valued at the GRN rate until the bill comes), and the order's issued metres and cost.
function SupplySection({ f, prices, detail, onOpen }) {
    const rows = f.fabrics.filter(x => f.supply[x.item_id]).map(x => ({ x, s: f.supply[x.item_id] }));
    const groups = [['Shell', rows.filter(r => !r.x.support)], ['Pocketing / lining', rows.filter(r => r.x.support)]].filter(([, l]) => l.length);
    const sumQ = (list, fn) => (new Set(list.map(r => r.x.uom)).size === 1 ? `${fmt(r2(list.reduce((s, r) => s + (fn(r) || 0), 0)))} ${list[0].x.uom}` : 'mixed units');
    const sumV = (list, fn) => money(r2(list.reduce((s, r) => s + (fn(r) || 0), 0)));
    const totalRow = (label, list, cls) => (
        <tr className={`${cls} whitespace-nowrap`}>
            <td className={`${sticky} px-3 py-1.5 text-left border-r border-slate-100 ${cls.includes('bg-slate-100') ? 'bg-slate-100' : 'bg-slate-50'}`}>{label}</td>
            <td /><td className="px-2 py-1.5">{sumQ(list, r => r.s.totals.received)}</td><td className="px-2 py-1.5">{sumQ(list, r => r.s.totals.billed)}</td><td className="px-2 py-1.5">{sumQ(list, r => r.s.totals.unbilled)}</td><td />
            {prices && <><td className="px-2 py-1.5">{sumV(list, r => r.s.totals.billed_value)}</td><td className="px-2 py-1.5">{sumV(list, r => r.s.totals.unbilled_value)}</td><td /></>}
            <td className="px-2 py-1.5">{sumQ(list, r => r.x.cost_qty)}</td>
            {prices && <td className="px-2 py-1.5">{sumV(list, r => r.x.cost_value)}</td>}
        </tr>);
    return (<>
        <p className="mb-1.5 text-xs text-slate-500">Each fabric's issued rolls traced to the GRN line they came in on and its supplier invoice(s). Received and billed are the GRN line's (it may hold more than this order took). Rate = billed ₹ (the invoice's charges spread by value, ex-GST) + not billed × GRN rate, over received.</p>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-[13px] min-w-[1240px] whitespace-nowrap">
                <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr>
                    <th className={`${sticky} bg-white px-3 py-2 text-left min-w-[280px] border-r border-slate-100`}>Fabric · for colours</th><th className="px-2 py-2 text-left">GRN · PO</th><th className="px-2 py-2">Received</th><th className="px-2 py-2">Billed</th><th className="px-2 py-2">Not billed</th><th className="px-2 py-2 text-left">Invoice(s)</th>
                    {prices && <><th className="px-2 py-2">Billed ₹</th><th className="px-2 py-2" title="Not billed × GRN rate">Not billed ₹</th><th className="px-2 py-2">Rate</th></>}
                    <th className="px-2 py-2" title="Issue slips − returns">Issued to this order</th>{prices && <th className="px-2 py-2">Cost ₹</th>}
                </tr></thead>
                {groups.map(([name, list]) => (
                    <tbody key={name}>
                        <tr className="bg-slate-50 border-t border-slate-200"><td colSpan={prices ? 11 : 7} className="px-3 py-1 text-[11px] font-black uppercase tracking-widest text-slate-500"><span className={`${sticky} bg-slate-50 pr-2`}>{name}</span></td></tr>
                        {list.map(({ x, s }) => (
                            <tr key={x.item_id} className="border-t border-slate-100 text-right tabular-nums align-top">
                                <td className={`${sticky} bg-white px-3 py-1.5 text-left whitespace-normal min-w-[280px] border-r border-slate-100`}><p className="font-semibold text-slate-800">{x.label}</p>{x.colours && <p className="text-xs text-slate-700">for {x.colours}</p>}</td>
                                <td className="px-2 py-1.5 text-left">{s.lines.map(l => <p key={l.grn_line_id}><Link to={`/v3/purchasing/grns/${l.grn_id}`} className="font-semibold text-indigo-700 hover:underline">{l.grn_no}</Link> <span className="text-xs text-slate-500">· {l.po_no}</span></p>)}{s.stock && <p className="text-xs text-slate-500">opening stock · {fmt(s.stock.issued)} {x.uom}</p>}</td>
                                <td className="px-2 py-1.5">{fmt(s.totals.received)}</td>
                                <td className="px-2 py-1.5">{fmt(s.totals.billed)}</td>
                                <td className={`px-2 py-1.5 ${s.totals.unbilled > 0.0005 ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{fmt(s.totals.unbilled)}{s.totals.over_billed > 0.0005 && <span className="block text-[10px] text-rose-700">billed {fmt(s.totals.over_billed)} over</span>}</td>
                                <td className="px-2 py-1.5 text-left">{s.lines.flatMap(l => l.invoices).length ? [...new Map(s.lines.flatMap(l => l.invoices).map(i => [i.id, i])).values()].map(i => <p key={i.id}><Link to={`/v3/purchasing/invoices/${i.id}`} className="font-semibold text-indigo-700 hover:underline">{i.invoice_no}</Link>{i.approval_status !== 'APPROVED' && <span className="text-[10px] text-amber-700"> · {String(i.approval_status || '').toLowerCase()}</span>}</p>) : <span className="text-rose-700 text-xs font-semibold">no invoice yet</span>}</td>
                                {prices && <><td className="px-2 py-1.5">{money(s.totals.billed_value)}</td><td className={`px-2 py-1.5 ${s.totals.unbilled_value > 0 ? 'text-rose-700 font-semibold' : 'text-slate-400'}`}>{money(s.totals.unbilled_value)}</td>
                                    <td className="px-2 py-1.5"><Drill detail={detail} section={x.item_id} col="rate" onOpen={(sec, c) => onOpen(sec, c, 'Rate')}>{x.rate != null ? `₹${fmt(x.rate, 4)}` : '—'}</Drill><span className="block text-[10px] text-slate-500">{x.rate_source_label}</span></td></>}
                                <td className="px-2 py-1.5 font-bold">{fmt(x.cost_qty)}</td>
                                {prices && <td className="px-2 py-1.5 font-bold">{money(x.cost_value)}</td>}
                            </tr>))}
                        {groups.length > 1 && totalRow(`${name} · ${list.length} fabric(s)`, list, 'border-t border-slate-200 bg-slate-50/60 font-bold text-slate-700 text-right tabular-nums')}
                    </tbody>))}
                <tfoot>{totalRow(`Total · ${rows.length} fabric(s)`, rows, 'bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800 text-right tabular-nums')}</tfoot>
            </table>
        </div>
    </>);
}

// Excel: summary, investigation, fabric, samples, trims — and, with the drill-down loaded, every row behind every figure.
function download(data, detail, prices, copy = null) {
    const wb = XLSX.utils.book_new();
    const m = data.money, fm = data.fabric.money;
    // which figures these are (23 Dec 2026): an approved copy, or the live figures and whether they match the approval
    const stamp = copy ? `Approved copy v${copy.version_no} (${copy.status.toLowerCase()}) — figures as at ${when(copy.approved_at)}, approved by ${copy.approved_by || '—'}${copy.role_label ? ` (${copy.role_label})` : ''}${copy.note ? ` · note: ${copy.note}` : ''}`
        : data.approval ? `Live figures, ${when(new Date())} — approved v${data.approval.version_no} on ${when(data.approval.approved_at)}: ${data.approval.same ? 'still the same' : 'the figures have moved since'}` : `Live figures, ${when(new Date())} — not approved`;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ Order: data.order.order_no, Customer: data.order.customer || '', Figures: stamp }]), 'About');
    if (prices && data.cost_sheet) {
        const cs = data.cost_sheet;
        const row = (r) => ({ Material: r.label, 'Planned qty': r.planned_qty ?? '', 'Actual qty': r.actual_qty ?? '', Unit: r.uom || '', 'Planned ₹': r.planned_value, 'Actual ₹': r.actual_value, 'Difference ₹': r.diff_value, '%': r.diff_pct, '₹ a garment': r.per_garment_actual, 'Planned a garment': r.per_garment_planned });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...cs.rows.map(row), row({ ...cs.total, label: `${cs.trims_counted ? 'Material' : 'Fabric'} · ${cs.garments_cut} garments cut` }),
            {}, { Material: 'Fabric difference: metres (usage at PO rate)', 'Difference ₹': fm.usage_value }, { Material: 'Fabric difference: rate (invoice − PO)', 'Difference ₹': fm.rate_value },
            {}, ...(data.story || []).map(x => ({ Material: x.text })),
            { Material: `Sample fabric (not in the cost): ${m.sample_fabric_value} · items without a rate (left out): ${m.unpriced_items}` },
            { Material: `Fabric: ${data.fabric.report ? `report run ${data.fabric.report.run_no} ${data.fabric.report.status}` : 'no report — worked out now'} · trims: ${data.trims.counts.reported} reported, ${data.trims.counts.live} live, ${data.trims.counts.assumed} assumed, ${data.trims.counts.not_handed} nothing handed` }]), 'Cost sheet');
    }
    if (detail?.investigation) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.investigation.findings.map(f => ({ Department: f.dept || '', Level: f.severity, Area: f.area, Action: f.title, Detail: f.text, Quantity: f.qty ?? '', Unit: f.uom || '', ...(prices ? { '₹': f.value ?? '', 'Open ₹ (can come back)': f.counts ? 'yes' : '' } : {}), 'What to do': f.action || '' }))), 'Actions');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.fabric.fabrics.map(x => ({ Fabric: x.label, 'For colours': x.colours || '', Kind: x.support ? 'Pocketing / lining' : 'Shell', Unit: x.uom,
        'Issue slips': (x.slips || []).map(sl => sl.issue_no).join(', '), Issued: x.slip_issued, Returned: x.slip_returned, 'Net issued': x.cost_qty, 'Garments cut': x.garments_cut, 'A garment': x.per_garment,
        'BOM + wastage a garment': x.bom_per_garment, 'BOM quantity': x.bom_qty, 'Over / under': x.over_under, Within: x.cost_not_used ? 'NOT USED' : x.cost_within ? 'yes' : 'NO',
        ...(prices ? { Rate: x.rate, 'Rate from': x.rate_source_label || 'no rate', 'PO rate': x.plan_rate, 'Cost ₹': x.cost_value, 'Planned ₹ (BOM × PO rate)': x.bom_value, 'Usage ₹': x.usage_value, 'Rate ₹': x.rate_value, 'Against plan ₹': x.over_under_value } : {}) })),
        ...(prices ? [{ Fabric: 'Total (priced)', 'Cost ₹': fm.cost_value, 'Planned ₹ (BOM × PO rate)': fm.bom_value, 'Usage ₹': fm.usage_value, 'Rate ₹': fm.rate_value, 'Against plan ₹': fm.over_under_value }] : [])]), 'Fabric');
    // Received → billed → issued (22 Dec 2026): one row per fabric × GRN line, then opening stock.
    const sup = [];
    for (const x of data.fabric.fabrics) {
        const s = data.fabric.supply?.[x.item_id]; if (!s) continue;
        for (const l of s.lines) sup.push({ Fabric: x.label, 'For colours': x.colours || '', Kind: x.support ? 'Pocketing / lining' : 'Shell', Unit: x.uom, GRN: l.grn_no, PO: l.po_no, Received: l.received, Billed: l.billed, 'Not billed': l.unbilled, 'Billed over received': l.over_billed,
            Invoices: l.invoices.map(i => i.invoice_no).join(', '), 'Issued to this order': l.issued, ...(prices ? { 'Billed ₹': l.billed_value, 'Not billed ₹ (GRN rate)': l.unbilled_value, 'Rate (landed)': l.rate } : {}) });
        if (s.stock) sup.push({ Fabric: x.label, 'For colours': x.colours || '', Kind: x.support ? 'Pocketing / lining' : 'Shell', Unit: x.uom, GRN: 'opening stock', 'Issued to this order': s.stock.issued, ...(prices ? { 'Rate (landed)': s.stock.rate } : {}) });
        sup.push({ Fabric: `${x.label} — issued to this order (slips − returns)`, Unit: x.uom, 'Issued to this order': x.cost_qty, ...(prices ? { 'Rate (landed)': x.rate, 'Cost ₹': x.cost_value } : {}) });
    }
    if (sup.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sup), 'Received-billed');
    // The trail (22 Dec 2026, phase 2): one row per fabric, the documents at each step.
    if (data.trail && Object.keys(data.trail).length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.fabric.fabrics.map(f => data.trail[f.item_id]).filter(Boolean).map(t => ({
        Fabric: t.label, 'For colours': t.colours || '', Kind: t.support ? 'Pocketing / lining' : 'Shell', Unit: t.uom, Basis: t.basis === 'STOCK' ? 'from stock' : t.basis === 'FOR_ORDER' ? 'bought for this order' : t.basis.toLowerCase(),
        Needed: t.totals.need, Planned: t.totals.planned, 'BOM a garment': t.totals.bom_per_garment, Requisitioned: t.totals.requisitioned ?? '', PR: t.prs.map(p => p.pr_no).join(', '),
        'On PO (this order)': t.totals.bought ?? '', PO: t.pos.map(p => p.po_no).join(', '), 'PO − need': t.gaps.bought_vs_need ?? '',
        Received: t.basis === 'STOCK' ? '' : t.totals.received_for_order, 'Received − PO': t.gaps.received_vs_bought ?? '', 'GRN (stock GRNs marked)': t.grns.map(g => `${g.grn_no}${g.for_order ? '' : ' (stock)'}`).join(', '),
        Billed: t.totals.billed, 'Not billed': t.totals.unbilled, Invoices: t.invoices.map(i => i.invoice_no).join(', '), Reserved: t.totals.reserved,
        Issued: t.totals.issued, Returned: t.totals.returned, 'Net issued': t.totals.net, Slips: t.slips.map(sl => sl.issue_no).join(', '),
        'Garments cut': t.totals.garments_cut, 'A garment': t.totals.per_garment, 'Still at cutting': t.totals.at_cutting }))), 'Trail');
    // By colour and cut → dispatched (22 Dec 2026, phase 3)
    if (data.by_colour?.rows?.length) { const bc = data.by_colour, sh = (x) => x?.[0];
        const rowOf = (r, label) => ({ Colour: label || r.colour, 'Shell fabric': label ? '' : (r.shells || []).map(x => x.label).join(', '), Ordered: r.ordered, Cut: r.cut, 'Cut − ordered': r.diff,
            'Shell a garment': label ? r.shell?.per_garment ?? '' : sh(r.shells)?.per_garment ?? '', 'Shell BOM a garment': label ? r.shell?.bom_per_garment ?? '' : sh(r.shells)?.bom_per_garment ?? '',
            'Pocketing a garment': label ? r.support?.per_garment ?? '' : (r.supports || []).reduce((a, x) => a + (x.per_garment || 0), 0) || '',
            'Pocketing BOM a garment': label ? r.support?.bom_per_garment ?? '' : (r.supports || []).reduce((a, x) => a + (x.bom_per_garment || 0), 0) || '',
            ...(prices ? { 'Fabric ₹ a garment': r.value_per_garment ?? '', 'Planned ₹ a garment': r.planned_per_garment_value ?? '' } : {}), Why: label ? '' : r.why.join('; ') });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...bc.rows.map(r => rowOf(r)), rowOf(bc.total, 'Order')]), 'By colour'); }
    if (data.flow?.stages?.length) { const fl = data.flow;
        const rowOf = (c, label) => ({ Colour: label || c.colour, 'Fabric issued (shell)': label ? fl.total.fabric_issued ?? '' : c.fabric_issued.reduce((a, x) => a + (x.qty || 0), 0), Ordered: c.ordered, Cut: c.cut,
            ...Object.fromEntries(fl.stages.flatMap((st, i) => [[stageHead(st, i), st.recorded_anywhere ? (c.stages[st.id]?.done || 0) : 'not recorded'], [`${st.name} — in rework`, c.stages[st.id]?.rework || 0]])),
            Packed: c.packed, Dispatched: c.dispatched, ...(prices ? { 'Fabric ₹ in WIP': c.wip_value ?? '' } : {}) });
        const places = fl.places.map(p => ({ Colour: `Now: ${p.label}`, Cut: p.garments, ...(prices ? { 'Fabric ₹ in WIP': p.value ?? '' } : {}) }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...fl.colours.map(c => rowOf(c)), rowOf({ ...fl.total, stages: fl.total.stages, wip_value: fl.total.wip_value }, 'Order'), {}, ...places, {},
            ...fl.dispatches.map(d => ({ Colour: `${d.dispatch_no} · ${String(d.dispatch_date).slice(0, 10)}${d.vehicle_no ? ` · ${d.vehicle_no}` : ''}${d.lr_no ? ` · LR ${d.lr_no}` : ''}`, Dispatched: d.qty })),
            ...fl.notes.map(n => ({ Colour: n.text }))]), 'Cut to dispatch'); }
    if (data.fabric.samples.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.fabric.samples.map(x => ({ Fabric: x.label, Requests: x.requests, Unit: x.uom, Issued: x.issued, Returned: x.returned, Net: x.net, ...(prices ? { Rate: x.rate, '₹': x.net_value } : {}) }))), 'Sample fabric');
    addTrimSheets(wb, data.trims, prices);
    if (detail && !detail.failed) {
        const out = [];
        for (const [part, name] of [['order', 'Order'], ['fabric', 'Fabric'], ['trims', 'Trims']]) for (const sec of Object.values(detail[part]?.sections || {})) for (const [col, tables] of Object.entries(sec.cells || {})) for (const t of tables) {
            for (const x of t.rows) out.push({ Part: name, Item: sec.label, Figure: col, Table: t.title, Working: t.formula || '', Row: t.columns.map(c => `${c.l ? `${c.l}: ` : ''}${x[c.k] ?? '—'}`).join(' · '), Flags: (x.flags || []).map(f => `${f.level === 'warn' ? '⚠ ' : ''}${f.text}`).join(' · ') });
            if (t.total && t.rows.length) out.push({ Part: name, Item: sec.label, Figure: col, Table: t.title, Working: '', Row: `TOTAL · ${t.columns.filter(c => t.total[c.k] != null).map(c => `${c.l ? `${c.l}: ` : ''}${t.total[c.k]}`).join(' · ')}`, Flags: '' });
        }
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(out), 'Rows behind');
    }
    XLSX.writeFile(wb, `reconciliation-${data.order.order_no.replace(/\//g, '-')}${copy ? `-approved-v${copy.version_no}` : ''}.xlsx`);
}
