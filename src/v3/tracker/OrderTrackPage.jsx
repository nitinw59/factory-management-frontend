// One order in the tracker: the trail (BOM → materials → issue → cutting →
// production → milestones) with live numbers, the progress grid per order line
// (colour × size: ordered, cut, then garments cleared at each route stage, with
// rework / rejected), and what is behind each step — POs and GRNs, issue slips,
// cut batches and their stages, re-cuts, milestones. Links go to the page that
// owns each step, shown only to roles that can open it. Next steps: what waits
// in each phase and who does it — only the signed-in user's own steps, each a
// link to the page where the step is done (the tracker itself never acts).
// 20 Oct 2026 (Overview tables "bad UI"): every card is a coloured Section with a header row and a totals row;
// the line grid and Materials show a summary first — one row per colour / per material kind — and the detail
// (sizes / items) opens on tap; stage columns appear only once a batch reaches that stage.
// 27 Oct 2026: the cut batches card is now Batches × stages (BatchStages.jsx) — like 2.0's production workflow.
// 12 Dec 2026 (tracker review, owner: "build both phases"): a status band on top (ship date, dispatched, cut, furthest
// stage, the one thing to do first); next steps grouped by who does them, the floor steps one row per stage, five rows
// then "Show all"; late milestones only in Milestones; phase cards status + one line (7 columns); material issue one
// row per batch; cut short red / over amber; plain chip words; PO items grouped by quality; hand-planned milestones
// the ship date has overtaken flagged (re-plan on the Milestones tab). Batches × stages is not touched (owner, 11 Dec).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import OrderTabs from '../orders/OrderTabs';
import { ArrowRight } from 'lucide-react';
import { trackerApi } from '../api/trackerApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox, Loading, fmtQty } from '../components/ui';
import { Section, TONE, Caret } from '../components/Section';
import { fmtDate } from '../salesOrders/SalesOrderStatusBadge';
import { READY_STATUS, daysText } from '../planning/readinessShared';
import { useV3Access } from '../V3Access';
import { PHASES, RagChip, RAG_LABEL, phaseOf } from './trackerShared';
import BatchStages from './BatchStages';
import { PlanChip, Rounds, LineGate } from '../samples/samplePlanShared';

const lower = (s) => String(s || '').toLowerCase().replace(/_/g, ' ');
const MS_CLS = { DONE: 'text-emerald-700', DONE_LATE: 'text-amber-700', LATE: 'text-rose-700 font-bold', DUE: 'text-amber-700', UPCOMING: 'text-slate-600', NO_DATE: 'text-slate-400', NA: 'text-slate-400' };

const TH = 'px-3 py-2 text-[11px] font-bold uppercase tracking-wider';
const isPast = (d) => d && new Date(d) < new Date(new Date().toDateString());

// A step as a link; a long item list shows two names + "+N more", every name in the tooltip.
function StepLink({ s }) {
    const items = s.items || [];
    const detail = items.length > 3 ? `${items.slice(0, 2).join(', ')} +${items.length - 2} more` : s.detail;
    return (
        <Link to={s.to} title={`${s.who}${items.length ? `\n${items.join('\n')}` : s.detail ? ` — ${s.detail}` : ''}`}
            className="flex items-start gap-1 text-indigo-700 hover:text-indigo-900 font-semibold text-sm">
            <ArrowRight size={14} className="shrink-0 mt-0.5" />
            <span>{s.label}{detail ? <span className="font-normal text-slate-500"> · {detail}</span> : null}</span>
        </Link>
    );
}

const PHASE_IX = Object.fromEntries(PHASES.map((p, i) => [p.key, i]));
const STAGE_STEP = { CHECK: (st) => `${st} check`, LOAD: (st) => `Load onto a ${st} line` };
const ROWS_SHOWN = 5;

