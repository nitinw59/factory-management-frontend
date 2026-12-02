// The work screen of the scan station (2 Dec 2026): one operator at one operation, covering the whole page.
//   active batches (loaded on the line at this stage) → tap one → its rolls → tap a roll → its bundles at this operation;
//   tap a bundle → recorded for the operator (all pieces left on it here) — "Undo" for 3 minutes, from this tablet.
// A handheld scanner works too: a bundle label scanned here is recorded the same way (bundle scanned).
// Leaves by itself after 90 s untouched, so the next person's bundles never land on the last operator.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, ScanLine, CheckCircle2, AlertTriangle, Undo2, Layers, Package, Loader2, Camera } from 'lucide-react';
import { claimsApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox, Loading } from '../components/ui';
import CameraScan from '../components/CameraScan';

export const n2 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
// Barcode scanning on the scan station, off for now (2 Dec 2026, owner: "remove barcode scanning for now" — the scan box kept
// the input focused, which opened the tablet's keyboard after every tap). Off: no scan box, no camera button, nothing focused
// by itself — operations, operators and bundles are tapped. true brings scanning (operation / ID cards, bundle labels) back.
export const SCANNING = false;
export const VIA = { CARD: 'ID card', PIN: 'override password', LIST: 'picked from the list', LAYOUT: 'picked from the list' };
const IDLE_MS = 90000;
// each batch its own colour (2 Dec 2026, owner: "highlight batch or change color") — header band, border, and its selected roll
const BATCH_TONES = [
    { band: 'bg-indigo-600', box: 'border-indigo-400 bg-indigo-50/60', on: 'border-indigo-800 bg-indigo-600 ring-indigo-300', sub: 'text-indigo-100' },
    { band: 'bg-teal-600', box: 'border-teal-400 bg-teal-50/60', on: 'border-teal-800 bg-teal-600 ring-teal-300', sub: 'text-teal-100' },
    { band: 'bg-amber-600', box: 'border-amber-400 bg-amber-50/60', on: 'border-amber-800 bg-amber-600 ring-amber-300', sub: 'text-amber-100' },
    { band: 'bg-rose-600', box: 'border-rose-400 bg-rose-50/60', on: 'border-rose-800 bg-rose-600 ring-rose-300', sub: 'text-rose-100' },
    { band: 'bg-violet-600', box: 'border-violet-400 bg-violet-50/60', on: 'border-violet-800 bg-violet-600 ring-violet-300', sub: 'text-violet-100' },
    { band: 'bg-sky-700', box: 'border-sky-400 bg-sky-50/60', on: 'border-sky-900 bg-sky-700 ring-sky-300', sub: 'text-sky-100' },
];

