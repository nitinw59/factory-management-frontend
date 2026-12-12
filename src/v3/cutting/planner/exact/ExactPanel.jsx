// The best-plan search on the suggest panel (cutting planner, engine rework phase 5a, 12 Dec 2026; owner: "build 5a, most
// garments first"). When the reserved fabric is short, the planner can run the exact search on this PC (a Web Worker —
// exact.worker.js / exactSearch.js): every marker set within the limits, proven best by the owner's ranking — the most
// garments, then the order's proportions, then the least waste. The plan found goes through the same steps as an engine
// option: Choose → CAD's marker lengths → the roll plan on the server → Use this plan.
import { useEffect, useRef, useState } from 'react';
import { Check, Map as MapIcon, Square, Target } from 'lucide-react';
import { PrimaryButton, SecondaryButton } from '../../../components/ui';
import { fmt } from '../../cutShared';

const SLOTS = [
    { id: 'urgent', label: 'Urgent — stop after 1 hour', ms: 3600e3 },
    { id: 'full', label: 'Full — stop after 5 hours', ms: 5 * 3600e3 },
];
const laysOf = (p, max) => { const k = Math.max(1, Math.ceil(p / max)); const base = Math.floor(p / k); const extra = p % k; return [...new Array(extra).fill(base + 1), ...new Array(k - extra).fill(base)]; };
const mmss = (ms) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60; return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`; };

// the search's plan as an option for the screen (the same rows an engine option has)
export function optionOfPlan(plan, inp, sizes, colourId) {
    const W = Object.fromEntries((inp.widths || []).map(w => [w.group, w]));
    const nm = Object.fromEntries(sizes.map(s => [s.id, s.name]));
    const text = (ratio) => Object.entries(ratio).map(([s, k]) => `${nm[s] || s}×${k}`).join(' ');
    const row = (m, plies, eb) => {
        const w = W[m.group];
        return { garment_colour_id: colourId, ratio: m.ratio, plies, pieces: m.pieces, end_bit: eb, no_cad: eb && Object.keys(m.ratio).length === 1, group: m.group,
            marker_width: w && w.width ? w.width : null, marker_width_unit: w && w.width ? w.width_unit : null, width_label: w && w.width ? w.label : null,
            est_in: Math.round(inp.cons_in * m.pieces * 100) / 100, ratio_text: text(m.ratio), notes: eb ? 'End-bit lay — spread from the roll ends' : null,
            marker_length_in: null, length_source: 'TYPED', suggested: true };
    };
    return {
        exact: true, garments: plan.garments, planned: plan.planned, below_order: true,
        rows: [...plan.markers.flatMap(m => laysOf(m.plies, inp.limits.max_plies).map(p => row(m, p, false))), ...plan.end_bits.map(e => row(e, e.plies, true))],
    };
}

export default function ExactPanel({ res, sizes, colourId, markersOf, onChoose, onMap }) {
    const inp = res.exact_input;
    const [slot, setSlot] = useState('urgent');
    const [state, setState] = useState('idle');   // idle | running | done | error
    const [text, setText] = useState('');
    const [best, setBest] = useState(null);
    const [result, setResult] = useState(null);
    const [err, setErr] = useState('');
    const [started, setStarted] = useState(0);
    const [tick, setTick] = useState(0);
    const worker = useRef(null);
    const wasteCount = useRef(null);   // the least-waste step's count so far — kept on a plan the planner stops
    const stop = () => { if (worker.current) { worker.current.terminate(); worker.current = null; } };
    useEffect(() => stop, []);
    // a new suggestion (or another colour) — the search was for the old one
    useEffect(() => { stop(); setState('idle'); setBest(null); setResult(null); setErr(''); setText(''); }, [res]);
    useEffect(() => {
        if (state !== 'running') return undefined;
        const t = setInterval(() => setTick(x => x + 1), 1000);
        // closing the tab ends the search — ask first
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => { clearInterval(t); window.removeEventListener('beforeunload', warn); };
    }, [state]);

    if (!inp) return res.exact_note ? <p className="text-xs text-slate-500 mb-2">{res.exact_note}</p> : null;

    const go = () => {
        stop(); setBest(null); setResult(null); setErr(''); setText('Loading the solver…'); wasteCount.current = null;
        const w = new Worker(new URL('./exact.worker.js', import.meta.url));
        worker.current = w;
        w.onmessage = (e) => {
            const m = e.data || {};
            if (m.type === 'progress') { setText(m.text); if (m.sets != null) wasteCount.current = { checked: m.checked, sets: m.sets }; }
            else if (m.type === 'best') setBest(m.plan);
            else if (m.type === 'done') { setResult(m.result); setState('done'); stop(); }
            else if (m.type === 'error') { setErr(m.message); setState('error'); stop(); }
        };
        w.onerror = (e) => { setErr(e.message || 'The search stopped with an error.'); setState('error'); stop(); };
        w.postMessage({ input: inp, budgetMs: (SLOTS.find(s => s.id === slot) || SLOTS[0]).ms, base: process.env.PUBLIC_URL || '' });
        setStarted(Date.now()); setState('running');
    };
    const halt = () => {
        stop();
        const wc = wasteCount.current || {};
        setResult(best ? { ...best, proven: false, proof: { ...(best.proof || {}), waste: false }, waste_checked: wc.checked ?? best.waste_checked, waste_sets: wc.sets ?? best.waste_sets, why_not_proven: ['stopped by the planner'], seconds: Math.round((Date.now() - started) / 100) / 10 } : { none: true, why_not_proven: ['stopped by the planner'] });
        setState('done');
    };

    const plan = state === 'done' && result && !result.none ? result : null;
    const o = plan ? optionOfPlan(plan, inp, sizes, colourId) : null;
    const eng = inp.engine;
    const u = (x) => fmt((x || 0) * inp.per, 2);
    return (
        <div className="rounded-lg border-2 border-emerald-300 bg-emerald-50/40 p-3 mb-3">
            <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                    <div className="text-sm font-black text-emerald-900 flex items-center gap-1.5"><Target size={15} /> Best possible plan — the most garments the rolls can cut</div>
                    <p className="text-xs text-slate-600 mt-0.5">The options below are the quick engine's. This checks every marker set within your limits on this PC and proves the best: the most garments first, then every size as close to the order's proportions as it can be, then the least waste. Usually under a minute; with the wider-roll allowance the least-waste step can take much longer — Stop keeps the best found so far.</p>
                </div>
                {state !== 'running' ? (
                    <>
                        <select className="px-2 py-1 text-sm border border-slate-300 rounded bg-white" value={slot} onChange={e => setSlot(e.target.value)} title="The search stops itself after this, with the best plan it has">
                            {SLOTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                        <PrimaryButton onClick={go}><Target size={14} /> {state === 'done' ? 'Search again' : 'Find the best plan'}</PrimaryButton>
                    </>
                ) : (
                    <SecondaryButton onClick={halt} title="Stop and keep the best plan found so far"><Square size={13} /> Stop</SecondaryButton>
                )}
            </div>
            {state === 'running' && (
                <div className="mt-2 text-sm text-slate-700" data-tick={tick}>
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse mr-2" />
                    {text} <span className="text-slate-400">· {mmss(Date.now() - started)}</span>
                    {best && <div className="text-xs text-slate-600 mt-1">Best so far: {fmt(best.garments, 0)} garments · every size at least {best.share_pct} % of its order{best.proof && best.proof.garments && best.proof.share ? ' — proven the most garments, sizes proven; now looking for less waste' : ''}</div>}
                    <div className="text-[11px] text-slate-400 mt-1">Keep this tab open — closing it stops the search.</div>
                </div>
            )}
            {state === 'error' && <p className="mt-2 text-sm rounded bg-rose-50 border border-rose-200 text-rose-900 px-3 py-1.5">The search could not run: {err}</p>}
            {state === 'done' && result && result.none && (
                <p className="mt-2 text-sm rounded bg-amber-50 border border-amber-300 text-amber-900 px-3 py-1.5">No plan found within these limits{result.why_not_proven && result.why_not_proven.length ? ` (${result.why_not_proven.join('; ')})` : ''}. Ease the limits (more CAD markers, pieces a marker) and suggest again.</p>
            )}
            {plan && o && (
                <div className="mt-3 bg-white border border-emerald-200 rounded-lg p-3">
                    <div className="flex flex-wrap items-baseline gap-2 mb-1.5">
                        {plan.proven
                            ? <span className="text-xs font-bold rounded px-2 py-0.5 bg-emerald-600 text-white" title="No plan within your limits cuts more garments, or as many with every size closer to the order, or as many with less waste">Proven best</span>
                            : plan.proof && plan.proof.garments && plan.proof.share
                            ? <span className="text-xs font-bold rounded px-2 py-0.5 bg-emerald-100 text-emerald-900" title={`No plan within your limits cuts more garments, or as many with every size closer to the order. Less waste may be possible: ${(plan.why_not_proven || []).join('; ')}`}>Proven the most garments and sizes · least waste of {plan.waste_sets ? `${fmt(plan.waste_checked || 0, 0)} of ${fmt(plan.waste_sets, 0)}` : 'the'} marker sets checked</span>
                            : <span className="text-xs font-bold rounded px-2 py-0.5 bg-amber-100 text-amber-900" title={(plan.why_not_proven || []).join('; ')}>Best found — not proven{plan.why_not_proven && plan.why_not_proven.length ? `: ${plan.why_not_proven.join('; ')}` : ''}</span>}
                        <span className="text-xs text-slate-500">{markersOf(o.rows).filter(m => m.lays.some(r => !r.no_cad)).length} CAD marker(s) · {o.rows.length} lay(s){plan.seconds != null ? ` · searched in ${plan.seconds < 60 ? `${fmt(plan.seconds, 0)} s` : mmss(plan.seconds * 1000)}` : ''}</span>
                    </div>
                    <div className="rounded-md bg-emerald-700 text-white px-2.5 py-1.5 mb-2 flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-lg font-black leading-tight">{fmt(plan.garments, 0)} garments<span className="text-xs font-semibold"> · every size at least {plan.share_pct} % of its order</span></span>
                        {eng && <span className="text-xs text-emerald-100">quick option 1: {fmt(eng.garments, 0)}{eng.share_pct != null ? ` at ${eng.share_pct} %` : ''}{plan.garments !== eng.garments ? ` (${plan.garments > eng.garments ? '+' : ''}${plan.garments - eng.garments})` : ''}</span>}
                    </div>
                    <div className="text-[11px] text-slate-600 mb-1.5" title="Planned of what is still to plan, per size">{sizes.filter(sz => res.remaining[sz.id]?.aim).map(sz => `${sz.name} ${plan.planned[sz.id] || 0}/${res.remaining[sz.id].aim}`).join(' · ')}</div>
                    <ul className="text-sm text-slate-800 space-y-1 mb-2">
                        {markersOf(o.rows).map((m, j) => (
                            <li key={m.key} className="flex gap-2">
                                <span className="shrink-0 w-5 h-5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-black flex items-center justify-center">{String.fromCharCode(65 + j)}</span>
                                <span>
                                    <span className="font-semibold">{m.text}</span> <span className="text-slate-400 text-xs">{m.est_in ? `≈ ${fmt(m.est_in, 1)} in` : ''}</span>
                                    <span className="block text-xs text-slate-600">
                                        {m.lays.filter(r => !r.end_bit).length > 0 && <>{m.lays.filter(r => !r.end_bit).length === 1 ? `1 lay × ${m.lays.find(r => !r.end_bit).plies}` : `${m.lays.filter(r => !r.end_bit).length} lays × ${[...new Set(m.lays.filter(r => !r.end_bit).map(r => r.plies))].join(' / ')}`} plies</>}
                                        {m.lays.filter(r => r.end_bit).map((r, k) => <span key={k} className="ml-1 font-semibold text-violet-700" title="Spread from what is left on the rolls — never a fresh roll">{m.lays.some(x => !x.end_bit) ? '+ ' : ''}end-bit lay × {r.plies}{r.width_label ? ` on ${r.width_label}` : ''}</span>)}
                                    </span>
                                    {(() => { const ws = [...new Set(m.lays.filter(r => !r.end_bit).map(r => r.width_label).filter(Boolean))]; return ws.length > 0 && <span className="block text-xs text-slate-500" title="The roll width CAD makes the marker for">for {ws.join(' + ')}</span>; })()}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <div className="text-xs mb-2 rounded bg-slate-50 px-2 py-1">
                        {plan.rolls.used} of {plan.rolls.total} rolls · <span className={plan.rolls.waste_in ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>waste ≈ {u(plan.rolls.waste_in)} {inp.uom}</span>
                        {' · '}end bits ≈ {u(plan.rolls.ends_in)} {inp.uom}{plan.rolls.part_in ? ` · part rolls back ≈ ${u(plan.rolls.part_in)} ${inp.uom}` : ''}{plan.rolls.idle_in ? ` · old end bits not used ≈ ${u(plan.rolls.idle_in)} ${inp.uom}` : ''}
                        <span className="text-slate-400"> (on the estimated lengths — the roll plan is worked out again on CAD's)</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <PrimaryButton onClick={() => onChoose(o)}><Check size={14} /> Choose</PrimaryButton>
                        <button type="button" onClick={() => onMap(o)} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline" title="On the estimated lengths (pieces × the consumption a piece)"><MapIcon size={14} /> Roll map ≈</button>
                    </div>
                </div>
            )}
        </div>
    );
}