// Samples (30 Dec 2026): each line's planned samples and the buyer's answer, or why none is needed.
function SamplesSection({ d, L }) {
    const plans = d.samples.flatMap(l => l.plans).filter(p => p.status === 'PLANNED');
    return (
        <Section tone="violet" title="Samples" subtitle={d.phases.samples?.text} right={<L to={`/v3/sales-orders/${d.order_id}?tab=samples`} k="sales.orders">Samples tab →</L>}>
            <table className="w-full text-sm">
                <thead className={`${TONE.violet.head} text-left`}><tr><th className={TH}>Line · sample</th><th className={`${TH} text-right`}>Garments</th><th className={TH}>Needed by</th><th className={TH}>Rounds</th><th className={TH}>Where it stands</th></tr></thead>
                <tbody>{d.samples.map(l => {
                    const rows = l.plans.filter(p => p.status === 'PLANNED');
                    if (!rows.length) return (
                        <tr key={l.line_id} className="border-t border-slate-100"><td className="px-3 py-1.5 font-semibold">Line {l.line_no} · {l.style_code}</td>
                            <td className="px-3 py-1.5" colSpan={4}>{l.needs_plan || l.waiver ? <LineGate needsPlan={l.needs_plan} waiver={l.waiver} /> : <span className="text-slate-500">{l.cut_started ? 'None planned before cutting started' : 'None planned'}</span>}{l.waiver && <span className="text-xs text-slate-600"> — {l.waiver.reason}{l.waiver.by_name ? ` (${l.waiver.by_name})` : ''}</span>}</td></tr>
                    );
                    return rows.map(p => (
                        <tr key={p.id} className="border-t border-slate-100 align-top">
                            <td className="px-3 py-1.5"><b>Line {l.line_no}</b> · {p.type_name}{p.holds && <span className="ml-1.5 text-xs font-bold text-rose-700">holds cutting</span>}{p.released && <span className="ml-1.5 text-xs font-bold text-amber-800">released for cutting</span>}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{p.garments}</td>
                            <td className={`px-3 py-1.5 whitespace-nowrap ${p.late ? 'font-bold text-rose-700' : ''}`}>{p.needed_by ? fmtDate(p.needed_by) : '—'}{p.late ? ' · late' : ''}</td>
                            <td className="px-3 py-1.5"><Rounds rounds={p.rounds} /></td>
                            <td className="px-3 py-1.5"><PlanChip state={p.state} /><span className="block text-xs text-slate-500 mt-0.5">{p.state_text}</span></td>
                        </tr>
                    ));
                })}</tbody>
                <tfoot className={`${TONE.violet.foot} border-t-2 font-bold text-xs`}><tr><td className="px-3 py-2">Total · {plans.length} planned</td><td className="px-3 py-2 text-right tabular-nums">{plans.reduce((a, p) => a + p.garments, 0)}</td><td />
                    <td className="px-3 py-2" colSpan={2}>{plans.filter(p => p.state === 'APPROVED').length} approved · {d.samples.filter(l => l.holds).length} line(s) held</td></tr></tfoot>
            </table>
        </Section>
    );
}

// The floor steps of one stage (checks or loads), one row: tap for the batches.
function StageRow({ row }) {
    const [open, setOpen] = useState(false);
    return (
        <div>
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
                <Caret open={open} />{row.label}<span className="font-normal text-slate-500">· {row.steps.length} batches</span>
            </button>
            {open && <div className="pl-5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">{row.steps.map((s, i) => (
                <Link key={i} to={s.to} title={s.detail || s.label} className="font-semibold text-indigo-700 hover:underline">{s.batch || s.label}</Link>
            ))}</div>}
        </div>
    );
}

// Your next steps: grouped by who does them (in phase order), checks / loads one row per stage, five rows then the rest.
// Late milestones are not steps here — they are in Milestones.
function NextSteps({ steps }) {
    const [all, setAll] = useState(false);
    const list = steps.filter(s => s.code !== 'MILESTONE');
    if (!list.length) return null;
    const groups = new Map();
    for (const s of [...list].sort((a, b) => PHASE_IX[a.phase] - PHASE_IX[b.phase])) {
        if (!groups.has(s.who)) groups.set(s.who, { who: s.who, rows: [], byKey: new Map() });
        const g = groups.get(s.who);
        if (STAGE_STEP[s.code] && s.stage) {
            const key = `${s.code}:${s.stage}`;
            if (!g.byKey.has(key)) { const row = { key, label: STAGE_STEP[s.code](s.stage), steps: [] }; g.byKey.set(key, row); g.rows.push(row); }
            g.byKey.get(key).steps.push(s);
        } else g.rows.push({ key: `${s.code}:${g.rows.length}`, step: s });
    }
    const total = [...groups.values()].reduce((a, g) => a + g.rows.length, 0);
    let left = all ? Infinity : ROWS_SHOWN;
    return (
        <Section tone="indigo" title="Your next steps" subtitle="grouped by who does them" right={`${list.length} step${list.length === 1 ? '' : 's'}`} className="mb-4">
            <div className="px-4 py-2.5 space-y-2.5">
                {[...groups.values()].map(g => {
                    if (left <= 0) return null;
                    const rows = g.rows.slice(0, left); left -= rows.length;
                    return (
                        <div key={g.who}>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{g.who}</p>
                            <div className="flex flex-col gap-1 mt-0.5">{rows.map(r => (r.step ? <StepLink key={r.key} s={r.step} /> : r.steps.length === 1 ? <StepLink key={r.key} s={r.steps[0]} /> : <StageRow key={r.key} row={r} />))}</div>
                        </div>
                    );
                })}
                {total > ROWS_SHOWN && <button type="button" onClick={() => setAll(!all)} className="text-xs font-bold text-indigo-700 hover:underline">{all ? 'Show fewer' : `Show the other ${total - ROWS_SHOWN}`}</button>}
            </div>
        </Section>
    );
}

// Furthest route stage any garment has cleared (all lines), and the stage after it.
function furthest(lines) {
    const names = []; const done = new Map();
    for (const l of lines) for (const st of l.route) {
        const name = st.name === 'Cutting' ? 'Numbering' : st.name;
        if (!names.includes(name)) names.push(name);
        done.set(name, (done.get(name) || 0) + (l.total.stages[st.stage_type_id]?.done || 0));
    }
    let i = -1;
    names.forEach((nm, j) => { if (done.get(nm) > 0) i = j; });
    return i < 0 ? null : { name: names[i], done: done.get(names[i]), next: names[i + 1] || null, nextDone: names[i + 1] ? done.get(names[i + 1]) : 0 };
}

