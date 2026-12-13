// Production dashboard (13 Dec 2026, no migration). Owner: "/v3/production/scan — here writer enter production data but we have
// no way to see data; build complete dashboard with date filter and complete drilldown of data".
//
// Everything the section tablets recorded (operation claims), over any date range (presets or from–to), every line the person
// may see. One row of filters (dates, line, status, flag); a breadcrumb of what was drilled into; the measures (pieces, earned
// minutes = pieces × SAM, piece-rate ₹ of confirmed claims, operators, bundles, exceptions — each exception tile filters to it);
// pieces per day (tap a day to drill into it); then the breakdown — by line, order, style, batch, stage, operation, operator,
// size, colour, date or hour. Tapping a row filters to it and opens the next level (line → order → batch → operation →
// operator → the bundles themselves); "Bundles" lists every claim under the filters (roll, bundle, range, who recorded it, status).
// The state lives in the URL, so Back and a shared link keep the drill-down. Every table has a totals row; CSV export per view.
// Office / PC screen. Read only — held and voided claims are acted on in Operation claims.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, ChevronRight, X, RefreshCw, Download, Layers, AlertTriangle, Ban, ClipboardCheck, Gauge } from 'lucide-react';
import { productionDashboardApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading, SearchInput } from '../components/ui';

