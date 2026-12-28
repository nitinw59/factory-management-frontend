// The quality manager's home (27 Dec 2026, migration 135; owner: "what we must build in quality manager portal" → "build all"):
// what waits on the QM (replacements, broken needles, re-cuts, open / failed final audits), each stage × line on the day
// (checked, first pass, rework, rejected, defects, DHU, top defects), defects by hour, and the rework not yet repaired.
// 27 Dec 2026 (owner: "bring top defects of the day on top and highlight"): the top defects open the page — the worst one large,
// its share of the day's defects, where it was found, the hour it peaked and the day before; the next three beside it, the rest
// in one line.
// 27 Dec 2026 (UX review → "build all"): only what is waiting shows (else one line); headline figures against the DHU target and the
// day before; rework grouped by line, oldest first, expand a line for its pieces, over a day marked; click a defect or a line to
// see only it (hours, lines, rework); hours as a heat map, the current hour marked; lines worst DHU first with a bar against the
// target; refresh every minute while it is today; a line's name once, its stage as a tag only when it adds something; empty audits
// one line.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, AlertTriangle, TrendingUp, TrendingDown, Flame, CheckCircle2, ChevronRight, ChevronDown, X, Filter } from 'lucide-react';
import { qualityApi, AuditStatus, fmtDateTime, todayIst } from '../api/qualityApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, inputCls, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const th = 'px-3 py-2';
const td = 'px-3 py-1.5';
const ageLabel = (h) => (h < 1 ? `${Math.round(h * 60)} min` : h < 24 ? `${h} h` : `${Math.round((h / 24) * 10) / 10} d`);
const hh = (h) => (h == null ? '' : `${String(h).padStart(2, '0')}:00`);
const keyOf = (stageId, lineId) => `${stageId}|${lineId || ''}`;
const nf = (n) => Number(n || 0).toLocaleString('en-IN');
const nowHourIst = () => Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }));
// a line's name once; its stage as a small tag only when the name doesn't already say it ("POST ASSEMBLY" · Post assembly)
const LineName = ({ stage, line }) => {
    const a = String(stage || '').toLowerCase(); const b = String(line || '').toLowerCase();
    return <span className="whitespace-nowrap"><b className="text-slate-800">{line || '—'}</b>{a && b && !b.includes(a) && !a.includes(b) && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-[11px] font-semibold text-slate-500">{stage}</span>}</span>;
};

export default function QualityHomePage() {
    const [date, setDate] = useState(todayIst());
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [focus, setFocus] = useState(null);   // { kind: 'code', code, description } | { kind: 'line', key, stage, line }
    const today = date === todayIst();
    const loading = useRef(false);
    const load = useCallback((quiet = false) => {
        if (loading.current) return;
        loading.current = true; if (!quiet) setBusy(true); setError('');
        qualityApi.home(date).then(r => setD(r.data)).catch(e => setError(apiError(e, 'Failed to load the quality home.')))
            .finally(() => { loading.current = false; setBusy(false); });
    }, [date]);
    useEffect(() => { setFocus(null); load(); }, [load]);
    useEffect(() => {   // every minute while it is today and the tab is in view
        if (!today) return undefined;
        const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 60000);
        return () => clearInterval(t);
    }, [today, load]);
    if (!d && !error) return <Loading />;
    const pick = (f) => { setFocus(cur => (cur && JSON.stringify(cur) === JSON.stringify(f) ? null : f)); };
    return (
        <div>
            <PageHeader title="Quality home" subtitle="The day's defects, what waits on you and the rework to chase. Click a defect or a line to see only it."
                actions={<>
                    {d && <span className="text-xs text-slate-500 mr-1 whitespace-nowrap" title={today ? 'Refreshes every minute while it is today' : undefined}>{busy ? 'updating…' : `updated ${new Date(d.generated_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`}{today && !busy ? ' · live' : ''}</span>}
                    <input type="date" className={inputCls} style={{ width: '10rem' }} value={date} max={todayIst()} onChange={e => setDate(e.target.value || todayIst())} aria-label="Date" />
                    <SecondaryButton onClick={() => load()} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> Refresh</SecondaryButton>
                </>} />
            <ErrorBox text={error} />
            {d && <>
                {focus && <FocusBar focus={focus} onClear={() => setFocus(null)} />}
                <Hours d={d} focus={focus} today={today} />
                <TopDefects d={d} today={today} focus={focus} onPick={(c) => pick({ kind: 'code', code: c.code, description: c.description })} />
                <Waiting d={d} />
                <Headline d={d} />
                <Rework d={d} focus={focus} />
                <Lines d={d} focus={focus} onPick={(L) => pick({ kind: 'line', key: keyOf(L.stage_type_id, L.line_id), stage: L.stage, line: L.line_name })} />
                <Audits d={d} />
            </>}
        </div>
    );
}