// The band on top: where the order stands in one row, and the one thing to do first.
function StatusBand({ d, can }) {
    const fully = d.ordered > 0 && d.dispatched >= d.ordered;
    const late = d.status === 'APPROVED' && d.days_to_ship != null && d.days_to_ship < 0 && !fully;
    const f = furthest(d.lines);
    const steps = d.next_steps.filter(s => s.code !== 'MILESTONE');
    const first = PHASES.map(p => (phaseOf(d, p.key).rag !== 'GREEN' ? steps.find(s => s.phase === p.key) : null)).find(Boolean) || steps[0] || null;
    const Fact = ({ label, cls = 'text-slate-800', children }) => (
        <div><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className={`text-sm font-bold tabular-nums whitespace-nowrap ${cls}`}>{children}</p></div>
    );
    const gap = d.cut - d.ordered;
    return (
        <div className={`bg-white border rounded-xl px-4 py-3 mb-4 shadow-sm ${late ? 'border-rose-300' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                <div><RagChip rag={d.rag}>{RAG_LABEL[d.rag]}</RagChip>{d.status !== 'APPROVED' && <span className="ml-2 text-xs font-bold text-slate-500">{lower(d.status)}</span>}</div>
                <Fact label="Ship" cls={late ? 'text-rose-700' : 'text-slate-800'}>{fmtDate(d.ship_date)}{d.days_to_ship != null ? ` · ${daysText(d.days_to_ship)}` : ''}</Fact>
                <Fact label="Dispatched" cls={fully ? 'text-emerald-700' : late ? 'text-rose-700' : 'text-slate-800'}>{fmtQty(d.dispatched)} of {fmtQty(d.ordered)}</Fact>
                <Fact label="Cut" cls={!d.cut ? 'text-slate-400' : gap === 0 ? 'text-emerald-700' : gap < 0 ? 'text-rose-700' : 'text-amber-700'}>
                    {fmtQty(d.cut)} of {fmtQty(d.ordered)}{d.cut > 0 && gap !== 0 ? <span className="ml-1 text-xs">({gap < 0 ? '−' : '+'}{fmtQty(Math.abs(gap))})</span> : null}
                </Fact>
                <Fact label="Furthest stage">{f ? <>{f.name} {fmtQty(f.done)}{f.next ? <span className="font-semibold text-slate-500"> · {f.next} {fmtQty(f.nextDone)}</span> : null}</> : <span className="text-slate-400">not started</span>}</Fact>
                <div className="ml-auto max-w-md">
                    {late && can('production.closeOrders') ? (
                        <><p className="text-[10px] font-black uppercase tracking-widest text-rose-600">Do this first</p>
                            <Link to={`/v3/orders/${d.order_id}/close`} className="flex items-start gap-1 text-sm font-bold text-rose-700 hover:text-rose-900"><ArrowRight size={14} className="shrink-0 mt-0.5" />
                                {d.dispatched ? `${fmtQty(d.ordered - d.dispatched)} not dispatched` : 'Nothing dispatched'} and the ship date has passed — dispatch, or ship & close</Link></>
                    ) : first ? (
                        <><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Do this first</p><StepLink s={first} /></>
                    ) : null}
                </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap gap-x-3">
                <span>{d.styles} · ordered {fmtDate(d.order_date)}</span>
                <span className="ml-auto space-x-3">{can('sales.orders') && <Link to={`/v3/sales-orders/${d.order_id}`} className="text-indigo-700 underline">Sales order</Link>}{can('planning.requirements') && <Link to={`/v3/planning/orders/${d.order_id}`} className="text-indigo-700 underline">Order BOM</Link>}{can('production.insightsCost') && <Link to={`/v3/insights/cost/${d.order_id}`} className="text-indigo-700 underline">Material cost</Link>}</span>
            </p>
        </div>
    );
}

// Material issue: one row per batch (slips not tied to a batch: "order level"), tap for its slips.
function IssueSummary({ issues, L }) {
    const [open, setOpen] = useState(null);
    const byKey = new Map();
    for (const s of issues) { const k = s.batch_code || ''; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(s); }
    const groups = [...byKey.entries()].sort(([a], [b]) => (a === '') - (b === '') || a.localeCompare(b, undefined, { numeric: true }));
    const lines = (list) => list.reduce((a, s) => a + (Number(s.lines) || 0), 0);
    const span = (list) => { const ds = list.map(s => s.issue_date).filter(Boolean).sort(); return !ds.length ? '—' : ds[0] === ds[ds.length - 1] ? fmtDate(ds[0]) : `${fmtDate(ds[0])} – ${fmtDate(ds[ds.length - 1])}`; };
    return (
        <table className="w-full text-sm">
            <thead className={`${TONE.sky.head} text-left`}><tr><th className={TH}>Batch</th><th className={`${TH} text-right`}>Slips</th><th className={`${TH} text-right`}>Lines</th><th className={`${TH} text-right`}>Dates</th></tr></thead>
            <tbody>{groups.map(([k, list]) => {
                const isOpen = open === k;
                return [
                    <tr key={k || '-'} className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? 'bg-slate-50' : ''}`} onClick={() => setOpen(isOpen ? null : k)}>
                        <td className="px-3 py-1.5 font-semibold"><button type="button" className="inline-flex items-center gap-1" aria-expanded={isOpen}><Caret open={isOpen} />{k ? `Batch ${k}` : 'Order level'}</button></td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{list.length}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{lines(list)}</td>
                        <td className="px-3 py-1.5 text-right text-xs whitespace-nowrap">{span(list)}</td>
                    </tr>,
                    ...(isOpen ? list.map(s => (
                        <tr key={s.id} className="bg-slate-50 text-xs border-t border-slate-100/70">
                            <td className="pl-8 pr-3 py-1"><L to={s.is_trim ? `/v3/trim-orders/slips/${s.id}` : `/v3/material-issue/issues/${s.id}`} k={s.is_trim ? 'store.trimKits' : 'issue.materialIssue'}>{s.issue_no}</L><span className="text-slate-500"> · to {s.stage || '—'}</span></td>
                            <td className="px-3 py-1" /><td className="px-3 py-1 text-right tabular-nums">{s.lines}</td><td className="px-3 py-1 text-right">{fmtDate(s.issue_date)}</td>
                        </tr>
                    )) : []),
                ];
            })}</tbody>
            <tfoot className={`${TONE.sky.foot} border-t-2 font-bold text-xs`}><tr>
                <td className="px-3 py-2">Total · {groups.filter(([k]) => k).length} batch{groups.filter(([k]) => k).length === 1 ? '' : 'es'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{issues.length}</td><td className="px-3 py-2 text-right tabular-nums">{lines(issues)}</td><td className="px-3 py-2 text-right whitespace-nowrap">{span(issues)}</td>
            </tr></tfoot>
        </table>
    );
}

