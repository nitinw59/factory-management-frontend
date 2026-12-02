// Sales order reconciliation (2 Dec 2026). Owner: "combine both fabric and trims reco report in 1 page and give complete access
// to accountant with all details including prices" → "build reco report with complete drilldown with all detailed calculations and
// investigative report for accountant user".
// One page per sales order: the material cost (fabric consumed + trims net handed, a garment planned and actual), the
// investigation (findings largest ₹ first, each opening the rows behind it), the fabric (from the order's fabric report, or worked
// out now) and the trims (every kit added up per item). Every figure opens its rows — roll, end bit, issue slip, kit line, colour ×
// size — with the working; every ₹ opens quantity × rate, and every rate opens the GRN / PO / standard rate behind it.
// Quantities for everyone who sees reconciliations; rates, values and ₹ findings for the price roles only (the API leaves them out).
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import { reconciliationsApi } from '../api/reconciliationsApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useSeesPrices } from '../V3Access';
import { fmt, money, when } from './recShared';
import { Drill, DrillPanel } from './DrillDown';
import { TrimsSection, addTrimSheets, Kpi } from './OrderTrimsPage';

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const SEV = { high: ['High', 'bg-rose-100 text-rose-800 border-rose-300'], medium: ['Medium', 'bg-amber-50 text-amber-800 border-amber-300'], low: ['Low', 'bg-slate-50 text-slate-600 border-slate-300'] };
// the figure a finding opens (the panel puts the item's name in front)
const FIG = { material_value: 'Material cost', fabric_value: 'Fabric consumed ₹', trim_value: 'Trims net handed ₹', cost_per_garment: 'Cost a garment', over_value: 'Over the BOM ₹', unaccounted: 'Not accounted', short: 'Short', written_off: 'Written off', not_cut: 'Not cut', end_bits_in_cutting: 'End bits in cutting', consumption: 'Consumed',
    rate: 'Rate', variance: 'Over / under', not_handed: 'Not handed', handed: 'Handed' };
// figures whose rows are a list to search (open on the flagged ones); the rest are workings, shown whole
const ROW_LISTS = ['unaccounted', 'short', 'written_off', 'handed', 'not_handed'];
const perG = (v) => (v == null ? '—' : `₹${fmt(v, 2)}`);

