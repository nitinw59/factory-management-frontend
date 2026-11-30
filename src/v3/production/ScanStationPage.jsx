// Scan station (28 Nov 2026, migration 98; operation-wise production and piece rate, phase 3). Owner, 29 Nov: "we have person
// with tab going to each workstation scanning operation and scanning id and bundle" — one person carries the tablet (with a
// USB / Bluetooth scanner, which types the code and Enter) along the line. At each workstation, in any order:
//   · the OPERATION card stuck at the workstation (OPN-…, printed from Line layout) — or pick the operation;
//   · the worker's ID card (OP…) — no card: the worker's name + a supervisor's override password;
//   · the bundle label — or pick it from "waiting at this operation";
// then the pieces and Done. The operation and the worker stay for the next bundle at the same machine; "Next workstation"
// clears them (and 60 s untouched). A worker not placed on the operation in today's layout is still recorded — held for the
// supervisor. Every rule is the server's (claimsController). Big type and buttons for a tablet carried on the floor.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScanLine, CreditCard, Package, CheckCircle2, AlertTriangle, X, Minus, Plus, KeyRound, Wrench, ListChecks, ArrowRight } from 'lucide-react';
import Modal from '../../shared/Modal';
import { claimsApi, layoutApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const IDLE_MS = 60000;
const kindOf = (code) => (/^OPN-\d+$/i.test(code) ? 'OP' : /^OP\d+-[A-Z0-9]{4}$/i.test(code) ? 'CARD' : 'BUNDLE');
const n2 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

export default function ScanStationPage() {
    const [perms, setPerms] = useState(null);
    const [lines, setLines] = useState([]);
    const [lineId, setLineId] = useState(store.get('v3.scan.line') || '');
    const [station, setStation] = useState(null);
    const [op, setOp] = useState(null);           // { operation, placed }
    const [who, setWho] = useState(null);         // { worker, operations, today, auth, authorised_by }
    const [preview, setPreview] = useState(null);
    const [qty, setQty] = useState(0);
    const [flash, setFlash] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [modal, setModal] = useState(null);     // 'ops' | 'nocard' | 'bundles'
    const [code, setCode] = useState('');
    const input = useRef(null);
    const idle = useRef(null);

    useEffect(() => {
        claimsApi.permissions().then(r => {
            setPerms(r.data);
            if (!r.data.fixed_line) layoutApi.lines().then(x => setLines(x.data.lines.filter(l => l.editable || r.data.any_line).filter(l => l.stage_name && !/cutting/i.test(l.stage_name)))).catch(() => {});
        }).catch(err => setError(apiError(err, 'Failed to load.')));
    }, []);
    const loadStation = useCallback(() => {
        if (!perms || (!perms.fixed_line && !lineId)) return;
        claimsApi.station(perms.fixed_line ? undefined : lineId).then(r => setStation(r.data)).catch(err => setError(apiError(err, 'Failed to open the station.')));
    }, [perms, lineId]);
    useEffect(() => { loadStation(); }, [loadStation]);

    const clearAll = useCallback(() => { setOp(null); setWho(null); setPreview(null); setModal(null); setCode(''); }, []);
    const touch = useCallback(() => { clearTimeout(idle.current); idle.current = setTimeout(() => { clearAll(); setFlash(null); }, IDLE_MS); }, [clearAll]);
    useEffect(() => () => clearTimeout(idle.current), []);
    const focus = () => setTimeout(() => input.current?.focus(), 30);
    useEffect(() => { focus(); }, [op, who, preview, station, modal]);
    const line = station?.line;
    const lineParam = perms?.fixed_line ? undefined : line?.id;

    const run = async (fn, fallback) => {
        setBusy(true); setError(''); setFlash(null);
        try { await fn(); touch(); } catch (err) { setError(apiError(err, fallback)); } finally { setBusy(false); focus(); }
    };
    const refreshPreview = async (o, w, ref) => {
        const { data } = await claimsApi.preview({ line_id: lineParam, ob_operation_id: o.operation.id, employee_id: w?.worker.id, ...ref });
        setPreview({ ...data, source: ref.label_id ? 'PICK' : 'SCAN' }); setQty(data.left);
    };
    const scanOperation = (ref) => run(async () => {
        const { data } = await claimsApi.operation({ line_id: lineParam, ...ref });
        setOp(data); setModal(null);
        if (preview) setPreview(null);
    }, 'Not an operation of this line today.');
    const identify = (auth) => run(async () => {
        const { data } = await claimsApi.worker({ line_id: lineParam, ...auth });
        const w = { ...data, auth }; setWho(w); setModal(null);
        if (op && preview) await refreshPreview(op, w, { label_id: preview.bundle.label_id });
    }, 'Not recognised.');
    const scanBundle = (ref) => {
        if (!op) { setError('Scan the operation card at the workstation first.'); focus(); return; }
        run(() => refreshPreview(op, who, ref).then(() => setModal(null)), 'Bundle not accepted.');
    };
    const confirm = () => run(async () => {
        const { data } = await claimsApi.claim({ line_id: lineParam, ob_operation_id: op.operation.id, label_id: preview.bundle.label_id, qty, source: preview.source, ...who.auth });
        setFlash({ tone: data.already ? 'slate' : data.claim?.status === 'HELD' || data.claim?.out_of_sequence ? 'amber' : 'green', text: data.message });
        setWho(w => ({ ...w, today: data.today })); setPreview(null);
    }, 'Not recorded.');
    const onScan = (e) => {
        e.preventDefault();
        const c = code.trim(); setCode('');
        if (!c) return;
        const k = kindOf(c);
        if (k === 'OP') scanOperation({ code: c });
        else if (k === 'CARD') identify({ card: c });
        else scanBundle({ code: c });
    };

    if (!perms) return error ? <ErrorBox text={error} /> : <Loading />;
    if (!perms.fixed_line && !lineId) return (
        <div className="max-w-3xl mx-auto space-y-4">
            <h1 className="text-2xl font-black text-slate-900">Scan station — which line?</h1>
            <p className="text-sm text-slate-500">The tablet remembers the line.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {lines.map(l => <button key={l.id} type="button" onClick={() => { store.set('v3.scan.line', l.id); setLineId(l.id); }} className="px-4 py-5 rounded-2xl bg-white border-2 border-slate-200 hover:border-indigo-400 text-lg font-black text-slate-800">{l.name}<span className="block text-xs font-semibold text-slate-500">{l.stage_name}</span></button>)}
            </div>
            {!lines.length && <p className="text-sm text-slate-400">No line you can run a station for.</p>}
        </div>
    );
    if (!station) return error ? <ErrorBox text={error} /> : <Loading />;
    const ready = op && who && preview;
    const offLayout = ready && preview.on_layout === false;

    return (
        <div className="max-w-5xl mx-auto space-y-3" onClick={(e) => { if (!e.target.closest('input, textarea, select, button')) focus(); touch(); }}>
            <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-xl font-black text-slate-900">{line.name}<span className="ml-2 text-sm font-semibold text-slate-500">{line.stage_name} · {station.layouts.map(l => `${l.style_code} v${l.version_no}`).join(', ') || 'no layout today'}</span></h1>
                {!perms.fixed_line && <button type="button" onClick={() => { store.set('v3.scan.line', ''); setLineId(''); setStation(null); clearAll(); }} className="text-xs font-bold text-indigo-700 hover:underline">Change line</button>}
                <form onSubmit={onScan} className="ml-auto flex items-center gap-2 bg-white border-2 border-indigo-300 rounded-xl px-3 py-2 w-96 max-w-full">
                    <ScanLine size={18} className="text-indigo-600" />
                    <input ref={input} value={code} onChange={e => setCode(e.target.value)} placeholder="Scan operation, ID card or bundle" className="flex-1 bg-transparent text-base focus:outline-none" aria-label="Scan" autoComplete="off" />
                </form>
            </div>
            {!station.layouts.length && <p className="text-base font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">No line layout today — the supervisor starts it in Line layout first.</p>}
            <ErrorBox text={error} />
            {flash && <div className={`flex items-start gap-2 rounded-xl px-4 py-3 text-base font-bold ${flash.tone === 'green' ? 'bg-emerald-600 text-white' : flash.tone === 'amber' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-slate-100 text-slate-700'}`}>
                {flash.tone === 'green' ? <CheckCircle2 size={20} className="shrink-0 mt-0.5" /> : <AlertTriangle size={20} className="shrink-0 mt-0.5" />}<span>{flash.text}</span></div>}

            <div className="grid md:grid-cols-3 gap-3">
                <Tile n="1" icon={Wrench} title="Operation" done={!!op} onClear={op ? () => { setOp(null); setPreview(null); } : null}
                    empty={<><p>Scan the operation card at the workstation</p><button type="button" onClick={() => setModal('ops')} className="mt-2 text-sm font-bold text-indigo-700 underline">or pick the operation</button></>}>
                    {op && <>
                        <p className="text-xl font-black text-slate-900">#{op.operation.seq_no} {op.operation.name}</p>
                        <p className="text-sm text-slate-600">{op.operation.style_code} · {op.operation.garment ? 'garments' : op.operation.part_name} · {op.operation.machine_code || '—'} · grade {op.operation.grade || '—'} · ₹{op.operation.rate}</p>
                        <p className="text-xs text-slate-500 mt-1">Placed today: {op.placed.length ? op.placed.map(p => p.name).join(', ') : 'nobody'}</p>
                    </>}
                </Tile>
                <Tile n="2" icon={CreditCard} title="Worker" done={!!who} onClear={who ? () => { setWho(null); } : null}
                    empty={<><p>Scan the worker's ID card</p><button type="button" onClick={() => setModal('nocard')} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-indigo-700 underline"><KeyRound size={14} /> no card</button></>}>
                    {who && <>
                        <p className="text-xl font-black text-slate-900">{who.worker.name}{who.worker.grade && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-slate-800 text-white align-middle">{who.worker.grade}</span>}</p>
                        <p className="text-sm text-slate-600">No. {who.worker.id} · today {who.today.pieces} pcs · {n2(who.today.earned_min)} min · ₹{n2(who.today.amount)}</p>
                        {who.authorised_by && <p className="text-xs text-amber-800">no card — allowed by {who.authorised_by.name}</p>}
                        {who.operations.length > 0 && <p className="text-xs text-slate-500 mt-1">Placed on: {who.operations.map(o => <button key={o.slot_id} type="button" onClick={() => scanOperation({ ob_operation_id: o.ob_operation_id })} className="underline mr-1.5">#{o.seq_no} {o.name}</button>)}</p>}
                    </>}
                </Tile>
                <Tile n="3" icon={Package} title="Bundle" done={!!preview} onClear={preview ? () => setPreview(null) : null}
                    empty={<><p>Scan the bundle label</p>{op && <button type="button" onClick={() => setModal('bundles')} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-indigo-700 underline"><ListChecks size={14} /> or pick from waiting at this operation</button>}</>}>
                    {preview && <>
                        <p className="text-xl font-black text-slate-900">{preview.bundle.bundle_code}</p>
                        <p className="text-sm text-slate-600">size {preview.bundle.size_name} · {preview.bundle.colour_name}{preview.bundle.part_name ? ` · ${preview.bundle.part_name}` : ''} · pcs {preview.bundle.seq_from}–{preview.bundle.seq_to}</p>
                        <p className="text-xs text-slate-500 mt-1">{preview.batch_code || preview.bundle.batch_code} · {preview.left} of {preview.pieces} left here{preview.by.length ? ` · done: ${preview.by.map(x => `${x.name} ${x.qty}`).join(', ')}` : ''}</p>
                    </>}
                </Tile>
            </div>

            {ready && (
                <div className="bg-white border-2 border-indigo-300 rounded-2xl p-5 space-y-3">
                    {offLayout && <p className="text-sm font-semibold text-amber-900 bg-amber-50 rounded-lg px-3 py-2">{who.worker.name} isn't placed on #{op.operation.seq_no} {op.operation.name} in today's layout — it will be recorded and wait for the supervisor.</p>}
                    {preview.previous && preview.previous.done < preview.claimed + qty && <p className="text-sm font-semibold text-amber-900 bg-amber-50 rounded-lg px-3 py-2">#{preview.previous.seq_no} {preview.previous.name} has done {preview.previous.done} of these — the supervisor will see this one came first.</p>}
                    {preview.left === 0 ? <p className="text-lg font-bold text-slate-700">All {preview.pieces} pieces of this bundle are done at this operation.</p> : (
                        <div className="flex flex-wrap items-center gap-4">
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={() => setQty(q => Math.max(1, q - 1))} className="w-14 h-14 rounded-xl border-2 border-slate-300 grid place-items-center" aria-label="One less"><Minus size={22} /></button>
                                <input type="number" min="1" max={preview.left} value={qty} onChange={e => setQty(Math.max(1, Math.min(preview.left, Number(e.target.value) || 1)))} className="w-24 h-14 text-center text-3xl font-black border-2 border-slate-300 rounded-xl" aria-label="Pieces" />
                                <button type="button" onClick={() => setQty(q => Math.min(preview.left, q + 1))} className="w-14 h-14 rounded-xl border-2 border-slate-300 grid place-items-center" aria-label="One more"><Plus size={22} /></button>
                            </div>
                            <p className="text-sm text-slate-500">of {preview.left} left · ₹{preview.operation.rate} a piece</p>
                            <button type="button" onClick={confirm} disabled={busy || !qty} className="ml-auto px-8 h-14 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xl font-black disabled:opacity-50">Done {qty} pieces</button>
                        </div>
                    )}
                </div>
            )}
            {(op || who) && (
                <div className="flex justify-end">
                    <button type="button" onClick={() => { clearAll(); setFlash(null); }} className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800 text-white text-base font-bold">Next workstation <ArrowRight size={18} /></button>
                </div>
            )}

            {modal === 'ops' && <Modal title="Pick the operation" onClose={() => setModal(null)}>
                <div className="space-y-3 w-[min(640px,88vw)] max-h-[65vh] overflow-y-auto">
                    {station.layouts.map(L => (
                        <div key={L.id}>
                            <p className="text-xs font-black uppercase tracking-widest text-slate-400 mb-1">{L.style_code} · OB v{L.version_no}</p>
                            <div className="grid sm:grid-cols-2 gap-2">{L.operations.map(o => <button key={o.id} type="button" onClick={() => scanOperation({ ob_operation_id: o.id })} className="text-left px-3 py-2.5 rounded-xl border-2 border-slate-200 hover:border-indigo-400"><b>#{o.seq_no} {o.name}</b><span className="block text-xs text-slate-500">{o.garment ? 'garments' : o.part_name} · {o.machine_code || '—'}</span></button>)}</div>
                        </div>
                    ))}
                    {!station.layouts.length && <p className="text-sm text-slate-400">No layout today.</p>}
                </div>
            </Modal>}
            {modal === 'nocard' && <NoCardModal people={station.people} busy={busy} onClose={() => setModal(null)} onGo={(id, pin) => identify({ employee_id: id, pin })} />}
            {modal === 'bundles' && op && <BundlesModal lineParam={lineParam} op={op.operation} onClose={() => setModal(null)} onPick={(labelId) => scanBundle({ label_id: labelId })} />}
        </div>
    );
}

function Tile({ n, icon: Icon, title, done, empty, children, onClear }) {
    return (
        <div className={`relative rounded-2xl border-2 p-4 min-h-[150px] ${done ? 'bg-white border-emerald-300' : 'bg-slate-50 border-dashed border-slate-300'}`}>
            <p className={`flex items-center gap-2 text-xs font-black uppercase tracking-widest ${done ? 'text-emerald-700' : 'text-slate-400'}`}><span className={`w-6 h-6 rounded-full grid place-items-center text-[11px] ${done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}`}>{done ? '✓' : n}</span><Icon size={14} /> {title}</p>
            {onClear && <button type="button" onClick={onClear} className="absolute top-3 right-3 p-1 rounded-lg text-slate-400 hover:bg-slate-100" aria-label={`Clear ${title}`}><X size={16} /></button>}
            <div className="mt-2">{done ? children : <div className="text-base font-semibold text-slate-500">{empty}</div>}</div>
        </div>
    );
}

function BundlesModal({ lineParam, op, onClose, onPick }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { claimsApi.bundles({ line_id: lineParam, ob_operation_id: op.id }).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load the bundles.'))); }, [lineParam, op.id]);
    return (
        <Modal title={`Waiting at #${op.seq_no} ${op.name}`} onClose={onClose}>
            <div className="w-[min(760px,90vw)] max-h-[65vh] overflow-y-auto">
                <ErrorBox text={error} />
                {!data ? (!error && <Loading />) : data.bundles.length === 0 ? <p className="py-6 text-center text-slate-500">{data.message || 'Nothing waiting at this operation.'}</p> : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {data.bundles.map(b => (
                            <button key={b.label_id} type="button" onClick={() => onPick(b.label_id)} className="text-left px-3 py-2.5 rounded-xl border-2 border-slate-200 hover:border-indigo-400 bg-white">
                                <p className="font-black text-slate-800">{b.bundle_code}</p>
                                <p className="text-xs text-slate-500">Size {b.size_name} · {b.colour_name}{b.part_name ? ` · ${b.part_name}` : ''} · {b.seq_from}–{b.seq_to}</p>
                                <p className="text-sm font-bold text-indigo-700">{b.left} of {b.pieces} to do</p>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </Modal>
    );
}

function NoCardModal({ people, onClose, onGo, busy }) {
    const [who, setWho] = useState('');
    const [pin, setPin] = useState('');
    return (
        <Modal title="No card — the supervisor allows it" onClose={onClose}>
            <div className="space-y-4 w-[min(520px,86vw)]">
                <p className="text-sm text-slate-600">Pick the worker; the supervisor types their override password. Every bundle recorded this way shows who allowed it.</p>
                <select className="w-full px-3 py-3 text-base border border-slate-300 rounded-xl" value={who} onChange={e => setWho(e.target.value)} aria-label="Worker">
                    <option value="">Worker…</option>{people.map(p => <option key={p.id} value={p.id}>{p.name} (No. {p.id})</option>)}
                </select>
                <input type="password" className="w-full px-3 py-3 text-base border border-slate-300 rounded-xl" placeholder="Supervisor's override password" value={pin} onChange={e => setPin(e.target.value)} autoComplete="off" />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={() => onGo(who, pin)} busy={busy} disabled={busy || !who || !pin}>Continue</PrimaryButton></div>
            </div>
        </Modal>
    );
}