// PO items: the codes under their quality — "MKM · BRB: 810, 819, 822".
const itemsText = (p) => {
    if (!p.item_list?.length) return p.items;
    const g = new Map();
    for (const it of p.item_list) { if (!it.q && !it.c) continue; const q = it.q || '—'; if (!g.has(q)) g.set(q, []); if (it.c) g.get(q).push(String(it.c)); }
    return [...g.entries()].map(([q, cs]) => (cs.length ? `${q}: ${cs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')}` : q)).join(' · ');
};
// A milestone planned by hand whose date no longer matches what the ship date gives (and not done yet).
const replan = (m) => m.planned_overridden && m.derived_planned && m.planned !== m.derived_planned && !['DONE', 'DONE_LATE', 'NA'].includes(m.status);

const ZERO = { done: 0, rework: 0, rejected: 0 };
const StageCell = ({ c, of }) => (
    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
        <span className={c.done && c.done >= of ? 'text-emerald-700 font-bold' : ''}>{c.done ? fmtQty(c.done) : ''}</span>
        {c.rework > 0 && <span className="ml-1 text-[11px] text-amber-700" title="in rework">↻{c.rework}</span>}
        {c.rejected > 0 && <span className="ml-1 text-[11px] text-rose-700" title="rejected">✗{c.rejected}</span>}
    </td>
);