export default function OrderReconciliationPage() {
    const prices = useSeesPrices();
    const [params, setParams] = useSearchParams();
    const orderId = params.get('order') || '';
    const assume = params.get('assume') === '1';
    const [orders, setOrders] = useState(null);
    const [data, setData] = useState(null);
    const [detail, setDetail] = useState(null);
    const [error, setError] = useState('');
    const [drill, setDrill] = useState(null);   // { part, section, col, title, flagged }
    const set = (o, a) => setParams({ ...(o ? { order: o } : {}), ...(a ? { assume: '1' } : {}) });
    useEffect(() => { reconciliationsApi.materialOrders().then(r => setOrders(r.data)).catch(err => setError(apiError(err, 'Failed to load the orders.'))); }, []);
    useEffect(() => {
        setData(null); setDetail(null); setError(''); setDrill(null);
        if (!orderId) return;
        reconciliationsApi.orderMaterial(orderId, assume).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
        reconciliationsApi.orderMaterialDetail(orderId, assume).then(r => setDetail(r.data)).catch(() => setDetail({ failed: true }));
    }, [orderId, assume]);
    const open = (part) => (section, col, title, flagged) => setDrill({ part, section, col, title: title || FIG[col] || col, flagged });
    const D = (part) => (detail && !detail.failed ? detail[part] : null);
    const m = data?.money;
    return (
        <div>
            <PageHeader title="Sales order reconciliation" subtitle="Fabric and trims of one order on one page — the material cost, what to look into, and the rows and working behind every figure." />
            <div className="flex flex-wrap items-center gap-2 mb-3 print:hidden">
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[340px]" value={orderId} onChange={e => set(e.target.value, assume)} aria-label="Sales order">
                    <option value="">{orders ? '— pick a sales order —' : 'Loading…'}</option>
                    {(orders || []).map(o => <option key={o.id} value={o.id}>{o.order_no} · {o.customer} · {o.batches} batch(es), {o.kits} kit(s){o.fabric_report ? ` · fabric report ${o.fabric_report.toLowerCase().replace('_', ' ')}` : ''}</option>)}
                </select>
                <label className="inline-flex items-center gap-1.5 text-sm text-slate-700" title="For trim kits never handed in 3.0 (trims given out another way): handed = the kit. A report only — nothing is saved, no stock moves.">
                    <input type="checkbox" checked={assume} onChange={e => set(orderId, e.target.checked)} /> Count kits not handed in 3.0 as handed in full</label>
                {data && <div className="ml-auto flex items-center gap-3">
                    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Printer size={15} /> Print</button>
                    <button type="button" onClick={() => download(data, detail, prices)} className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel{detail && !detail.failed ? ' (with every row)' : ''}</button>
                </div>}
            </div>
            <ErrorBox text={error} />
            {!orderId ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-8 text-center">Pick a sales order.</p> : !data ? (!error && <Loading />) : (<>
                <p className="mb-2 text-sm text-slate-600"><b className="text-slate-900">{data.order.order_no}</b> · {data.order.customer} · {data.order.status?.toLowerCase()}
                    {detail?.live && <span className="ml-2 text-amber-800">· some rows worked out now ({detail.live_parts.join(', ')}) — {when(detail.live_at)}</span>}
                    {!detail && <span className="ml-2 text-slate-400">· loading the rows behind the figures…</span>}
                    {detail?.failed && <span className="ml-2 text-rose-700">· the rows behind the figures could not be loaded</span>}</p>
                <nav className="sticky top-0 z-10 -mx-1 px-1 py-1.5 mb-3 bg-slate-50/95 backdrop-blur flex gap-4 text-sm font-bold text-indigo-700 print:hidden">
                    {prices && <a href="#summary">Material cost</a>}<a href="#investigation">Investigation{detail?.investigation ? ` (${detail.investigation.findings.length})` : ''}</a><a href="#fabric">Fabric ({data.fabric.fabrics.length})</a><a href="#trims">Trims ({data.trims.items.length})</a>
                </nav>

                {prices && <section id="summary" className="mb-5">
                    <H>Material cost</H>
                    <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
                        <Kpi label="Material" value={<Drill detail={D('order')} section="order" col="material_value" onOpen={open('order')}>{money(m.material_value)}</Drill>} sub={`planned ${money(m.material_planned)}`} tone={m.material_value > m.material_planned + 0.5 ? 'rose' : null} />
                        <Kpi label="Fabric consumed" value={<Drill detail={D('order')} section="order" col="fabric_value" onOpen={open('order')}>{money(m.fabric_value)}</Drill>} sub={`at the BOM ${money(m.fabric_planned)}`} />
                        <Kpi label="Trims net handed" value={<Drill detail={D('order')} section="order" col="trim_value" onOpen={open('order')}>{money(m.trim_value)}</Drill>} sub={`kits ${money(m.trim_planned)}`} />
                        <Kpi label="Cost a garment" value={<Drill detail={D('order')} section="order" col="cost_per_garment" onOpen={open('order')}>{perG(m.cost_per_garment_actual)}</Drill>} sub={`planned ${perG(m.cost_per_garment_planned)} · fabric ${perG(data.fabric.money.cost_per_garment_actual)} + trims ${perG(data.trims.money.cost_per_garment_actual)}`} />
                        <Kpi label="To look into" value={detail?.investigation ? money(detail.investigation.at_risk) : '…'} sub="over BOM, unaccounted, short, written off, lost trims" tone={detail?.investigation?.at_risk > 0 ? 'rose' : null} />
                        <Kpi label="Garments cut" value={fmt(data.fabric.money.garments_cut, 0)} sub={`sample fabric ${money(m.sample_fabric_value)} (not in the cost)`} />
                    </div>
                    {m.unpriced_items > 0 && <p className="mt-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{m.unpriced_items} item(s) have no rate and are left out of the money — the cost is understated. <Link to="/v3/masters/trim-rates" className="font-bold underline">Trim rates</Link></p>}
                </section>}

                <section id="investigation" className="mb-5"><H>Investigation</H>
                    {!detail ? <Loading /> : detail.failed ? <p className="text-sm text-rose-700">Could not load.</p> : <Investigation inv={detail.investigation} prices={prices} onOpen={(f) => setDrill({ part: f.ref.part, section: f.ref.section, col: f.ref.col, title: FIG[f.ref.col] || f.ref.col, flagged: ROW_LISTS.includes(f.ref.col) })} />}
                </section>

                <section id="fabric" className="mb-5"><H>Fabric</H>
                    <FabricSection f={data.fabric} prices={prices} detail={D('fabric')} onOpen={open('fabric')} />
                </section>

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

function Investigation({ inv, prices, onOpen }) {
    const [sev, setSev] = useState('');
    const [area, setArea] = useState('');
    const areas = useMemo(() => [...new Set(inv.findings.map(f => f.area))], [inv]);
    const rows = inv.findings.filter(f => (!sev || f.severity === sev) && (!area || f.area === area));
    // measured money only: fabric over / unaccounted / written off, supplier short, trims lost — not custody (assumed kits) or rate checks
    const total = r2(rows.filter(f => ['Fabric', 'Trims', 'Supplier'].includes(f.area) && !f.title.endsWith('kit more than the garments use')).reduce((s, f) => s + (f.value > 0 ? f.value : 0), 0));
    if (!inv.findings.length) return <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">Nothing to look into — every figure is within the BOM and accounted for.</p>;
    return (<>
        <div className="flex flex-wrap items-center gap-2 mb-2 text-sm print:hidden">
            {['', 'high', 'medium', 'low'].map(s => <button key={s} type="button" onClick={() => setSev(s)} className={`px-2.5 py-1 rounded-lg border font-bold ${sev === s ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}`}>{s ? `${SEV[s][0]} (${inv.counts[s]})` : `All (${inv.findings.length})`}</button>)}
            <select className="px-2 py-1 border border-slate-300 rounded-lg bg-white" value={area} onChange={e => setArea(e.target.value)} aria-label="Area"><option value="">Every area</option>{areas.map(a => <option key={a}>{a}</option>)}</select>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[980px]">
                <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Level</th><th className="px-3 py-2 text-left">Area</th><th className="px-3 py-2 text-left">Finding</th><th className="px-3 py-2 text-right">Quantity</th>{prices && <th className="px-3 py-2 text-right">₹</th>}<th className="px-3 py-2 text-left">What to do</th><th className="px-3 py-2" /></tr></thead>
                <tbody>{rows.map((f, i) => (
                    <tr key={i} className="border-t border-slate-100 align-top">
                        <td className="px-3 py-1.5"><span className={`text-[11px] font-black px-2 py-0.5 rounded border ${SEV[f.severity][1]}`}>{SEV[f.severity][0]}</span></td>
                        <td className="px-3 py-1.5 text-slate-600">{f.area}</td>
                        <td className="px-3 py-1.5"><p className="font-semibold text-slate-800">{f.title}</p><p className="text-xs text-slate-600">{f.text}</p></td>
                        <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{f.qty != null ? `${fmt(f.qty)} ${f.uom || ''}` : '—'}</td>
                        {prices && <td className="px-3 py-1.5 text-right tabular-nums font-bold whitespace-nowrap">{money(f.value)}</td>}
                        <td className="px-3 py-1.5 text-xs text-slate-600">{f.action || ''}</td>
                        <td className="px-3 py-1.5 text-right whitespace-nowrap">{f.ref && <button type="button" onClick={() => onOpen(f)} className="text-xs font-bold text-indigo-700 hover:underline print:hidden">Show rows</button>}</td>
                    </tr>))}</tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={4}>{rows.length} finding(s)</td>{prices && <td className="px-3 py-2 text-right tabular-nums">{money(total)}</td>}<td colSpan={2} className="px-3 py-2 text-xs font-normal text-slate-500">₹ total = measured fabric, supplier and trim money in these rows; custody (assumed kits) and rate checks aren't added.</td></tr></tfoot>
            </table>
        </div>
    </>);
}

const FCOLS = [['issued_net', 'Issued'], ['consumption', 'Consumed'], ['short', 'Short'], ['unaccounted', 'Not accounted'], ['written_off', 'Written off'], ['not_cut', 'Not cut'], ['end_bits_in_cutting', 'End bits in cutting']];
const FVALS = [['issued_value', 'Issued ₹'], ['consumed_value', 'Consumed ₹'], ['bom_value', 'At BOM ₹'], ['over_value', 'Over BOM ₹'], ['written_off_value', 'Written off ₹']];
function FabricSection({ f, prices, detail, onOpen }) {
    const fm = f.money;
    if (!f.fabrics.length) return <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-6 text-center">No fabric issued or cut on this order in 3.0.</p>;
    const sum = (k) => r2(f.fabrics.reduce((s, x) => s + (x[k] || 0), 0));
    return (<>
        <p className="mb-2 text-sm text-slate-600">{f.report ? <>From the fabric report <Link to={`/v3/reconciliations/${f.report.id}`} className="font-bold text-indigo-700 hover:underline">run {f.report.run_no}</Link> — {f.report.status.toLowerCase().replace('_', ' ')}{f.report.outdated && <b className="text-rose-700"> · outdated</b>}</>
            : <span className="text-amber-800 font-semibold">No fabric report yet — worked out now, nothing saved. The cutting manager generates it.</span>}
            {f.provisional.length > 0 && <span className="ml-2 text-amber-800">· provisional: {f.provisional.join('; ')}</span>}</p>
        {prices && <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
            <Kpi label="Issued value" value={money(fm.issued_value)} sub="net of returns" />
            <Kpi label="Consumed value" value={money(fm.consumed_value)} sub={`at the BOM ${money(fm.bom_value)}`} />
            <Kpi label="Over the BOM" value={money(fm.over_value)} sub="fabrics over their BOM a garment" tone={fm.over_value > 0 ? 'rose' : null} />
            <Kpi label="Written off" value={money(fm.written_off_value)} sub="end bits" />
            <Kpi label="Fabric a garment" value={perG(fm.cost_per_garment_actual)} sub={`planned ${perG(fm.cost_per_garment_planned)}`} />
            <Kpi label="Unpriced" value={fm.unpriced_items} sub="fabrics without a rate" tone={fm.unpriced_items ? 'rose' : null} />
        </div>}
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-[13px] min-w-[1600px] whitespace-nowrap">
                <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className="px-3 py-2 text-left min-w-[300px]">Fabric</th>{FCOLS.map(([k, l]) => <th key={k} className="px-2 py-2">{l}</th>)}<th className="px-2 py-2">Garments</th><th className="px-2 py-2">A garment</th><th className="px-2 py-2">BOM</th>
                    {prices && FVALS.map(([k, l]) => <th key={k} className="px-2 py-2">{l}</th>)}</tr></thead>
                <tbody>{f.fabrics.map(x => (
                    <tr key={x.item_id} className="border-t border-slate-100 text-right tabular-nums">
                        <td className="px-3 py-1.5 text-left whitespace-normal min-w-[300px]"><p className="font-semibold text-slate-800">{x.label}</p><p className="text-xs text-slate-500">{x.uom} · {x.support ? 'pocketing / lining' : 'shell'}{prices && <> · <Drill detail={detail} section={x.item_id} col="rate" onOpen={(s, c) => onOpen(s, c, 'Rate')}>{x.rate != null ? `₹${fmt(x.rate, 4)} a ${x.uom} (${x.rate_source_label})` : 'no rate'}</Drill></>}</p></td>
                        {FCOLS.map(([k, l]) => <td key={k} className={`px-2 py-1.5 ${k === 'consumption' ? 'font-bold' : ''} ${['short', 'unaccounted', 'written_off'].includes(k) && x[k] > 0.01 ? 'text-amber-700' : ''}`}><Drill detail={detail} section={x.item_id} col={k} onOpen={(s, c) => onOpen(s, c, l)}>{fmt(x[k])}</Drill></td>)}
                        <td className="px-2 py-1.5">{x.garments_cut}</td>
                        <td className={`px-2 py-1.5 font-bold ${x.not_used ? 'text-rose-700' : x.within ? 'text-emerald-700' : 'text-rose-700'}`}><Drill detail={detail} section={x.item_id} col="actual_per_garment" onOpen={(s, c) => onOpen(s, c, 'A garment')}>{fmt(x.actual_per_garment, 4)}</Drill></td>
                        <td className="px-2 py-1.5">{fmt(x.bom_per_garment, 4)}</td>
                        {prices && FVALS.map(([k, l]) => <td key={k} className={`px-2 py-1.5 ${k === 'consumed_value' ? 'font-bold' : ''} ${k === 'over_value' && x[k] > 0 ? 'text-rose-700 font-semibold' : ''}`}><Drill detail={detail} section={x.item_id} col={k} onOpen={(s, c) => onOpen(s, c, l)}>{money(x[k])}</Drill></td>)}
                    </tr>))}</tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700 text-right tabular-nums"><tr><td className="px-3 py-2 text-left">{f.fabrics.length} fabric(s)</td>
                    {FCOLS.map(([k]) => <td key={k} className="px-2 py-2 text-slate-400 font-normal text-xs">{new Set(f.fabrics.map(x => x.uom)).size === 1 ? fmt(sum(k)) : 'mixed units'}</td>)}<td className="px-2 py-2">{fm.garments_cut}</td><td /><td />
                    {prices && FVALS.map(([k]) => <td key={k} className="px-2 py-2">{money(fm[k])}</td>)}</tr></tfoot>
            </table>
        </div>
        {f.samples.length > 0 && <div className="mt-3 bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <p className="px-4 pt-3 text-xs font-black uppercase tracking-widest text-slate-500">Sample fabric (its own line — not in the consumption)</p>
            <table className="w-full text-sm"><thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className="px-3 py-2 text-left">Fabric</th><th className="px-3 py-2 text-left">Requests</th><th className="px-3 py-2">Issued</th><th className="px-3 py-2">Returned</th><th className="px-3 py-2">Net</th>{prices && <><th className="px-3 py-2">Rate</th><th className="px-3 py-2">₹</th></>}</tr></thead>
                <tbody>{f.samples.map(x => <tr key={x.item_id} className="border-t border-slate-100 text-right tabular-nums"><td className="px-3 py-1.5 text-left">{x.label}</td><td className="px-3 py-1.5 text-left text-xs">{x.requests}</td><td className="px-3 py-1.5">{fmt(x.issued)}</td><td className="px-3 py-1.5">{fmt(x.returned)}</td><td className="px-3 py-1.5 font-semibold">{fmt(x.net)} {x.uom}</td>{prices && <><td className="px-3 py-1.5">{x.rate == null ? '—' : `₹${fmt(x.rate, 4)}`}</td><td className="px-3 py-1.5">{money(x.net_value)}</td></>}</tr>)}</tbody>
                {prices && <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-right"><tr><td className="px-3 py-2 text-left" colSpan={6}>Total</td><td className="px-3 py-2">{money(fm.sample_value)}</td></tr></tfoot>}
            </table></div>}
        {f.warnings.length > 0 && <details className="mt-2 text-sm"><summary className="cursor-pointer font-bold text-amber-800"><AlertTriangle size={13} className="inline -mt-0.5" /> {f.warnings.length} note(s) from the fabric figures</summary>
            <ul className="mt-1 list-disc pl-6 text-slate-700">{f.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
    </>);
}

// Excel: summary, investigation, fabric, samples, trims — and, with the drill-down loaded, every row behind every figure.
function download(data, detail, prices) {
    const wb = XLSX.utils.book_new();
    const m = data.money, fm = data.fabric.money, tm = data.trims.money;
    if (prices) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
        { Line: 'Fabric consumed', Planned: m.fabric_planned, Actual: m.fabric_value, 'A garment (actual)': fm.cost_per_garment_actual, 'A garment (planned)': fm.cost_per_garment_planned },
        { Line: 'Trims net handed', Planned: m.trim_planned, Actual: m.trim_value, 'A garment (actual)': tm.cost_per_garment_actual, 'A garment (planned)': tm.cost_per_garment_planned },
        { Line: 'Material', Planned: m.material_planned, Actual: m.material_value, 'A garment (actual)': m.cost_per_garment_actual, 'A garment (planned)': m.cost_per_garment_planned },
        { Line: `Sample fabric (not in the cost): ${m.sample_fabric_value}` }, { Line: `Items without a rate (left out): ${m.unpriced_items}` },
        { Line: `Fabric: ${data.fabric.report ? `report run ${data.fabric.report.run_no} ${data.fabric.report.status}` : 'no report — worked out now'} · trims: ${data.trims.counts.reported} reported, ${data.trims.counts.live} live, ${data.trims.counts.assumed} assumed, ${data.trims.counts.not_handed} nothing handed` },
    ]), 'Material cost');
    if (detail?.investigation) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail.investigation.findings.map(f => ({ Level: f.severity, Area: f.area, Finding: f.title, Detail: f.text, Quantity: f.qty ?? '', Unit: f.uom || '', ...(prices ? { '₹': f.value ?? '' } : {}), 'What to do': f.action || '' }))), 'Investigation');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.fabric.fabrics.map(x => ({ Fabric: x.label, Kind: x.support ? 'Pocketing / lining' : 'Shell', Unit: x.uom, Issued: x.issued_net, 'Extra on rolls': x.extra_on_rolls ?? 0, Laid: x.laid, Short: x.short, 'Not accounted': x.unaccounted, Replacements: x.replacements,
        'Written off': x.written_off, 'Not cut': x.not_cut, 'End bits in cutting': x.end_bits_in_cutting, Consumption: x.consumption, 'Garments cut': x.garments_cut, 'A garment': x.actual_per_garment, 'BOM a garment': x.bom_per_garment, 'BOM quantity': x.bom_qty, 'Over BOM': x.over_qty, Within: x.not_used ? 'NOT USED' : x.within ? 'yes' : 'NO',
        ...(prices ? { Rate: x.rate, 'Rate from': x.rate_source_label || 'no rate', 'Issued ₹': x.issued_value, 'Consumed ₹': x.consumed_value, 'At BOM ₹': x.bom_value, 'Over BOM ₹': x.over_value, 'Written off ₹': x.written_off_value } : {}) })),
        ...(prices ? [{ Fabric: 'Total (priced)', 'Issued ₹': fm.issued_value, 'Consumed ₹': fm.consumed_value, 'At BOM ₹': fm.bom_value, 'Over BOM ₹': fm.over_value, 'Written off ₹': fm.written_off_value }] : [])]), 'Fabric');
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
    XLSX.writeFile(wb, `reconciliation-${data.order.order_no.replace(/\//g, '-')}.xlsx`);
}