// ── 1. what the QM must act on ─────────────────────────────────────────────────────────────────────
function Waiting({ d }) {
    const due = d.waiting.filter(w => w.n > 0);
    if (!due.length) return <p className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"><CheckCircle2 size={16} /> Nothing waiting on you — no replacements, broken needles, re-cuts or audits to decide.</p>;
    return (
        <section className="mb-4">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500 mb-2">Waiting on you</p>
            <div className="flex flex-wrap gap-3">
                {due.map(w => (
                    <Link key={w.key} to={w.to} title={w.hint} className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 hover:shadow-sm hover:border-amber-400 min-w-[240px]">
                        <span className="text-3xl font-black tabular-nums text-amber-800">{w.n}</span>
                        <span><span className="block text-sm font-bold text-slate-800 leading-tight">{w.label}</span><span className="block text-xs text-slate-600">oldest {fmtDateTime(w.oldest)}</span></span>
                        <ChevronRight size={16} className="ml-auto text-amber-700" />
                    </Link>
                ))}
            </div>
        </section>
    );
}

// ── 2. the headline figures, with the target and the day before ───────────────────────────────────
function Change({ now, was, goodDown, unit = ' pts' }) {
    if (now == null || was == null) return <span className="text-slate-400">—</span>;
    const diff = Math.round((now - was) * 10) / 10;
    if (!diff) return <span className="text-slate-500">same as the day before</span>;
    const good = goodDown ? diff < 0 : diff > 0;
    return <span className={`inline-flex items-center gap-0.5 font-bold ${good ? 'text-emerald-700' : 'text-rose-700'}`}>{diff > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{diff > 0 ? '+' : '−'}{Math.abs(diff)}{unit} · was {was}{unit === ' pts' ? ' %' : ''} the day before</span>;
}
function Headline({ d }) {
    const t = d.totals; const p = d.previous || {};
    const target = d.dhu_target;
    const over = target != null && t.dhu != null && t.dhu > target;
    const overDay = d.rework.filter(r => r.age_hours >= 24).length;
    const tile = 'rounded-xl border px-3 py-2.5 bg-white border-slate-200';
    return (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
            <div className={tile}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Checked</p><p className="text-2xl font-black tabular-nums text-slate-900">{nf(t.checked)}</p><p className="text-xs text-slate-500">the day before {nf(p.checked)} (whole day)</p></div>
            <div className={tile}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">First pass</p><p className="text-2xl font-black tabular-nums text-slate-900">{t.first_pass_pct != null ? `${t.first_pass_pct} %` : '—'}</p><p className="text-xs"><Change now={t.first_pass_pct} was={p.first_pass_pct} /></p></div>
            <div className={tile}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Defects</p><p className="text-2xl font-black tabular-nums text-slate-900">{nf(t.defects)}</p><p className="text-xs text-slate-500">the day before {nf(p.defects)} (whole day)</p></div>
            <div className={`rounded-xl border px-3 py-2.5 ${over ? 'bg-rose-50 border-rose-300' : target != null && t.dhu != null ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-slate-200'}`}>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">DHU</p>
                <p className={`text-2xl font-black tabular-nums ${over ? 'text-rose-700' : 'text-slate-900'}`}>{t.dhu != null ? `${t.dhu} %` : '—'}</p>
                <p className="text-xs">{target != null ? <span className={over ? 'font-bold text-rose-700' : 'text-emerald-800'}>target {target} % — {over ? 'over' : 'within'}</span> : <span className="text-slate-500">no target set (Settings)</span>}</p>
                <p className="text-xs"><Change now={t.dhu} was={p.dhu} goodDown /></p>
            </div>
            <div className={`rounded-xl border px-3 py-2.5 ${overDay ? 'bg-rose-50 border-rose-300' : 'bg-white border-slate-200'}`}>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Rework not repaired</p>
                <p className="text-2xl font-black tabular-nums text-slate-900">{d.rework_count}</p>
                <p className={`text-xs ${overDay ? 'font-bold text-rose-700' : 'text-slate-500'}`}>{overDay ? `${overDay} waiting over a day` : 'none over a day'}</p>
            </div>
        </div>
    );
}

// ── 4. what is shown: one defect or one line ──────────────────────────────────────────────────────
function FocusBar({ focus, onClear }) {
    return (
        <div className="sticky top-0 z-30 mb-3 flex items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm text-indigo-900 shadow-sm">
            <Filter size={14} /> Showing only {focus.kind === 'code' ? <><b className="font-mono">{focus.code}</b> {focus.description}</> : <LineName stage={focus.stage} line={focus.line} />} — rework, lines and hours below.
            <button type="button" onClick={onClear} className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold hover:bg-indigo-100"><X size={14} /> Show all</button>
        </div>
    );
}

// ── 3. rework not repaired, grouped by line ───────────────────────────────────────────────────────
function Rework({ d, focus }) {
    const [open, setOpen] = useState(() => new Set());
    const [overOnly, setOverOnly] = useState(false);
    const rows = d.rework.filter(r => (!focus || (focus.kind === 'code' ? r.code === focus.code : keyOf(r.stage_type_id, r.line_id) === focus.key)) && (!overOnly || r.age_hours >= 24));
    const groups = useMemo(() => {
        const m = new Map();
        for (const r of rows) {
            const k = keyOf(r.stage_type_id, r.line_id);
            const g = m.get(k) || { key: k, stage: r.stage, line: r.line_name, items: [], over: 0, oldest: 0, codes: new Map() };
            g.items.push(r); if (r.age_hours >= 24) g.over++; g.oldest = Math.max(g.oldest, r.age_hours);
            { const c = g.codes.get(r.code) || { n: 0, description: r.description }; c.n++; g.codes.set(r.code, c); }
            m.set(k, g);
        }
        return [...m.values()].sort((a, b) => b.oldest - a.oldest);
    }, [rows]);
    const toggle = (k) => setOpen(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    const allOpen = groups.length > 0 && groups.every(g => open.has(g.key));
    const a = d.ageing;
    return (
        <section className="mb-5">
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <h2 className="font-black text-slate-800">Rework to chase</h2>
                <span className="text-xs font-semibold flex flex-wrap gap-1.5">
                    {[['under 2 h', a.under_2h, 'bg-slate-100 text-slate-700'], ['2–8 h', a.h2_8, 'bg-amber-100 text-amber-800'], ['8–24 h', a.h8_24, 'bg-orange-100 text-orange-800'], ['over a day', a.over_day, 'bg-rose-100 text-rose-800']]
                        .map(([k, n, cls]) => <span key={k} className={`px-2 py-0.5 rounded-full ${cls}`}>{k}: {n}</span>)}
                </span>
                <label className="ml-auto text-sm text-slate-600 flex items-center gap-1.5"><input type="checkbox" className="accent-rose-600" checked={overOnly} onChange={e => setOverOnly(e.target.checked)} /> Only over a day</label>
                {groups.length > 0 && <button type="button" className="text-sm font-semibold text-indigo-700 hover:underline" onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map(g => g.key)))}>{allOpen ? 'Close all' : 'Open all'}</button>}
            </div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[900px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left">
                        <tr><th className={th}>Line</th><th className={`${th} text-right`}>In rework</th><th className={`${th} text-right`}>Over a day</th><th className={th}>Oldest</th><th className={th}>Most common</th></tr>
                    </thead>
                    <tbody>
                        {groups.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-slate-400">{d.rework_count ? 'Nothing for this filter.' : 'Nothing in rework.'}</td></tr>}
                        {groups.map(g => {
                            const isOpen = open.has(g.key);
                            return (
                                <Fragment key={g.key}>
                                    <tr className={`border-t border-slate-100 cursor-pointer ${g.over ? 'hover:bg-rose-50/60' : 'hover:bg-slate-50'}`} onClick={() => toggle(g.key)}>
                                        <td className={td}><span className="inline-flex items-center gap-1">{isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<LineName stage={g.stage} line={g.line} /></span></td>
                                        <td className={`${td} text-right tabular-nums font-bold`}>{g.items.length}</td>
                                        <td className={`${td} text-right tabular-nums ${g.over ? 'font-black text-rose-700' : 'text-slate-400'}`}>{g.over}</td>
                                        <td className={`${td} whitespace-nowrap ${g.oldest >= 24 ? 'font-bold text-rose-700' : g.oldest >= 8 ? 'font-semibold text-orange-700' : ''}`}>{g.oldest >= 24 && <AlertTriangle size={12} className="inline mr-1" />}{ageLabel(g.oldest)}</td>
                                        <td className={`${td} text-xs`}>{(() => { const all = [...g.codes].sort((x, y) => y[1].n - x[1].n); const more = all.slice(4); return <>{all.slice(0, 4).map(([c, x]) => <span key={c} className="inline-block mr-2 cursor-help border-b border-dotted border-slate-400" title={`${c} — ${x.description || 'no description'}: ${x.n} piece(s)`}><b>{c}</b> × {x.n}</span>)}{more.length > 0 && <span className="cursor-help text-slate-500 border-b border-dotted border-slate-400" title={more.map(([c, x]) => `${c} — ${x.description || 'no description'}: ${x.n}`).join('\n')}>+{more.length} more</span>}</>; })()}</td>
                                    </tr>
                                    {isOpen && g.items.slice().sort((x, y) => y.age_hours - x.age_hours).map(r => (
                                        <tr key={`${r.kind}${r.id}`} className={`text-xs ${r.age_hours >= 24 ? 'bg-rose-50/50' : 'bg-slate-50/40'}`}>
                                            <td className="pl-10 pr-3 py-1.5" colSpan={2}><Link to={`/v3/cutting/batches/${r.batch_id}`} className="font-semibold text-indigo-700 hover:underline">#{r.floor_no}</Link> <span className="text-slate-500">{r.order_no}</span> · {r.garment_no}{r.part_name ? ` · ${r.part_name}` : ''}{r.size ? ` · ${r.size}` : ''} <span className="text-slate-400">{r.kind === 'PIECE' ? 'piece' : 'garment'}</span></td>
                                            <td className="px-3 py-1.5 text-right text-slate-500 whitespace-nowrap">{fmtDateTime(r.created_at)}</td>
                                            <td className={`px-3 py-1.5 whitespace-nowrap ${r.age_hours >= 24 ? 'font-bold text-rose-700' : r.age_hours >= 8 ? 'font-semibold text-orange-700' : ''}`}>{ageLabel(r.age_hours)}</td>
                                            <td className="px-3 py-1.5"><b>{r.code}</b> <span className="text-slate-600">{r.description}</span></td>
                                        </tr>
                                    ))}
                                </Fragment>
                            );
                        })}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className={th}>Total · {groups.length} line(s)</td><td className={`${th} text-right tabular-nums`}>{rows.length}</td><td className={`${th} text-right tabular-nums text-rose-700`}>{rows.filter(r => r.age_hours >= 24).length}</td><td colSpan={2} /></tr></tfoot>
                </table>
            </div>
        </section>
    );
}

// ── 6. each line: worst DHU first, a bar against the target ───────────────────────────────────────
function Lines({ d, focus, onPick }) {
    const ref = d.dhu_target ?? d.totals.dhu ?? 0;
    const refLabel = d.dhu_target != null ? `target ${d.dhu_target} %` : d.totals.dhu ? `the factory that day (${d.totals.dhu} %)` : null;
    const codeBy = useMemo(() => {
        if (focus?.kind !== 'code') return null;
        const m = new Map();
        for (const c of d.defect_cells) if (c.code === focus.code) m.set(keyOf(c.stage_type_id, c.line_id), (m.get(keyOf(c.stage_type_id, c.line_id)) || 0) + c.n);
        return m;
    }, [d, focus]);
    const lines = [...d.lines].filter(L => focus?.kind !== 'line' || keyOf(L.stage_type_id, L.line_id) === focus.key)
        .sort((a, b) => (codeBy ? (codeBy.get(keyOf(b.stage_type_id, b.line_id)) || 0) - (codeBy.get(keyOf(a.stage_type_id, a.line_id)) || 0) : 0) || (b.dhu ?? -1) - (a.dhu ?? -1) || b.defects - a.defects);
    const maxDhu = Math.max(ref * 2, ...lines.map(L => L.dhu || 0), 1);
    const T = lines.reduce((a, L) => ({ checked: a.checked + L.checked, fp: a.fp + L.first_pass, rework: a.rework + L.rework, rejected: a.rejected + L.rejected, defects: a.defects + L.defects, open: a.open + L.open_rework, code: a.code + (codeBy?.get(keyOf(L.stage_type_id, L.line_id)) || 0) }), { checked: 0, fp: 0, rework: 0, rejected: 0, defects: 0, open: 0, code: 0 });
    const dhuT = T.checked ? Math.round((T.defects / T.checked) * 1000) / 10 : null;
    return (
        <section className="mb-5">
            <h2 className="font-black text-slate-800 mb-2">Each line on {new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} <span className="text-sm font-normal text-slate-500">— worst DHU first{refLabel ? ` · bar against ${refLabel}` : ''} · click a line to see only it</span></h2>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[1040px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">
                        <tr><th className={`${th} text-left`}>Line</th><th className={`${th} text-left w-44`}>DHU %</th>{codeBy && <th className={`${th} bg-indigo-50 text-indigo-800 whitespace-nowrap`}>{focus.code}</th>}<th className={th}>Checked</th><th className={th}>First pass</th><th className={th}>FP %</th>
                            <th className={th}>Rework</th><th className={th}>Rejected</th><th className={th}>Defects</th><th className={th}>Open rework</th><th className={`${th} text-left`}>Top defects</th></tr>
                    </thead>
                    <tbody>
                        {lines.length === 0 && <tr><td colSpan={11} className="px-3 py-4 text-slate-400">Nothing checked on this day.</td></tr>}
                        {lines.map(L => {
                            const k = keyOf(L.stage_type_id, L.line_id); const on = focus?.kind === 'line' && focus.key === k;
                            const bad = L.dhu != null && ref > 0 && L.dhu > ref; const n = codeBy?.get(k) || 0;
                            return (
                                <tr key={k} aria-label={`Show only ${L.line_name || L.stage}`} onClick={() => onPick(L)} className={`border-t border-slate-100 text-right tabular-nums cursor-pointer ${on ? 'bg-indigo-50' : codeBy && !n ? 'opacity-50 hover:opacity-100' : 'hover:bg-indigo-50/50'}`}>
                                    <td className={`${td} text-left`}><LineName stage={L.stage} line={L.line_name} /></td>
                                    <td className={`${td} text-left`}>
                                        <div className="flex items-center gap-2">
                                            <div className="relative h-2.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                                                <div className={`h-full ${bad ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, ((L.dhu || 0) / maxDhu) * 100)}%` }} />
                                                {ref > 0 && <div className="absolute top-0 h-full w-0.5 bg-slate-700" style={{ left: `${Math.min(100, (ref / maxDhu) * 100)}%` }} title={refLabel} />}
                                            </div>
                                            <span className={`w-10 text-right ${bad ? 'font-black text-rose-700' : ''}`}>{L.dhu ?? '—'}</span>
                                        </div>
                                    </td>
                                    {codeBy && <td className={`${td} bg-indigo-50/60 font-black ${n ? 'text-indigo-800' : 'text-slate-300'}`}>{n}</td>}
                                    <td className={td}>{nf(L.checked)}</td><td className={td}>{nf(L.first_pass)}</td>
                                    <td className={`${td} ${L.first_pass_pct != null && L.first_pass_pct < 90 ? 'text-rose-700 font-bold' : ''}`}>{L.first_pass_pct ?? '—'}</td>
                                    <td className={td}>{L.rework}</td><td className={td}>{L.rejected}</td><td className={`${td} font-semibold`}>{L.defects}</td>
                                    <td className={`${td} ${L.open_rework ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>{L.open_rework}</td>
                                    <td className={`${td} text-left text-xs`}>{L.top.map(c => <span key={c.code} className={`inline-block mr-2 ${focus?.kind === 'code' && focus.code === c.code ? 'px-1 rounded bg-indigo-100' : ''}`} title={c.description}><b>{c.code}</b> × {c.n}</span>)}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums">
                        <td className={`${th} text-left`}>Total · {lines.length} line(s)</td><td className={`${th} text-left`}>{dhuT ?? '—'}</td>{codeBy && <td className={`${th} bg-indigo-50 text-indigo-800`}>{T.code}</td>}
                        <td className={th}>{nf(T.checked)}</td><td className={th}>{nf(T.fp)}</td><td className={th}>{T.checked ? Math.round((T.fp / T.checked) * 1000) / 10 : '—'}</td>
                        <td className={th}>{T.rework}</td><td className={th}>{T.rejected}</td><td className={th}>{T.defects}</td><td className={th}>{T.open}</td><td />
                    </tr></tfoot>
                </table>
            </div>
            <p className="text-xs text-slate-500 mt-1">First pass = approved at its first check of the day. DHU = defects per 100 units checked. Open rework counts every day, not only this one.</p>
        </section>
    );
}

// ── 5. defects by hour as a heat map ─────────────────────────────────────────────────────────────
function Hours({ d, focus, today }) {
    const ref = Math.max(d.dhu_target ?? d.totals.dhu ?? 0, 1);
    const codeCells = useMemo(() => {
        if (focus?.kind !== 'code') return null;
        const m = new Map();
        for (const c of d.defect_cells) if (c.code === focus.code) { const k = keyOf(c.stage_type_id, c.line_id); if (!m.has(k)) m.set(k, {}); m.get(k)[c.hour] = (m.get(k)[c.hour] || 0) + c.n; }
        return m;
    }, [d, focus]);
    const rows = d.by_hour.filter(r => focus?.kind !== 'line' || keyOf(r.stage_type_id, r.line_id) === focus.key)
        .map(r => ({ ...r, show: codeCells ? (codeCells.get(keyOf(r.stage_type_id, r.line_id)) || {}) : r.defects }))
        .filter(r => !codeCells || Object.keys(r.show).length);
    const hours = [...new Set(d.by_hour.flatMap(r => [...Object.keys(r.checked), ...Object.keys(r.defects)]).map(Number))].sort((a, b) => a - b);
    const now = today ? nowHourIst() : null;
    const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
    const maxCode = codeCells ? Math.max(1, ...rows.flatMap(r => Object.values(r.show))) : 1;
    const heat = (df, ck) => {
        if (!df) return '';
        if (codeCells) { const x = df / maxCode; return x >= 0.75 ? 'bg-rose-300 text-rose-950' : x >= 0.4 ? 'bg-orange-200 text-orange-950' : 'bg-amber-100 text-amber-900'; }
        const rate = ck ? (df / ck) * 100 : 100;
        return rate >= 2 * ref ? 'bg-rose-300 text-rose-950' : rate >= ref ? 'bg-orange-200 text-orange-950' : rate >= ref / 2 ? 'bg-amber-100 text-amber-900' : 'bg-amber-50 text-amber-900';
    };
    return (
        <section className="mb-5">
            <div className="flex flex-wrap items-baseline gap-3 mb-2">
                <h2 className="font-black text-slate-800">Defects by hour</h2>
                <span className="text-xs text-slate-500">{codeCells ? `${focus.code} only — darker = more of it` : `colour = defects per 100 checked against ${d.dhu_target != null ? `the target ${d.dhu_target} %` : `the factory that day (${ref} %)`}`} · hover a cell for the checks</span>
                <span className="ml-auto flex items-center gap-1 text-[11px] text-slate-600">{['bg-amber-50', 'bg-amber-100', 'bg-orange-200', 'bg-rose-300'].map((c, i) => <span key={c} className={`inline-block w-5 h-3 rounded ${c}`} title={['low', 'under', 'over', 'twice over'][i]} />)}<span className="ml-1">{codeCells ? 'fewer → more' : `under ½ → over 2 × ${ref} %`}</span></span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">
                        <tr><th className={`${th} text-left`}>Line</th>{hours.map(h => <th key={h} className={`${th} ${h === now ? 'bg-indigo-100 text-indigo-800' : ''}`}>{hh(h)}{h === now && <span className="block text-[10px] normal-case">now</span>}</th>)}<th className={th}>Total</th></tr>
                    </thead>
                    <tbody>
                        {rows.length === 0 && <tr><td colSpan={hours.length + 2} className="px-3 py-4 text-slate-400">{codeCells ? `${focus.code} not found on this day.` : 'No checks on this day.'}</td></tr>}
                        {rows.map(r => (
                            <tr key={keyOf(r.stage_type_id, r.line_id)} className="border-t border-slate-100 text-right tabular-nums">
                                <td className={`${td} text-left whitespace-nowrap`}><LineName stage={r.stage} line={r.line_name} /></td>
                                {hours.map(h => {
                                    const df = r.show[h] || 0; const ck = r.checked[h] || 0;
                                    return <td key={h} className={`${td} ${heat(df, ck)} ${h === now ? 'ring-1 ring-inset ring-indigo-400' : ''} font-semibold`} title={`${hh(h)} — ${df} ${codeCells ? focus.code : 'defect(s)'} · ${ck} checked${ck && !codeCells ? ` · ${Math.round((df / ck) * 1000) / 10} %` : ''}`}>{df || (ck ? <span className="text-slate-300 font-normal">0</span> : '')}</td>;
                                })}
                                <td className={`${td} font-black`}>{sum(r.show)}<span className="text-slate-400 font-normal"> / {nf(sum(r.checked))}</span></td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums">
                        <td className={`${th} text-left`}>Total</td>
                        {hours.map(h => <td key={h} className={`${th} ${h === now ? 'bg-indigo-100' : ''}`}>{rows.reduce((a, r) => a + (r.show[h] || 0), 0)}</td>)}
                        <td className={th}>{rows.reduce((a, r) => a + sum(r.show), 0)}<span className="text-slate-400 font-normal"> / {nf(rows.reduce((a, r) => a + sum(r.checked), 0))}</span></td>
                    </tr></tfoot>
                </table>
            </div>
        </section>
    );
}

// ── 9. final audits waiting: one line when there are none ─────────────────────────────────────────
function Audits({ d }) {
    if (!d.audits.length) return <p className="mb-5 text-sm text-slate-500">Final audits: none open, no failed lot waiting. <Link to="/v3/quality/audits" className="font-semibold text-indigo-700 hover:underline">All audits</Link></p>;
    return (
        <section className="mb-5">
            <h2 className="font-black text-slate-800 mb-2">Final audits waiting <Link to="/v3/quality/audits" className="text-sm font-semibold text-indigo-700 hover:underline ml-2">All audits</Link></h2>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[520px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr><th className={th}>Audit</th><th className={th}>Order · line · colour</th><th className={th}>Status</th><th className={`${th} text-right`}>Lot</th><th className={`${th} text-right`}>Sample</th></tr></thead>
                    <tbody>{d.audits.map(a => (
                        <tr key={a.id} className="border-t border-slate-100">
                            <td className={td}><Link to={`/v3/quality/audits/${a.id}`} className="font-bold text-indigo-700 hover:underline">{a.audit_no}</Link></td>
                            <td className={td}>{a.order_no} · L{a.line_no} · {a.colour || '—'}</td>
                            <td className={td}><AuditStatus s={a.status} />{a.status === 'FAILED' && <span className="text-xs text-rose-700 ml-1">audit again</span>}</td>
                            <td className={`${td} text-right tabular-nums`}>{nf(a.lot_size)}</td><td className={`${td} text-right tabular-nums`}>{a.sample_size}</td>
                        </tr>
                    ))}</tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums"><td className={`${th} text-left`} colSpan={3}>Total · {d.audits.length}</td><td className={th}>{nf(d.audits.reduce((a, x) => a + x.lot_size, 0))}</td><td className={th}>{d.audits.reduce((a, x) => a + x.sample_size, 0)}</td></tr></tfoot>
                </table>
            </div>
        </section>
    );
}

// ── the top defects of the day, first on the page; a card filters the page to that defect ─────────
function Trend({ n, was }) {
    if (!was && !n) return null;
    if (n === was) return <span className="text-xs text-slate-500">same as the day before ({was})</span>;
    const up = n > was;
    return <span className={`inline-flex items-center gap-0.5 text-xs font-bold ${up ? 'text-rose-700' : 'text-emerald-700'}`}>{up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{up ? '+' : '−'}{Math.abs(n - was)} vs the day before ({was})</span>;
}
const Where = ({ where, max }) => (
    <div className="flex flex-wrap gap-1 mt-1.5">
        {where.slice(0, max).map(w => <span key={`${w.stage}|${w.line_name}`} className="px-1.5 py-0.5 rounded bg-white/80 border border-slate-200 text-[11px] text-slate-700"><b>{w.line_name}</b> {w.stage.toLowerCase() !== String(w.line_name).toLowerCase() && <span className="text-slate-500">{w.stage}</span>} × {w.n}</span>)}
        {where.length > max && <span className="text-[11px] text-slate-500">+{where.length - max} more</span>}
    </div>
);
function TopDefects({ d, today, focus, onPick }) {
    const top = d.top_defects;
    const when = today ? 'today' : new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    if (!top.length) return (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2"><CheckCircle2 size={16} /> {d.totals.checked ? `No defects recorded ${when} — ${nf(d.totals.checked)} checked.` : `Nothing checked ${today ? 'yet today' : `on ${when}`}.`}</div>
    );
    const [first, ...rest] = top;
    const three = top.slice(0, 3).reduce((a, c) => a + c.n, 0);
    const picked = (c) => focus?.kind === 'code' && focus.code === c.code;
    return (
        <section className="mb-5 rounded-2xl border-2 border-rose-200 bg-gradient-to-br from-rose-50 to-amber-50 p-4" aria-label="Top defects">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
                <h2 className="text-lg font-black text-rose-900 flex items-center gap-1.5"><Flame size={18} className="text-rose-600" /> Top defects {when}</h2>
                <p className="text-sm text-rose-900/80"><b>{d.day_defects}</b> defects in {nf(d.totals.checked)} checked{d.totals.dhu != null ? ` (DHU ${d.totals.dhu} %)` : ''} · the top {Math.min(3, top.length)} are <b>{Math.round((three / d.day_defects) * 100)} %</b> of them · <span className="text-rose-900/60">click one to see only it</span></p>
            </div>
            <div className="grid lg:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))] gap-3">
                <button type="button" aria-label={`${first.code} ${first.description} — show only it`} onClick={() => onPick(first)} className={`text-left rounded-xl bg-white border-2 shadow-sm px-4 py-3 hover:shadow-md ${picked(first) ? 'border-indigo-500 ring-2 ring-indigo-300' : 'border-rose-400'}`}>
                    <p className="text-[11px] font-black uppercase tracking-widest text-rose-600">#1 most found</p>
                    <div className="flex items-baseline gap-3 mt-0.5">
                        <p className="text-4xl font-black tabular-nums text-rose-700">{first.n}</p>
                        <div className="min-w-0"><p className="font-mono font-black text-slate-900">{first.code}</p><p className="text-sm text-slate-700 leading-tight">{first.description}</p></div>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-rose-100 overflow-hidden"><div className="h-full bg-rose-500" style={{ width: `${Math.min(100, first.share_pct || 0)}%` }} /></div>
                    <p className="mt-1 text-xs text-slate-600"><b>{first.share_pct} %</b> of the day's defects · peak {hh(first.peak_hour)}{first.last_hour != null ? ` · last at ${hh(first.last_hour)}` : ''}</p>
                    <div className="mt-1"><Trend n={first.n} was={first.yesterday} /></div>
                    <Where where={first.where} max={4} />
                </button>
                {rest.slice(0, 3).map((c, i) => (
                    <button type="button" key={c.code} aria-label={`${c.code} ${c.description} — show only it`} onClick={() => onPick(c)} className={`text-left rounded-xl bg-white/90 border px-3 py-3 hover:shadow-md ${picked(c) ? 'border-indigo-500 ring-2 ring-indigo-300' : 'border-amber-300'}`}>
                        <p className="text-[11px] font-black uppercase tracking-widest text-amber-700">#{i + 2}</p>
                        <div className="flex items-baseline gap-2 mt-0.5">
                            <p className="text-2xl font-black tabular-nums text-amber-800">{c.n}</p>
                            <div className="min-w-0"><p className="font-mono font-black text-slate-900 text-sm">{c.code}</p><p className="text-xs text-slate-700 leading-tight">{c.description}</p></div>
                        </div>
                        <div className="mt-2 h-1.5 rounded-full bg-amber-100 overflow-hidden"><div className="h-full bg-amber-500" style={{ width: `${Math.min(100, c.share_pct || 0)}%` }} /></div>
                        <p className="mt-1 text-xs text-slate-600">{c.share_pct} % · peak {hh(c.peak_hour)}</p>
                        <div className="mt-0.5"><Trend n={c.n} was={c.yesterday} /></div>
                        <Where where={c.where} max={2} />
                    </button>
                ))}
            </div>
            {rest.length > 3 && (
                <p className="mt-3 text-sm text-slate-700 flex flex-wrap gap-x-3 gap-y-1"><span className="font-semibold text-slate-500">Also:</span>
                    {rest.slice(3).map(c => <button type="button" key={c.code} onClick={() => onPick(c)} className={`hover:underline ${picked(c) ? 'px-1 rounded bg-indigo-100' : ''}`} title={`${c.description} — ${c.where.map(w => `${w.line_name} ${w.n}`).join(', ')}`}><b className="font-mono">{c.code}</b> {c.description.toLowerCase()} × <b>{c.n}</b></button>)}
                </p>
            )}
        </section>
    );
}