// Order line progress: one row per colour (ordered, cut, garments cleared at each stage reached), tap a colour for
// its sizes; nothing cut yet → the ordered quantities as a colour × size table.
function LineGrid({ line }) {
    const [open, setOpen] = useState(null);
    const t0 = TONE.emerald;
    const colours = [...new Map(line.rows.map(r => [r.garment_colour_id, r.colour])).entries()];
    const sizes = [...new Map(line.rows.map(r => [r.size_id, r.size])).entries()];
    const rowsOf = (cid) => line.rows.filter(r => r.garment_colour_id === cid);
    const reached = (c) => c && (c.done || c.rework || c.rejected);
    const stages = line.route.filter(s => reached(line.total.stages[s.stage_type_id]));
    const waiting = line.route.filter(s => !reached(line.total.stages[s.stage_type_id]));
    const stageName = (s) => (s.name === 'Cutting' ? 'Numbering' : s.name);
    const agg = (rows) => ({
        ordered: rows.reduce((a, r) => a + r.ordered, 0),
        cut: rows.reduce((a, r) => a + (r.cut || 0), 0),
        stages: Object.fromEntries(line.route.map(s => [s.stage_type_id, rows.reduce((a, r) => {
            const c = r.stages[s.stage_type_id] || ZERO; return { done: a.done + c.done, rework: a.rework + c.rework, rejected: a.rejected + c.rejected };
        }, { ...ZERO })])),
    });

    if (!line.total.cut && !stages.length) {   // nothing cut: what is ordered, colour × size
        const qty = (cid, sid) => line.rows.find(r => r.garment_colour_id === cid && r.size_id === sid)?.ordered;
        return (
            <div className="overflow-x-auto">
                <p className="px-4 pt-2.5 pb-1.5 text-sm text-slate-600"><b>Not cut yet</b> — {fmtQty(line.total.ordered)} garments ordered ({colours.length} colours × {sizes.length} sizes).</p>
                <table className="w-full text-sm">
                    <thead className={`${t0.head} text-left`}><tr><th className={TH}>Colour</th>{sizes.map(([sid, s]) => <th key={sid} className={`${TH} text-right`}>{s}</th>)}<th className={`${TH} text-right border-l border-slate-200`}>Ordered</th></tr></thead>
                    <tbody>{colours.map(([cid, c]) => (
                        <tr key={cid} className="border-t border-slate-100">
                            <td className="px-3 py-1.5 font-semibold">{c}</td>
                            {sizes.map(([sid]) => <td key={sid} className="px-3 py-1.5 text-right tabular-nums">{qty(cid, sid) != null ? fmtQty(qty(cid, sid)) : <span className="text-slate-300">—</span>}</td>)}
                            <td className="px-3 py-1.5 text-right tabular-nums font-bold border-l border-slate-200">{fmtQty(agg(rowsOf(cid)).ordered)}</td>
                        </tr>
                    ))}</tbody>
                    <tfoot className={`${t0.foot} border-t-2 font-bold`}><tr>
                        <td className="px-3 py-2">Total</td>
                        {sizes.map(([sid]) => <td key={sid} className="px-3 py-2 text-right tabular-nums">{fmtQty(line.rows.filter(r => r.size_id === sid).reduce((a, r) => a + r.ordered, 0))}</td>)}
                        <td className="px-3 py-2 text-right tabular-nums border-l border-slate-200">{fmtQty(line.total.ordered)}</td>
                    </tr></tfoot>
                </table>
            </div>
        );
    }

    // Cut against ordered (12 Dec 2026): as ordered green, short red, over amber — with the difference.
    const cutCls = (cut, ordered) => (!cut || !ordered ? '' : cut === ordered ? 'text-emerald-700 font-bold' : cut < ordered ? 'text-rose-700 font-bold' : 'text-amber-700 font-bold');
    const diff = (cut, ordered) => (cut && ordered && cut !== ordered ? <span className="block text-[10px] font-semibold leading-none">{cut < ordered ? '−' : '+'}{fmtQty(Math.abs(cut - ordered))}</span> : null);
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
                <thead className={`${t0.head} text-left`}>
                    <tr><th className={TH}>Colour</th><th className={`${TH} text-right`}>Ordered</th><th className={`${TH} text-right`}>Cut</th>
                        {stages.map(s => <th key={s.stage_type_id} className={`${TH} text-right`}>{stageName(s)}</th>)}</tr>
                </thead>
                <tbody>
                    {colours.map(([cid, c]) => {
                        const rows = rowsOf(cid); const t = agg(rows); const isOpen = open === cid;
                        return [
                            <tr key={cid} className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? 'bg-slate-50' : ''}`} onClick={() => setOpen(isOpen ? null : cid)}>
                                <td className="px-3 py-1.5 font-semibold whitespace-nowrap"><button type="button" className="inline-flex items-center gap-1" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} ${c} sizes`}><Caret open={isOpen} />{c}</button><span className="ml-1.5 text-[11px] font-normal text-slate-400">{rows.length} sizes</span></td>
                                <td className="px-2 py-1.5 text-right tabular-nums">{fmtQty(t.ordered)}</td>
                                <td className={`px-2 py-1.5 text-right tabular-nums ${cutCls(t.cut, t.ordered)}`}>{t.cut ? fmtQty(t.cut) : ''}{diff(t.cut, t.ordered)}</td>
                                {stages.map(s => <StageCell key={s.stage_type_id} c={t.stages[s.stage_type_id]} of={t.ordered} />)}
                            </tr>,
                            ...(isOpen ? rows.map(r => (
                                <tr key={`${cid}-${r.size_id}`} className="bg-slate-50 text-xs">
                                    <td className="pl-8 pr-3 py-1 text-slate-600 font-semibold">Size {r.size}</td>
                                    <td className="px-2 py-1 text-right tabular-nums">{fmtQty(r.ordered)}</td>
                                    <td className={`px-2 py-1 text-right tabular-nums ${cutCls(r.cut, r.ordered)}`}>{r.cut ? fmtQty(r.cut) : ''}{diff(r.cut, r.ordered)}</td>
                                    {stages.map(s => <StageCell key={s.stage_type_id} c={r.stages[s.stage_type_id] || ZERO} of={r.ordered} />)}
                                </tr>
                            )) : []),
                        ];
                    })}
                </tbody>
                <tfoot className={`${t0.foot} border-t-2 font-bold`}><tr>
                    <td className="px-3 py-2">Total</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtQty(line.total.ordered)}</td>
                    <td className={`px-2 py-2 text-right tabular-nums ${cutCls(line.total.cut, line.total.ordered)}`}>{fmtQty(line.total.cut)}{diff(line.total.cut, line.total.ordered)}</td>
                    {stages.map(s => <StageCell key={s.stage_type_id} c={line.total.stages[s.stage_type_id] || ZERO} of={line.total.ordered} />)}
                </tr></tfoot>
            </table>
            {waiting.length > 0 && <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">Not reached yet: {waiting.map(stageName).join(' → ')} — their columns appear when the first garments get there.</p>}
        </div>
    );
}

