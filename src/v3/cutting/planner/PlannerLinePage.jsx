// The cutting planner's sandbox for one order line (11 Dec 2026, migrations 118 + 119; backend
// controllers/v3/cutPlannerController.js, arithmetic plannerMath.js — a mirror of the server's). Versions of the plan side by
// side: each has a band (under / over % against the order, for all colours or one colour) and lays per garment colour — a
// marker (size ratio, length) and plies. The balance shows, per colour × size, what is already cut / on batches + this plan
// against the band; the fabric it needs against the order's reserved fabric (at cutting + reserved in the store).
// The marker length is not known while planning: CAD makes the marker after the plan and its length is entered then; until
// it is, the length is pieces × the average consumption a piece the planner enters per colour, shown as "≈".
// Roll check: the reserved rolls spread whole plies, no joins — waste (end bits shorter than the usable end bit), usable end
// bits, rolls short. "Suggest" asks the engine for up to three plans within the planner's limits, by default the least end
// bits (it may add an end-bit lay that takes only what is left on the rolls); it refuses a colour with no reserved fabric.
// Send → the cutting manager approves or returns it with a reason; new cut batches start from the approved lays.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Wand2, Copy, FilePlus2, Send, Undo2, Check, X, GitCompare, History, Eye, Map as MapIcon, Ruler, RefreshCw, Layers } from 'lucide-react';
import { cuttingApi } from '../../api/cuttingApi';
import { rollChecksApi } from '../../api/rollChecksApi';
import { apiError } from '../../api/mastersApi';
import { PageHeader, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../../components/ui';
import { Section, TONE } from '../../components/Section';
import { fmtDate } from '../../salesOrders/SalesOrderStatusBadge';
import { fmt } from '../cutShared';
import { evaluate, piecesOf, lengthFor, layFabricIn, consInOf, minEndBitIn, isEndBitLay, widthGroupList, LEN_PER_IN } from './plannerMath';
import { StageBadge, lenText } from './plannerShared';
import RollMap from './RollMap';
import RollList from './RollList';
import ExactPanel from './exact/ExactPanel';

let uid = 0;
const key = () => `k${++uid}`;
const EDITABLE = ['DRAFT', 'RETURNED'];
const num = (v) => (v === '' || v == null ? 0 : Number(v));
const dt = (v) => (v ? `${fmtDate(v)} ${new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : '');

const toDraft = (v) => ({
    name: v.name || '', under_pct: String(v.under_pct ?? 0), over_pct: String(v.over_pct ?? 0), notes: v.notes || '',
    colour_bands: Object.fromEntries(Object.entries(v.colour_bands || {}).map(([c, b]) => [c, { under_pct: b.under_pct ?? '', over_pct: b.over_pct ?? '' }])),
    consumption: Object.fromEntries(Object.entries(v.consumption || {}).map(([c, n]) => [c, String(n)])),
    extra_width_in: String(v.extra_width_in ?? 0), ticket_minus_pct: String(v.ticket_minus_pct ?? 0),
    lays: v.lays.map(l => ({ ...l, key: key(), plies: String(l.plies), marker_length_in: String(l.marker_length_in ?? ''),
        marker_width: l.marker_width ? String(l.marker_width) : '', marker_width_unit: l.marker_width_unit || '', ratio: { ...l.ratio } })),
});
// a suggestion's lays grouped by marker (same ratio = one CAD marker), in the order they come
const markersOf = (rows) => {
    const out = [];
    for (const r of rows) {
        const k = Object.keys(r.ratio).sort().map(x => `${x}:${r.ratio[x]}`).join(' ');
        let m = out.find(x => x.key === k);
        if (!m) { m = { key: k, text: r.ratio_text, est_in: r.est_in, lays: [] }; out.push(m); }
        m.lays.push(r);
    }
    return out;
};
// the CAD markers of a suggestion: one per marker × the width it is spread on (phase 3 — a wider roll needs its own marker)
const widthKey = (r) => (num(r.marker_width) > 0 ? `${num(r.marker_width)} ${r.marker_width_unit || 'in'}` : '');
const cadOf = (rows) => {
    const letters = Object.fromEntries(markersOf(rows).map((m, j) => [m.key, String.fromCharCode(65 + j)]));
    const out = [];
    for (const m of markersOf(rows)) {
        for (const r of m.lays) {
            if (r.no_cad) continue;   // a single-size end-bit lay is cut from the ends without a CAD marker
            const k = `${m.key}@${widthKey(r)}`;
            let c = out.find(x => x.key === k);
            if (!c) { c = { key: k, mkey: m.key, letter: letters[m.key], text: m.text, est_in: m.est_in, width: widthKey(r), width_label: r.width_label || widthKey(r), marker_width: r.marker_width || null, marker_width_unit: r.marker_width_unit || null, lays: [] }; out.push(c); }
            c.lays.push(r);
        }
    }
    return out;
};

const END_BIT_NOTE = 'End-bit lay — spread from the roll ends';   // the note that marks an end-bit lay (plannerMath.isEndBitLay)

const forEval = (draft) => ({
    ...draft,
    consumption: Object.fromEntries(Object.entries(draft.consumption || {}).filter(([, n]) => num(n) > 0).map(([c, n]) => [c, num(n)])),
    extra_width_in: num(draft.extra_width_in), ticket_minus_pct: num(draft.ticket_minus_pct),
    lays: draft.lays.map(l => ({ ...l, plies: num(l.plies), marker_length_in: num(l.marker_length_in),
        marker_width: num(l.marker_width) || null, marker_width_unit: num(l.marker_width) > 0 ? (l.marker_width_unit || 'in') : null, ratio: Object.fromEntries(Object.entries(l.ratio).filter(([, n]) => num(n) > 0).map(([s, n]) => [s, num(n)])) })),
});

export default function PlannerLinePage() {
    const { lineId } = useParams();
    const [params, setParams] = useSearchParams();
    const [d, setD] = useState(null);
    const [selId, setSelId] = useState(null);
    const [draft, setDraft] = useState(null);
    const [dirty, setDirty] = useState(false);
    const [colourId, setColourId] = useState(null);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [showDiscarded, setShowDiscarded] = useState(false);
    const [compareId, setCompareId] = useState('');
    const [showHistory, setShowHistory] = useState(false);

    const pick = useCallback((data, wantId) => {
        setD(data);
        const live = data.versions.filter(v => v.status !== 'DISCARDED');
        const id = (wantId && data.versions.some(v => v.id === String(wantId)) && String(wantId))
            || live.find(v => v.status === 'SUBMITTED')?.id || live.find(v => EDITABLE.includes(v.status))?.id || live.find(v => v.status === 'APPROVED')?.id || live[live.length - 1]?.id || null;
        setSelId(id);
        const v = data.versions.find(x => x.id === id);
        setDraft(v ? toDraft(v) : null);
        setDirty(false);
        setColourId(c => (c && data.colours.some(x => x.id === c) ? c : data.colours[0]?.id || null));
    }, []);
    useEffect(() => {
        cuttingApi.plannerLine(lineId).then(res => pick(res.data, params.get('v'))).catch(err => setError(apiError(err, 'Failed to load the line.')));
    }, [lineId]);   // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const version = d?.versions.find(v => v.id === selId) || null;
    const editable = Boolean(version && d.can.plan && EDITABLE.includes(version.status));
    const ev = useMemo(() => {
        if (!d || !version || !draft) return null;
        return evaluate({ sizes: d.sizes, colours: d.colours, ordered: d.ordered, outside: version.outside }, forEval(draft), d.settings);
    }, [d, version, draft]);

    const run = async (fn, okText, wantId) => {
        setBusy(true); setError(''); setMsg('');
        try {
            const res = await fn();
            pick(res.data, wantId ?? res.data.id ?? selId);
            if (res.data.id) setParams({ v: res.data.id }, { replace: true });
            if (okText) setMsg(okText);
            return true;
        } catch (err) { setError(apiError(err, 'Failed to save.')); return false; }
        finally { setBusy(false); }
    };
    const choose = (id) => {
        if (id === selId) return;
        if (dirty && !window.confirm('Leave this version without saving?')) return;
        const v = d.versions.find(x => x.id === id);
        setSelId(id); setDraft(toDraft(v)); setDirty(false); setCompareId(''); setMsg(''); setError('');
        setParams({ v: id }, { replace: true });
    };
    const change = (fn) => { setDraft(x => fn(x)); setDirty(true); };
    const payload = () => ({
        name: draft.name, under_pct: draft.under_pct, over_pct: draft.over_pct, notes: draft.notes, colour_bands: draft.colour_bands,
        consumption: draft.consumption, extra_width_in: num(draft.extra_width_in), ticket_minus_pct: num(draft.ticket_minus_pct), base_updated_at: version.updated_at,
        lays: draft.lays.map(l => ({ garment_colour_id: l.garment_colour_id, marker_code: l.marker_code || null, ratio: Object.fromEntries(Object.entries(l.ratio).filter(([, n]) => num(n) > 0).map(([s, n]) => [s, num(n)])),
            plies: num(l.plies), marker_length_in: num(l.marker_length_in) || null,
            marker_width: num(l.marker_width) || null, marker_width_unit: num(l.marker_width) > 0 ? (l.marker_width_unit || 'in') : null, length_source: 'TYPED', suggested: Boolean(l.suggested), notes: l.notes || null,
            end_roll_ids: isEndBitLay(l) && Array.isArray(l.end_roll_ids) && l.end_roll_ids.length ? l.end_roll_ids : null })),
    });
    const save = () => run(() => cuttingApi.saveVersion(selId, payload()), 'Saved.');
    // the rolls again (widths and shade bands the store / cutting entered) and the roll check requests — the draft on screen stays
    const refreshRolls = async (okText) => {
        try {
            const res = await cuttingApi.plannerLine(lineId);
            setD(prev => ({ ...prev, colours: res.data.colours, roll_checks: res.data.roll_checks, settings: res.data.settings }));
            if (okText) setMsg(okText);
        } catch (err) { setError(apiError(err, 'Failed to load the rolls.')); }
    };

    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    const { line } = d;
    const shown = d.versions.filter(v => showDiscarded || v.status !== 'DISCARDED');
    const sizes = d.sizes.filter(s => s.on_order || (draft?.lays || []).some(l => num(l.ratio[s.id]) > 0));
    const orderedTotal = Object.values(d.ordered).reduce((t, row) => t + Object.values(row).reduce((a, n) => a + n, 0), 0);

    return (
        <div>
            <PageHeader title={`${line.order_no} · line ${line.line_no} · ${line.style_code}`}
                subtitle={`${line.customer_name} · ${line.style_name} · ${fmt(orderedTotal, 0)} ordered${line.ship_date ? ` · ship ${fmtDate(line.ship_date)}` : ''} · order cut allowance ${d.allowance_pct}%`} />
            <ErrorBox text={error} />
            {msg && <p className="mb-3 text-sm rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2">{msg}</p>}

            {/* Versions */}
            <div className="flex flex-wrap items-center gap-2 mb-4">
                {shown.map(v => (
                    <button key={v.id} type="button" onClick={() => choose(v.id)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm ${v.id === selId ? 'bg-white border-indigo-500 ring-2 ring-indigo-200' : 'bg-white border-slate-200 hover:border-indigo-300'}`}>
                        <span className="font-bold">v{v.version_no}</span><span className="text-slate-600 max-w-[10rem] truncate">{v.name}</span><StageBadge status={v.status} />
                    </button>
                ))}
                {d.can.plan && (
                    <>
                        <SecondaryButton disabled={busy} onClick={() => run(() => cuttingApi.newVersion(lineId, {}), 'New version started.')}><FilePlus2 size={14} /> New version</SecondaryButton>
                        {version && <SecondaryButton disabled={busy} onClick={() => run(() => cuttingApi.newVersion(lineId, { copy_from: version.id }), `Copied v${version.version_no}.`)}><Copy size={14} /> Copy v{version.version_no}</SecondaryButton>}
                    </>
                )}
                {d.versions.some(v => v.status === 'DISCARDED') && (
                    <label className="ml-auto text-xs text-slate-500 flex items-center gap-1"><input type="checkbox" checked={showDiscarded} onChange={e => setShowDiscarded(e.target.checked)} /> show discarded</label>
                )}
            </div>

            {!version && (
                <Section title="No plan yet" tone="slate">
                    <p className="p-4 text-sm text-slate-600">{d.can.plan ? 'Start a version: it is your sandbox — try markers and plies, let the engine suggest, compare versions, then send one to the cutting manager.' : 'The cutting planner has not started a plan for this line.'}</p>
                </Section>
            )}

            {version && draft && ev && (
                <>
                    <VersionHead version={version} draft={draft} editable={editable} change={change} settings={d.settings} />
                    <Decision version={version} d={d} busy={busy} run={run} />
                    <RollChecks d={d} ev={ev} refreshRolls={refreshRolls} setError={setError} />
                    <Balance d={d} sizes={sizes} ev={ev} draft={draft} editable={editable} change={change} colourId={colourId} setColourId={setColourId} />
                    {colourId && (
                        <ColourLays d={d} sizes={sizes} colourId={colourId} draft={draft} editable={editable} change={change} version={version} ev={ev} busy={busy} setError={setError} />
                    )}
                    <Flags ev={ev} />
                    <Actions d={d} version={version} ev={ev} editable={editable} dirty={dirty} busy={busy} run={run} save={save} unchecked={uncheckedOf(ev)} />
                    <Compare d={d} version={version} ev={ev} compareId={compareId} setCompareId={setCompareId} />
                    <Section title="History" tone="slate" right={<button type="button" onClick={() => setShowHistory(!showHistory)} className="text-indigo-700 hover:underline inline-flex items-center gap-1"><History size={12} />{showHistory ? 'Hide' : `Show (${d.history.length})`}</button>}>
                        {showHistory && (
                            <table className="w-full text-sm">
                                <tbody className="divide-y divide-slate-100">
                                    {d.history.map((h, i) => (
                                        <tr key={i}><td className="px-4 py-1.5 whitespace-nowrap text-slate-500">{dt(h.created_at)}</td><td className="px-3 py-1.5 whitespace-nowrap">{h.version_no ? `v${h.version_no}` : ''}</td>
                                            <td className="px-3 py-1.5 font-semibold">{h.action}</td><td className="px-3 py-1.5 text-slate-600">{(h.detail?.summary || []).join(' · ')}</td><td className="px-3 py-1.5 text-slate-500">{h.user_name}</td></tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </Section>
                </>
            )}
        </div>
    );
}

function VersionHead({ version, draft, editable, change, settings }) {
    return (
        <Section title={`Version ${version.version_no}`} tone="indigo" subtitle={`${version.based_on_no ? `copied from v${version.based_on_no} · ` : ''}started ${dt(version.created_at)} by ${version.created_by_name || '—'}${version.updated_by_name ? ` · saved ${dt(version.updated_at)} by ${version.updated_by_name}` : ''}`}
            right={<StageBadge status={version.status} />}>
            <div className="p-4 grid grid-cols-12 gap-4 items-end">
                <label className="col-span-3 text-xs font-semibold text-slate-500">Name
                    <input className={`${inputCls} mt-1`} disabled={!editable} value={draft.name} maxLength={60} onChange={e => change(x => ({ ...x, name: e.target.value }))} />
                </label>
                <label className="col-span-2 text-xs font-semibold text-slate-500">Under the order, at most (%)
                    <input className={`${inputCls} mt-1`} disabled={!editable} inputMode="decimal" value={draft.under_pct} onChange={e => change(x => ({ ...x, under_pct: e.target.value }))} />
                </label>
                <label className="col-span-2 text-xs font-semibold text-slate-500">Over the order, at most (%)
                    <input className={`${inputCls} mt-1`} disabled={!editable} inputMode="decimal" value={draft.over_pct} onChange={e => change(x => ({ ...x, over_pct: e.target.value }))} />
                </label>
                <label className="col-span-1 text-xs font-semibold text-slate-500" title="The rolls are planned this % shorter than their ticket length (end bits as measured). Usually 0.">Ticket minus (%)
                    <input className={`${inputCls} mt-1`} disabled={!editable} inputMode="decimal" value={draft.ticket_minus_pct}
                        onChange={e => change(x => ({ ...x, ticket_minus_pct: e.target.value.replace(/[^0-9.]/g, '') }))} />
                </label>
                <label className="col-span-1 text-xs font-semibold text-slate-500" title="A marker may be spread on a roll up to this many inches wider than the width it is made for. 0 = its own width only. Asked again when you run Suggest.">Wider roll (in)
                    <input className={`${inputCls} mt-1`} disabled={!editable} inputMode="decimal" value={draft.extra_width_in}
                        onChange={e => change(x => ({ ...x, extra_width_in: e.target.value.replace(/[^0-9.]/g, '') }))} />
                </label>
                <label className="col-span-3 text-xs font-semibold text-slate-500">Notes
                    <input className={`${inputCls} mt-1`} disabled={!editable} value={draft.notes} maxLength={2000} onChange={e => change(x => ({ ...x, notes: e.target.value }))} placeholder="for CAD and the cutting manager" />
                </label>
                <p className="col-span-12 text-xs text-slate-500 -mt-2">The band per size: at least ordered − under %, at most ordered + over %. A colour can have its own band in the balance below. A ply is CAD's marker length + the factory end loss ({settings.end_loss_cm ?? 3} cm). An end shorter than one garment (the consumption a piece + the end loss) is waste; a longer one is a usable end bit — a single piece or a single size can be cut from it.{num(draft.ticket_minus_pct) > 0 ? ` Rolls are planned ${num(draft.ticket_minus_pct)} % under their ticket length.` : ''}{num(draft.extra_width_in) > 0 ? ` A marker may go on a roll up to ${num(draft.extra_width_in)} in wider.` : ''}</p>
            </div>
        </Section>
    );
}

function Decision({ version, d, busy, run }) {
    const v = version;
    const below = v.below_order || [];
    if (!v.submit_note && !v.decision_note && !below.length && v.status !== 'SUBMITTED') return null;
    return (
        <div className="mb-6 space-y-2">
            {v.status === 'SUBMITTED' && <p className="text-sm rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">Sent to the cutting manager {dt(v.submitted_at)} by {v.submitted_by_name || '—'}.{v.submit_note ? <> Note: <b>{v.submit_note}</b></> : ''}</p>}
            {v.status !== 'SUBMITTED' && v.submit_note && <p className="text-sm text-slate-600 px-1">Planner's note when sent: <b>{v.submit_note}</b></p>}
            {v.status === 'RETURNED' && <p className="text-sm rounded-lg bg-rose-50 border border-rose-200 text-rose-900 px-3 py-2">Sent back {dt(v.decided_at)} by {v.decided_by_name || '—'}: <b>{v.decision_note}</b></p>}
            {['APPROVED', 'SUPERSEDED'].includes(v.status) && <p className="text-sm rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-2">Approved {dt(v.decided_at)} by {v.decided_by_name || '—'}{v.decision_note ? <>: {v.decision_note}</> : ''}.</p>}
            {below.length > 0 && (
                <div className="text-sm rounded-lg bg-rose-50 border border-rose-200 text-rose-900 px-3 py-2 flex flex-wrap items-center gap-3">
                    <span><b>Below the order:</b> {below.map(x => `${x.colour} ${x.size} ${x.planned} of ${x.ordered}`).join(' · ')}.</span>
                    {v.below_ack_at ? <span className="text-rose-700">Seen by {v.below_ack_by_name} {dt(v.below_ack_at)}.</span>
                        : d.can.acknowledge ? <SecondaryButton disabled={busy} onClick={() => run(() => cuttingApi.versionAction(v.id, 'acknowledge'), 'Marked seen.')}><Eye size={14} /> Mark seen</SecondaryButton>
                            : <span className="text-rose-700">Waiting for the merchandiser to see it.</span>}
                </div>
            )}
        </div>
    );
}

const STATE_CLS = { OK: 'text-emerald-700', SHORT: 'text-rose-700 font-bold', OVER: 'text-amber-700 font-bold' };

function Balance({ d, sizes, ev, draft, editable, change, colourId, setColourId }) {
    const setBand = (cid, k, v) => change(x => ({ ...x, colour_bands: { ...x.colour_bands, [cid]: { ...(x.colour_bands[cid] || {}), [k]: v } } }));
    const tot = ev.totals;
    const fabricTot = ev.colours.reduce((t, c) => {
        if (c.fabric.need == null) return t;
        const u = c.fabric.uom;
        t[u] = t[u] || { need: 0, at: 0, store: 0, waste: 0, ends: 0 };
        t[u].need += c.fabric.need; t[u].at += Number(c.fabric.at_cutting) || 0; t[u].store += Number(c.fabric.in_store) || 0;
        t[u].waste += c.fabric.fit?.waste || 0; t[u].ends += c.fabric.fit?.ends || 0;
        return t;
    }, {});
    return (
        <Section title="Balance" tone="emerald" subtitle="per size: cut / on batches + this plan = total, against the band (low–high) · fabric: the order's reserved rolls, spread whole plies · pick a colour to plan its lays">
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className={TONE.emerald.head}>
                        <tr className="text-xs uppercase tracking-wide">
                            <th className="px-4 py-2 text-left">Colour</th>
                            <th className="px-2 py-2 text-left">Band</th>
                            {sizes.map(s => <th key={s.id} className="px-2 py-2 text-right">{s.name}</th>)}
                            <th className="px-3 py-2 text-right">Total</th>
                            <th className="px-3 py-2 text-right">Lays</th>
                            <th className="px-3 py-2 text-right">Fabric needed</th>
                            <th className="px-3 py-2 text-right">At cutting</th>
                            <th className="px-3 py-2 text-right">Reserved in store</th>
                            <th className="px-3 py-2 text-right">Waste · end bits</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {ev.colours.map(c => {
                            const col = d.colours.find(x => x.id === c.colour_id);
                            const own = draft.colour_bands[c.colour_id] || {};
                            const sel = c.colour_id === colourId;
                            const t = c.totals;
                            return (
                                <tr key={c.colour_id} onClick={(e) => { if (!e.target.closest('input')) setColourId(c.colour_id); }}
                                    className={`cursor-pointer align-top ${sel ? 'bg-indigo-50/70' : 'hover:bg-slate-50'}`}>
                                    <td className="px-4 py-2">
                                        <div className={`font-semibold ${sel ? 'text-indigo-800' : 'text-slate-800'}`}>{c.name}</div>
                                        <div className="text-[11px] text-slate-400">{col?.fabric_label || 'no shell fabric on the BOM'}</div>
                                    </td>
                                    <td className="px-2 py-2 whitespace-nowrap">
                                        {editable ? (
                                            <div className="flex items-center gap-1 text-xs text-slate-500" title="Leave blank to use the version's band">
                                                −<input className="w-11 px-1 py-0.5 border border-slate-300 rounded text-right" value={own.under_pct ?? ''} placeholder={String(draft.under_pct || 0)} onChange={e => setBand(c.colour_id, 'under_pct', e.target.value)} />
                                                +<input className="w-11 px-1 py-0.5 border border-slate-300 rounded text-right" value={own.over_pct ?? ''} placeholder={String(draft.over_pct || 0)} onChange={e => setBand(c.colour_id, 'over_pct', e.target.value)} />%
                                            </div>
                                        ) : <span className={`text-xs ${c.own_band ? 'font-bold text-indigo-700' : 'text-slate-500'}`}>−{c.under_pct} / +{c.over_pct}%</span>}
                                    </td>
                                    {sizes.map(s => {
                                        const x = c.cells[s.id];
                                        if (!x) return <td key={s.id} className="px-2 py-2 text-right text-slate-300">—</td>;
                                        return (
                                            <td key={s.id} className="px-2 py-2 text-right whitespace-nowrap" title={`ordered ${x.ordered} · band ${x.lo}–${x.hi} · cut / on batches ${x.outside} · this plan ${x.planned}`}>
                                                <div className={STATE_CLS[x.state]}>{fmt(x.total, 0)}{x.short ? ` −${x.short}` : x.over ? ` +${x.over}` : ''}</div>
                                                <div className="text-[11px] text-slate-400">{x.lo === x.hi ? x.lo : `${x.lo}–${x.hi}`}</div>
                                            </td>
                                        );
                                    })}
                                    <td className="px-3 py-2 text-right whitespace-nowrap">
                                        <div className={t.short ? STATE_CLS.SHORT : t.over ? STATE_CLS.OVER : STATE_CLS.OK}>{fmt(t.total, 0)}</div>
                                        <div className="text-[11px] text-slate-400">of {fmt(t.ordered, 0)}</div>
                                    </td>
                                    <td className="px-3 py-2 text-right">{c.lays}<div className="text-[11px] text-slate-400">{fmt(c.plies, 0)} plies</div></td>
                                    <td className={`px-3 py-2 text-right whitespace-nowrap ${c.fabric.over_all ? 'text-rose-700 font-bold' : c.fabric.over_cutting ? 'text-amber-700 font-semibold' : ''}`}>{c.fabric.need != null ? `${c.fabric.estimated ? '≈ ' : ''}${fmt(c.fabric.need, 2)} ${c.fabric.uom}` : '—'}{c.fabric.unknown > 0 && <div className="text-[11px] font-normal text-slate-400">{c.fabric.unknown} lay{c.fabric.unknown === 1 ? '' : 's'} without a length</div>}</td>
                                    <td className="px-3 py-2 text-right whitespace-nowrap">{c.fabric.at_cutting != null ? `${fmt(c.fabric.at_cutting, 2)} ${c.fabric.uom}` : '—'}</td>
                                    <td className={`px-3 py-2 text-right whitespace-nowrap ${c.fabric.not_reserved ? 'text-rose-700 font-bold' : ''}`}>{c.fabric.in_store != null ? `${fmt(c.fabric.in_store, 2)} ${c.fabric.uom}` : '—'}{c.fabric.not_reserved && <div className="text-[11px]">not reserved</div>}</td>
                                    <td className="px-3 py-2 text-right whitespace-nowrap">{c.fabric.fit ? <><span className={c.fabric.fit.waste ? 'text-rose-700 font-semibold' : 'text-emerald-700'}>{fmt(c.fabric.fit.waste, 2)}</span> · {fmt(c.fabric.fit.ends, 2)} {c.fabric.uom}{c.fabric.fit.short_plies > 0 && <div className="text-[11px] text-rose-700 font-semibold">{c.fabric.fit.short_plies} plies short</div>}</> : '—'}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot className={`${TONE.emerald.foot} border-t font-semibold`}>
                        <tr>
                            <td className="px-4 py-2" colSpan={2}>All colours</td>
                            {sizes.map(s => {
                                const t = ev.colours.reduce((a, c) => { const x = c.cells[s.id]; if (x) { a.total += x.total; a.lo += x.lo; a.hi += x.hi; a.short += x.short; a.over += x.over; } return a; }, { total: 0, lo: 0, hi: 0, short: 0, over: 0 });
                                return <td key={s.id} className="px-2 py-2 text-right whitespace-nowrap"><div className={t.short ? STATE_CLS.SHORT : t.over ? STATE_CLS.OVER : ''}>{fmt(t.total, 0)}</div><div className="text-[11px] text-slate-400 font-normal">{t.lo}–{t.hi}</div></td>;
                            })}
                            <td className="px-3 py-2 text-right"><div>{fmt(tot.total, 0)}</div><div className="text-[11px] text-slate-400 font-normal">of {fmt(tot.ordered, 0)}</div></td>
                            <td className="px-3 py-2 text-right">{tot.lays}<div className="text-[11px] text-slate-400 font-normal">{tot.markers} marker{tot.markers === 1 ? '' : 's'}</div></td>
                            <td className="px-3 py-2 text-right" colSpan={3}>{Object.entries(fabricTot).map(([u, f]) => `${ev.colours.some(c => c.fabric.estimated) ? '≈ ' : ''}${fmt(f.need, 2)} of ${fmt(f.at, 2)} + ${fmt(f.store, 2)} ${u}`).join(' · ') || '—'}</td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">{Object.entries(fabricTot).map(([u, f]) => `${fmt(f.waste, 2)} · ${fmt(f.ends, 2)} ${u}`).join(' · ') || '—'}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </Section>
    );
}

function ColourLays({ d, sizes, colourId, draft, editable, change, version, ev, busy, setError }) {
    const colour = d.colours.find(c => c.id === colourId);
    const hint = (d.hints || {})[colourId] || {};
    const consIn = consInOf(forEval(draft), colour || {});
    const [suggestOpen, setSuggestOpen] = useState(false);
    const lays = draft.lays.map((l, i) => ({ l, i })).filter(x => x.l.garment_colour_id === colourId);
    const cEv = ev.colours.find(c => c.colour_id === colourId);
    const grid = useRef(null);
    const setLay = (i, patch) => change(x => ({ ...x, lays: x.lays.map((l, j) => (j === i ? { ...l, ...patch, suggested: false } : l)) }));
    const setRatio = (i, sid, v) => change(x => ({
        ...x,
        lays: x.lays.map((l, j) => {
            if (j !== i) return l;
            const ratio = { ...l.ratio, [sid]: v.replace(/[^0-9]/g, '') };
            return { ...l, ratio, suggested: false };
        }),
    }));
    const addLay = (copy = null) => change(x => ({ ...x, lays: [...x.lays, { key: key(), garment_colour_id: colourId, marker_code: copy?.marker_code || '', ratio: copy ? { ...copy.ratio } : {}, plies: '', marker_length_in: copy?.marker_length_in ?? '', marker_width: copy?.marker_width ?? '', marker_width_unit: copy?.marker_width_unit ?? '', length_source: 'TYPED', notes: copy && isEndBitLay(copy) ? END_BIT_NOTE : '' }] }));
    // an end-bit lay the planner adds or changes (owner, 17 Dec 2026: "let planner modify size to cut in endbits … decide number
    // of lays … add endbit lay"; then "endbit lay can be of 2 or more pieces"): any ratio, spread from the roll ends; a single
    // size needs no CAD marker, a mixed one may carry CAD's length
    const addEndBitLay = () => change(x => ({ ...x, lays: [...x.lays, { key: key(), garment_colour_id: colourId, marker_code: '', ratio: {}, plies: '', marker_length_in: '', marker_width: '', marker_width_unit: '', length_source: 'TYPED', notes: END_BIT_NOTE }] }));
    // a one-piece lay typed as an ordinary lay is spread on fresh rolls; one click makes it an end-bit lay (and back)
    const setEndBit = (i, on) => setLay(i, on ? { notes: END_BIT_NOTE } : { notes: '', end_roll_ids: null });
    const copyToColour = (lay, cid) => change(x => ({ ...x, lays: [...x.lays, { key: key(), garment_colour_id: cid, marker_code: lay.marker_code || '', ratio: { ...lay.ratio }, plies: '', marker_length_in: lay.marker_length_in, length_source: 'TYPED', notes: '' }] }));
    const remove = (i) => change(x => ({ ...x, lays: x.lays.filter((_, j) => j !== i) }));
    // Enter moves down the column; on the last row's plies it adds a lay.
    const onKey = (e, row, col) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const next = grid.current?.querySelector(`[data-row="${row + 1}"][data-col="${col}"]`);
        if (next) next.focus();
        else if (col === 'plies' && editable) { addLay(); setTimeout(() => grid.current?.querySelector(`[data-row="${row + 1}"][data-col="${sizes[0]?.id}"]`)?.focus(), 0); }
    };
    const t = lays.reduce((a, { l }) => {
        const p = num(l.plies);
        a.plies += p; a.garments += p * piecesOf(forEval({ lays: [l] }).lays[0].ratio);
        for (const s of sizes) a.size[s.id] = (a.size[s.id] || 0) + p * num(l.ratio[s.id]);
        return a;
    }, { plies: 0, garments: 0, size: {} });
    const per = { m: 0.0254, yd: 1 / 36 }[colour?.uom];
    const fabricOf = (l) => {   // CAD's marker, else pieces × the consumption a piece (≈)
        const fl = forEval({ lays: [l] }).lays[0];
        const len = lengthFor(fl, consIn);
        return per && len ? { m: layFabricIn(fl, d.settings, consIn) * per, estimated: len.estimated } : null;
    };
    const setCons = (v) => change(x => ({ ...x, consumption: { ...x.consumption, [colourId]: v.replace(/[^0-9.]/g, '') } }));
    const consAll = () => change(x => ({ ...x, consumption: Object.fromEntries(d.colours.filter(c => c.uom === colour.uom).map(c => [c.id, x.consumption[colourId]]).concat(Object.entries(x.consumption).filter(([cid]) => d.colours.find(c => c.id === cid)?.uom !== colour.uom))) }));
    const fit = cEv?.fabric.fit;
    const rc = colour?.roll_counts || {};
    // the widths a marker can be made for: the colour's roll width groups (the narrowest roll of each)
    const widthOpts = widthGroupList(colour?.rolls || []).filter(w => w.width > 0).map(w => ({ value: `${w.width}|${w.width_unit}`, label: w.label, title: `${w.rolls} roll${w.rolls === 1 ? '' : 's'} of ${w.label}` }));
    const showWidth = widthOpts.length > 0 || lays.some(({ l }) => num(l.marker_width) > 0);
    const [mapOf, setMapOf] = useState(null);   // { title, lays } — the roll map open
    const [listOpen, setListOpen] = useState(false);   // the colour's reserved rolls, lays or not (17 Dec 2026)
    // _i: the lay's place in the draft, _row: its row number on the plan (the roll map moves plies on them, 17 Dec 2026)
    const openLays = forEval({ lays: lays.map(({ l, i }, row) => ({ ...l, _i: i, _row: row + 1 })).filter(l => !l.batch) }).lays;
    const openMap = (title, extra = null) => setMapOf({ title, movable: !extra && editable, lays: extra ? [...forEval({ lays: extra.keep }).lays.filter(l => l.garment_colour_id === colourId && !l.batch), ...extra.rows] : openLays });
    // the roll map of the version on screen edits the plan's lays (17 Dec 2026): it reads them live (openLays), so a change
    // there or here shows in both — keep a split roll whole (plies moved between two lays), end-bit lays (size, plies, add,
    // remove), a usable end bit put into an end-bit lay
    const moveOnMap = (changes) => { for (const c of changes) setLay(c.lay._i, { plies: String(c.plies) }); };
    const mapEdit = {
        setPlies: (lay, plies) => setLay(lay._i, { plies: String(plies) }),
        setRatio: (lay, ratio) => setLay(lay._i, { ratio, marker_length_in: '' }),
        setEndBit: (lay, on) => setEndBit(lay._i, on),
        remove: (lay) => remove(lay._i),
        setEnds: (lay, ends, plies) => setLay(lay._i, { end_roll_ids: ends, plies: String(plies) }),
        addEndBit: ({ ratio, plies, ends = null, marker_width = '', marker_width_unit = '' }) => change(x => ({ ...x, lays: [...x.lays, { key: key(), garment_colour_id: colourId, marker_code: '', ratio, plies: String(plies), marker_length_in: '', marker_width, marker_width_unit, length_source: 'TYPED', notes: END_BIT_NOTE, end_roll_ids: ends }] })),
    };
    const fabricTot = lays.reduce((a, { l }) => a + (fabricOf(l)?.m || 0), 0);
    const fabricEst = lays.some(({ l }) => fabricOf(l)?.estimated);
    return (
        <Section title={`Lays · ${colour?.name || ''}`} tone="violet"
            subtitle={`${colour?.fabric_label || ''} · plan the ratio and plies — CAD gives the marker length after; until then it is ≈ pieces × the consumption a piece`}
            right={editable ? <button type="button" onClick={() => setSuggestOpen(!suggestOpen)} className="inline-flex items-center gap-1 text-violet-700 hover:underline"><Wand2 size={13} /> {suggestOpen ? 'Hide suggest' : 'Suggest lays'}</button> : null}>
            <div className="px-4 py-3 border-b border-violet-100 flex flex-wrap items-end gap-x-6 gap-y-2 text-sm">
                <label className="text-xs font-semibold text-slate-500">Average consumption a piece ({colour?.uom || '—'})
                    <div className="flex items-center gap-2 mt-1">
                        <input className={`w-24 px-2 py-1 border rounded text-right disabled:bg-slate-50 ${editable && !num(draft.consumption[colourId]) ? 'border-amber-400' : 'border-slate-300'}`} inputMode="decimal" disabled={!editable || !colour?.uom}
                            value={draft.consumption[colourId] ?? ''} placeholder="e.g. 1.32" onChange={e => setCons(e.target.value)} />
                        {editable && d.colours.length > 1 && num(draft.consumption[colourId]) > 0 && <button type="button" onClick={consAll} className="text-xs text-indigo-700 hover:underline">same for all colours</button>}
                    </div>
                </label>
                <div className="text-xs text-slate-500 pb-1">
                    the marker's own, without end loss · marker ≈ pieces × this{consIn ? ` (${fmt(consIn, 1)} in a piece)` : ''}
                    {(hint.history || hint.bom) && <span className="ml-2">Hint: {hint.history && <button type="button" disabled={!editable} title={hint.history.basis} onClick={() => setCons(String(hint.history.per))} className="text-indigo-700 hover:underline disabled:text-slate-500 disabled:no-underline">past markers {hint.history.per}</button>}
                        {hint.history && hint.bom ? ' · ' : ''}{hint.bom && <button type="button" disabled={!editable} title="The BOM's consumption is all-in (end loss and lay losses), above a marker's own" onClick={() => setCons(String(hint.bom))} className="text-indigo-700 hover:underline disabled:text-slate-500 disabled:no-underline">BOM {hint.bom} (all-in)</button>}</span>}
                </div>
                <div className="ml-auto text-xs text-slate-600 pb-1 text-right">
                    {colour?.rolls?.length ? <><button type="button" onClick={() => setListOpen(true)} className="mr-2 inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"><Layers size={13} /> Rolls ({colour.rolls.length})</button>Reserved for {d.line.order_no}: <b>{rc.cutting || 0}</b> roll{rc.cutting === 1 ? '' : 's'} at cutting · <b>{rc.store || 0}</b> in the store · <b>{rc.end_bits || 0}</b> end bit{rc.end_bits === 1 ? '' : 's'} = <b>{fmt(num(colour.at_cutting) + num(colour.in_store), 2)} {colour.uom}</b></>
                        : colour?.uom ? <span className="text-rose-700 font-semibold">Fabric not reserved for this order — ask the store to reserve rolls.</span> : null}
                    {(colour?.shared_with || []).length > 0 && <div className="text-amber-700">shared with {colour.shared_with.map(x => `line ${x.line_no}`).join(', ')}</div>}
                </div>
            </div>
            {suggestOpen && editable && <SuggestPanel d={d} colourId={colourId} draft={draft} change={change} version={version} sizes={sizes} busy={busy} setError={setError} openMap={openMap} />}
            {listOpen && colour && <RollList colour={colour} orderNo={d.line.order_no} onClose={() => setListOpen(false)} />}
            {mapOf && colour && <RollMap title={mapOf.title} colour={colour} lays={mapOf.movable ? openLays : mapOf.lays} edit={mapOf.movable ? mapEdit : null} band={cEv?.cells || null} sizes={d.sizes} consIn={consIn} settings={d.settings} minIn={minEndBitIn(forEval(draft), d.settings, consIn)} allow={forEval(draft)} onClose={() => setMapOf(null)}
                onMove={mapOf.movable ? moveOnMap : null}
                onRefresh={async () => (await cuttingApi.plannerLine(d.line.id)).data.colours.find(c => c.id === colourId)} />}
            <div className="overflow-x-auto" ref={grid}>
                <table className="w-full text-sm">
                    <thead className={TONE.violet.head}>
                        <tr className="text-xs uppercase tracking-wide">
                            <th className="px-4 py-2 text-left">Lay</th>
                            <th className="px-2 py-2 text-left">Marker</th>
                            {sizes.map(s => <th key={s.id} className="px-1 py-2 text-center w-14">{s.name}</th>)}
                            <th className="px-2 py-2 text-right">Pieces</th>
                            <th className="px-2 py-2 text-right w-20">Plies</th>
                            <th className="px-2 py-2 text-right">Garments</th>
                            {showWidth && <th className="px-2 py-2 text-left" title="The roll width CAD makes the marker for — the lay is spread only on rolls of that width (within the factory tolerance)">Width</th>}
                            <th className="px-2 py-2 text-left">Marker length (in)</th>
                            <th className="px-2 py-2 text-right">Fabric</th>
                            <th className="px-2 py-2" />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {lays.map(({ l, i }, row) => {
                            const pcs = sizes.reduce((a, s) => a + num(l.ratio[s.id]), 0);
                            const plies = num(l.plies);
                            const tooMany = plies > d.settings.max_plies; const tooFew = plies && plies < d.settings.min_plies && !isEndBitLay(l);   // an end-bit lay takes what the roll ends give
                            const locked = !editable || Boolean(l.batch);
                            const endBit = isEndBitLay(l);
                            const f = fabricOf(l);
                            return (
                                <tr key={l.key} className="align-middle">
                                    <td className="px-4 py-1.5 font-semibold text-slate-700 whitespace-nowrap">{row + 1}{l.suggested && <Wand2 size={11} className="inline ml-1 text-violet-500" />}</td>
                                    <td className="px-2 py-1.5"><input className="w-16 px-1.5 py-1 border border-slate-300 rounded text-xs uppercase disabled:bg-slate-50" maxLength={8} disabled={locked} value={l.marker_code || ''} placeholder="code" onChange={e => setLay(i, { marker_code: e.target.value.toUpperCase() })} /></td>
                                    {sizes.map(s => (
                                        <td key={s.id} className="px-1 py-1.5 text-center">
                                            <input data-row={row} data-col={s.id} onKeyDown={e => onKey(e, row, s.id)} inputMode="numeric" disabled={locked}
                                                className={`w-12 px-1 py-1 border rounded text-center disabled:bg-slate-50 ${num(l.ratio[s.id]) ? `border-violet-400 font-bold${endBit ? ' bg-violet-50 text-violet-800' : ''}` : `${endBit ? 'border-dashed ' : ''}border-slate-200 text-slate-400`}`}
                                                value={l.ratio[s.id] ?? ''} onChange={e => setRatio(i, s.id, e.target.value)} />
                                        </td>
                                    ))}
                                    <td className={`px-2 py-1.5 text-right ${pcs > d.settings.max_garments ? 'text-rose-700 font-bold' : ''}`}>{pcs || '—'}</td>
                                    <td className="px-2 py-1.5 text-right">
                                        <input data-row={row} data-col="plies" onKeyDown={e => onKey(e, row, 'plies')} inputMode="numeric" disabled={locked}
                                            title={tooMany ? `The factory maximum is ${d.settings.max_plies} plies a lay` : tooFew ? `Below the usual ${d.settings.min_plies}` : ''}
                                            className={`w-16 px-1.5 py-1 border rounded text-right disabled:bg-slate-50 ${tooMany ? 'border-rose-500 text-rose-700 font-bold' : tooFew ? 'border-amber-400' : 'border-slate-300'}`}
                                            value={l.plies} onChange={e => setLay(i, { plies: e.target.value.replace(/[^0-9]/g, '') })} />
                                    </td>
                                    <td className="px-2 py-1.5 text-right font-semibold">{pcs && plies ? fmt(pcs * plies, 0) : '—'}</td>
                                    {showWidth && (
                                        <td className="px-2 py-1.5">
                                            {(() => {
                                                const v = num(l.marker_width) > 0 ? `${num(l.marker_width)}|${l.marker_width_unit || 'in'}` : '';
                                                const opts = v && !widthOpts.some(o => o.value === v) ? [...widthOpts, { value: v, label: `${num(l.marker_width)} ${l.marker_width_unit || 'in'} — no roll` }] : widthOpts;
                                                const stray = v && !widthOpts.some(o => o.value === v);
                                                return (
                                                    <select disabled={locked} title="The roll width the marker is made for" className={`w-24 text-xs border rounded px-1 py-1 disabled:bg-slate-50 ${stray ? 'border-rose-400 text-rose-700' : 'border-slate-300'}`}
                                                        value={v} onChange={e => { const [w, u] = e.target.value.split('|'); setLay(i, { marker_width: w || '', marker_width_unit: u || '' }); }}>
                                                        <option value="">any</option>
                                                        {opts.map(o => <option key={o.value} value={o.value} title={o.title}>{o.label}</option>)}
                                                    </select>
                                                );
                                            })()}
                                        </td>
                                    )}
                                    <td className="px-2 py-1.5 whitespace-nowrap">
                                        {(() => {
                                            const multi = Object.keys(l.ratio).filter(k => num(l.ratio[k]) > 0).length > 1;
                                            const picks = Array.isArray(l.end_roll_ids) ? l.end_roll_ids.length : 0;
                                            return (<>
                                                {(!endBit || multi) && (
                                                    <input inputMode="decimal" disabled={locked} placeholder="CAD" title={endBit ? 'A mixed end-bit lay can carry CAD\'s marker length (optional; else pieces × the consumption)' : 'The marker length from CAD, once the marker is made (the factory end loss a ply comes on top)'}
                                                        className="w-20 px-1.5 py-1 border border-slate-300 rounded text-right disabled:bg-slate-50 placeholder:text-slate-300"
                                                        value={l.marker_length_in} onChange={e => setLay(i, { marker_length_in: e.target.value.replace(/[^0-9.]/g, ''), length_source: 'TYPED' })} />
                                                )}
                                                {num(l.marker_length_in) > 0 ? <div className="text-[11px] text-slate-400">{lenText(num(l.marker_length_in))}</div>
                                                    : consIn && pcs ? <div className="text-[11px] text-slate-400" title={`${pcs} piece${pcs === 1 ? '' : 's'} × ${draft.consumption[colourId]} ${colour.uom}`}>≈ {fmt(consIn * pcs, 1)} in{endBit ? ' a ply' : ''}</div>
                                                        : pcs ? <div className="text-[11px] text-amber-600">enter the consumption</div> : endBit ? <div className="text-[11px] text-amber-600">enter the sizes to cut</div> : null}
                                                {endBit ? (<>
                                                    <div className="text-[11px] font-semibold text-violet-700">End-bit lay — from the roll ends{multi ? '' : ', no CAD marker'}</div>
                                                    {picks > 0 && <div className="text-[11px] text-violet-700" title="Picked on the roll map">from {picks} picked end{picks === 1 ? '' : 's'}</div>}
                                                    {!locked && <button type="button" onClick={() => setEndBit(i, false)} className="text-[11px] text-slate-400 hover:text-indigo-700 hover:underline">make it an ordinary lay</button>}
                                                </>) : (<>
                                                    {l.notes && <div className="text-[11px] text-violet-600">{l.notes}</div>}
                                                    {!locked && pcs === 1 && !(num(l.marker_length_in) > 0) ? (
                                                        <div className="text-[11px] text-amber-700">one piece a ply on fresh rolls —{' '}
                                                            <button type="button" onClick={() => setEndBit(i, true)} className="font-semibold text-violet-700 hover:underline">cut it from the roll ends</button></div>
                                                    ) : !locked && pcs > 0 && (
                                                        <button type="button" onClick={() => setEndBit(i, true)} className="text-[11px] text-slate-400 hover:text-violet-700 hover:underline">cut it from the roll ends</button>
                                                    )}
                                                </>)}
                                            </>);
                                        })()}
                                    </td>
                                    <td className="px-2 py-1.5 text-right whitespace-nowrap" title={f?.estimated ? 'On the estimated marker length' : ''}>{f ? `${f.estimated ? '≈ ' : ''}${fmt(f.m, 2)} ${colour.uom}` : '—'}</td>
                                    <td className="px-2 py-1.5 whitespace-nowrap text-right">
                                        {l.batch ? <Link to={`/v3/cutting/batches/${l.batch.id}`} className="text-xs font-semibold text-emerald-700 hover:underline">batch #{l.batch.floor_no}</Link> : !locked && (
                                            <div className="flex items-center justify-end gap-2">
                                                {d.colours.length > 1 && pcs > 0 && (
                                                    <select title="Use this marker on another colour" className="text-xs border border-slate-200 rounded px-1 py-0.5 text-slate-500 w-20" value="" onChange={e => e.target.value && copyToColour(l, e.target.value)}>
                                                        <option value="">Use on…</option>
                                                        {d.colours.filter(c => c.id !== colourId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                                    </select>
                                                )}
                                                <button type="button" title="Same marker again" onClick={() => addLay(l)} className="text-slate-400 hover:text-indigo-700"><Copy size={14} /></button>
                                                <button type="button" title="Remove the lay" onClick={() => remove(i)} className="text-slate-400 hover:text-rose-700"><Trash2 size={14} /></button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                        {!lays.length && <tr><td colSpan={sizes.length + 8} className="px-4 py-5 text-center text-slate-400">No lays for this colour yet{editable ? ' — add one, or let the engine suggest.' : '.'}</td></tr>}
                    </tbody>
                    <tfoot className={`${TONE.violet.foot} border-t`}>
                        <tr className="font-semibold">
                            <td className="px-4 py-2" colSpan={2}>This plan</td>
                            {sizes.map(s => <td key={s.id} className="px-1 py-2 text-center">{t.size[s.id] ? fmt(t.size[s.id], 0) : ''}</td>)}
                            <td /><td className="px-2 py-2 text-right">{fmt(t.plies, 0)}</td><td className="px-2 py-2 text-right">{fmt(t.garments, 0)}</td>{showWidth && <td />}<td />
                            <td className="px-2 py-2 text-right whitespace-nowrap">{per ? `${fabricEst ? '≈ ' : ''}${fmt(fabricTot, 2)} ${colour.uom}` : '—'}</td><td />
                        </tr>
                        {cEv && (
                            <>
                                <tr className="text-xs text-slate-600"><td className="px-4 py-1" colSpan={2}>Cut / on batches</td>{sizes.map(s => <td key={s.id} className="px-1 py-1 text-center">{cEv.cells[s.id]?.outside || ''}</td>)}<td colSpan={showWidth ? 7 : 6} /></tr>
                                <tr className="text-xs text-slate-600"><td className="px-4 py-1" colSpan={2}>Ordered · band</td>{sizes.map(s => { const x = cEv.cells[s.id]; return <td key={s.id} className="px-1 py-1 text-center whitespace-nowrap">{x ? `${x.ordered} · ${x.lo === x.hi ? x.lo : `${x.lo}–${x.hi}`}` : ''}</td>; })}<td colSpan={showWidth ? 7 : 6} /></tr>
                                <tr className="text-xs font-semibold"><td className="px-4 py-1" colSpan={2}>Against the band</td>{sizes.map(s => { const x = cEv.cells[s.id]; return <td key={s.id} className={`px-1 py-1 text-center ${x ? STATE_CLS[x.state] : ''}`}>{x ? (x.short ? `−${x.short}` : x.over ? `+${x.over}` : '✓') : ''}</td>; })}<td colSpan={showWidth ? 7 : 6} /></tr>
                            </>
                        )}
                    </tfoot>
                </table>
            </div>
            {fit && (
                <div className={`px-4 py-2 border-t text-sm flex flex-wrap gap-x-5 gap-y-1 ${fit.short_plies ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-slate-50 border-slate-100 text-slate-700'}`}>
                    <span className="font-semibold">Roll check{cEv.fabric.estimated ? ' (≈, on the consumption)' : ''}:</span>
                    {fit.consumption != null && <span className="rounded bg-indigo-600 text-white font-bold px-2" title="The open lays (marker + end loss a ply) and the waste the rolls leave, over their garments — usable end bits stay stock">{fmt(fit.consumption, 3)} {colour.uom} a garment, all in</span>}
                    <span>{fit.used} of {fit.rolls} rolls / end bits used</span>
                    <span title="An end shorter than one garment (the consumption a piece + the end loss) is waste">waste (under {cEv.fabric.min_end_bit_m} m) <b className={fit.waste ? 'text-rose-700' : 'text-emerald-700'}>{fmt(fit.waste, 2)} {colour.uom}</b> on {fit.waste_n} roll{fit.waste_n === 1 ? '' : 's'} ({fmt(fit.waste_pct, 2)} %)</span>
                    <span>usable end bits <b>{fmt(fit.ends, 2)} {colour.uom}</b> ({fit.ends_n})</span>
                    {(fit.old_ends_used > 0 || fit.idle_ends_n > 0) && <span title="End bits already at cutting, from earlier lays">old end bits: {fit.old_ends_used} used{fit.idle_ends_n ? `, ${fit.idle_ends_n} left (${fmt(fit.idle_ends, 2)} ${colour.uom})` : ''}</span>}
                    {fit.rest > 0 && <span>rest of the last roll {fmt(fit.rest, 2)} {colour.uom}</span>}
                    {fit.spare > 0 && <span>{fit.spare} roll{fit.spare === 1 ? '' : 's'} not needed ({fmt(fit.spare_qty, 2)} {colour.uom})</span>}
                    {(fit.width_groups || []).length > 1 && <span title="Rolls of different widths never share a lay — each lay is spread from one width group (or a roll up to the allowed inches wider)">rolls in {fit.width_groups.length} widths ({fit.width_groups.map(w => w.label || 'width unknown').join(' · ')}) — a lay from one{fit.extra_width_in ? `, or up to ${fit.extra_width_in} in wider` : ''}</span>}
                    {fit.assumed > 0 && <span className="text-amber-700" title="These rolls have no width from the GRN, the store or the roll check — the fabric's width is assumed">{fit.assumed} roll{fit.assumed === 1 ? '' : 's'} on the fabric's width (none of {fit.assumed === 1 ? 'its' : 'their'} own)</span>}
                    {fit.short_plies > 0 && <span className="font-bold">{fit.short_plies} plies short — reserve ≈ {fmt(fit.short_qty, 2)} {colour.uom} more</span>}
                    <button type="button" onClick={() => openMap(`v${version.version_no} as on screen`)} className="ml-auto inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"><MapIcon size={14} /> Roll map</button>
                </div>
            )}
            {editable && <div className="px-4 py-2 border-t border-slate-100"><button type="button" onClick={() => addLay()} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline"><Plus size={14} /> Add lay</button><button type="button" onClick={addEndBitLay} title="A lay spread from the roll ends — any sizes; a single size needs no CAD marker" className="ml-4 inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:underline"><Plus size={14} /> Add end-bit lay</button><span className="ml-3 text-xs text-slate-400">Enter moves down a column; Enter on the last plies adds a lay.</span></div>}
        </Section>
    );
}

function SuggestPanel({ d, colourId, draft, change, version, sizes, busy, setError, openMap }) {
    const s = d.settings;
    const saved = version.limits || {};
    const [lim, setLim] = useState({
        max_markers: String(saved.max_markers ?? 3), min_pieces: String(saved.min_pieces ?? 1), max_pieces: String(saved.max_pieces ?? Math.min(8, s.max_garments)),
        max_per_size: String(saved.max_per_size ?? 3), min_plies: String(saved.min_plies ?? s.min_plies), max_plies: String(saved.max_plies ?? s.max_plies),
    });
    const [prefer, setPrefer] = useState('ENDBITS');
    const [keep, setKeep] = useState(true);
    const [off, setOff] = useState([]);
    const [res, setRes] = useState(null);
    const [working, setWorking] = useState(false);
    const [err, setErr] = useState('');
    // step by step (owner, 11 Dec 2026): options → the planner chooses one → CAD's marker length for each of its
    // markers (required) → the roll plan on the real lengths (plies re-fitted if the rolls fall short) → use it
    const [chosen, setChosen] = useState(null);     // { i, o }
    const [lens, setLens] = useState({});           // { marker key: { len, buf } }
    const [fitRes, setFitRes] = useState(null);
    const [fitting, setFitting] = useState(false);
    useEffect(() => { setChosen(null); setFitRes(null); }, [res]);
    useEffect(() => { setRes(null); setErr(''); }, [colourId]);
    // options shown are for the settings they were asked with — any change clears them until Suggest again
    useEffect(() => { setRes(null); }, [prefer, lim, off, keep, draft.consumption[colourId], draft.extra_width_in, draft.ticket_minus_pct]);   // eslint-disable-line react-hooks/exhaustive-deps
    const colour = d.colours.find(c => c.id === colourId) || {};
    const bomPer = ((d.hints || {})[colourId] || {}).bom || null;
    const blocker = !colour.uom ? `${colour.name || 'This colour'}: no shell fabric in metres or yards on the BOM.`
        : !num(draft.consumption[colourId]) ? 'Enter the average consumption a piece above first — the marker length is worked out from it.'
            : !(colour.rolls || []).length ? `Fabric not reserved for ${d.line.order_no} (${colour.fabric_label}) — ask the store to reserve rolls first.` : '';
    const stays = (l) => l.garment_colour_id !== colourId || (keep && !l.suggested);
    // the rolls' widths: more than one → the planner is asked, every run, how much wider a roll a marker may go on (owner, engine
    // rework 11 Dec 2026: "show popup and ask planner while running engine and use that variable")
    const rollWidths = widthGroupList(colour.rolls || []).filter(w => w.lo_cm != null);
    const [ask, setAsk] = useState(null);   // { extra } while the popup is open
    const go = () => {
        if (rollWidths.length > 1) { setAsk({ extra: String(num(draft.extra_width_in)) }); return; }
        runEngine(num(draft.extra_width_in));
    };
    const runEngine = async (extraIn) => {
        setWorking(true); setError(''); setErr('');
        try {
            const r = await cuttingApi.suggestLays(version.id, {
                colour_id: colourId, keep, prefer, sizes_off: off, limits: Object.fromEntries(Object.entries(lim).map(([k, v]) => [k, v === '' ? undefined : Number(v)])),
                under_pct: draft.under_pct, over_pct: draft.over_pct, colour_bands: draft.colour_bands, lays: forEval({ lays: draft.lays.filter(stays) }).lays,
                consumption: draft.consumption, extra_width_in: extraIn, ticket_minus_pct: num(draft.ticket_minus_pct),
            });
            setRes({ ...r.data, prefer });
        } catch (e) { setRes(null); setErr(apiError(e, 'The engine could not suggest.')); }
        finally { setWorking(false); }
    };
    const take = (o) => {
        change(x => {
            const rest = x.lays.filter(stays);
            return { ...x, lays: [...rest, ...o.rows.map(r => ({ key: key(), garment_colour_id: colourId, marker_code: '', ratio: Object.fromEntries(Object.entries(r.ratio).map(([k, v]) => [k, String(v)])), plies: String(r.plies),
                marker_length_in: r.marker_length_in != null ? String(r.marker_length_in) : '',
                marker_width: r.marker_width ? String(r.marker_width) : '', marker_width_unit: r.marker_width_unit || '', length_source: 'TYPED', suggested: true, notes: r.notes || '' }))] };
        });
        setRes(null);
    };
    const endLossIn = (Number(s.end_loss_cm) || 0) / 2.54;
    const choose = (i, o) => {
        // CAD lengths already on the plan for the same marker come in
        // (same marker, made for the same width — or for any width)
        const pre = {};
        for (const m of cadOf(o.rows)) {
            const l = draft.lays.find(x => num(x.marker_length_in) > 0 && (!widthKey(x) || widthKey(x) === m.width)
                && markersOf([{ ratio: Object.fromEntries(Object.entries(x.ratio).filter(([, n]) => num(n) > 0).map(([k, n]) => [k, num(n)])) }])[0]?.key === m.mkey);
            pre[m.key] = { len: l ? String(l.marker_length_in) : '' };
        }
        setLens(pre); setFitRes(null); setChosen({ i, o });
    };
    const lenOk = (x) => x && num(x.len) > 0 && (!s.max_marker_in || num(x.len) <= Number(s.max_marker_in));
    const calc = async () => {
        setFitting(true); setErr(''); setFitRes(null);
        try {
            const ms = cadOf(chosen.o.rows);
            const r = await cuttingApi.fitLays(version.id, {
                colour_id: colourId, keep, sizes_off: off, limits: Object.fromEntries(Object.entries(lim).map(([k, v]) => [k, v === '' ? undefined : Number(v)])),
                under_pct: draft.under_pct, over_pct: draft.over_pct, colour_bands: draft.colour_bands, lays: forEval({ lays: draft.lays.filter(stays) }).lays,
                consumption: draft.consumption, extra_width_in: res?.extra_width_in ?? num(draft.extra_width_in), ticket_minus_pct: num(draft.ticket_minus_pct),
                option: { rows: chosen.o.rows.map(r => ({ ratio: r.ratio, plies: r.plies, end_bit: r.end_bit, marker_width: r.marker_width || null, marker_width_unit: r.marker_width_unit || null })) },
                markers: ms.map(m => ({ ratio: m.lays[0].ratio, marker_width: m.marker_width, marker_width_unit: m.marker_width_unit, marker_length_in: num(lens[m.key].len) })),
            });
            setFitRes(r.data);
        } catch (e) { setErr(apiError(e, 'Could not work out the roll plan.')); }
        finally { setFitting(false); }
    };
    const mapColour = colour;
    const mapCons = consInOf(forEval(draft), colour);
    const mapMin = minEndBitIn(forEval(draft), d.settings, mapCons);
    const mapAllow = { extra_width_in: fitRes?.extra_width_in ?? res?.extra_width_in ?? num(draft.extra_width_in), ticket_minus_pct: num(draft.ticket_minus_pct) };
    const keptRows = forEval({ lays: draft.lays.filter(stays) }).lays.filter(l => l.garment_colour_id === colourId && !l.batch);
    const F = ([k, label]) => (
        <label key={k} className="text-[11px] font-semibold text-slate-500">{label}
            <input className="mt-0.5 w-full px-2 py-1 text-sm border border-slate-300 rounded" inputMode="numeric" value={lim[k]} onChange={e => setLim({ ...lim, [k]: e.target.value.replace(/[^0-9]/g, '') })} />
        </label>
    );
    return (
        <div className="px-4 py-3 bg-violet-50/50 border-b border-violet-100">
            <div className="grid grid-cols-[repeat(6,minmax(0,1fr))_9.5rem_auto] gap-3 items-end">
                {[['max_markers', 'CAD markers, at most'], ['min_pieces', 'Pieces a marker, from'], ['max_pieces', '… to'], ['max_per_size', 'Of one size, at most'], ['min_plies', 'Plies a lay, from'], ['max_plies', `… to (factory ${s.max_plies})`]].map(F)}
                <label className="text-[11px] font-semibold text-slate-500">Prefer
                    <select className="mt-0.5 w-full px-2 py-1 text-sm border border-slate-300 rounded" value={prefer} onChange={e => setPrefer(e.target.value)}>
                        <option value="ENDBITS">Least end bits</option><option value="MARKERS">Fewest markers</option><option value="OVER">Least over-cut</option><option value="FABRIC">Least fabric</option>
                    </select>
                </label>
                <PrimaryButton busy={working} disabled={busy || Boolean(blocker)} title={blocker} onClick={go}><Wand2 size={14} /> Suggest</PrimaryButton>
            </div>
            {ask && (
                <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={() => setAsk(null)}>
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
                        <div className="text-base font-black text-slate-800 mb-1">A marker on a wider roll?</div>
                        <p className="text-sm text-slate-600 mb-3">{colour.name}'s reserved rolls come in {rollWidths.length} widths: {rollWidths.map(w => `${w.label} (${w.rolls} roll${w.rolls === 1 ? '' : 's'})`).join(' · ')}. Each width needs its own CAD marker. A marker made for a narrower width can be spread on a wider roll — the extra width is lost at the selvedge.</p>
                        <label className="block text-xs font-semibold text-slate-500">Allow a roll up to this many inches wider than the marker (0 = its own width only)
                            <input autoFocus inputMode="decimal" className={`${inputCls} mt-1 w-32`} value={ask.extra} onChange={e => setAsk({ extra: e.target.value.replace(/[^0-9.]/g, '') })}
                                onKeyDown={e => { if (e.key === 'Enter' && num(ask.extra) <= 20) { const x = num(ask.extra); setAsk(null); change(d0 => ({ ...d0, extra_width_in: String(x) })); runEngine(x); } }} />
                        </label>
                        {num(ask.extra) > 20 && <p className="text-xs text-rose-700 mt-1">At most 20 in.</p>}
                        <p className="text-xs text-slate-500 mt-2">Saved with the version, and used for its roll check too.{num(draft.ticket_minus_pct) ? ` Rolls are planned ${num(draft.ticket_minus_pct)} % under their ticket length.` : ''}</p>
                        <div className="mt-4 flex justify-end gap-2">
                            <SecondaryButton onClick={() => setAsk(null)}>Cancel</SecondaryButton>
                            <PrimaryButton disabled={num(ask.extra) > 20} onClick={() => { const x = num(ask.extra); setAsk(null); change(d0 => ({ ...d0, extra_width_in: String(x) })); runEngine(x); }}><Wand2 size={14} /> Run the engine</PrimaryButton>
                        </div>
                    </div>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-600">
                <label className="flex items-center gap-1"><input type="checkbox" checked={keep} onChange={e => { setKeep(e.target.checked); setRes(null); }} /> keep the lays I typed for this colour and plan the rest</label>
                <span className="text-slate-400">(earlier suggestions are always replaced)</span>
                <span className="text-slate-400">|</span>
                <span>Sizes in markers:</span>
                {sizes.map(sz => (
                    <button key={sz.id} type="button" onClick={() => setOff(off.includes(sz.id) ? off.filter(x => x !== sz.id) : [...off, sz.id])}
                        className={`px-2 py-0.5 rounded border ${off.includes(sz.id) ? 'bg-white text-slate-400 line-through border-slate-200' : 'bg-violet-100 text-violet-800 border-violet-200'}`}>{sz.name}</button>
                ))}
            </div>
            {(blocker || err) && <p className="mt-2 text-sm rounded bg-rose-50 border border-rose-200 text-rose-900 px-3 py-1.5">{blocker || err}</p>}
            {res && (
                <div className="mt-3">
                    {res.nothing_to_plan ? <p className="text-sm text-emerald-700">Nothing left to plan for this colour — the band is covered.</p> : (
                        <>
                            {!res.fit && <p className="text-sm text-rose-700 mb-2">No plan reaches the band within these limits. {res.diagnosis.join(' ')}</p>}
                            {res.fabric_note && <p className={`text-sm rounded font-semibold px-3 py-2 mb-2 ${res.below_order === 'BAND' ? 'bg-amber-100 border border-amber-300 text-amber-900' : 'bg-rose-600 text-white'}`}>{res.fabric_note}</p>}
                            {res.markers_note && <p className="text-sm rounded px-3 py-2 mb-2 bg-amber-50 border border-amber-300 text-amber-900">{res.markers_note}</p>}
                            {(res.widths || []).length > 1 && <p className="text-xs text-slate-500 mb-1">Rolls in {res.widths.map(w => w.label).join(' · ')} — {res.extra_width_in ? `a marker may go on a roll up to ${res.extra_width_in} in wider` : 'each marker on its own width only'}{res.ticket_minus_pct ? ` · rolls planned ${res.ticket_minus_pct} % under their ticket` : ''}.</p>}
                            <div className="text-xs text-slate-500 mb-2">Still to plan: {sizes.filter(sz => res.remaining[sz.id]?.hi).map(sz => `${sz.name} ${res.remaining[sz.id].lo === res.remaining[sz.id].hi ? res.remaining[sz.id].lo : `${res.remaining[sz.id].lo}–${res.remaining[sz.id].hi}`}`).join(' · ') || '—'}</div>
                            <Steps at={fitRes ? 3 : chosen ? 2 : 1} />
                            {/* the best-plan search (phase 5a) — kept mounted while a plan is being measured, so going back keeps it */}
                            {(res.exact_input || res.exact_note) && (
                                <div className={chosen ? 'hidden' : ''}>
                                    <ExactPanel res={res} sizes={sizes} colourId={colourId} markersOf={markersOf} onChoose={(o) => choose(-1, o)}
                                        onMap={(o) => openMap(`the best plan${keep ? ' with the lays you kept' : ''}`, { keep: draft.lays.filter(stays), rows: o.rows.map(r => ({ ...r, marker_length_in: 0 })) })} />
                                </div>
                            )}
                            {!chosen && <div className="grid grid-cols-3 gap-3">
                                {res.options.map((o, i) => (
                                    <div key={i} className={`bg-white border rounded-lg p-3 ${o.below_order ? (o.short ? 'border-rose-300' : 'border-amber-300') : 'border-violet-200'}`}>
                                        <div className="flex items-baseline justify-between mb-1">
                                            <span className="text-xs font-black uppercase text-violet-800">Option {i + 1}</span>
                                            <span className={`text-xs ${o.over_markers ? 'text-amber-700 font-semibold' : 'text-slate-500'}`} title="CAD markers: one per ratio and roll width — a single-size end-bit lay needs none">{o.markers} CAD marker{o.markers === 1 ? '' : 's'}{o.over_markers ? ` (limit ${res.limits.max_markers})` : ''} · {o.rows.length} lay{o.rows.length === 1 ? '' : 's'}</span>
                                        </div>
                                        {o.below_order && (
                                            <div className={`text-xs font-bold rounded px-2 py-0.5 mb-1.5 inline-block ${o.short ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'}`}>
                                                {o.short ? (res.below_order === 'SHARE' ? `Fabric short — the most the rolls cut, sizes by the order's proportions (${o.short} short of the band)` : `Most the rolls can cut — ${o.short} short of the band (size by size)`) : `Below the order — ${o.under} under, within the under-cut %`}
                                            </div>
                                        )}
                                        {res.below_order && !o.below_order && i === res.options.length - 1 && i > 0 && <div className="text-xs font-bold rounded px-2 py-0.5 mb-1.5 inline-block bg-slate-100 text-slate-700">The full order — for comparison</div>}
                                        {o.consumption && (
                                            <div className="rounded-md bg-indigo-600 text-white px-2.5 py-1.5 mb-2" title="Fabric a garment, all in: the lays (marker + end loss a ply) and the waste the rolls leave, over the garments cut — usable end bits and rolls not needed stay stock">
                                                <div className="flex items-baseline justify-between gap-2">
                                                    <span className="text-lg font-black leading-tight">{fmt(o.consumption.all_in, 3)} {o.uom}<span className="text-xs font-semibold"> a garment, all in</span></span>
                                                    <span className="text-xs font-semibold">{fmt(o.garments, 0)} garments</span>
                                                </div>
                                                <div className="text-[11px] text-indigo-100">lays {fmt(o.consumption.lays, 3)} · your marker figure {o.consumption.typed != null ? fmt(o.consumption.typed, 3) : '—'}{bomPer ? ` · BOM ${fmt(bomPer, 3)}` : ''}</div>
                                            </div>
                                        )}
                                        {o.below_order && <div className="text-[11px] text-slate-600 mb-1.5" title="Planned of what is still to plan, per size">{sizes.filter(sz => res.remaining[sz.id]?.aim).map(sz => `${sz.name} ${o.planned[sz.id] || 0}/${res.remaining[sz.id].aim}`).join(' · ')}</div>}
                                        {/* grouped by marker: one CAD marker above the lay maximum is spread as several lays */}
                                        <ul className="text-sm text-slate-800 space-y-1 mb-2">
                                            {markersOf(o.rows).map((m, j) => (
                                                <li key={m.key} className="flex gap-2">
                                                    <span className="shrink-0 w-5 h-5 rounded bg-violet-100 text-violet-800 text-[11px] font-black flex items-center justify-center" title={`Marker ${String.fromCharCode(65 + j)} — one CAD marker`}>{String.fromCharCode(65 + j)}</span>
                                                    <span>
                                                        <span className="font-semibold">{m.text}</span> <span className="text-slate-400 text-xs">{m.est_in ? `≈ ${fmt(m.est_in, 1)} in` : ''}</span>
                                                        <span className="block text-xs text-slate-600">
                                                            {m.lays.filter(r => !r.end_bit).length > 0 && <>{m.lays.filter(r => !r.end_bit).length === 1 ? `1 lay × ${m.lays.find(r => !r.end_bit).plies}` : `${m.lays.filter(r => !r.end_bit).length} lays × ${[...new Set(m.lays.filter(r => !r.end_bit).map(r => r.plies))].join(' / ')}`} plies</>}
                                                            {m.lays.filter(r => !r.end_bit).length > 1 && <span className="text-slate-400"> ({m.lays.filter(r => !r.end_bit).reduce((t, r) => t + r.plies, 0) > d.settings.max_plies ? `above ${d.settings.max_plies} plies a lay` : 'more than one width\'s rolls hold — a lay on each'})</span>}
                                                            {m.lays.filter(r => r.end_bit).map((r, k) => <span key={k} className="ml-1 font-semibold text-violet-700" title="Spread from what is left on the rolls — never a fresh roll">{m.lays.some(x => !x.end_bit) ? '+ ' : ''}end-bit lay × {r.plies}</span>)}
                                                        </span>
                                                        {(() => {
                                                            const ws = [...new Set(m.lays.map(r => r.width_label).filter(Boolean))];
                                                            return ws.length > 0 && <span className={`block text-xs ${ws.length > 1 ? 'text-amber-700 font-semibold' : 'text-slate-500'}`} title="The roll width CAD makes the marker for">on {ws.join(' + ')}{ws.length > 1 ? ` — ${ws.length} CAD markers` : ''}</span>;
                                                        })()}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                        <div className="text-xs text-slate-600 mb-2">
                                            {o.short ? <span className="text-rose-700 font-semibold">{o.short} short · </span> : null}
                                            {o.over ? `${o.over} over the order` : 'nothing over the order'}{o.under ? ` · ${o.under} under` : ''}
                                            {o.fabric != null ? ` · ≈ ${fmt(o.fabric, 2)} ${o.uom}${o.length_known ? '' : ' (some lengths unknown)'}` : ''}
                                        </div>
                                        {o.roll_fit && (
                                            <div className="text-xs mb-2 rounded bg-slate-50 px-2 py-1">
                                                <span className={o.roll_fit.waste ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>waste ≈ {fmt(o.roll_fit.waste, 2)} {o.uom}</span>
                                                {' · '}end bits ≈ {fmt(o.roll_fit.ends, 2)} {o.uom} ({o.roll_fit.ends_n}) · {o.roll_fit.used} of {o.roll_fit.rolls} rolls
                                                {o.roll_fit.short_plies > 0 && <div className="text-rose-700 font-semibold">{o.roll_fit.short_plies} plies short of fabric (≈ {fmt(o.roll_fit.short, 2)} {o.uom})</div>}
                                            </div>
                                        )}
                                        <div className="flex items-center gap-3">
                                            <PrimaryButton onClick={() => choose(i, o)}><Check size={14} /> Choose</PrimaryButton>
                                            <button type="button" onClick={() => openMap(`option ${i + 1} (${{ ENDBITS: 'least end bits', MARKERS: 'fewest markers', OVER: 'least over-cut', FABRIC: 'least fabric' }[res.prefer] || ''})${keep ? ' with the lays you kept' : ''}`,
                                                { keep: draft.lays.filter(stays), rows: o.rows.map(r => ({ ...r, ratio: r.ratio, plies: r.plies, marker_length_in: 0 })) })}
                                                className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline" title="On the estimated lengths (pieces × the consumption a piece)"><MapIcon size={14} /> Roll map ≈</button>
                                        </div>
                                    </div>
                                ))}
                            </div>}
                            {chosen && (
                                <div className="rounded-lg border-2 border-indigo-300 bg-white p-4">
                                    <div className="flex items-baseline justify-between mb-2">
                                        <div className="text-sm font-black text-slate-800">{chosen.i < 0 ? 'The best plan' : `Option ${chosen.i + 1}`} — CAD's marker length for each marker{cadOf(chosen.o.rows).some(m => m.width) ? ', per roll width' : ''}</div>
                                        <button type="button" className="text-sm font-semibold text-indigo-700 hover:underline" onClick={() => { setChosen(null); setFitRes(null); }}>← Back to the options</button>
                                    </div>
                                    <p className="text-xs text-slate-500 mb-2">A ply = CAD's length + the factory end loss ({fmt(endLossIn, 2)} in).{chosen.o.rows.some(r => r.no_cad) ? ' Single-size end-bit lays are cut from the ends without a CAD marker — they stay on the estimate.' : ''} The roll plan is worked out on these, not on the consumption estimate.{cadOf(chosen.o.rows).some(m => m.width) ? ' CAD makes each marker for the width shown (the narrowest roll of that width group) and each lay is spread only on rolls of its width.' : ''}{new Set(cadOf(chosen.o.rows).map(m => m.width).filter(Boolean)).size > 1 ? ' The rolls come in more than one width, so a marker spread on two widths needs a length for each.' : ''}</p>
                                    <table className="w-full text-sm">
                                        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                                            <tr><th className="px-2 py-1.5 text-left">Marker</th><th className="px-2 py-1.5 text-left">Ratio</th><th className="px-2 py-1.5 text-left">Width</th><th className="px-2 py-1.5 text-right">Pieces</th><th className="px-2 py-1.5 text-right">Lays · plies</th>
                                                <th className="px-2 py-1.5 text-right">Estimate</th><th className="px-2 py-1.5 text-right">CAD length (in) *</th><th className="px-2 py-1.5 text-right">A ply</th></tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {cadOf(chosen.o.rows).map((m, j) => {
                                                const x = lens[m.key] || { len: '' };
                                                const set = (patch) => { setLens({ ...lens, [m.key]: { ...x, ...patch } }); setFitRes(null); };
                                                const ply = num(x.len) > 0 ? num(x.len) + endLossIn : null;
                                                const tooLong = s.max_marker_in && num(x.len) > Number(s.max_marker_in);
                                                return (
                                                    <tr key={m.key}>
                                                        <td className="px-2 py-1.5"><span className="inline-flex w-5 h-5 rounded bg-violet-100 text-violet-800 text-[11px] font-black items-center justify-center">{m.letter}</span></td>
                                                        <td className="px-2 py-1.5 font-semibold">{m.text}</td>
                                                        <td className="px-2 py-1.5 whitespace-nowrap">{m.width ? <span title={`CAD makes this marker for ${m.width}`}>{m.width_label}</span> : <span className="text-slate-400">any</span>}</td>
                                                        <td className="px-2 py-1.5 text-right">{piecesOf(m.lays[0].ratio)}</td>
                                                        <td className="px-2 py-1.5 text-right">{m.lays.length} · {m.lays.reduce((t, r) => t + r.plies, 0)}{m.lays.some(r => r.end_bit) ? ' (end-bit lay)' : ''}</td>
                                                        <td className="px-2 py-1.5 text-right text-slate-400">≈ {fmt(m.est_in, 1)} in</td>
                                                        <td className="px-2 py-1.5 text-right"><input inputMode="decimal" autoFocus={j === 0} className={`w-24 px-1.5 py-1 border rounded text-right ${tooLong ? 'border-rose-500' : 'border-slate-300'}`} value={x.len} onChange={e => set({ len: e.target.value.replace(/[^0-9.]/g, '') })} /></td>
                                                        <td className={`px-2 py-1.5 text-right whitespace-nowrap ${tooLong ? 'text-rose-700 font-semibold' : ''}`}>{ply ? `${fmt(ply, 2)} in · ${fmt(ply * 0.0254, 3)} m` : '—'}{tooLong ? ' — longer than the table' : ''}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                        <tfoot className="bg-slate-50 font-semibold border-t">
                                            <tr><td className="px-2 py-1.5" colSpan={4}>{cadOf(chosen.o.rows).length} CAD marker{cadOf(chosen.o.rows).length === 1 ? '' : 's'}{chosen.o.rows.some(r => r.no_cad) ? ' · single-size end-bit lays need none' : ''}</td><td className="px-2 py-1.5 text-right">{chosen.o.rows.length} · {chosen.o.rows.reduce((t, r) => t + r.plies, 0)}</td>
                                                <td className="px-2 py-1.5" colSpan={3}>{cadOf(chosen.o.rows).filter(m => lenOk(lens[m.key])).length} of {cadOf(chosen.o.rows).length} entered</td></tr>
                                        </tfoot>
                                    </table>
                                    <div className="mt-3 flex items-center gap-3">
                                        <PrimaryButton busy={fitting} disabled={busy || !cadOf(chosen.o.rows).every(m => lenOk(lens[m.key]))} onClick={calc}><MapIcon size={14} /> Calculate roll plan</PrimaryButton>
                                        {!cadOf(chosen.o.rows).every(m => lenOk(lens[m.key])) && <span className="text-xs text-slate-500">Enter CAD's length for every marker{cadOf(chosen.o.rows).some(m => m.width) ? ' and width' : ''}.</span>}
                                    </div>
                                    {fitRes && (
                                        <div className="mt-4 space-y-3">
                                            <p className={`text-sm rounded font-semibold px-3 py-2 ${fitRes.status === 'FITS' ? 'bg-emerald-50 border border-emerald-300 text-emerald-900' : fitRes.status === 'REFIT' ? 'bg-amber-100 border border-amber-300 text-amber-900' : 'bg-rose-600 text-white'}`}>{fitRes.note}</p>
                                            {fitRes.changes.length > 0 && (
                                                <table className="text-sm">
                                                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-1.5 text-left">Marker</th><th className="px-3 py-1.5 text-right">Plies chosen</th><th className="px-3 py-1.5 text-right">Plies now</th><th className="px-3 py-1.5 text-right">Change</th></tr></thead>
                                                    <tbody className="divide-y divide-slate-100">
                                                        {fitRes.changes.map((c, k) => <tr key={k}><td className="px-3 py-1">{c.ratio_text}{c.width ? <span className="ml-1 text-xs text-slate-500">on {c.width}</span> : null}{c.end_bit ? <span className="ml-1 text-[11px] font-semibold text-violet-700">end-bit lay</span> : null}</td><td className="px-3 py-1 text-right">{c.before}</td><td className="px-3 py-1 text-right font-semibold">{c.after}</td><td className={`px-3 py-1 text-right ${c.after < c.before ? 'text-rose-700' : 'text-emerald-700'}`}>{c.after > c.before ? '+' : ''}{c.after - c.before}</td></tr>)}
                                                    </tbody>
                                                    <tfoot className="bg-slate-50 font-semibold border-t"><tr><td className="px-3 py-1">Garments</td><td className="px-3 py-1 text-right">{fitRes.garments_before}</td><td className="px-3 py-1 text-right">{fitRes.option.garments}</td><td className="px-3 py-1 text-right">{fitRes.option.garments - fitRes.garments_before > 0 ? '+' : ''}{fitRes.option.garments - fitRes.garments_before}</td></tr></tfoot>
                                                </table>
                                            )}
                                            <div className="flex flex-wrap items-stretch gap-3">
                                                {fitRes.option.consumption && (
                                                    <div className="rounded-md bg-indigo-600 text-white px-3 py-2">
                                                        <div className="text-xl font-black leading-tight">{fmt(fitRes.option.consumption.all_in, 3)} {fitRes.option.uom}<span className="text-xs font-semibold"> a garment, all in</span></div>
                                                        <div className="text-[11px] text-indigo-100">on CAD's lengths · lays {fmt(fitRes.option.consumption.lays, 3)} · your marker figure {fmt(fitRes.option.consumption.typed, 3)}{bomPer ? ` · BOM ${fmt(bomPer, 3)}` : ''}</div>
                                                    </div>
                                                )}
                                                <div className="text-sm text-slate-700 rounded-md border border-slate-200 px-3 py-2">
                                                    <b>{fmt(fitRes.option.garments, 0)}</b> garments · {fitRes.option.over ? `${fitRes.option.over} over` : 'nothing over'}{fitRes.option.under ? ` · ${fitRes.option.under} under` : ''} the order
                                                    {fitRes.option.roll_fit && <div className="text-xs text-slate-500">waste {fmt(fitRes.option.roll_fit.waste, 2)} · end bits {fmt(fitRes.option.roll_fit.ends, 2)} {fitRes.option.uom} ({fitRes.option.roll_fit.ends_n}) · {fitRes.option.roll_fit.used} of {fitRes.option.roll_fit.rolls} rolls{fitRes.option.roll_fit.short_plies ? ` · ${fitRes.option.roll_fit.short_plies} plies short` : ''}</div>}
                                                </div>
                                                <div className="ml-auto flex items-center gap-3">
                                                    <PrimaryButton disabled={busy} onClick={() => take(fitRes.option)}><Check size={14} /> Use this plan</PrimaryButton>
                                                </div>
                                            </div>
                                            {mapColour && <RollMap inline title={`${chosen.i < 0 ? 'the best plan' : `option ${chosen.i + 1}`} on CAD's lengths${keep ? ' with the lays you kept' : ''}`} colour={mapColour} lays={[...keptRows, ...fitRes.option.rows]} sizes={d.sizes} consIn={mapCons} settings={d.settings} minIn={mapMin} allow={mapAllow} />}
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

// where the planner is in the suggestion: options → marker lengths → roll plan
function Steps({ at }) {
    const steps = ['Choose an option', 'CAD marker lengths', 'Roll plan'];
    return (
        <div className="flex items-center gap-2 mb-3 text-xs">
            {steps.map((t, i) => (
                <span key={t} className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${i + 1 === at ? 'bg-indigo-600 text-white' : i + 1 < at ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-500'}`}>
                        <span className="font-black">{i + 1 < at ? '✓' : i + 1}</span>{t}
                    </span>
                    {i < steps.length - 1 && <span className="text-slate-300">→</span>}
                </span>
            ))}
        </div>
    );
}

// The rolls the plan on screen spreads that have no width of their own or no shade band (every colour), one per roll.
const uncheckedOf = (ev) => {
    const out = new Map();
    for (const c of ev?.colours || []) for (const x of c.fabric?.fit?.unchecked || []) if (!out.has(x.roll_id)) out.set(x.roll_id, { ...x, colour: c.name });
    return [...out.values()];
};

// Roll checks (11 Dec 2026, migration 122): the planner asks for widths / shade bands; the fabric store (rolls in stock) and the
// cutting manager (rolls at cutting) enter them; the plan is sent once every roll it uses is checked.
function RollChecks({ d, ev, refreshRolls, setError }) {
    const [open, setOpen] = useState(false);
    const unchecked = uncheckedOf(ev);
    const requests = d.roll_checks || [];
    const live = requests.filter(q => q.status === 'OPEN');
    const asked = new Map(live.flatMap(q => q.pending_roll_ids.map(id => [id, q.request_no])));
    // every roll of the line (each colour's reserved rolls), once; an end bit stands for its roll
    const rolls = useMemo(() => {
        const out = new Map();
        for (const c of d.colours) for (const r of c.rolls || []) {
            if (!r.roll_id) continue;
            const m = (r.in || 0) * (LEN_PER_IN[c.uom] || 0);
            const x = out.get(r.roll_id);
            if (x) { x.qty += m; if (r.kind !== 'END_BIT' && x.kind === 'END_BIT') Object.assign(x, { label: r.label, kind: r.kind }); continue; }
            out.set(r.roll_id, { roll_id: r.roll_id, label: r.kind === 'END_BIT' ? `${r.label} (end bit — its roll)` : r.label, kind: r.kind, colour: c.name, uom: c.uom, qty: m,
                width: r.width, width_unit: r.width_unit, width_src: r.width_src, shade_group: r.shade_group, no_width: r.width_src === 'NOMINAL' || !r.width_src, no_shade: !r.shade_group });
        }
        return [...out.values()];
    }, [d.colours]);
    const missing = rolls.filter(r => r.no_width || r.no_shade);
    if (!missing.length && !requests.length) return null;
    const where = (k) => (k === 'STORE' ? 'Store' : 'Cutting');
    const count = (list, f) => list.filter(f).length;
    const gate = d.settings.require_roll_check !== false;
    return (
        <div className="mb-4 space-y-2">
            {unchecked.length > 0 && (
                <div className={`text-sm rounded-lg border px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 ${gate ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                    <span><Ruler size={14} className="inline mr-1" /><b>{unchecked.length} roll{unchecked.length === 1 ? '' : 's'} this plan uses {unchecked.length === 1 ? 'is' : 'are'} not checked</b>
                        {' '}({[count(unchecked, x => x.no_width) && `${count(unchecked, x => x.no_width)} no width of their own`, count(unchecked, x => x.no_shade) && `${count(unchecked, x => x.no_shade)} no shade band`].filter(Boolean).join(', ')})
                        {' · '}store {count(unchecked, x => x.kind === 'STORE')} · cutting {count(unchecked, x => x.kind !== 'STORE')}.
                        {gate ? ' The plan goes to the cutting manager once they are checked.' : ' (The cutting manager has switched the check off — you can still send.)'}</span>
                    {count(unchecked, x => !asked.has(x.roll_id)) > 0 && d.can.plan && <span className="text-xs">{count(unchecked, x => !asked.has(x.roll_id))} not asked for yet</span>}
                </div>
            )}
            <div className="text-sm rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold text-slate-700">Roll checks</span>
                <span className="text-slate-600">{missing.length ? `${missing.length} of ${rolls.length} rolls of this line without their own width or a shade band` : `all ${rolls.length} rolls of this line checked`}</span>
                {live.map(q => (
                    <Link key={q.id} to={`/v3/roll-checks/${q.id}`} className="text-indigo-700 hover:underline" title={q.note || ''}>
                        <b>{q.request_no}</b> — {q.done} of {q.rolls} done (store {q.store_done}/{q.store}, cutting {q.cutting_done}/{q.cutting}) · sent {dt(q.requested_at)}
                    </Link>
                ))}
                {requests.filter(q => q.status !== 'OPEN').slice(0, 3).map(q => (
                    <Link key={q.id} to={`/v3/roll-checks/${q.id}`} className="text-slate-500 hover:underline">{q.request_no} {q.status === 'DONE' ? 'done' : 'cancelled'}</Link>
                ))}
                <span className="ml-auto flex items-center gap-3">
                    <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline" onClick={() => refreshRolls('Rolls refreshed.')}><RefreshCw size={12} /> Refresh rolls</button>
                    {d.can.plan && missing.length + rolls.length > 0 && <SecondaryButton onClick={() => setOpen(true)}><Ruler size={14} /> Request roll check</SecondaryButton>}
                </span>
            </div>
            {open && <RequestDialog d={d} rolls={rolls} unchecked={unchecked} asked={asked} where={where} onClose={() => setOpen(false)}
                onSent={async (q) => { setOpen(false); await refreshRolls(`${q.request_no} sent: ${q.rolls.length} roll${q.rolls.length === 1 ? '' : 's'}${q.skipped ? ` (${q.skipped} already asked for)` : ''}.`); }} setError={setError} />}
        </div>
    );
}

function RequestDialog({ d, rolls, unchecked, asked, where, onClose, onSent, setError }) {
    // ticked: the rolls the plan uses that are not checked, else every roll without its own width or band; never one already asked for
    const [tick, setTick] = useState(() => {
        const first = unchecked.length ? unchecked.map(x => x.roll_id) : rolls.filter(r => r.no_width || r.no_shade).map(r => r.roll_id);
        return new Set(first.filter(id => !asked.has(id)));
    });
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const order = [...rolls].sort((a, b) => (b.no_width || b.no_shade) - (a.no_width || a.no_shade) || a.colour.localeCompare(b.colour) || String(a.label).localeCompare(String(b.label), undefined, { numeric: true }));
    const picked = order.filter(r => tick.has(r.roll_id));
    const uoms = [...new Set(picked.map(r => r.uom))];
    const send = async () => {
        setBusy(true); setErr(''); setError('');
        try { const res = await rollChecksApi.create({ order_line_id: d.line.id, rolls: [...tick], note }); await onSent(res.data); }
        catch (e) { setErr(apiError(e, 'Could not send the request.')); }
        finally { setBusy(false); }
    };
    const used = new Set(unchecked.map(x => x.roll_id));
    return (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-6 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center">
                    <div><h3 className="font-bold text-slate-800">Request roll check — {d.line.order_no} line {d.line.line_no}</h3>
                        <p className="text-xs text-slate-500">Rolls in the store go to the fabric store, rolls at cutting to the cutting manager. They measure the usable width (without selvedge, the narrowest of start, middle and end) and give the shade band. A roll already checked and ticked is checked again (width and band).</p></div>
                    <button type="button" className="ml-auto text-slate-400 hover:text-slate-700" onClick={onClose}><X size={18} /></button>
                </div>
                <div className="max-h-[60vh] overflow-y-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-xs uppercase text-slate-500 sticky top-0"><tr>
                            <th className="px-3 py-2 w-10"><input type="checkbox" aria-label="Tick all" checked={picked.length === order.filter(r => !asked.has(r.roll_id)).length && picked.length > 0}
                                onChange={e => setTick(new Set(e.target.checked ? order.filter(r => !asked.has(r.roll_id)).map(r => r.roll_id) : []))} /></th>
                            <th className="px-2 py-2 text-left">Roll</th><th className="px-2 py-2 text-left">Colour</th><th className="px-2 py-2 text-left">Where</th><th className="px-2 py-2 text-right">Length</th>
                            <th className="px-2 py-2 text-left">Width now</th><th className="px-2 py-2 text-left">Shade band</th><th className="px-2 py-2 text-left">Note</th>
                        </tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {order.map(r => {
                                const on = asked.get(r.roll_id);
                                return (
                                    <tr key={r.roll_id} className={tick.has(r.roll_id) ? 'bg-indigo-50/50' : on ? 'opacity-60' : ''}>
                                        <td className="px-3 py-1.5"><input type="checkbox" disabled={Boolean(on)} checked={tick.has(r.roll_id)} aria-label={`Check roll ${r.label}`}
                                            onChange={e => setTick(prev => { const n = new Set(prev); if (e.target.checked) n.add(r.roll_id); else n.delete(r.roll_id); return n; })} /></td>
                                        <td className="px-2 py-1.5 font-semibold">{r.label}</td><td className="px-2 py-1.5">{r.colour}</td><td className="px-2 py-1.5">{where(r.kind)}</td>
                                        <td className="px-2 py-1.5 text-right tabular-nums">{fmt(r.qty, 2)} {r.uom}</td>
                                        <td className={`px-2 py-1.5 ${r.no_width ? 'text-amber-700' : ''}`}>{r.width ? `${fmt(r.width, 1)} ${r.width_unit}` : '—'} {r.no_width ? (r.width ? "· fabric's width" : '· none') : `· ${r.width_src === 'MEASURED' ? 'roll check' : r.width_src === 'GRN' ? 'GRN' : 'store'}`}</td>
                                        <td className={`px-2 py-1.5 ${r.no_shade ? 'text-amber-700' : 'font-semibold'}`}>{r.shade_group || '—'}</td>
                                        <td className="px-2 py-1.5 text-xs text-slate-500">{on ? `asked on ${on}` : used.has(r.roll_id) ? 'this plan uses it' : ''}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr>
                            <td /><td className="px-2 py-2" colSpan={3}>Ticked {picked.length} of {order.length} rolls · store {picked.filter(r => r.kind === 'STORE').length} · cutting {picked.filter(r => r.kind !== 'STORE').length}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{uoms.length === 1 ? `${fmt(picked.reduce((t, r) => t + r.qty, 0), 2)} ${uoms[0]}` : ''}</td><td colSpan={3} />
                        </tr></tfoot>
                    </table>
                </div>
                <div className="px-5 py-3 border-t border-slate-200 flex items-end gap-3">
                    <label className="flex-1 text-xs font-semibold text-slate-500">Note to the store / cutting (optional)
                        <input className={`${inputCls} mt-1`} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. needed before Monday's lay" />
                    </label>
                    <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
                    <PrimaryButton busy={busy} disabled={busy || !picked.length} onClick={send}><Send size={14} /> Send request · {picked.length} roll{picked.length === 1 ? '' : 's'}</PrimaryButton>
                </div>
                {err && <div className="px-5 pb-3"><ErrorBox text={err} /></div>}
            </div>
        </div>
    );
}

function Flags({ ev }) {
    if (!ev.errors.length && !ev.flags.length) return null;
    return (
        <div className="mb-6 space-y-1.5">
            {ev.errors.map((e, i) => <p key={`e${i}`} className="text-sm rounded-lg bg-rose-600 text-white px-3 py-1.5">{e}</p>)}
            {ev.flags.map((f, i) => <p key={i} className={`text-sm rounded-lg px-3 py-1.5 border ${f.level === 'red' ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>{f.text}</p>)}
        </div>
    );
}

function Actions({ d, version, ev, editable, dirty, busy, run, save, unchecked = [] }) {
    const [mode, setMode] = useState(null);   // 'submit' | 'approve' | 'return'
    const [note, setNote] = useState('');
    useEffect(() => { setMode(null); setNote(''); }, [version.id]);
    const v = version;
    const can = v.can || {};
    const act = async (action, body, text) => { if (await run(() => cuttingApi.versionAction(v.id, action, body), text)) { setMode(null); setNote(''); } };
    const buttons = [];
    if (editable) {
        buttons.push(<PrimaryButton key="save" busy={busy} disabled={!dirty || ev.errors.length > 0} onClick={save}>Save</PrimaryButton>);
        const gated = d.settings.require_roll_check !== false && unchecked.length > 0;
        buttons.push(<SecondaryButton key="send" disabled={busy || dirty || ev.errors.length > 0 || !v.lays.length || gated} title={dirty ? 'Save first' : gated ? `${unchecked.length} roll${unchecked.length === 1 ? '' : 's'} not checked yet — see Roll checks above` : ''} onClick={() => setMode('submit')}><Send size={14} /> Send to cutting manager</SecondaryButton>);
        if (gated) buttons.push(<span key="gated" className="text-xs text-amber-700 font-semibold">Waiting for {unchecked.length} roll check{unchecked.length === 1 ? '' : 's'}</span>);
        buttons.push(<button key="discard" type="button" disabled={busy} className="text-sm text-slate-500 hover:text-rose-700" onClick={() => window.confirm(`Discard v${v.version_no}?`) && act('discard', {}, `v${v.version_no} discarded.`)}>Discard</button>);
    }
    if (d.can.plan && v.status === 'SUBMITTED') buttons.push(<SecondaryButton key="withdraw" disabled={busy} onClick={() => act('withdraw', {}, 'Taken back — it is a draft again.')}><Undo2 size={14} /> Take back</SecondaryButton>);
    if (can.approve_this) {
        buttons.push(<PrimaryButton key="approve" busy={busy} onClick={() => setMode('approve')}><Check size={14} /> Approve</PrimaryButton>);
        buttons.push(<SecondaryButton key="return" disabled={busy} onClick={() => setMode('return')}><X size={14} /> Send back</SecondaryButton>);
    } else if (d.can.approve && v.status === 'SUBMITTED') {
        buttons.push(<span key="own" className="text-sm text-slate-500">You sent this plan — another cutting manager approves it.</span>);
    }
    if (!buttons.length) return null;
    const needNote = mode === 'return' || (mode === 'submit' && ev.red);
    return (
        <div className="mb-6 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
                {buttons}
                {dirty && <span className="text-xs text-amber-700 font-semibold">Unsaved changes</span>}
                {editable && ev.errors.length > 0 && <span className="text-xs text-rose-700">Fix the limits above to save.</span>}
            </div>
            {mode && (
                <div className="mt-3 flex items-end gap-3">
                    <label className="flex-1 text-xs font-semibold text-slate-500">
                        {mode === 'submit' ? `Note for the cutting manager${ev.red ? ' (needed — the plan has red flags)' : ' (optional)'}` : mode === 'approve' ? 'Note (optional)' : 'Why it goes back (needed)'}
                        <input autoFocus className={`${inputCls} mt-1`} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} />
                    </label>
                    <PrimaryButton busy={busy} disabled={needNote && !note.trim()}
                        onClick={() => (mode === 'submit' ? act('submit', { note }, 'Sent to the cutting manager.') : mode === 'approve' ? act('approve', { note }, 'Approved — new cut batches can start from its lays.') : act('return', { reason: note }, 'Sent back to the planner.'))}>
                        {mode === 'submit' ? 'Send' : mode === 'approve' ? 'Approve' : 'Send back'}
                    </PrimaryButton>
                    <button type="button" className="text-sm text-slate-500 pb-2" onClick={() => setMode(null)}>Cancel</button>
                </div>
            )}
        </div>
    );
}

function Compare({ d, version, ev, compareId, setCompareId }) {
    const others = d.versions.filter(v => v.id !== version.id && v.status !== 'DISCARDED');
    if (!others.length) return null;
    const other = others.find(v => v.id === compareId);
    const oev = other?.evaluation;
    const row = (label, a, b, lowerIsBetter = true, digits = 0) => {
        const diff = (a ?? 0) - (b ?? 0);
        const good = lowerIsBetter ? diff < 0 : diff > 0;
        return (
            <tr key={label}><td className="px-4 py-1.5 text-slate-600">{label}</td><td className="px-3 py-1.5 text-right font-semibold">{a == null ? '—' : fmt(a, digits)}</td><td className="px-3 py-1.5 text-right">{b == null ? '—' : fmt(b, digits)}</td>
                <td className={`px-3 py-1.5 text-right ${diff ? (good ? 'text-emerald-700' : 'text-rose-700') : 'text-slate-400'}`}>{diff ? `${diff > 0 ? '+' : ''}${fmt(diff, digits)}` : '='}</td></tr>
        );
    };
    const fabric = (e) => e.colours.reduce((t, c) => t + (c.fabric.need || 0), 0);
    const fitSum = (e, k) => (e.colours.some(c => c.fabric.fit) ? e.colours.reduce((t, c) => t + (c.fabric.fit?.[k] || 0), 0) : null);
    return (
        <Section title="Compare versions" tone="sky" right={
            <select className="text-xs border border-slate-300 rounded px-2 py-1" value={compareId} onChange={e => setCompareId(e.target.value)}>
                <option value="">Compare v{version.version_no} with…</option>
                {others.map(v => <option key={v.id} value={v.id}>v{v.version_no} · {v.name} ({v.status.toLowerCase()})</option>)}
            </select>}>
            {oev && (
                <div className="grid grid-cols-2 gap-0 divide-x divide-slate-100">
                    <table className="w-full text-sm">
                        <thead className={TONE.sky.head}><tr className="text-xs uppercase"><th className="px-4 py-2 text-left">All colours</th><th className="px-3 py-2 text-right">v{version.version_no} (on screen)</th><th className="px-3 py-2 text-right">v{other.version_no}</th><th className="px-3 py-2 text-right">Difference</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {row('Markers', ev.totals.markers, oev.totals.markers)}
                            {row('Lays', ev.totals.lays, oev.totals.lays)}
                            {row('Garments planned', ev.totals.planned, oev.totals.planned, false)}
                            {row('Short of the band', ev.totals.short, oev.totals.short)}
                            {row('Above the band', ev.totals.over, oev.totals.over)}
                            {row('Fabric needed', fabric(ev), fabric(oev), true, 2)}
                            {row('Waste (roll check)', fitSum(ev, 'waste'), fitSum(oev, 'waste'), true, 2)}
                            {row('Usable end bits', fitSum(ev, 'ends'), fitSum(oev, 'ends'), true, 2)}
                        </tbody>
                    </table>
                    <table className="w-full text-sm">
                        <thead className={TONE.sky.head}><tr className="text-xs uppercase"><th className="px-4 py-2 text-left">Per colour — total vs order</th><th className="px-3 py-2 text-right">v{version.version_no}</th><th className="px-3 py-2 text-right">v{other.version_no}</th><th className="px-3 py-2 text-right">Difference</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {ev.colours.map(c => {
                                const o = oev.colours.find(x => x.colour_id === c.colour_id);
                                return row(c.name, c.totals.total - c.totals.ordered, o ? o.totals.total - o.totals.ordered : null, false);
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {!oev && <p className="px-4 py-3 text-sm text-slate-400"><GitCompare size={14} className="inline mr-1" />Pick a version to see markers, lays, garments, band and fabric side by side.</p>}
        </Section>
    );
}