const n0 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const n1 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const rs = (v) => `₹${Number(v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const per = (a, b) => (b > 0 ? a / b : 0);
const th = 'px-2.5 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-2.5 py-2 whitespace-nowrap tabular-nums';
const DIMS = ['line', 'order', 'style', 'batch', 'stage', 'operation', 'operator', 'size', 'colour', 'date', 'hour'];
const LABEL = { line: 'Line', order: 'Order', style: 'Style', batch: 'Batch', stage: 'Stage', operation: 'Operation', operator: 'Operator', size: 'Size', colour: 'Colour', date: 'Date', hour: 'Hour' };
const CHAIN = ['line', 'order', 'batch', 'operation', 'operator'];   // where a tap goes next; past the operator: the bundles
const STATUS = [['', 'Counted (active + held)'], ['ACTIVE', 'Active only'], ['HELD', 'Held only'], ['VOIDED', 'Voided only']];
const FLAG = [['', 'All claims'], ['SEQ', 'Out of sequence'], ['NOCARD', 'No ID card'], ['PICK', 'Bundle picked (not scanned)'], ['OFF', 'Not on the layout']];

// Dates in the factory's day (IST).
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monthStart = (d) => `${d.slice(0, 7)}-01`;
const PRESETS = (t) => [
    ['Today', t, t], ['Yesterday', addDays(t, -1), addDays(t, -1)], ['Last 7 days', addDays(t, -6), t],
    ['This month', monthStart(t), t], ['Last month', monthStart(addDays(monthStart(t), -1)), addDays(monthStart(t), -1)], ['Last 30 days', addDays(t, -29), t],
];
const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', weekday: 'short', timeZone: 'UTC' });

function downloadCsv(name, header, rows) {
    const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const blob = new Blob([[header, ...rows].map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export default function ProductionDashboardPage() {
    const [params, setParams] = useSearchParams();
    const today = istToday();
    const from = params.get('from') || today;
    const to = params.get('to') || from;
    const by = params.get('by') || 'line';   // a dimension, or 'claims'
    const status = params.get('status') || '';
    const flag = params.get('flag') || '';
    const q = params.get('q') || '';
    const filters = useMemo(() => Object.fromEntries(DIMS.filter(d => params.get(`f_${d}`)).map(d => [d, params.get(`f_${d}`)])), [params]);
    const query = useMemo(() => ({ from, to, status: status || undefined, flag: flag || undefined, ...Object.fromEntries(Object.entries(filters).map(([d, v]) => [`f_${d}`, v])) }), [from, to, status, flag, filters]);
    const [sum, setSum] = useState(null);
    const [claims, setClaims] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [search, setSearch] = useState(q);
    useEffect(() => setSearch(q), [q]);

    const update = (changes, { push = true } = {}) => {
        const p = Object.fromEntries(params.entries());
        for (const [k, v] of Object.entries(changes)) { if (v == null || v === '') delete p[k]; else p[k] = v; }
        setParams(p, { replace: !push });
    };
    const load = useCallback(async () => {
        setBusy(true); setError('');
        try {
            const dim = by === 'claims' ? 'line' : by;
            const [s, c] = await Promise.all([
                productionDashboardApi.summary({ ...query, by: dim }),
                by === 'claims' ? productionDashboardApi.claims({ ...query, q: q || undefined }) : Promise.resolve(null),
            ]);
            setSum(s.data); setClaims(c ? c.data : null);
        } catch (err) { setError(apiError(err, 'Failed to load the dashboard.')); } finally { setBusy(false); }
    }, [query, by, q]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {   // a range that includes today refreshes every 2 minutes
        if (to < today) return undefined;
        const t = setInterval(load, 120000);
        return () => clearInterval(t);
    }, [load, to, today]);
    useEffect(() => {   // search typed in the bundles view → URL after a pause
        if (search === q) return undefined;
        const t = setTimeout(() => update({ q: search }, { push: false }), 400);
        return () => clearTimeout(t);
    }, [search]);   // eslint-disable-line react-hooks/exhaustive-deps

    const drill = (dim, key) => {
        const f = { ...filters, [dim]: key };
        const next = CHAIN.find(d => !f[d]);
        update({ [`f_${dim}`]: key, by: next || 'claims' });
    };
    const setRange = (a, b) => update({ from: a === today && b === today ? '' : a, to: a === b ? '' : b }, { push: false });

    if (!sum) return error ? <ErrorBox text={error} /> : <Loading />;
    if (sum.ready === false) return <div><PageHeader title="Production dashboard" /><p className="text-sm text-slate-500">The scan station is not set up on this server yet (operation claims).</p></div>;
    const t = sum.totals;
    const oneLine = filters.line || (sum.lines.length === 1 ? sum.lines[0].id : '');
    const oneDay = filters.date || (from === to ? from : '');
    const tabs = [...DIMS.filter(d => !filters[d]), 'claims'];
    return (
        <div>
            <PageHeader title="Production dashboard"
                subtitle="What the section tablets recorded — pieces, earned minutes (pieces × SAM) and piece rate — any dates, drill down to every bundle."
                actions={<>
                    {sum.links?.claims && <Link to="/v3/production/claims" className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700 hover:underline"><ClipboardCheck size={15} /> Operation claims</Link>}
                    {sum.links?.efficiency && oneLine && <Link to={`/v3/production/efficiency?line=${oneLine}${oneDay ? `&date=${oneDay}` : ''}`} className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700 hover:underline"><Gauge size={15} /> Efficiency{oneDay ? ` · ${fmtDay(oneDay)}` : ''}</Link>}
                </>} />

            {/* filters: one row */}
            <div className="flex flex-wrap items-center gap-2 mb-3 bg-white border border-slate-200 rounded-xl p-2">
                {PRESETS(today).map(([label, a, b]) => (
                    <button key={label} type="button" onClick={() => setRange(a, b)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${from === a && to === b ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'}`}>{label}</button>
                ))}
                <span className="flex items-center gap-1 text-xs text-slate-500">
                    <input type="date" aria-label="From" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={from} max={today} onChange={e => e.target.value && setRange(e.target.value, e.target.value > to ? e.target.value : to)} />
                    to
                    <input type="date" aria-label="To" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={to} min={from} max={today} onChange={e => e.target.value && setRange(from, e.target.value)} />
                </span>
                <select aria-label="Line" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={filters.line || ''} onChange={e => update({ f_line: e.target.value, by: e.target.value && by === 'line' ? 'order' : by })}>
                    <option value="">{sum.any_line ? 'All lines' : 'All my lines'}</option>
                    {sum.lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <select aria-label="Status" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={status} onChange={e => update({ status: e.target.value })}>
                    {STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <select aria-label="Flag" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={flag} onChange={e => update({ flag: e.target.value })}>
                    {FLAG.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <span className="ml-auto flex items-center gap-2">
                    <span className="text-xs text-slate-500">{from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)} · ${sum.days} days`}</span>
                    <button type="button" onClick={load} disabled={busy} title="Refresh" className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-indigo-700 disabled:opacity-40"><RefreshCw size={15} className={busy ? 'animate-spin' : ''} /></button>
                </span>
            </div>

            {/* breadcrumb of the drill-down */}
            <nav aria-label="Drill-down" className="flex flex-wrap items-center gap-1.5 mb-3 text-sm">
                <button type="button" className="font-bold text-indigo-700 hover:underline" onClick={() => update({ ...Object.fromEntries(DIMS.map(d => [`f_${d}`, ''])), by: 'line', q: '' })}>
                    {sum.any_line ? 'All lines' : 'My lines'}
                </button>
                {sum.filters.map((f, i) => (
                    <span key={f.dim} className="flex items-center gap-1.5">
                        <ChevronRight size={14} className="text-slate-400" />
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 pl-2.5 pr-1 py-0.5">
                            <button type="button" className="text-indigo-900 hover:underline" title="Go back to this level"
                                onClick={() => update({ ...Object.fromEntries(sum.filters.slice(i + 1).map(x => [`f_${x.dim}`, ''])), by: sum.filters[i + 1]?.dim || CHAIN.find(d => !sum.filters.slice(0, i + 1).some(x => x.dim === d)) || 'claims' })}>
                                <span className="text-[11px] font-bold uppercase text-indigo-500 mr-1">{f.label}</span>{f.name}
                            </button>
                            <button type="button" aria-label={`Remove ${f.label} filter`} className="p-0.5 rounded-full text-indigo-400 hover:text-rose-600 hover:bg-white" onClick={() => update({ [`f_${f.dim}`]: '' })}><X size={13} /></button>
                        </span>
                    </span>
                ))}
                {(status || flag) && <span className="ml-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">{[status && STATUS.find(x => x[0] === status)?.[1], flag && FLAG.find(x => x[0] === flag)?.[1]].filter(Boolean).join(' · ')}</span>}
            </nav>
            <ErrorBox text={error} />

            <Kpis t={t} status={status} onFilter={update} />
            {!filters.date && sum.days > 1 && sum.days <= 92 && sum.trend.length > 0 && <Trend trend={fillDays(sum.trend, from, to)} onDay={(d) => update({ f_date: d, by: filters.line ? (CHAIN.find(x => !filters[x] && x !== 'line') || 'claims') : 'line' })} />}

            {/* the breakdown */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="flex flex-wrap items-center gap-1 px-3 pt-3 pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1"><Layers size={14} /> Break down by</span>
                    {tabs.map(d => (
                        <button key={d} type="button" onClick={() => update({ by: d }, { push: false })}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${by === d ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}`}>
                            {d === 'claims' ? 'Bundles (every claim)' : LABEL[d]}
                        </button>
                    ))}
                </div>
                {by === 'claims'
                    ? <ClaimsTable data={claims} search={search} setSearch={setSearch} busy={busy} range={`${from}_${to}`} hide={filters} />
                    : <Breakdown dim={by} rows={sum.rows} totals={t} truncated={sum.truncated} onDrill={drill} onBundles={(key) => update({ [`f_${by}`]: key, by: 'claims' })} range={`${from}_${to}`} />}
            </div>
        </div>
    );
}