// Materials not ready: one row per kind (fabric / trims) — items short, part allocated, on order, to raise,
// needed by — with a Total row; tap a kind for its items (to raise first).
const KIND_LABEL = { FABRIC: 'Fabric', TRIM: 'Trims' };
// doneKinds (12 Dec 2026): fabric once cutting is done — shown as "not needed", left out of the totals.
function MaterialsTable({ blockers, L, doneKinds = [] }) {
    const [open, setOpen] = useState(null);
    const t0 = TONE.amber;
    const kinds = [...new Set(blockers.map(b => b.kind))];
    const stat = (list) => ({
        items: list.length,
        part: list.filter(b => b.allocated + b.issued > 0).length,
        onOrder: list.filter(b => b.pr_approved > 0).length,
        raise: list.filter(b => b.to_raise > 0).length,
        dates: [...new Set(list.map(b => b.needed_by).filter(Boolean))].sort(),
    });
    const all = stat(blockers.filter(b => !doneKinds.includes(b.kind)));
    const needCell = (dates) => (!dates.length ? '—' : <span className={isPast(dates[0]) ? 'text-rose-700 font-semibold' : ''}>{fmtDate(dates[0])}{dates.length > 1 ? ` – ${fmtDate(dates[dates.length - 1])}` : ''}{isPast(dates[0]) ? ' · late' : ''}</span>);
    const num = (v, cls = '') => <td className={`px-3 py-1.5 text-right tabular-nums ${v ? cls : 'text-slate-300'}`}>{v || '—'}</td>;
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
                <thead className={`${t0.head} text-left`}><tr><th className={TH}>Material</th><th className={`${TH} text-right`}>Short items</th><th className={`${TH} text-right`}>Part allocated</th><th className={`${TH} text-right`}>On order</th><th className={`${TH} text-right`}>To raise</th><th className={`${TH} text-right`}>Needed by</th></tr></thead>
                <tbody>
                    {kinds.map(k => {
                        const list = blockers.filter(b => b.kind === k);
                        const s = stat(list); const isOpen = open === k;
                        const items = [...list].sort((a, b) => (b.to_raise > 0) - (a.to_raise > 0) || a.label.localeCompare(b.label));
                        return [
                            <tr key={k} className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${isOpen ? 'bg-slate-50' : ''}`} onClick={() => setOpen(isOpen ? null : k)}>
                                <td className="px-3 py-1.5 font-semibold"><button type="button" className="inline-flex items-center gap-1" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} ${KIND_LABEL[k] || lower(k)} items`}><Caret open={isOpen} />{KIND_LABEL[k] || lower(k)}</button></td>
                                {doneKinds.includes(k)
                                    ? <td colSpan={5} className="px-3 py-1.5 text-right text-xs text-slate-500">cutting done — not needed · {s.items} item{s.items === 1 ? '' : 's'} left unallocated</td>
                                    : <>{num(s.items, 'font-bold')}{num(s.part)}{num(s.onOrder)}{num(s.raise, 'text-rose-700 font-bold')}
                                        <td className="px-3 py-1.5 text-right text-xs whitespace-nowrap">{needCell(s.dates)}</td></>}
                            </tr>,
                            ...(isOpen ? [
                                <tr key={`${k}-head`} className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    <td className="pl-8 pr-3 pt-2 pb-1">Item</td><td className="px-3 pt-2 pb-1 text-right">Required</td><td className="px-3 pt-2 pb-1 text-right">Allocated + issued</td><td className="px-3 pt-2 pb-1 text-right">On order</td><td className="px-3 pt-2 pb-1 text-right">To raise</td><td className="px-3 pt-2 pb-1 text-right">{s.dates.length > 1 ? 'Needed by' : ''}</td>
                                </tr>,
                                ...items.map(b => (
                                    <tr key={`${b.kind}:${b.item_id}`} className="bg-slate-50 text-xs border-t border-slate-100/70">
                                        <td className="pl-8 pr-3 py-1"><L to={`/v3/planning/position/${b.kind}/${b.item_id}`} k="planning.position">{b.label}</L></td>
                                        <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap">{fmtQty(b.required)} {b.uom}</td>
                                        <td className="px-3 py-1 text-right tabular-nums">{b.allocated + b.issued ? fmtQty(b.allocated + b.issued) : <span className="text-slate-300">—</span>}</td>
                                        <td className="px-3 py-1 text-right tabular-nums">{b.pr_approved ? fmtQty(b.pr_approved) : <span className="text-slate-300">—</span>}{b.pr_pending ? <span className="block text-[10px] text-slate-500">{fmtQty(b.pr_pending)} PR pending</span> : null}</td>
                                        <td className={`px-3 py-1 text-right tabular-nums ${b.to_raise ? 'text-rose-700 font-bold' : 'text-slate-300'}`}>{b.to_raise ? fmtQty(b.to_raise) : '—'}</td>
                                        <td className="px-3 py-1 text-right whitespace-nowrap">{s.dates.length > 1 && b.needed_by ? fmtDate(b.needed_by) : ''}</td>
                                    </tr>
                                )),
                            ] : []),
                        ];
                    })}
                </tbody>
                <tfoot className={`${t0.foot} border-t-2 font-bold`}><tr>
                    <td className="px-3 py-2">Total</td>
                    {[all.items, all.part, all.onOrder].map((v, i) => <td key={i} className="px-3 py-2 text-right tabular-nums">{v}</td>)}
                    <td className={`px-3 py-2 text-right tabular-nums ${all.raise ? 'text-rose-700' : ''}`}>{all.raise}</td>
                    <td className="px-3 py-2 text-right text-xs whitespace-nowrap">{needCell(all.dates)}</td>
                </tr></tfoot>
            </table>
            <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">Counts of items not yet fully allocated — tap fabric or trims for the items, those still to raise first.</p>
        </div>
    );
}

