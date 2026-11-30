// Line layout (28 Nov 2026, migration 97; operation-wise production and piece rate, phase 2): who works which operation on a
// line today. A line works one stage, so it lists the style's bulletin operations of that stage. The supervisor picks a person
// (tap, or scan their ID card) and taps an operation; taps a person on an operation to move them or take them off. Each
// operation shows the people on it against the bulletin's workstations and balanced need, and what it can make per hour; the
// bottleneck says what the line can make in a shift. Tablet first (the supervisor walks the line); every move is kept.
// 1 Dec 2026 (owner: "same qr will be used by supervisor to select and assign operator to build layout"): the operation can
// be picked first — scan the QR label on the machine (OPN-<id>, printed from the bulletin) or tap the operation — then scan
// the person's ID card or tap them; the camera reads both codes on a tablet without a scanner.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Play, ScanLine, X, ArrowRightLeft, UserMinus, AlertTriangle, Flame, Users, ChevronDown, Printer, Camera, Crosshair } from 'lucide-react';
import CameraScan from '../components/CameraScan';
import Modal from '../../shared/Modal';
import { layoutApi, operatorsApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { printOperationCards } from './cardPrint';

const n2 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const half = (s) => (s === 1 ? '' : s === 0.5 ? ' ½' : ` ${n2(s)}`);
const fmtDay = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' }) : '');
const REASON = { MOVED: 'moved', REMOVED: 'taken off', OTHER_LINE: 'went to another line', NEW_LAYOUT: 'style changed' };

export default function LineLayoutPage() {
    const [params, setParams] = useSearchParams();
    const [lines, setLines] = useState(null);
    const [today, setToday] = useState(null);
    const lineId = params.get('line') || '';
    const date = params.get('date') || '';
    const [board, setBoard] = useState(null);
    const [tab, setTab] = useState(null);           // layout id
    const [picked, setPicked] = useState(null);      // person id waiting to be placed
    const [pickedOp, setPickedOp] = useState(null);  // operation id waiting for a person (scanned QR or tapped)
    const [camera, setCamera] = useState(false);
    const [chip, setChip] = useState(null);          // { slot_id, employee_id, name, opId }
    const [confirm, setConfirm] = useState(null);    // { body, message }
    const [starting, setStarting] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        layoutApi.lines().then(r => {
            setLines(r.data.lines); setToday(r.data.today);
            if (!params.get('line') && r.data.lines.length) setParams({ line: (r.data.lines.find(l => l.mine) || r.data.lines.find(l => l.stage_name && !/cutting/i.test(l.stage_name)) || r.data.lines[0]).id }, { replace: true });
        }).catch(err => setError(apiError(err, 'Failed to load the lines.')));
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    const load = useCallback(() => {
        if (!lineId) return Promise.resolve();
        return layoutApi.board(lineId, date || undefined).then(r => {
            setBoard(r.data);
            setTab(t => (r.data.layouts.some(l => l.id === t) ? t : r.data.layouts[r.data.layouts.length - 1]?.id || null));
        }).catch(err => setError(apiError(err, 'Failed to load the line.')));
    }, [lineId, date]);
    useEffect(() => { setBoard(null); setPicked(null); setPickedOp(null); setError(''); load(); }, [load]);
    useEffect(() => { setPickedOp(null); }, [tab]);

    const layout = board?.layouts.find(l => l.id === tab) || null;
    const personOf = useMemo(() => new Map((board?.people || []).map(p => [p.id, p])), [board]);
    const editable = Boolean(board?.editable);

    const act = async (fn) => {
        setBusy(true); setError('');
        try { await fn(); await load(); } catch (err) {
            const d = err?.response?.data;
            if (d?.confirm_needed) return setConfirm({ message: d.error, retry: fn });
            setError(apiError(err, 'Something went wrong.'));
        } finally { setBusy(false); }
    };
    // place the picked person; a person on another line comes back as confirm_needed → the confirm modal calls fn(true)
    const placeOn = (opId, emp) => {
        if (!emp || !layout) return;
        const lid = layout.id;
        const fn = async (c = false) => { await layoutApi.assign(lid, { ob_operation_id: opId, employee_id: emp, confirm: c }); setPicked(null); setPickedOp(null); };
        act(fn);
    };
    const place = (opId) => placeOn(opId, picked);
    // a person tapped or scanned: onto the operation picked first, else held until an operation is tapped / scanned
    const choosePerson = (id) => { if (id && pickedOp && editable) placeOn(pickedOp, id); else setPicked(id); };
    const scrollToOp = (id) => setTimeout(() => document.getElementById(`op-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    const pickOp = (id) => setPickedOp(cur => (String(cur) === String(id) ? null : id));   // a tap toggles
    const selectOp = (id) => { setPickedOp(id); scrollToOp(id); };                         // a scan selects

    // ID card scanner (keyboard wedge): a code typed fast and ended with Enter picks the person
    const [scan, setScan] = useState('');
    const scanRef = useRef(null);
    const handleCode = async (raw) => {
        const code = String(raw || '').trim();
        if (!code) return;
        const op = /^OPN-(\d+)$/i.exec(code);
        if (op) {   // an operation label: pick the operation (on this layout, or switch to the layout that has it)
            const id = op[1];
            const here = layout?.operations.find(o => String(o.id) === id);
            const other = !here && board?.layouts.find(l => l.operations.some(o => String(o.id) === id));
            if (!here && !other) return setError(`${code.toUpperCase()} is not on ${board?.line.name || 'this line'}'s layout today — another stage or style, or a label of an older bulletin version (print the new labels).`);
            setError('');
            if (other) setTab(other.id);
            if (picked && here && editable) return placeOn(id, picked);
            return setTimeout(() => selectOp(id), other ? 80 : 0);
        }
        try { const { data } = await operatorsApi.byCard(code); setError(''); if (!personOf.has(data.id)) await load(); choosePerson(data.id); }
        catch (err) { setError(apiError(err, `Card ${code} not found.`)); }
    };
    const onScan = async (e) => { e.preventDefault(); const code = scan; setScan(''); await handleCode(code); };

    if (!lines) return error ? <ErrorBox text={error} /> : <Loading />;
    const pickedP = picked ? personOf.get(picked) : null;
    const pickedO = pickedOp && layout ? layout.operations.find(o => String(o.id) === String(pickedOp)) : null;
    const t = layout?.totals;
    const shortOfTarget = t?.bottleneck && t.target_peak && t.bottleneck.per_shift < t.target_peak;

    return (
        <div className="space-y-3 pb-24">
            <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-black text-slate-900">Line layout</h1>
                <span className="text-sm text-slate-500">{date && date !== today ? `${fmtDay(date)} — read only` : `Today, ${fmtDay(today)}`}</span>
                <input type="date" className="ml-auto px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={date || today || ''} max={today || undefined}
                    onChange={e => setParams({ line: lineId, ...(e.target.value && e.target.value !== today ? { date: e.target.value } : {}) })} aria-label="Day" />
            </div>
            <div className="flex flex-wrap gap-2">
                {lines.filter(l => l.stage_name && !/cutting/i.test(l.stage_name)).map(l => (
                    <button key={l.id} type="button" onClick={() => setParams({ line: l.id, ...(date ? { date } : {}) })}
                        className={`px-3.5 py-2 rounded-xl text-sm font-bold border ${l.id === lineId ? 'bg-indigo-600 text-white border-indigo-600' : l.mine ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-white text-slate-700 border-slate-200'}`}>
                        {l.name}<span className={`ml-1.5 text-[11px] font-semibold ${l.id === lineId ? 'text-indigo-100' : 'text-slate-400'}`}>{l.layouts.length ? `${l.layouts.reduce((s, x) => s + Number(x.people), 0)} placed` : 'no layout'}</span>
                    </button>
                ))}
            </div>
            <ErrorBox text={error} />
            {!board ? <Loading /> : (<>
                <p className="text-sm text-slate-600"><b>{board.line.name}</b> · {board.line.stage_name || 'no 3.0 stage'} · supervisor {board.line.supervisor_name || '—'}
                    {!board.may_edit_line && <span className="text-slate-400"> · you look only</span>}
                    {board.last_punch_day && board.last_punch_day < board.date && <span className="ml-2 text-amber-800">· attendance last came in for {fmtDay(board.last_punch_day)} — “not punched” may just be late data</span>}</p>

                {/* layouts (one per style) */}
                <div className="flex flex-wrap items-center gap-2">
                    {board.layouts.map(l => (
                        <button key={l.id} type="button" onClick={() => setTab(l.id)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${l.id === tab ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-200'}`}>
                            {l.style_code} · OB v{l.version_no}<span className="ml-1.5 text-[11px] font-semibold opacity-70">{l.totals.people} people</span>
                        </button>
                    ))}
                    {editable && board.line.stage_type_id && <SecondaryButton onClick={() => setStarting(true)}><Play size={14} /> {board.layouts.length ? 'Another style' : 'Start today\'s layout'}</SecondaryButton>}
                    {layout && <SecondaryButton onClick={() => printOperationCards(layout.operations, { lineName: board.line.name, styleCode: layout.style_code, versionNo: layout.version_no }).catch(e => setError(e.message))}
                        title="A card per operation to stick at the workstation — scanned with the worker's ID and the bundle"><Printer size={14} /> Operation cards</SecondaryButton>}
                </div>

                {!layout ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
                        {board.layouts.length ? 'Pick a style above.' : editable ? 'No layout yet today — start it for the style running on the line.' : 'No layout on this day.'}
                    </div>
                ) : (<>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                        <Stat label="People placed" value={t.people} sub={`${t.covered} of ${t.operations} operations covered · bulletin ${n2(t.planned_ws)} workstations`} tone={t.covered < t.operations ? 'amber' : null} />
                        <Stat label="Line can make" value={t.bottleneck ? `${n2(t.bottleneck.per_shift)} / shift` : '—'} tone={shortOfTarget ? 'rose' : null}
                            sub={t.bottleneck ? (t.bottleneck.nobody ? `nobody on #${t.bottleneck.seq_no} ${t.bottleneck.name}` : `bottleneck #${t.bottleneck.seq_no} ${t.bottleneck.name} · ${n2(t.bottleneck.pcs_per_hour)} pcs/hr`) : ''} />
                        <Stat label="Bulletin target" value={`${n2(t.target_peak)} / shift`} sub={`at peak · ${n2(t.target_avg)} at average`} />
                        <Stat label="To check" value={`${t.low_grade} grade · ${t.not_punched} punch`} sub="lower grade than the operation · placed but not punched today" tone={t.low_grade || t.not_punched ? 'amber' : null} />
                    </div>

                    <div className="grid lg:grid-cols-[minmax(0,1fr)_330px] gap-3 items-start">
                        <Operations layout={layout} picked={pickedP} pickedOp={pickedO?.id} editable={editable} onPlace={(opId) => place(opId)} onPickOp={pickOp} onChip={(c) => editable && setChip(c)} />
                        <People board={board} layout={layout} picked={picked} setPicked={choosePerson} editable={editable}
                            scan={scan} setScan={setScan} onScan={onScan} scanRef={scanRef} onCamera={() => setCamera(true)} />
                    </div>
                    <Moves layout={layout} />
                </>)}
            </>)}

            {pickedO && !pickedP && editable && (
                <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 bg-slate-800 text-white rounded-2xl shadow-xl px-4 py-3 text-sm max-w-[92vw]">
                    <Crosshair size={18} />
                    <span><b>#{pickedO.seq_no} {pickedO.name}</b> ({n2(pickedO.people)} of {n2(pickedO.balanced_ws)}) — scan an ID card or tap a person to put them here</span>
                    <button type="button" onClick={() => setPickedOp(null)} className="p-1 rounded-lg hover:bg-slate-700" aria-label="Cancel"><X size={18} /></button>
                </div>
            )}
            {camera && <CameraScan title="Scan the operation QR or the ID card" onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); handleCode(c); }} />}
            {pickedP && editable && layout && (
                <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 bg-indigo-700 text-white rounded-2xl shadow-xl px-4 py-3 text-sm">
                    <Users size={18} />
                    <span><b>{pickedP.name}</b>{pickedP.grade ? ` · grade ${pickedP.grade}` : ''}{pickedP.placed.length ? ` · now on ${pickedP.placed.map(x => `${x.line_name} ${x.operation}`).join(', ')}` : ''} — tap an operation to place</span>
                    <button type="button" onClick={() => setPicked(null)} className="p-1 rounded-lg hover:bg-indigo-600" aria-label="Cancel"><X size={18} /></button>
                </div>
            )}
            {chip && layout && <ChipModal chip={chip} layout={layout} busy={busy} onClose={() => setChip(null)}
                onMove={(opId) => { setChip(null); act(() => layoutApi.move(chip.slot_id, opId)); }}
                onEnd={() => { setChip(null); act(() => layoutApi.end(chip.slot_id)); }} />}
            {confirm && (
                <Modal title="Move from another line?" onClose={() => setConfirm(null)}>
                    <div className="space-y-4 w-[min(480px,86vw)]">
                        <p className="text-sm text-slate-700">{confirm.message}</p>
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setConfirm(null)}>Cancel</SecondaryButton>
                            <PrimaryButton onClick={() => { const r = confirm.retry; setConfirm(null); act(() => r(true)); }}>Move them here</PrimaryButton></div>
                    </div>
                </Modal>
            )}
            {starting && <StartModal board={board} onClose={() => setStarting(false)} onDone={async (l) => { setStarting(false); await load(); setTab(l.id); }} />}
        </div>
    );
}