function Kpi({ label, value, sub, tone = 'slate', onClick, icon: Icon }) {
    const tones = { slate: 'border-slate-200', amber: 'border-amber-300 bg-amber-50', rose: 'border-rose-300 bg-rose-50' };
    const Tag = onClick ? 'button' : 'div';
    return (
        <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={`text-left bg-white border rounded-xl px-3 py-2.5 ${tones[tone]} ${onClick ? 'hover:ring-2 hover:ring-indigo-200' : ''}`}>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">{Icon && <Icon size={12} />}{label}</p>
            <p className="text-xl 2xl:text-2xl font-black text-slate-900 tabular-nums leading-tight">{value}</p>
            {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
        </Tag>
    );
}

function Kpis({ t, status, onFilter }) {
    return (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2 mb-3">
            <Kpi label="Pieces" value={n0(t.pieces)} sub={`${n0(t.claims)} claims · ${n0(t.bundles)} bundles`} />
            <Kpi label="Earned minutes" value={n0(t.earned_min)} sub={`${n1(t.earned_min / 60)} hours (pieces × SAM)`} />
            <Kpi label="Piece rate" value={`₹${n0(t.amount)}`} sub={`${rs(t.amount)} · active claims`} />
            <Kpi label="Operators" value={n0(t.operators)} sub={`${n0(t.operator_days)} operator-days`} />
            <Kpi label="Per operator-day" value={n0(per(t.pieces, t.operator_days))} sub={`pieces · ${n0(per(t.earned_min, t.operator_days))} earned min`} />
            <Kpi label="Held" icon={AlertTriangle} value={n0(t.held)} sub={`${n0(t.held_pieces)} pieces wait for the supervisor`} tone={t.held ? 'amber' : 'slate'} onClick={t.held || status === 'HELD' ? () => onFilter({ status: status === 'HELD' ? '' : 'HELD' }) : undefined} />
            <Kpi label="Out of sequence" icon={AlertTriangle} value={n0(t.out_of_seq)} sub={`${n0(t.no_card)} without ID card`} tone={t.out_of_seq ? 'amber' : 'slate'} onClick={t.out_of_seq ? () => onFilter({ flag: 'SEQ' }) : undefined} />
            <Kpi label="Voided" icon={Ban} value={n0(t.voided)} sub="not counted anywhere" tone={t.voided ? 'rose' : 'slate'} onClick={t.voided || status === 'VOIDED' ? () => onFilter({ status: status === 'VOIDED' ? '' : 'VOIDED' }) : undefined} />
        </div>
    );
}

// Every day of the range (a day without claims shows as a gap, not skipped).
function fillDays(trend, from, to) {
    const by = new Map(trend.map(d => [d.date, d]));
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(by.get(d) || { date: d, pieces: 0, earned_min: 0, amount: 0, operators: 0, held: 0 });
    return out;
}

// Pieces per day: one series, one hue; hover shows the day's measures, a tap drills into the day.
function Trend({ trend, onDay }) {
    const max = Math.max(1, ...trend.map(d => d.pieces));
    const [hover, setHover] = useState(null);
    const h = hover != null ? trend[hover] : null;
    const tick = Math.max(1, Math.ceil(trend.length / 16));
    return (
        <div className="bg-white border border-slate-200 rounded-xl p-3 mb-3">
            <div className="flex items-center gap-2 mb-2">
                <BarChart3 size={15} className="text-slate-400" />
                <p className="text-sm font-bold text-slate-700">Pieces per day</p>
                <p className="ml-auto text-xs text-slate-500 h-4">{h ? (!h.pieces ? `${fmtDay(h.date)}: nothing recorded` : `${fmtDay(h.date)}: ${n0(h.pieces)} pieces · ${n0(h.earned_min)} earned min · ${rs(h.amount)} · ${h.operators} operators${h.held ? ` · ${h.held} held` : ''} — tap to open the day`) : 'Tap a day to open it'}</p>
            </div>
            <div className="relative h-36 flex items-end gap-0.5 border-b border-slate-200" onMouseLeave={() => setHover(null)}>
                {[0.5, 1].map(f => <div key={f} className="absolute left-0 right-0 border-t border-dashed border-slate-100 pointer-events-none" style={{ bottom: `${f * 100}%` }}><span className="absolute -top-2 left-0 text-[10px] text-slate-400 bg-white pr-1">{n0(max * f)}</span></div>)}
                {trend.map((d, i) => (
                    <button key={d.date} type="button" aria-label={`${fmtDay(d.date)}: ${d.pieces} pieces`} onClick={() => d.pieces && onDay(d.date)} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
                        className="relative flex-1 h-full flex items-end justify-center group min-w-[6px]">
                        <span className={`w-full max-w-[36px] rounded-t ${hover === i ? 'bg-indigo-700' : 'bg-indigo-500'}`} style={{ height: `${Math.max(d.pieces ? 2 : 0, (d.pieces / max) * 100)}%` }} />
                    </button>
                ))}
            </div>
            <div className="flex gap-0.5 mt-1">
                {trend.map((d, i) => <span key={d.date} className="flex-1 text-center text-[10px] text-slate-400 min-w-[6px] overflow-hidden whitespace-nowrap">{i % tick === 0 ? fmtDay(d.date).replace(/^\w+,?\s*/, '') : ''}</span>)}
            </div>
        </div>
    );
}

const COLS = [
    ['pieces', 'Pieces'], ['bundles', 'Bundles'], ['operators', 'Operators'], ['operator_days', 'Op-days'], ['earned_min', 'Earned min'],
    ['ppd', 'Pieces / op-day'], ['epd', 'Earned min / op-day'], ['amount', 'Piece rate ₹'], ['held', 'Held'], ['out_of_seq', 'Out of seq.'], ['voided', 'Voided'],
];
const SCREEN = ['pieces', 'bundles', 'operators', 'earned_min', 'ppd', 'epd', 'amount'];   // op-days under operators; held / seq / voided in one cell
const exceptions = (r) => [r.held ? [`${n0(r.held)} held`, 'bg-amber-50 text-amber-800 border-amber-300'] : null, r.out_of_seq ? [`${n0(r.out_of_seq)} seq.`, 'bg-amber-50 text-amber-800 border-amber-200'] : null, r.voided ? [`${n0(r.voided)} voided`, 'bg-rose-50 text-rose-700 border-rose-200'] : null].filter(Boolean);
const valueOf = (r, k) => (k === 'ppd' ? per(r.pieces, r.operator_days) : k === 'epd' ? per(r.earned_min, r.operator_days) : r[k]);
const show = (k, v) => (k === 'amount' ? rs(v) : k === 'earned_min' || k === 'epd' ? n1(v) : n0(v));

function Breakdown({ dim, rows, totals, truncated, onDrill, onBundles, range }) {
    const [sort, setSort] = useState(null);   // { k, dir }
    useEffect(() => setSort(null), [dim]);
    const sorted = useMemo(() => {
        if (!sort) return rows;
        const k = sort.k;
        return [...rows].sort((a, b) => (k === 'name' ? String(a.name).localeCompare(String(b.name)) : valueOf(a, k) - valueOf(b, k)) * sort.dir);
    }, [rows, sort]);
    const maxPieces = Math.max(1, ...rows.map(r => r.pieces));
    const head = (k, l, right = true) => (
        <th key={k} className={`${th} ${right ? 'text-right' : 'text-left'} cursor-pointer select-none hover:text-slate-800`} onClick={() => setSort(s => (s?.k === k ? (s.dir === -1 ? { k, dir: 1 } : null) : { k, dir: k === 'name' ? 1 : -1 }))}>
            {l}{sort?.k === k ? (sort.dir === -1 ? ' ↓' : ' ↑') : ''}
        </th>
    );
    const exportCsv = () => downloadCsv(`production-by-${dim}-${range}.csv`, [LABEL[dim], 'Detail', ...COLS.map(c => c[1])],
        [...sorted.map(r => [r.name, r.sub || '', ...COLS.map(([k]) => Math.round(valueOf(r, k) * 100) / 100)]), ['Total', '', ...COLS.map(([k]) => Math.round(valueOf(totals, k) * 100) / 100)]]);
    if (!rows.length) return <p className="px-4 py-10 text-center text-sm text-slate-500">Nothing recorded for these dates and filters.</p>;
    return (
        <div>
            <div className="flex items-center gap-3 px-3 py-2 text-xs text-slate-500">
                <span>{rows.length} {LABEL[dim].toLowerCase()}{rows.length === 1 ? '' : 's'} — tap a row to open it{truncated ? ' · first 1,000 shown' : ''}</span>
                <button type="button" onClick={exportCsv} className="ml-auto inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline"><Download size={13} /> CSV</button>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-y border-slate-200"><tr>{head('name', LABEL[dim], false)}{COLS.filter(([k]) => SCREEN.includes(k)).map(([k, l]) => head(k, l))}{head('held', 'Exceptions', false)}<th className={th} /></tr></thead>
                    <tbody>
                        {sorted.map(r => (
                            <tr key={r.key} className="border-t border-slate-100 hover:bg-indigo-50/50 cursor-pointer" onClick={() => onDrill(dim, r.key)}>
                                <td className="px-3 py-2 min-w-[200px]">
                                    <span className="font-bold text-slate-800">{r.name}</span>{r.sub && <span className="block text-[11px] text-slate-500">{r.sub}</span>}
                                    <span className="block mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden" title={`${n1(per(r.pieces, totals.pieces) * 100)}% of the pieces`}><span className="block h-full bg-indigo-500 rounded-full" style={{ width: `${(r.pieces / maxPieces) * 100}%` }} /></span>
                                </td>
                                {SCREEN.map(k => {
                                    const v = valueOf(r, k);
                                    return <td key={k} className={`${td} text-right ${k === 'pieces' ? 'font-bold text-slate-900' : 'text-slate-700'}`}>{v ? show(k, v) : '—'}
                                        {k === 'pieces' && totals.pieces > 0 && <span className="block text-[10px] font-normal text-slate-400">{n1(per(r.pieces, totals.pieces) * 100)}%</span>}
                                        {k === 'operators' && <span className="block text-[10px] text-slate-400">{n0(r.operator_days)} op-days</span>}</td>;
                                })}
                                <td className="px-3 py-2"><span className="flex flex-wrap gap-1">{exceptions(r).map(([t2, c]) => <span key={t2} title={t2.endsWith('seq.') ? 'Out of sequence' : undefined} className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${c}`}>{t2}</span>)}{!exceptions(r).length && <span className="text-slate-300">—</span>}</span></td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                    <button type="button" className="text-xs font-bold text-indigo-700 hover:underline" onClick={(e) => { e.stopPropagation(); onBundles(r.key); }}>Bundles</button>
                                    <ChevronRight size={14} className="inline text-slate-400 ml-1" />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black">
                        <tr>
                            <td className="px-3 py-2">Total · {rows.length}</td>
                            {SCREEN.map(k => <td key={k} className={`${td} text-right`}>{show(k, valueOf(totals, k))}{k === 'operators' && <span className="block text-[10px] font-semibold text-slate-500">{n0(totals.operator_days)} op-days</span>}</td>)}
                            <td className="px-3 py-2"><span className="flex flex-wrap gap-1">{exceptions(totals).map(([t2, c]) => <span key={t2} title={t2.endsWith('seq.') ? 'Out of sequence' : undefined} className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${c}`}>{t2}</span>)}</span></td>
                            <td />
                        </tr>
                    </tfoot>
                </table>
            </div>
            <p className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-100">Operators / op-days in the total count each person (each person-day) once, so they are not the sum of the rows. Piece rate counts active claims only; held pieces are paid once the supervisor confirms them.</p>
        </div>
    );
}

const CLAIM_STATUS = { ACTIVE: 'bg-emerald-50 text-emerald-800 border-emerald-200', HELD: 'bg-amber-50 text-amber-800 border-amber-300', VOIDED: 'bg-rose-50 text-rose-700 border-rose-200 line-through' };

function ClaimsTable({ data, search, setSearch, busy, range, hide }) {
    if (!data) return busy ? <Loading /> : null;
    const rows = data.claims;
    const t = data.totals;
    const exportCsv = () => downloadCsv(`production-bundles-${range}.csv`,
        ['Date', 'Time', 'Line', 'Order', 'Batch', 'Roll', 'Roll no.', 'Bundle', 'Size', 'Colour', 'Part', 'Seq from', 'Seq to', 'Op no.', 'Operation', 'Stage', 'Operator ID', 'Operator', 'Pieces', 'SAM', 'Earned min', 'Rate', 'Amount', 'Status', 'Out of sequence', 'Source', 'Recorded by', 'No-card authorised by', 'Hold reason', 'Void reason', 'Voided by'],
        rows.map(c => [c.date, c.at, c.line, c.order_no, c.floor_no ? `#${c.floor_no} ${c.batch_code}` : c.batch_code, c.roll_no, c.floor_roll_no, c.bundle_code, c.size, c.colour, c.part_name, c.seq_from, c.seq_to, c.seq_no, c.operation, c.stage, c.employee_id, c.operator, c.qty, c.sam, c.earned_min, c.rate, c.amount, c.status, c.out_of_sequence ? 'yes' : '', c.source, c.recorded_by, c.authorised_by, c.hold_reason, c.void_reason, c.voided_by]));
    return (
        <div>
            <div className="flex flex-wrap items-center gap-3 px-3 py-2">
                <SearchInput value={search} onChange={setSearch} placeholder="Bundle, operator name or ID, roll" />
                <span className="text-xs text-slate-500">{n0(data.count)} claim{data.count === 1 ? '' : 's'}{data.count > rows.length ? ` · newest ${n0(rows.length)} shown — narrow the dates or filters to see the rest` : ''}</span>
                {rows.length > 0 && <button type="button" onClick={exportCsv} className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"><Download size={13} /> CSV</button>}
            </div>
            {!rows.length ? <p className="px-4 py-10 text-center text-sm text-slate-500">No claims for these dates and filters.</p> : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-y border-slate-200 text-left">
                            <tr>
                                <th className={th}>When</th>{!hide.line && <th className={th}>Line</th>}<th className={th}>Bundle · batch · roll</th><th className={th}>Size · colour</th>
                                {!hide.operation && <th className={th}>Operation</th>}{!hide.operator && <th className={th}>Operator</th>}
                                <th className={`${th} text-right`}>Pieces</th><th className={`${th} text-right`} title="Pieces × SAM">Earned min</th><th className={`${th} text-right`} title="Active claims only">₹</th>
                                <th className={th}>Status</th><th className={th}>Recorded by</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(c => (
                                <tr key={c.id} className={`border-t border-slate-100 align-top ${c.status === 'VOIDED' ? 'text-slate-400' : ''}`}>
                                    <td className={td}>{fmtDay(c.date)}<span className="block text-[11px] text-slate-500">{c.at}</span></td>
                                    {!hide.line && <td className={td}>{c.line}</td>}
                                    <td className={td}>
                                        <span className="font-mono text-xs font-bold">{c.bundle_code || 'range'}</span>
                                        <span className="ml-1.5 text-xs text-slate-500">pcs {c.seq_from}–{c.seq_to}</span>
                                        <span className="block text-[11px] text-slate-500">{c.batch_id ? <Link to={`/v3/cutting/batches/${c.batch_id}`} className="font-semibold text-indigo-700 hover:underline">#{c.floor_no}</Link> : '—'}{c.roll_no ? ` · roll ${c.roll_no}${c.floor_roll_no ? ` (#${c.floor_roll_no})` : ''}` : ''}{c.source === 'PICK' ? ' · picked, not scanned' : ''}</span>
                                    </td>
                                    <td className={td}>{c.size || '—'}<span className="block text-[11px] text-slate-500">{c.colour}{c.part_name ? ` · ${c.part_name}` : ''}</span></td>
                                    {!hide.operation && <td className="px-3 py-2 min-w-[170px]"><span className="text-slate-400 text-xs mr-1">#{c.seq_no}</span>{c.operation}{c.stage && <span className="block text-[11px] text-slate-500">{c.stage}</span>}</td>}
                                    {!hide.operator && <td className="px-3 py-2 min-w-[140px]">{c.operator || '—'}<span className="block text-[11px] text-slate-500">ID {c.employee_id}{c.authorised_by ? ` · no card, allowed by ${c.authorised_by}` : ''}</span></td>}
                                    <td className={`${td} text-right font-bold`}>{c.qty}</td>
                                    <td className={`${td} text-right`}>{n1(c.earned_min)}<span className="block text-[10px] text-slate-400">SAM {c.sam}</span></td>
                                    <td className={`${td} text-right`}>{c.amount ? rs(c.amount) : '—'}<span className="block text-[10px] text-slate-400">@ {c.rate}</span></td>
                                    <td className="px-3 py-2 max-w-[260px]">
                                        <span className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${CLAIM_STATUS[c.status]}`}>{c.status}</span>
                                        {c.out_of_sequence && <span className="ml-1 text-[10px] font-black px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300">OUT OF SEQ</span>}
                                        {c.hold_reason && <span className="block text-[11px] text-amber-800 leading-snug mt-0.5">{c.hold_reason}</span>}
                                        {c.void_reason && <span className="block text-[11px] text-rose-700 leading-snug mt-0.5">{c.void_reason}{c.voided_by ? ` — ${c.voided_by}` : ''}</span>}
                                        {c.confirmed_by && <span className="block text-[11px] text-emerald-700">confirmed by {c.confirmed_by}</span>}
                                    </td>
                                    <td className={`${td} text-xs text-slate-500`}>{c.recorded_by || '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black">
                            <tr>
                                <td className="px-3 py-2" colSpan={3 + (hide.line ? 0 : 1) + (hide.operation ? 0 : 1) + (hide.operator ? 0 : 1)}>Total · {n0(data.count)} claim{data.count === 1 ? '' : 's'} · {n0(t.bundles)} bundle{t.bundles === 1 ? '' : 's'} · {n0(t.operators)} operator{t.operators === 1 ? '' : 's'}{t.voided ? ` (${t.voided} voided not counted)` : ''}</td>
                                <td className={`${td} text-right`}>{n0(t.pieces)}</td>
                                <td className={`${td} text-right`}>{n1(t.earned_min)}</td>
                                <td className={`${td} text-right`}>{rs(t.amount)}</td>
                                <td colSpan={2} />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}