export default function OrderTrackPage() {
    const { id } = useParams();
    const { me } = useV3Access();
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { setD(null); trackerApi.order(id).then(res => setD(res.data)).catch(err => setError(apiError(err, 'Failed to load the order.'))); }, [id]);
    if (!d) return error ? <div><Link to="/v3/tracker" className="text-sm font-semibold text-slate-500">← Order tracker</Link><ErrorBox text={error} /></div> : <Loading />;
    const can = (k) => Boolean(me.menu[k]);
    const L = ({ to, k, children }) => (can(k) ? <Link to={to} className="font-semibold text-indigo-700 hover:underline">{children}</Link> : <span className="font-semibold">{children}</span>);

    return (
        <div>
            <OrderTabs orderId={id} active="overview" />
            <StatusBand d={d} can={can} />
            <NextSteps steps={d.next_steps} />
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2 mb-6">
                {PHASES.map((p, i) => {
                    const ph = phaseOf(d, p.key);
                    const n = d.next_steps.filter(s => s.phase === p.key && s.code !== 'MILESTONE').length;
                    const chip = p.key === 'materials' && ph.reconcile ? 'Reconcile' : p.key === 'materials' && d.materials ? READY_STATUS[d.materials.status]?.label || RAG_LABEL[ph.rag] : RAG_LABEL[ph.rag];
                    return (
                        <div key={p.key} className="bg-white border border-slate-200 rounded-xl p-3">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">{i + 1}. {p.label}</p>
                            <RagChip rag={ph.rag}>{chip}</RagChip>
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2" title={ph.text}>{ph.text}</p>
                            {n > 0 && <p className="text-[11px] font-semibold text-indigo-700 mt-1">{n} step{n === 1 ? '' : 's'} for you</p>}
                        </div>
                    );
                })}
            </div>

            {d.lines.map(l => (
                <Section key={l.line_id} tone="emerald" title={`Line ${l.line_no} · ${l.style_code} — ${l.style_name}`}
                    subtitle={l.total.cut || l.total.stages && Object.keys(l.total.stages).length ? 'tap a colour for its sizes' : null}
                    right={<span>ship {fmtDate(l.ship_date)} · BOM v{l.bom_version}{!l.bom_outdated ? '' : l.total.cut > 0
                        ? <span className="text-slate-500"> · kept by cutting (v{l.current_bom_version} approved)</span>
                        : <span className="text-amber-700"> (v{l.current_bom_version} approved — not moved yet)</span>}</span>}>
                    <LineGrid line={l} />
                    <p className="px-3 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">Garments cleared at each stage (piece stages: all its parts cleared there). ↻ in rework, ✗ rejected. Cut: green = as ordered, red = short, amber = over. Stages: green = the ordered quantity reached.</p>
                </Section>
            ))}

            {d.samples?.length > 0 && <SamplesSection d={d} L={L} />}

            {/* In production (12 Dec 2026): what is still short is to reconcile with what was used, not to buy blindly. */}
            <Section tone="amber" title={d.production_started && d.materials?.blockers.length ? 'Materials — reconcile' : 'Materials'} right={d.materials ? `${d.materials.items_allocated}/${d.materials.items_total} allocated${d.materials.needed_by && !d.production_started ? ` · needed by ${fmtDate(d.materials.needed_by)}` : ''}` : ''}>
                {!d.materials || !d.materials.blockers.length ? <p className="px-4 py-3 text-sm text-slate-500">{d.materials ? 'All materials allocated or issued.' : 'No requirements.'}</p> : <MaterialsTable blockers={d.materials.blockers} L={L} doneKinds={d.cutting_done ? ['FABRIC'] : []} />}
                {d.production_started && d.materials?.blockers.length > 0 && <p className="px-3 py-1.5 text-xs text-slate-600 border-t border-slate-100">Production has started: check each item still short against what the floor actually used before raising or allocating more.</p>}
                {d.materials?.override && <p className="px-3 py-1.5 text-xs text-amber-800 border-t border-slate-100">Cutting released by override: {d.materials.override.reason}</p>}
            </Section>

            <div className="grid lg:grid-cols-2 gap-x-4">
                <Section tone="violet" title="Purchasing" right={`${d.purchase_orders.length} PO · ${d.grns.length} GRN`}>
                    {!d.purchase_orders.length ? <p className="px-4 py-3 text-sm text-slate-500">No purchase orders for this order (from stock).</p> : (
                        <table className="w-full text-sm">
                            <thead className={`${TONE.violet.head} text-left`}><tr><th className={TH}>Purchase order · supplier</th><th className={`${TH} text-right`}>Status</th></tr></thead>
                            <tbody>{d.purchase_orders.map(p => (
                                <tr key={p.id} className="border-t border-slate-100">
                                    <td className="px-3 py-1.5"><L to={`/v3/purchasing/orders/${p.id}`} k="purchasing.orders">{p.po_no}</L><span className="block text-[11px] text-slate-500" title={p.items}>{p.supplier} · {itemsText(p)}</span></td>
                                    <td className="px-3 py-1.5 text-xs text-right whitespace-nowrap">{lower(p.status)}{p.delivery_date ? <span className={`block ${isPast(p.delivery_date) && !/received|closed/i.test(p.status) ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>due {fmtDate(p.delivery_date)}</span> : null}</td>
                                </tr>
                            ))}</tbody>
                            <tfoot className={`${TONE.violet.foot} border-t-2 font-bold text-xs`}><tr><td className="px-3 py-2">Total · {d.purchase_orders.length} PO{d.purchase_orders.length === 1 ? '' : 's'}</td><td className="px-3 py-2 text-right">{d.grns.length} GRN{d.grns.length === 1 ? '' : 's'} received</td></tr></tfoot>
                        </table>
                    )}
                    {d.grns.length > 0 && <p className="px-3 py-1.5 text-xs border-t border-slate-100">GRNs: {d.grns.map((g, i) => <span key={g.id}>{i ? ', ' : ''}<L to={`/v3/purchasing/grns/${g.id}`} k="purchasing.grns">{g.grn_no}</L> ({lower(g.status)}, {fmtDate(g.received_date)})</span>)}</p>}
                </Section>
                <Section tone="slate" title="Milestones" right={(() => { const late = d.milestones.filter(m => m.status === 'LATE').length; return late ? <span className="text-rose-700">{late} late</span> : null; })()}>
                    {d.milestones.some(replan) && (
                        <p className="px-3 py-1.5 text-xs text-amber-800 bg-amber-50 border-b border-amber-200">
                            {d.milestones.filter(replan).length} milestone{d.milestones.filter(replan).length === 1 ? ' was' : 's were'} planned by hand and no longer match{d.milestones.filter(replan).length === 1 ? 'es' : ''} the ship date ({fmtDate(d.ship_date)}).{' '}
                            <L to={`/v3/planning/orders/${d.order_id}?tab=MILESTONES`} k="planning.milestones">Re-plan on the Milestones tab →</L>
                        </p>
                    )}
                    <table className="w-full text-sm">
                        <thead className={`${TONE.slate.head} text-left`}><tr><th className={TH}>Milestone</th><th className={`${TH} text-right`}>Plan · done</th><th className={`${TH} text-right`}>Status</th></tr></thead>
                        <tbody>{d.milestones.map(m => (
                            <tr key={m.code} className="border-t border-slate-100">
                                <td className="px-3 py-1.5">{m.name}</td>
                                <td className="px-3 py-1.5 text-xs text-right whitespace-nowrap">plan {fmtDate(m.planned)}{m.actual ? ` · done ${fmtDate(m.actual)}` : ''}{replan(m) && <span className="block text-[11px] text-amber-700">set by hand · ship date gives {fmtDate(m.derived_planned)}</span>}</td>
                                <td className={`px-3 py-1.5 text-xs text-right ${MS_CLS[m.status] || ''}`}>{lower(m.status)}{m.days_late ? ` (${m.days_late}d)` : ''}</td>
                            </tr>
                        ))}</tbody>
                        <tfoot className={`${TONE.slate.foot} border-t-2 font-bold text-xs`}><tr>
                            <td className="px-3 py-2">Total · {d.milestones.length}</td>
                            <td className="px-3 py-2 text-right" colSpan={2}>{['DONE', 'DONE_LATE', 'LATE', 'DUE', 'UPCOMING'].map(st => [st, d.milestones.filter(m => m.status === st).length]).filter(([, n]) => n).map(([st, n]) => <span key={st} className={`ml-2 ${MS_CLS[st]}`}>{n} {lower(st)}</span>)}</td>
                        </tr></tfoot>
                    </table>
                </Section>
                {/* hidden while material issue is switched off (16 Oct 2026) */}
                {!(me.hidden || []).includes('issue.materialIssue') && (
                <Section tone="sky" title="Material issue" right={`${d.issues.length} slip${d.issues.length === 1 ? '' : 's'}`} subtitle={d.issues.length ? 'tap a batch for its slips' : null}>
                    {!d.issues.length ? <p className="px-4 py-3 text-sm text-slate-500">Nothing issued yet.</p> : <IssueSummary issues={d.issues} L={L} />}
                </Section>
                )}
            </div>

            {/* Batches × stages (27 Oct 2026) — replaces the stage status chips: done / total per stage, line, rework,
                stuck, and the rolls / sizes of each stage on tap. */}
            <BatchStages orderId={id} can={can} />
        </div>
    );
}
