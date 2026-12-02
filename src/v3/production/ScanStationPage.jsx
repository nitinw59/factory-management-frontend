// Scan station — redesigned 2 Dec 2026. Owner: "completly redesign ui and ux workflow of page — 1/3 of page shows list of Operations
// with filter by stage and each operation is linked to operator selector as user select operator it opens module which cover
// complete page and button for active batch on selecting batch rolls are loaded and on selecting roll bundles of that roll loaded
// as user select bundle it is recorded as pieces completed and linked to operator — visually its map from operation to operator
// to bundles completed summary on clicking bundle completed summary show bundles details".
//
//   first the line (owner, 2 Dec: "we have same section tablet user working whole floor can we line selector before scan dialoge and
//   let user select for which he is recording production") — big tiles per line, remembered on the tablet, "Change line" in the
//   header; a bundle still records only on a line its batch is loaded on. Then
//   one full-width map (owner, 2 Dec: "why 1/3 left of screen is with list of operations remove it"): today's operations — the
//   line's stage in the bulletin of each style loaded there, no line layout needed — grouped by line · style, filter by stage and
//   search in the header. Each operation → the operators who worked on it today → what each has done (bundles · pieces · ₹; tap =
//   the bundles). Tap an operation or "+ Operator" → the operator list (active employees, this line's first, then those punched
//   in) → the work screen (ScanWorkModule: batch → roll → bundle, a tap records the bundle). Tap an operator → their work screen.
// A handheld scanner (when SCANNING is on — off for now, 2 Dec 2026): an operation card (OPN-…) picks the operation; then an ID
// card opens that person's work on it.
// Every rule is the server's (claimsController): batch loaded on the line, part / range, once per operation, the hour cap, off
// hour cap held. Built for the section tablet (landscape) — big targets, no hover.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ScanLine, Search, UserPlus, ChevronRight, RefreshCw, AlertTriangle, Camera, X, ArrowLeftRight, Factory } from 'lucide-react';
import Modal from '../../shared/Modal';
import { claimsApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { SecondaryButton, ErrorBox, Loading } from '../components/ui';
import CameraScan from '../components/CameraScan';
import ScanWorkModule, { n2, VIA, SCANNING } from './ScanWorkModule';

const kindOf = (code) => (/^OPN-\d+$/i.test(code) ? 'OP' : /^OP\d+-[A-Z0-9]{4}$/i.test(code) ? 'CARD' : 'OTHER');
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const opKey = (o) => `${o.line_id}|${o.id}`;

export default function ScanStationPage() {
    const [perms, setPerms] = useState(null);
    const [lineSel, setLineSel] = useState(store.get('v3.scan.lineSel') || '');   // '' = pick a line, 'ALL' = every line, else a line id
    const [lines, setLines] = useState(null);
    const [board, setBoard] = useState(null);
    const [error, setError] = useState('');
    const [stage, setStage] = useState(store.get('v3.scan.stage') || '');
    const [q, setQ] = useState('');
    const [sel, setSel] = useState(null);        // selected operation key
    const [work, setWork] = useState(null);      // { op, worker, auth }
    const [details, setDetails] = useState(null); // { op, worker }
    const [picker, setPicker] = useState(null);   // op whose operator is being picked
    const [people, setPeople] = useState({});     // line id → operator list (loaded once)
    const [code, setCode] = useState('');
    const [camera, setCamera] = useState(false);
    const input = useRef(null);
    const mapRef = useRef(null);

    const load = useCallback(() => (lineSel ? claimsApi.board(lineSel === 'ALL' ? undefined : lineSel).then(r => { setBoard(r.data); setError(''); }).catch(err => setError(apiError(err, 'Failed to load the operations.'))) : Promise.resolve()), [lineSel]);
    const loadLines = useCallback(() => claimsApi.lines().then(r => setLines(r.data)).catch(err => setError(apiError(err, 'Failed to load the lines.'))), []);
    useEffect(() => { claimsApi.permissions().then(r => setPerms(r.data)).catch(() => setPerms({})); loadLines(); }, [loadLines]);
    useEffect(() => { setBoard(null); load(); }, [load]);
    useEffect(() => { if (work || !lineSel) return undefined; const t = setInterval(load, 30000); return () => clearInterval(t); }, [load, work, lineSel]);   // the map keeps up with other tablets
    // a remembered line that this login can no longer use → back to the picker
    useEffect(() => { if (lines && lineSel && lineSel !== 'ALL' && !lines.lines.some(l => l.id === lineSel)) chooseLine(''); }, [lines]);   // eslint-disable-line react-hooks/exhaustive-deps
    const chooseLine = (id) => { store.set('v3.scan.lineSel', id); setLineSel(id); setSel(null); setQ(''); setStage(''); setError(''); if (!id) loadLines(); };
    const focus = () => { if (SCANNING) setTimeout(() => { if (!work && !picker && !details) input.current?.focus(); }, 30); };
    useEffect(() => { focus(); });   // eslint-disable-line react-hooks/exhaustive-deps

    const stages = board?.stages || [];
    const ops = useMemo(() => (board?.operations || []).filter(o => (!stage || o.stage_type_id === stage) && (!q || `${o.seq_no} ${o.name} ${o.part_name || ''} ${o.section_label || ''} ${o.workers.map(w => w.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [board, stage, q]);
    const groups = useMemo(() => { const m = new Map(); for (const o of ops) { const k = `${o.line_id}|${o.ob_id}`; if (!m.has(k)) m.set(k, { key: k, title: `${o.line_name} · ${o.style_code} v${o.version_no}`, stage: o.stage_name, ops: [] }); m.get(k).ops.push(o); } return [...m.values()]; }, [ops]);
    const totals = useMemo(() => ops.reduce((t, o) => ({ bundles: t.bundles + o.totals.bundles, pieces: t.pieces + o.totals.pieces, held: t.held + o.totals.held, amount: t.amount + o.totals.amount }), { bundles: 0, pieces: 0, held: 0, amount: 0 }), [ops]);
    const pick = (o) => { setSel(opKey(o)); setTimeout(() => mapRef.current?.querySelector(`[data-op="${opKey(o)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50); };
    const openWork = (o, w) => setWork({ op: o, worker: w, auth: { via: 'LIST', employee_id: w.id } });
    const openPicker = (o) => { pick(o); setPicker(o); if (!people[o.line_id]) claimsApi.operators(o.line_id).then(r => setPeople(p => ({ ...p, [o.line_id]: r.data.operators }))).catch(err => setError(apiError(err, 'Failed to load the operators.'))); };
    const setStageF = (s) => { setStage(s); store.set('v3.scan.stage', s); };

    // a handheld scanner on the main screen: operation card → that operation; ID card → that person's work
    const onScan = async (raw) => {
        const c = String(raw || '').trim(); setCode('');
        if (!c || !board) return;
        const k = kindOf(c);
        if (k === 'OP') {
            const id = c.split('-')[1]; const o = board.operations.find(x => x.id === id);
            if (o) { if (stage && o.stage_type_id !== stage) setStageF(''); pick(o); } else setError(`${c.toUpperCase()} isn't an operation in today's layouts here.`);
        } else if (k === 'CARD') {
            const o = board.operations.find(x => opKey(x) === sel);
            if (!o) { setError('Pick the operation first, then scan the ID card.'); return; }
            try {
                const { data } = await claimsApi.worker({ line_id: o.line_id, card: c });
                setPicker(null); setWork({ op: o, worker: { id: data.worker.id, name: data.worker.name, grade: data.worker.grade }, auth: { card: c } });
            } catch (err) { setError(apiError(err, 'Card not recognised.')); }
        } else setError('Pick the operation and the operator first — then scan their bundles.');
    };

    if (!lineSel) return <LinePicker data={lines} error={error} onPick={chooseLine} />;
    if (!board) return error ? <div className="max-w-3xl mx-auto"><ErrorBox text={error} /><button type="button" onClick={() => chooseLine('')} className="mt-3 text-sm font-bold text-indigo-700 underline">Choose another line</button></div> : <Loading />;
    const lineNow = lineSel === 'ALL' ? null : board.lines.find(l => l.id === lineSel) || lines?.lines.find(l => l.id === lineSel);
    const noLayout = board.operations.length === 0;   // nothing loaded on the line(s) at their stage
    return (
        <div className="flex flex-col h-[calc(100vh-7.5rem)] min-h-[560px]" onClick={(e) => { if (!e.target.closest('input, textarea, select, button, a')) focus(); }}>
            {/* header */}
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <div className="mr-1 min-w-0">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Recording for</p>
                    <h1 className="text-2xl font-black text-slate-900 leading-tight truncate">{lineNow ? lineNow.name : 'All lines'}<span className="ml-2 text-sm font-semibold text-slate-500">{lineNow ? `${lineNow.stage_name}${board.lines[0]?.styles?.length ? ` · ${board.lines[0].styles.join(', ')}` : ''}` : ''} · {new Date(board.today).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span></h1>
                </div>
                <button type="button" onClick={() => chooseLine('')} className="inline-flex items-center gap-2 h-11 px-4 rounded-xl bg-indigo-600 text-white text-base font-black active:bg-indigo-700"><ArrowLeftRight size={18} /> Change line</button>
                {stages.length > 1 && <div className="flex flex-wrap gap-1.5">
                    {[{ id: '', name: 'All stages' }, ...stages].map(s => <button key={s.id} type="button" onClick={() => setStageF(s.id)} className={`px-3 h-10 rounded-xl text-sm font-bold border-2 ${stage === s.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}>{s.name}</button>)}
                </div>}
                {SCANNING && <form onSubmit={(e) => { e.preventDefault(); onScan(code); }} className="ml-auto flex items-center gap-2 bg-white border-2 border-indigo-300 rounded-xl px-3 h-11 w-80 max-w-full">
                    <ScanLine size={18} className="text-indigo-600 shrink-0" />
                    <input ref={input} value={code} onChange={e => setCode(e.target.value)} placeholder="Scan an operation card or ID card" className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none" aria-label="Scan" autoComplete="off" />
                </form>}
                {SCANNING && <button type="button" onClick={() => setCamera(true)} className="h-11 w-11 grid place-items-center rounded-xl border-2 border-slate-200 bg-white text-slate-600" aria-label="Scan with the camera"><Camera size={18} /></button>}
                <button type="button" onClick={load} className={`${SCANNING ? '' : 'ml-auto '}h-11 w-11 grid place-items-center rounded-xl border-2 border-slate-200 bg-white text-slate-600`} aria-label="Refresh"><RefreshCw size={18} /></button>
            </div>
            <ErrorBox text={error} />
            {noLayout && !board.missing.length && <p className="text-base font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-2">No batch is loaded on {board.lines.length === 1 ? board.lines[0].name : 'these lines'} — the line loader loads a batch first.</p>}
            {board.missing.length > 0 && <p className="text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2 mb-2"><AlertTriangle size={14} className="inline -mt-0.5" /> No approved operation bulletin for {board.missing.map(m => `${m.style_code} (${m.line_name})`).join(', ')} — the IE approves it in Operation bulletins; until then those batches can't be recorded here.</p>}

            <div className="flex-1 min-h-0 flex flex-col bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 border-b border-slate-200 bg-white rounded-t-2xl">
                    <p className="text-xs font-black uppercase tracking-widest text-slate-500">Today: operation → operator → done</p>
                    <div className="flex items-center gap-2 px-2.5 h-10 w-72 max-w-full rounded-xl bg-slate-50 border border-slate-200"><Search size={16} className="text-slate-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Find an operation or operator" className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none" /></div>
                    <p className="ml-auto text-sm text-slate-600 tabular-nums">{ops.length} operation{ops.length === 1 ? '' : 's'} · <b className="text-slate-900">{totals.bundles}</b> bundle{totals.bundles === 1 ? '' : 's'} · <b className="text-slate-900">{totals.pieces}</b> pcs{totals.held ? <> · <b className="text-amber-700">{totals.held} held</b></> : null} · <b className="text-slate-900">₹{n2(totals.amount)}</b></p>
                    {perms?.view && <Link to="/v3/production/claims" className="text-xs font-bold text-indigo-700 hover:underline">All claims</Link>}
                </div>
                <div ref={mapRef} className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
                    {groups.map(g => (
                        <div key={g.key}>
                            <p className="px-1 mb-1.5 text-[11px] font-black uppercase tracking-widest text-slate-400">{g.title}{stages.length > 1 ? ` · ${g.stage}` : ''}</p>
                            <div className="space-y-2">{g.ops.map(o => <MapRow key={opKey(o)} o={o} active={sel === opKey(o)} onChoose={() => openPicker(o)} onWorker={(w) => { pick(o); openWork(o, w); }} onDetails={(w) => setDetails({ op: o, worker: w })} />)}</div>
                        </div>
                    ))}
                    {!ops.length && <p className="py-10 text-center text-sm text-slate-400">{noLayout ? 'Nothing on the floor yet today.' : 'No operation matches.'}</p>}
                </div>
            </div>

            {work && <ScanWorkModule op={work.op} worker={work.worker} auth={work.auth} lineParam={work.op.line_id}
                onClose={() => { setWork(null); load(); }} />}
            {details && <DoneModal op={details.op} worker={details.worker} lineParam={details.op.line_id} onClose={() => setDetails(null)} />}
            {picker && <OperatorPicker op={picker} list={people[picker.line_id]} onClose={() => setPicker(null)} onPick={(w) => { setPicker(null); openWork(picker, w); }} />}
            {camera && <CameraScan title="Scan an operation card or ID card" onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); onScan(c); }} />}
        </div>
    );
}

// The line picker (2 Dec 2026): the section tablet walks the whole floor — pick the line being recorded. Big tiles, one per line,
// grouped by stage, with what is loaded there and what was recorded today.
function LinePicker({ data, error, onPick }) {
    if (!data) return error ? <div className="max-w-3xl mx-auto"><ErrorBox text={error} /></div> : <Loading />;
    const stages = [...new Map(data.lines.map(l => [l.stage_type_id, l.stage_name])).entries()];
    return (
        <div className="max-w-6xl mx-auto">
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Scan station</p>
            <h1 className="text-3xl font-black text-slate-900 mb-1">Which line are you recording?</h1>
            <p className="text-base text-slate-500 mb-4">The tablet remembers it — tap <b>Change line</b> when you move to another line.</p>
            <ErrorBox text={error} />
            {stages.map(([sid, sname]) => (
                <div key={sid} className="mb-4">
                    <p className="mb-2 text-sm font-black uppercase tracking-widest text-slate-500">{sname}</p>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
                        {data.lines.filter(l => l.stage_type_id === sid).map(l => (
                            <button key={l.id} type="button" onClick={() => onPick(l.id)}
                                className={`text-left rounded-2xl border-[3px] px-5 py-4 min-h-[128px] shadow-sm active:scale-[0.98] ${l.batches ? 'border-indigo-500 bg-white' : 'border-slate-200 bg-slate-50'} ${l.id === data.own_line_id ? 'ring-4 ring-indigo-200' : ''}`}>
                                <p className="text-2xl font-black text-slate-900 inline-flex items-center gap-2"><Factory size={22} className="text-slate-400" />{l.name}</p>
                                <p className={`mt-1 text-base font-bold ${l.batches ? 'text-indigo-700' : 'text-slate-400'}`}>{l.batches ? `${l.batches} batch${l.batches === 1 ? '' : 'es'} loaded${l.styles ? ` · ${l.styles}` : ''}` : 'nothing loaded'}</p>
                                <p className="text-sm text-slate-500 tabular-nums">today: {l.bundles} bundle{l.bundles === 1 ? '' : 's'} · {l.pieces} pcs{l.id === data.own_line_id ? ' · this tablet\'s line' : ''}</p>
                            </button>))}
                    </div>
                </div>
            ))}
            {data.all_lines && <button type="button" onClick={() => onPick('ALL')} className="mt-1 h-12 px-5 rounded-xl border-2 border-dashed border-slate-300 text-base font-bold text-slate-600">Every line at once (floor view)</button>}
            {!data.lines.length && <p className="py-10 text-center text-slate-400">No production line you can record on.</p>}
        </div>
    );
}

// One operation on the map: the operation node, a bracket to each person, and what each has done
function MapRow({ o, active, onWorker, onChoose, onDetails }) {
    const ws = o.workers;
    return (
        <div data-op={`${o.line_id}|${o.id}`} className={`flex items-stretch rounded-xl ${active ? 'ring-2 ring-indigo-400 bg-white' : ''}`}>
            <button type="button" onClick={onChoose} title="Pick the operator" className={`w-52 xl:w-64 shrink-0 text-left rounded-xl border-2 px-3 py-2 self-center active:border-indigo-500 ${active ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
                <p className="text-sm font-black text-slate-900 leading-snug"><span className="text-slate-400">#{o.seq_no}</span> {o.name}</p>
                <p className="text-[11px] text-slate-500">{o.garment ? 'garment' : o.part_name || o.section_label} · {o.machine_code || '—'} · {o.sam} SAM{o.rate ? ` · ₹${o.rate}` : ''}</p>
            </button>
            <div className="w-5 shrink-0 self-center h-0.5 bg-slate-300" />
            {ws.length === 0 ? <button type="button" onClick={onChoose} className="self-center inline-flex items-center gap-1.5 h-11 px-4 rounded-xl border-2 border-indigo-300 bg-white text-sm font-black text-indigo-700 active:bg-indigo-50"><UserPlus size={16} /> Pick operator</button> : (
                <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 py-1 border-l-2 border-slate-300">
                    {ws.map(w => (
                        <div key={w.id} className="flex items-center min-w-0">
                            <div className="w-4 shrink-0 h-0.5 bg-slate-300" />
                            <button type="button" onClick={() => onWorker(w)} title="Record their bundles" className="w-36 xl:w-48 shrink-0 text-left rounded-lg px-3 py-1.5 border-2 border-slate-800 bg-slate-800 text-white">
                                <p className="text-sm font-bold truncate">{w.name}</p>
                                <p className="text-[10px] text-slate-300">No. {w.id}{w.last_at ? ` · last ${new Date(w.last_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
                            </button>
                            <div className="w-5 shrink-0 h-0.5 bg-slate-300" />
                            <button type="button" onClick={() => onDetails(w)} disabled={!w.bundles}
                                className={`min-w-0 flex-1 text-left rounded-lg px-3 py-1.5 border-2 ${w.bundles ? 'border-emerald-300 bg-emerald-50 hover:border-emerald-500' : 'border-dashed border-slate-300 bg-white text-slate-400'}`}>
                                {w.bundles ? <p className="text-sm text-slate-800 tabular-nums truncate"><b>{w.bundles}</b> bundle{w.bundles === 1 ? '' : 's'} · <b>{w.pieces}</b> pcs · ₹{n2(w.amount)}{w.held ? <span className="ml-1.5 text-amber-700 font-bold">{w.held} held</span> : null}<ChevronRight size={13} className="inline -mt-0.5 ml-1 text-slate-400" /></p>
                                    : <p className="text-sm">nothing yet</p>}
                            </button>
                        </div>
                    ))}
                    <div className="flex items-center">
                        <div className="w-4 shrink-0 h-0.5 bg-slate-300" />
                        <button type="button" onClick={onChoose} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border-2 border-dashed border-indigo-300 bg-white text-xs font-black text-indigo-700 active:bg-indigo-50"><UserPlus size={14} /> Operator</button>
                    </div>
                </div>
            )}
        </div>
    );
}

// What one person did at one operation today (tap the summary on the map)
function DoneModal({ op, worker, lineParam, onClose }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { claimsApi.done(lineParam, op.id, worker.id).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [lineParam, op.id, worker.id]);
    const STATUS = { ACTIVE: ['done', 'text-emerald-700'], HELD: ['held', 'text-amber-700'], VOIDED: ['voided — not counted', 'text-slate-500'] };
    // undone taps (voided) hidden by default — a bundle tapped, undone and tapped again otherwise shows twice and reads as voided
    const [showVoided, setShowVoided] = useState(false);
    const rows = (data?.claims || []).filter(c => showVoided || c.status !== 'VOIDED');
    return (
        <Modal title={`${worker.name} · #${op.seq_no} ${op.name}`} onClose={onClose}>
            <div className="max-h-[65vh] overflow-y-auto">
                <ErrorBox text={error} />
                {data && data.totals.voided > 0 && <label className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" className="w-4 h-4" checked={showVoided} onChange={e => setShowVoided(e.target.checked)} /> Show {data.totals.voided} voided (undone taps — not counted)</label>}
                {!data ? (!error && <Loading />) : (
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-white text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-2 py-2 text-left">Time</th><th className="px-2 py-2 text-left">Bundle</th><th className="px-2 py-2 text-left">Batch · roll</th><th className="px-2 py-2 text-left">Size · colour</th><th className="px-2 py-2 text-right">Pieces</th><th className="px-2 py-2 text-right">₹</th><th className="px-2 py-2 text-left">Status</th><th className="px-2 py-2 text-left">Who said so</th></tr></thead>
                        <tbody>{rows.map(c => (
                            <tr key={c.id} className={`border-t border-slate-100 align-top ${c.status === 'VOIDED' ? 'bg-slate-50 text-slate-400 line-through decoration-slate-300' : ''}`}>
                                <td className="px-2 py-1.5 tabular-nums">{c.at}</td>
                                <td className="px-2 py-1.5 font-semibold">{c.bundle_code || '—'}<span className="block text-[11px] font-normal text-slate-500">pcs {c.seq_from}–{c.seq_to}{c.part_name ? ` · ${c.part_name}` : ''}</span></td>
                                <td className="px-2 py-1.5">{c.floor_no ? `#${c.floor_no}` : c.batch_code}{c.floor_roll_no ? ` · roll ${c.floor_roll_no}` : c.roll_sequence ? ` · roll ${c.roll_sequence}` : ''}<span className="block text-[11px] text-slate-500">{c.roll_no ? `fabric roll ${c.roll_no}` : ''}</span></td>
                                <td className="px-2 py-1.5">{c.size_name || '—'}<span className="block text-[11px] text-slate-500">{c.colour || ''}</span></td>
                                <td className="px-2 py-1.5 text-right tabular-nums font-bold">{c.qty}</td>
                                <td className="px-2 py-1.5 text-right tabular-nums">{c.status === 'ACTIVE' ? n2(c.qty * c.rate) : '—'}</td>
                                <td className={`px-2 py-1.5 font-bold ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}{c.out_of_sequence && <span className="block text-[11px] font-semibold text-amber-700">before the previous operation</span>}{c.hold_reason && <span className="block text-[11px] font-normal text-amber-800">{c.hold_reason}</span>}{c.void_reason && <span className="block text-[11px] font-normal text-slate-500 no-underline">{c.void_reason}</span>}</td>
                                <td className="px-2 py-1.5 text-xs text-slate-600">{VIA[c.worker_via] || (c.authorised_by_name ? 'override password' : 'ID card')}{c.authorised_by_name ? ` · ${c.authorised_by_name}` : ''}<span className="block text-[11px] text-slate-400">{c.source === 'SCAN' ? 'bundle scanned' : 'bundle tapped'}{c.device_user_name ? ` · ${c.device_user_name}` : ''}</span></td>
                            </tr>))}
                            {!rows.length && <tr><td colSpan={8} className="px-2 py-8 text-center text-slate-400">Nothing today.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold"><tr><td className="px-2 py-2" colSpan={4}>{data.totals.bundles} bundle{data.totals.bundles === 1 ? '' : 's'} done{data.totals.voided ? ` (${data.totals.voided} voided not counted)` : ''}{data.totals.held ? ` · ${data.totals.held} pcs held` : ''}</td><td className="px-2 py-2 text-right tabular-nums">{data.totals.pieces}</td><td className="px-2 py-2 text-right tabular-nums">{n2(data.totals.amount)}</td><td colSpan={2} /></tr></tfoot>
                    </table>
                )}
                <div className="flex justify-end mt-3"><SecondaryButton onClick={onClose}>Close</SecondaryButton></div>
            </div>
        </Modal>
    );
}

// The operator list (2 Dec 2026: no layout — the tablet just picks): this line's people first, then those punched in today, then
// everyone active; search by name or number. Big tiles for a finger.
function OperatorPicker({ op, list, onClose, onPick }) {
    const [q, setQ] = useState('');
    const [all, setAll] = useState(false);
    const ref = useRef(null);
    useEffect(() => { if (SCANNING) ref.current?.focus(); }, []);   // no keyboard popping up by itself (2 Dec 2026) — tap the search to type
    const words = q.trim().toLowerCase();
    const rows = (list || []).filter(p => !words || `${p.name} ${p.id} ${p.line_name || ''}`.toLowerCase().includes(words));
    // this line's people (own line or department mapped, migration 107) — the section of the operation (FRONT / BACK …) first
    const opSec = String(op.part_name || op.section_label || '').toUpperCase();
    const secRank = (p) => (p.section && opSec && p.section === opSec ? 0 : p.section ? 2 : 1);
    const mine = rows.filter(p => p.mine).sort((x, y) => secRank(x) - secRank(y) || Number(y.present) - Number(x.present) || x.name.localeCompare(y.name));
    const present = rows.filter(p => !p.mine && p.present), rest = rows.filter(p => !p.mine && !p.present);
    const showRest = all || words || (!mine.length && !present.length);
    const Section = ({ title, people }) => people.length ? (<div className="mb-3">
        <p className="mb-1.5 text-[11px] font-black uppercase tracking-widest text-slate-400">{title} · {people.length}</p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2">{people.slice(0, 200).map(p => (
            <button key={p.id} type="button" onClick={() => onPick({ id: p.id, name: p.name, grade: p.grade, line_name: p.line_name || p.department })} className="text-left rounded-xl border-2 border-slate-200 bg-white px-3 py-2.5 active:border-indigo-500 active:bg-indigo-50">
                <p className="text-base font-black text-slate-900 truncate">{p.name}{p.grade && <span className="ml-1.5 text-[10px] px-1 py-0.5 rounded bg-slate-800 text-white align-middle">{p.grade}</span>}</p>
                <p className="text-xs text-slate-500 truncate"><span className={`inline-block w-2 h-2 rounded-full mr-1 ${p.present ? 'bg-emerald-500' : 'bg-slate-300'}`} />No. {p.id}{p.section ? ` · ${p.section.toLowerCase()}` : ''}{p.line_name ? ` · ${p.line_name}` : p.department ? ` · ${p.department}` : ''}{p.present ? ` · in ${String(p.punch_in).slice(0, 5)}` : ''}</p>
            </button>))}</div>
    </div>) : null;
    return (
        <div className="fixed inset-0 z-[450] bg-slate-900/50 flex items-stretch justify-center p-4" onClick={onClose}>
            <div className="w-full max-w-5xl bg-slate-50 rounded-2xl flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="flex items-center gap-3 px-4 py-3 bg-white border-b border-slate-200">
                    <div className="min-w-0"><p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Pick the operator for</p><p className="text-lg font-black text-slate-900 truncate">#{op.seq_no} {op.name} <span className="text-sm font-semibold text-slate-500">· {op.line_name}</span></p></div>
                    <div className="ml-auto flex items-center gap-2 px-3 h-12 w-80 max-w-full rounded-xl border-2 border-indigo-300 bg-white"><Search size={18} className="text-indigo-600" /><input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder="Name or number" className="flex-1 min-w-0 bg-transparent text-base focus:outline-none" /></div>
                    <button type="button" onClick={onClose} className="h-12 w-12 grid place-items-center rounded-xl border-2 border-slate-200 bg-white" aria-label="Close"><X size={20} /></button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-4">
                    {!list ? <Loading /> : <>
                        {op.workers.length > 0 && !words && <Section title="On this operation today" people={op.workers.map(w => (list.find(p => p.id === w.id) || { id: w.id, name: w.name }))} />}
                        <Section title={`${op.line_name} people`} people={mine} />
                        <Section title="Punched in today" people={present} />
                        {showRest ? <Section title={mine.length || present.length ? 'Everyone else' : 'Operators'} people={rest} />
                            : rest.length > 0 && <button type="button" onClick={() => setAll(true)} className="w-full h-12 rounded-xl border-2 border-dashed border-slate-300 text-sm font-bold text-slate-600">Show everyone else ({rest.length})</button>}
                        {!rows.length && <p className="py-8 text-center text-slate-400">Nobody matches “{q}”.</p>}
                    </>}
                </div>
            </div>
        </div>
    );
}