export default function ScanWorkModule({ op, worker, auth, lineParam, onClose }) {
    const [work, setWork] = useState(null);
    const [me, setMe] = useState(null);           // the worker's day (from /claims/worker)
    const [batchId, setBatchId] = useState(null);
    const [rollKey, setRollKey] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(null);       // label id being recorded
    const [recent, setRecent] = useState([]);     // claims recorded here: { id, bundle_code, qty, status, message, at }
    const [toast, setToast] = useState(null);
    const [code, setCode] = useState('');
    const [camera, setCamera] = useState(false);
    const [, tick] = useState(0);
    const input = useRef(null);
    const leftRef = useRef(null);
    const bundlesRef = useRef(null);
    const idle = useRef(null);
    const onCloseRef = useRef(onClose); onCloseRef.current = onClose;

    const touch = useCallback(() => { clearTimeout(idle.current); idle.current = setTimeout(() => onCloseRef.current(), IDLE_MS); }, []);
    useEffect(() => { touch(); return () => clearTimeout(idle.current); }, [touch]);
    // undo windows (2 Dec 2026, migration 108: admin's setting, default 2 min): the tile counts down every second
    const untilRef = useRef(new Map());   // claim id → end of its undo window (ms), for claims this tablet made before this screen opened
    const undoSecs = work?.undo_secs || 120;
    const focus = () => { if (SCANNING) setTimeout(() => { if (!camera) input.current?.focus(); }, 30); };

    const load = useCallback(() => claimsApi.work(lineParam, op.id).then(r => {
        for (const bt of r.data.batches) for (const rl of bt.rolls) for (const b of rl.bundles) if (b.undo && !untilRef.current.has(b.undo.claim_id)) untilRef.current.set(b.undo.claim_id, Date.now() + b.undo.secs_left * 1000);
        setWork(r.data);
    }).catch(err => setError(apiError(err, 'Failed to load the batches.'))), [lineParam, op.id]);
    useEffect(() => {
        load();
        claimsApi.worker({ line_id: lineParam, ...auth, ob_operation_id: op.id }).then(r => setMe(r.data)).catch(err => setError(apiError(err, 'Not recognised.')));
    }, [load, lineParam, op.id, auth]);
    useEffect(() => { focus(); });   // eslint-disable-line react-hooks/exhaustive-deps
    // a roll tapped: the rolls fold to one strip, so the panel just goes back to the top — the bundles are right under it
    useEffect(() => { if (rollKey && leftRef.current) leftRef.current.scrollTop = 0; }, [rollKey, batchId]);

    const batch = work?.batches.find(b => b.batch_id === batchId) || null;
    const roll = batch?.rolls.find(r => (r.batch_roll_id || 'none') === rollKey) || null;
    const myPieces = useMemo(() => recent.filter(r => r.status !== 'UNDONE').reduce((t, r) => t + r.qty, 0), [recent]);

    const record = async (ref, bundleCode) => {
        touch(); setError(''); setBusy(ref.label_id || 'scan');
        try {
            const { data } = await claimsApi.claim({ line_id: lineParam, ob_operation_id: op.id, ...ref, ...auth, source: ref.label_id ? 'PICK' : 'SCAN' });
            const held = data.claim?.status === 'HELD';
            if (data.already) setToast({ tone: 'slate', text: data.message });
            else {
                setRecent(rs => [{ id: data.claim.id, label_id: data.claim.label_id, bundle_code: data.claim.bundle_code || bundleCode, qty: data.claim.qty, status: data.claim.status, at: Date.now(), message: data.message }, ...rs].slice(0, 30));
                setToast({ tone: held || data.claim.out_of_sequence ? 'amber' : 'green', text: data.message, id: data.claim.id });
            }
            setMe(m => (m ? { ...m, today: data.today } : m));
            await load();
        } catch (err) { setError(apiError(err, 'Not recorded.')); } finally { setBusy(null); focus(); }
    };
    const undo = async (id) => {
        touch(); setError('');
        try {
            await claimsApi.undo(id); setRecent(rs => rs.map(r => (r.id === id ? { ...r, status: 'UNDONE' } : r))); setToast({ tone: 'slate', text: 'Undone — the bundle is open again.' });
            await load();
            claimsApi.worker({ line_id: lineParam, ...auth, ob_operation_id: op.id }).then(r => setMe(r.data)).catch(() => {});   // their day without it
        }
        catch (err) { setError(apiError(err, 'Could not undo.')); }
    };
    const onScan = (raw) => {
        const c = String(raw || '').trim(); setCode('');
        if (!c) return;
        if (/^OPN-\d+$/i.test(c) || /^OP\d+-[A-Z0-9]{4}$/i.test(c)) { setError('That is an operation card / ID card — close this screen to change the operation or person.'); return; }
        record({ code: c }, c);
    };
    const canUndo = (r) => r.status !== 'UNDONE' && Date.now() < r.at + undoSecs * 1000;
    // this operator's bundle recorded from this tablet within the window: { id, until } — a second tap undoes it
    const undoFor = (b) => {
        const r = recent.find(x => x.label_id === b.label_id && canUndo(x));
        if (r) return { id: r.id, until: r.at + undoSecs * 1000 };
        if (b.undo && b.undo.employee_id === worker.id && !recent.some(x => x.id === b.undo.claim_id && x.status === 'UNDONE')) { const until = untilRef.current.get(b.undo.claim_id); if (until && Date.now() < until) return { id: b.undo.claim_id, until }; }
        return null;
    };
    const anyUndo = Boolean(roll?.bundles.some(b => undoFor(b))) || recent.some(canUndo);
    useEffect(() => { if (!anyUndo) return undefined; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [anyUndo]);
    const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

    return (
        <div className="fixed inset-0 z-[400] bg-slate-100 flex flex-col" onPointerDown={touch} onClick={(e) => { if (!e.target.closest('input, button, a')) focus(); }}>
            {/* who and what */}
            <div className="bg-slate-900 text-white px-4 py-3 flex items-center gap-x-5">
                <div className="min-w-0 shrink">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Operator</p>
                    <p className="text-2xl xl:text-3xl font-black leading-tight truncate">{worker.name}{(me?.worker.grade || worker.grade) && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-white/15 align-middle">{me?.worker.grade || worker.grade}</span>}</p>
                    <p className="text-sm text-slate-300">No. {worker.id} · {auth.card ? 'ID card scanned' : 'picked from the list'}{worker.line_name ? ` · ${worker.line_name}` : ''}</p>
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Operation</p>
                    <p className="text-xl xl:text-2xl font-black leading-tight truncate"><span className="text-slate-400">#{op.seq_no}</span> {op.name}</p>
                    <p className="text-sm text-slate-300 truncate">{op.line_name} · {op.style_code} · {op.garment ? 'garment' : op.part_name || op.section_label} · {op.machine_code || '—'} · {op.sam} SAM{op.rate ? ` · ₹${op.rate} a piece` : ''}</p>
                </div>
                <div className="ml-auto shrink-0 flex items-center gap-4">
                    {me && <div className="text-right"><p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Today</p><p className="text-xl xl:text-2xl font-black tabular-nums whitespace-nowrap">{me.today.pieces} pcs · ₹{n2(me.today.amount)}</p><p className="text-sm text-slate-300 tabular-nums">{n2(me.today.earned_min)} min{me.today.held ? ` · ${me.today.held} held` : ''}{myPieces ? ` · ${myPieces} here now` : ''}</p></div>}
                    <button type="button" onClick={onClose} className="h-16 px-6 rounded-xl bg-white text-slate-900 text-xl font-black inline-flex items-center gap-2"><X size={24} /> Done</button>
                </div>
            </div>

            {/* scanner + messages */}
            <div className="px-4 pt-3 flex flex-wrap items-center gap-2">
                {SCANNING && <form onSubmit={(e) => { e.preventDefault(); onScan(code); }} className="flex items-center gap-2 bg-white border-2 border-indigo-300 rounded-xl px-3 h-12 w-80 max-w-full">
                    <ScanLine size={18} className="text-indigo-600 shrink-0" />
                    <input ref={input} value={code} onChange={e => setCode(e.target.value)} placeholder="…or scan a bundle label" className="flex-1 min-w-0 bg-transparent text-base focus:outline-none" aria-label="Scan a bundle" autoComplete="off" />
                    {busy === 'scan' && <Loader2 size={16} className="animate-spin text-indigo-600" />}
                </form>}
                {SCANNING && <button type="button" onClick={() => setCamera(true)} className="h-11 w-11 grid place-items-center rounded-xl border-2 border-slate-200 bg-white text-slate-600" aria-label="Scan a bundle with the camera"><Camera size={18} /></button>}
                {toast && <div className={`flex-1 min-w-[280px] flex items-center gap-2 rounded-xl px-4 h-12 text-lg font-black ${toast.tone === 'green' ? 'bg-emerald-600 text-white' : toast.tone === 'amber' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-white text-slate-700 border border-slate-200'}`}>
                    {toast.tone === 'green' ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertTriangle size={18} className="shrink-0" />}<span className="truncate">{toast.text}</span>
                    {toast.id && recent.find(r => r.id === toast.id && canUndo(r)) && <button type="button" onClick={() => undo(toast.id)} className={`ml-auto shrink-0 inline-flex items-center gap-1 px-3 h-8 rounded-lg font-black ${toast.tone === 'green' ? 'bg-white/20' : 'bg-white border border-amber-300'}`}><Undo2 size={14} /> Undo</button>}
                </div>}
            </div>
            {error && <div className="px-4 pt-2"><ErrorBox text={error} /></div>}

            <div className="flex-1 min-h-0 grid grid-cols-[1fr_280px] grid-rows-[minmax(0,1fr)] gap-3 p-4 pt-3">
                <div ref={leftRef} className="min-h-0 overflow-y-auto flex flex-col gap-3 pr-1">
                    {!work ? <Loading /> : <>
                        {/* 1 · rolls, grouped by batch (2 Dec 2026, owner: "instead of 2 step tap for batch and roll can we group roll buttons
                            inside batches and let user select") — one tap on a roll picks its batch too */}
                        <Step n="1" title="Roll" hint={work.batches.length ? `${work.batches.length} batch${work.batches.length === 1 ? '' : 'es'} loaded on this line` : null}>
                            {work.batches.length === 0 ? <p className="text-base font-semibold text-slate-500">{work.message || 'No batch loaded here with bundles for this operation.'}</p> : (
                                <div className="space-y-2">{work.batches.map((bt, bi) => { const T = BATCH_TONES[bi % BATCH_TONES.length]; const mineSel = batchId === bt.batch_id; return (
                                    <div key={bt.batch_id} className={`rounded-2xl border-[3px] overflow-hidden ${T.box} ${mineSel ? 'shadow-lg' : ''}`}>
                                        <div className={`flex items-center gap-3 px-4 ${roll ? 'py-1.5' : 'py-2.5'} text-white ${T.band}`}>
                                            <p className={`${roll ? 'text-lg' : 'text-2xl'} font-black leading-tight whitespace-nowrap`}>Batch {bt.floor_no ? `#${bt.floor_no}` : bt.batch_code}</p>
                                            <p className={`text-sm font-semibold truncate min-w-0 ${T.sub}`}>{bt.batch_code}{bt.order_no ? ` · ${bt.order_no}` : ''}</p>
                                            <div className="ml-auto w-36 shrink-0"><Progress open={bt.open} total={bt.total} light /></div>
                                        </div>
                                        {/* a roll picked: the rolls fold into one strip of chips so the bundles are on screen at once (2 Dec 2026, owner:
                                            "on selecting roll scroll to bundle is bit lazy or only scroll upto half") */}
                                        {roll ? (
                                            <div className="flex gap-2 p-2 overflow-x-auto">{bt.rolls.map(r => { const k = r.batch_roll_id || 'none'; const on = mineSel && rollKey === k; return (
                                                <button key={k} type="button" onClick={() => { setBatchId(bt.batch_id); setRollKey(k); touch(); }} className={`shrink-0 inline-flex items-center gap-2 h-12 px-3 rounded-xl border-[3px] text-lg font-black whitespace-nowrap ${on ? `${T.on} text-white ring-4` : r.open ? 'border-slate-300 bg-white text-slate-800' : 'border-emerald-300 bg-emerald-50 text-emerald-900'}`}>
                                                    Roll {r.floor_roll_no || r.roll_sequence || '—'}<span className={`text-xs font-bold ${on ? T.sub : 'text-slate-500'}`}>{r.colour} · {r.total - r.open}/{r.total}</span>
                                                </button>); })}</div>
                                        ) : (
                                            <div className="flex flex-wrap gap-2 p-2.5">{bt.rolls.map(r => { const k = r.batch_roll_id || 'none'; return (
                                                <button key={k} type="button" onClick={() => { setBatchId(bt.batch_id); setRollKey(k); touch(); }} className={`min-w-[160px] text-left rounded-xl border-[3px] px-3 py-2 active:scale-[0.98] ${r.open ? 'border-slate-300 bg-white text-slate-800' : 'border-emerald-300 bg-emerald-50 text-emerald-900'}`}>
                                                    <p className="text-2xl font-black leading-tight inline-flex items-center gap-1.5"><Layers size={18} className="opacity-60" />{r.floor_roll_no ? `Roll ${r.floor_roll_no}` : r.roll_sequence ? `Roll ${r.roll_sequence}` : 'No roll'}</p>
                                                    <p className="text-sm font-semibold truncate text-slate-600">{r.colour}{r.colour_code ? ` · ${r.colour_code}` : ''}</p>
                                                    <Progress open={r.open} total={r.total} />
                                                </button>); })}</div>
                                        )}
                                    </div>); })}</div>
                            )}
                        </Step>
                        {/* 3 · bundles */}
                        {roll && <div ref={bundlesRef} className="scroll-mt-1"><Step n="2" title={<>Bundles <span className={`normal-case tracking-normal whitespace-nowrap px-2 py-0.5 rounded-lg text-white ${BATCH_TONES[Math.max(0, work.batches.findIndex(x => x.batch_id === batchId)) % BATCH_TONES.length].band}`}>Batch {batch.floor_no ? `#${batch.floor_no}` : batch.batch_code} · Roll {roll.floor_roll_no || roll.roll_sequence || ''}</span></>} hint={`tap to record · ${roll.open} open · ${roll.left} pcs left`}>
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(185px,1fr))] gap-3">{roll.bundles.map(b => {
                                const mine = b.by.filter(x => x.employee_id === worker.id).reduce((t, x) => t + x.qty, 0);
                                const others = b.by.filter(x => x.employee_id !== worker.id);
                                const open = b.left > 0;
                                const u = undoFor(b);   // recorded just now by this tablet for this operator: a second tap undoes it
                                const leftMs = u ? u.until - Date.now() : 0;
                                return (
                                    <button key={b.label_id} type="button" disabled={(!open && !u) || !!busy} onClick={() => (u ? undo(u.id) : record({ label_id: b.label_id }, b.bundle_code))}
                                        className={`relative overflow-hidden text-left rounded-2xl border-[3px] px-4 py-3 min-h-[132px] transition ${busy === b.label_id ? 'border-indigo-600 bg-indigo-100 ring-4 ring-indigo-300' : u ? 'border-emerald-600 bg-emerald-100 ring-4 ring-emerald-200 shadow-md active:scale-[0.98] active:bg-rose-100' : open ? (b.claimed ? 'border-amber-500 bg-amber-50 shadow-md active:scale-[0.98] active:bg-amber-100' : 'border-indigo-500 bg-white shadow-md active:scale-[0.98] active:bg-indigo-100') : mine ? 'border-emerald-500 bg-emerald-100' : 'border-slate-200 bg-slate-100 opacity-60'}`}>
                                        <p className="text-3xl font-black text-slate-900 leading-none">Size {b.size_name}</p>
                                        <p className="mt-1 text-base font-bold text-slate-700 inline-flex items-center gap-1"><Package size={15} className="text-slate-400" />{b.bundle_code}</p>
                                        <p className="text-sm text-slate-600">{b.part_name ? `${b.part_name} · ` : ''}pcs {b.seq_from}–{b.seq_to}</p>
                                        <p className={`mt-1 text-xl font-black tabular-nums ${open ? (b.claimed ? 'text-amber-700' : 'text-indigo-700') : mine ? 'text-emerald-700' : 'text-slate-500'}`}>{open ? `${b.left} pcs${b.claimed ? ` of ${b.pieces}` : ''}` : mine ? `✓ ${mine} pcs — ${worker.name.split(' ')[0]}` : 'done'}</p>
                                        {others.length > 0 && <p className="text-sm text-slate-500 truncate">{others.map(x => `${x.name.split(' ')[0]} ${x.qty}${x.held ? ' (held)' : ''}`).join(', ')}</p>}
                                        {u && <>
                                            <p className="mt-1 inline-flex items-center gap-1 text-sm font-black text-rose-700"><Undo2 size={15} /> Tap again to undo · {mmss(leftMs)}</p>
                                            <span className="absolute left-0 bottom-0 h-1.5 bg-rose-500" style={{ width: `${Math.max(0, Math.min(100, (leftMs / (undoSecs * 1000)) * 100))}%` }} />
                                        </>}
                                        {busy === b.label_id && <Loader2 size={18} className="absolute top-2 right-2 animate-spin text-indigo-600" />}
                                    </button>);
                            })}</div>
                        </Step></div>}
                        {work && work.batches.length > 0 && !roll && <p className="text-lg font-bold text-indigo-700 px-1">Tap a roll to see its bundles.</p>}
                    </>}
                </div>

                {/* recorded here */}
                <div className="min-h-0 flex flex-col bg-white border border-slate-200 rounded-2xl">
                    <p className="px-3 pt-3 pb-2 text-sm font-black uppercase tracking-widest text-slate-500 border-b border-slate-100">Recorded now</p>
                    <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
                        {recent.map(r => (
                            <div key={r.id} className={`px-3 py-2 ${r.status === 'UNDONE' ? 'opacity-50' : ''}`}>
                                <p className="text-base font-black text-slate-800 flex items-center gap-2"><span className={r.status === 'UNDONE' ? 'line-through' : ''}>{r.bundle_code}</span><span className="ml-auto tabular-nums">{r.qty} pcs</span></p>
                                <p className="text-sm text-slate-500">{new Date(r.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {r.status === 'UNDONE' ? 'undone' : r.status === 'HELD' ? <span className="text-amber-700 font-bold">held for the supervisor</span> : 'done'}</p>
                                {canUndo(r) && <button type="button" onClick={() => undo(r.id)} className="mt-1 inline-flex items-center gap-1 px-3 h-10 rounded-lg border-2 border-slate-300 text-sm font-black text-slate-700"><Undo2 size={15} /> Undo · {mmss(r.at + undoSecs * 1000 - Date.now())}</button>}
                            </div>))}
                        {!recent.length && <p className="px-3 py-6 text-center text-sm text-slate-400">Bundles you tap appear here.</p>}
                    </div>
                    {recent.length > 0 && <p className="px-3 py-2 border-t border-slate-100 text-base font-black text-slate-700 tabular-nums">{recent.filter(r => r.status !== 'UNDONE').length} bundle(s) · {myPieces} pcs</p>}
                </div>
            </div>
            {camera && <CameraScan title="Scan a bundle label" onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); onScan(c); }} />}
        </div>
    );
}

function Step({ n, title, hint, grow, children }) {
    return (
        <div className={`bg-white border border-slate-200 rounded-2xl p-3 ${grow ? 'flex-1 min-h-0 overflow-y-auto' : ''}`}>
            <p className="mb-2.5 flex items-center gap-2 text-base font-black uppercase tracking-wider text-slate-700"><span className="w-8 h-8 rounded-full grid place-items-center bg-indigo-600 text-white text-sm">{n}</span>{title}{hint && <span className="normal-case tracking-normal text-sm font-semibold text-slate-500">· {hint}</span>}</p>
            {children}
        </div>
    );
}
function Progress({ open, total, light }) {
    const done = total - open;
    return (<div className="mt-1 flex items-center gap-2">
        <div className={`flex-1 h-2 rounded-full ${light ? 'bg-white/25' : 'bg-slate-200'}`}><div className={`h-2 rounded-full ${light ? 'bg-white' : 'bg-emerald-500'}`} style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        <p className={`text-sm font-bold tabular-nums whitespace-nowrap ${light ? 'text-indigo-100' : 'text-slate-600'}`}>{done}/{total} done</p>
    </div>);
}