function Stat({ label, value, sub, tone }) {
    const cls = tone === 'rose' ? 'border-rose-200 bg-rose-50' : tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white';
    return <div className={`border rounded-xl px-3 py-2 ${cls}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-lg font-black text-slate-900 tabular-nums">{value}</p><p className="text-[11px] text-slate-500">{sub}</p></div>;
}

// The operations of the line's stage, by section: people on each, against the bulletin
function Operations({ layout, picked, pickedOp, editable, onPlace, onPickOp, onChip }) {
    const groups = [];
    for (const o of layout.operations) {
        const g = groups[groups.length - 1];
        if (!g || g.label !== (o.section_label || '')) groups.push({ label: o.section_label || '', ops: [o] }); else g.ops.push(o);
    }
    const neck = layout.totals.bottleneck?.id;
    return (
        <div className="space-y-3">
            {groups.map((g, gi) => (
                <div key={gi} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    {g.label && <p className="px-3 py-1.5 bg-indigo-50/70 text-xs font-black text-indigo-900 border-b border-indigo-100">{g.label} · {g.ops.length} operation{g.ops.length !== 1 ? 's' : ''} · {n2(g.ops.reduce((t, o) => t + o.people, 0))} people</p>}
                    <div className="divide-y divide-slate-100">
                        {g.ops.map(o => {
                            const empty = o.people === 0; const short = !empty && o.short > 0.05; const target = Boolean(picked) && editable;
                            const sel = pickedOp != null && String(pickedOp) === String(o.id);
                            return (
                                <div key={o.id} id={`op-${o.id}`} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 ${sel ? 'bg-indigo-100 ring-2 ring-inset ring-indigo-500' : o.id === neck ? 'bg-amber-50' : ''} ${editable ? 'cursor-pointer hover:bg-indigo-50' : ''}`}
                                    onClick={editable ? () => (target ? onPlace(o.id) : onPickOp(o.id)) : undefined} role={editable ? 'button' : undefined}>
                                    <div className="min-w-[190px] flex-1">
                                        <p className="font-bold text-slate-800 text-sm">#{o.seq_no} {o.name}{o.id === neck && <Flame size={13} className="inline ml-1 -mt-0.5 text-amber-600" />}</p>
                                        <p className="text-[11px] text-slate-500">grade {o.grade || '—'} · {o.machine_code || '—'} · {n2(o.sam)} SAM{o.part_name ? ` · ${o.part_name}` : ''}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 flex-[2] min-w-[200px]">
                                        {o.on.map(p => (
                                            <button key={p.slot_id} type="button" onClick={(e) => { e.stopPropagation(); onChip({ slot_id: p.slot_id, employee_id: p.employee_id, name: p.name, opId: o.id }); }}
                                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border ${p.low_grade ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'} ${p.present === false ? 'border-dashed' : ''}`}
                                                title={`${p.low_grade ? `Grade ${p.grade} on a grade ${o.grade} operation. ` : ''}${p.present === false ? 'Not punched today. ' : ''}Since ${new Date(p.since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}>
                                                {p.name}{p.grade && <span className="opacity-60">{p.grade}</span>}{half(p.share)}{p.low_grade && <AlertTriangle size={11} />}
                                            </button>
                                        ))}
                                        {empty && <span className="text-xs font-bold text-rose-700">nobody</span>}
                                        {target && <span className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-dashed border-indigo-300 text-indigo-700">+ place here</span>}
                                    </div>
                                    <div className="text-right text-xs tabular-nums w-[132px]">
                                        <p className={`font-black ${empty ? 'text-rose-700' : short ? 'text-amber-700' : 'text-slate-800'}`}>{n2(o.people)} of {n2(o.balanced_ws)} needed</p>
                                        <p className="text-slate-500">bulletin {n2(o.workstations)} · {n2(o.pcs_per_hour)} pcs/hr</p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
}

// People to place: scan a card, search; this line's people not placed, placed here, and (on search) everyone present
function People({ board, layout, picked, setPicked, editable, scan, setScan, onScan, scanRef, onCamera }) {
    const [q, setQ] = useState('');
    const [others, setOthers] = useState(false);
    const here = new Set(layout.operations.flatMap(o => o.on.map(p => p.employee_id)));
    const match = (p) => !q || `${p.name} ${p.id} ${p.card_code || ''}`.toLowerCase().includes(q.toLowerCase());
    const roster = board.people.filter(p => p.on_roster && !p.placed.length && match(p));
    const placedHere = board.people.filter(p => here.has(p.id) && match(p));
    const elsewhere = board.people.filter(p => !p.on_roster && !here.has(p.id) && p.present && match(p));
    const Row = ({ p }) => (
        <button type="button" disabled={!editable} onClick={() => setPicked(picked === p.id ? null : p.id)}
            className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm border-b border-slate-100 ${picked === p.id ? 'bg-indigo-600 text-white' : 'hover:bg-slate-50'} disabled:cursor-default`}>
            <span className={`w-6 h-6 shrink-0 rounded-full grid place-items-center text-[11px] font-black ${picked === p.id ? 'bg-white text-indigo-700' : p.grade ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-400'}`}>{p.grade || '–'}</span>
            <span className="min-w-0 flex-1"><span className="font-semibold block truncate">{p.name}</span>
                <span className={`text-[11px] ${picked === p.id ? 'text-indigo-100' : 'text-slate-500'}`}>No. {p.id}{p.line_name && !p.on_roster ? ` · ${p.line_name}` : ''}{p.placed.length ? ` · ${p.placed.map(x => (x.layout_id === layout.id ? x.operation : `${x.line_name}`)).join(', ')}` : ''}</span></span>
            <span className={`text-[10px] font-bold ${p.present ? (picked === p.id ? 'text-emerald-200' : 'text-emerald-700') : (picked === p.id ? 'text-indigo-200' : 'text-slate-400')}`}>{p.present ? `in ${(p.punch_in || '').slice(0, 5)}` : 'no punch'}</span>
        </button>
    );
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden lg:sticky lg:top-4">
            {editable && (
                <form onSubmit={onScan} className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50">
                    <ScanLine size={16} className="text-slate-500" />
                    <input ref={scanRef} value={scan} onChange={e => setScan(e.target.value)} placeholder="Scan ID card or operation QR" className="flex-1 bg-transparent text-sm focus:outline-none" aria-label="Scan ID card or operation QR" />
                    <button type="button" onClick={onCamera} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200" title="Scan with the camera" aria-label="Scan with the camera"><Camera size={16} /></button>
                </form>
            )}
            <div className="px-3 py-2 border-b border-slate-200"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, number…" className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div className="max-h-[62vh] overflow-y-auto">
                <p className="px-3 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">{board.line.name} — not placed ({roster.length})</p>
                {roster.map(p => <Row key={p.id} p={p} />)}
                {!roster.length && <p className="px-3 pb-2 text-xs text-slate-400">Everyone on the line is placed.</p>}
                <p className="px-3 pt-3 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">On this layout ({placedHere.length})</p>
                {placedHere.map(p => <Row key={p.id} p={p} />)}
                <button type="button" onClick={() => setOthers(!others)} className="w-full flex items-center gap-1 px-3 pt-3 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Present, from other lines ({elsewhere.length}) <ChevronDown size={12} className={others ? 'rotate-180' : ''} /></button>
                {(others || q) && elsewhere.map(p => <Row key={p.id} p={p} />)}
            </div>
        </div>
    );
}

function Moves({ layout }) {
    if (!layout.moves.length) return null;
    return (
        <details className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-slate-400">The day's placings and moves ({layout.moves.length})</summary>
            <ul className="mt-2 space-y-0.5 text-xs">
                {[...layout.moves].reverse().map(m => (
                    <li key={m.id}><span className="text-slate-400">{new Date(m.from_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{m.to_at ? `–${new Date(m.to_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span> · <b>{m.name}</b> on {m.operation}
                        {m.to_at ? <span className="text-slate-500"> · {REASON[m.end_reason] || m.end_reason}{m.ended_by_name ? ` by ${m.ended_by_name}` : ''}</span> : <span className="text-emerald-700"> · now</span>}{m.assigned_by_name ? <span className="text-slate-400"> · placed by {m.assigned_by_name}</span> : null}</li>
                ))}
            </ul>
        </details>
    );
}

function ChipModal({ chip, layout, busy, onClose, onMove, onEnd }) {
    const [to, setTo] = useState('');
    return (
        <Modal title={chip.name} onClose={onClose}>
            <div className="space-y-4 w-[min(520px,86vw)]">
                <p className="text-sm text-slate-600">On #{layout.operations.find(o => o.id === chip.opId)?.seq_no} {layout.operations.find(o => o.id === chip.opId)?.name}.</p>
                <div className="flex items-center gap-2">
                    <select className="flex-1 px-3 py-2.5 text-sm border border-slate-300 rounded-lg" value={to} onChange={e => setTo(e.target.value)} aria-label="Move to">
                        <option value="">Move to…</option>
                        {layout.operations.filter(o => o.id !== chip.opId).map(o => <option key={o.id} value={o.id}>#{o.seq_no} {o.name} ({n2(o.people)} of {n2(o.balanced_ws)})</option>)}
                    </select>
                    <PrimaryButton onClick={() => onMove(to)} disabled={!to || busy}><ArrowRightLeft size={14} /> Move</PrimaryButton>
                </div>
                <div className="flex justify-between">
                    <SecondaryButton onClick={onEnd} disabled={busy}><UserMinus size={14} /> Take off this operation</SecondaryButton>
                    <SecondaryButton onClick={onClose}>Close</SecondaryButton>
                </div>
            </div>
        </Modal>
    );
}

function StartModal({ board, onClose, onDone }) {
    const [style, setStyle] = useState(board.styles.find(s => s.loaded.length && s.ob && !board.layouts.some(l => l.style_id === s.id))?.id || '');
    const [copy, setCopy] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [report, setReport] = useState(null);
    const go = async () => {
        setBusy(true); setError('');
        try { const { data } = await layoutApi.start({ line_id: board.line.id, style_id: style, copy }); if (data.copy_report?.from) setReport({ ...data.copy_report, layout: data }); else onDone(data); }
        catch (err) { setError(apiError(err, 'Failed to start the layout.')); } finally { setBusy(false); }
    };
    if (report) return (
        <Modal title="Layout started" onClose={() => onDone(report.layout)}>
            <div className="space-y-3 w-[min(520px,86vw)] text-sm">
                <p>{report.copied} {report.copied === 1 ? 'person' : 'people'} placed as on {fmtDay(report.from)}.</p>
                {report.skipped.length > 0 && <ul className="text-xs text-amber-900 bg-amber-50 rounded px-3 py-2 list-disc pl-6">{report.skipped.map((s, i) => <li key={i}>{board.people.find(p => p.id === s.employee_id)?.name || `No. ${s.employee_id}`}: {s.why}</li>)}</ul>}
                <div className="flex justify-end"><PrimaryButton onClick={() => onDone(report.layout)}>Open the layout</PrimaryButton></div>
            </div>
        </Modal>
    );
    return (
        <Modal title={`Start today's layout — ${board.line.name}`} onClose={onClose}>
            <div className="space-y-4 w-[min(560px,86vw)]">
                <p className="text-sm text-slate-600">The style running on the line. Its {board.line.stage_name} operations come from its operation bulletin in force.</p>
                <div className="space-y-1.5 max-h-[45vh] overflow-y-auto">
                    {board.styles.map(s => {
                        const has = board.layouts.some(l => l.style_id === s.id);
                        return (
                            <label key={s.id} className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border text-sm ${style === s.id ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200'} ${!s.ob || has ? 'opacity-50' : 'cursor-pointer'}`}>
                                <input type="radio" checked={style === s.id} onChange={() => setStyle(s.id)} disabled={!s.ob || has} />
                                <span className="flex-1"><b>{s.style_code}</b> <span className="text-slate-500">{s.name}</span>
                                    <span className="block text-[11px] text-slate-500">{s.loaded.length ? `on this line: ${s.loaded.slice(0, 4).join(', ')}${s.loaded.length > 4 ? ' …' : ''}` : 'not loaded on this line'}</span></span>
                                <span className="text-xs font-bold">{has ? 'started' : s.ob ? `OB v${s.ob.version_no}` : <span className="text-rose-700">no bulletin</span>}</span>
                            </label>
                        );
                    })}
                    {!board.styles.length && <p className="text-sm text-slate-400">No style has an operation bulletin in force yet.</p>}
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={copy} onChange={e => setCopy(e.target.checked)} /> Place the people of this line's last layout of the style again</label>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !style}><Play size={14} /> Start</PrimaryButton></div>
            </div>
        </Modal>
    );
}
