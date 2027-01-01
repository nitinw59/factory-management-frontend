// Shortages on the line — /v3/trim-shortages (30 Dec 2026, migration 140; owner: "merchandiser approve batch shortage" ·
// "below 500 value store can issue without approval" · "running total per batch"). Trims lost, damaged or short AFTER the kit
// was signed. The line loader / supervisor reports it on the tablet: batch → item → how many, why, which line. The batch's
// running total decides who answers: the trim store below the limit, the merchandiser from the limit up. What is given goes on
// the batch's trim order and comes in a normal kit.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Minus, Plus } from 'lucide-react';
import { trimShortagesApi } from '../api/trimShortagesApi';
import { apiError } from '../api/mastersApi';
import { useAuth } from '../../context/AuthContext';
import { useV3Live } from '../live';
import { PageHeader, SearchInput, ErrorBox, Loading } from '../components/ui';
import { SHORTAGE_REASON, qty } from './trimKitShared';
import ShortageRows from './ShortageRows';

const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const TABS = {
    new: { label: 'Report a shortage' }, mine: { label: 'My requests', params: { mine: 1 }, count: 'mine' },
    STORE: { label: 'Store to decide', params: { status: 'STORE' }, count: 'store', bad: true },
    MERCHANDISER: { label: 'Merchandiser to approve', params: { status: 'MERCHANDISER' }, count: 'merchandiser', bad: true },
    bom: { label: 'BOM too low', params: { bom: 1 }, count: 'bom', bad: true },
    decided: { label: 'Decided', params: { status: 'GRANTED,REFUSED,WITHDRAWN' }, count: 'decided' }, all: { label: 'All', params: {}, count: 'all' },
};
// The floor: report and follow its own. The office and the stores: what waits, first their own.
const tabsFor = (p) => [...(p.raise ? ['new', 'mine'] : []), ...(p.store ? ['STORE', 'MERCHANDISER'] : p.approve ? ['MERCHANDISER', 'STORE'] : p.raise ? [] : ['STORE', 'MERCHANDISER']), ...(p.approve ? ['bom'] : []), ...(p.raise && !p.store && !p.approve ? ['all'] : ['decided', 'all'])];

const chip = (on) => `min-h-[52px] px-4 py-2 rounded-xl border-2 text-base font-bold text-left ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300 text-slate-700 active:bg-slate-50'}`;

function Report({ orderId, setOrderId, perm, me }) {
    const [q, setQ] = useState('');
    const [batches, setBatches] = useState(null);
    const [b, setB] = useState(null);
    const [f, setF] = useState(null);       // { item, n, reason, line, note }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState('');
    useEffect(() => {
        if (orderId) return undefined;
        const t = setTimeout(() => trimShortagesApi.batches(q.trim()).then(r => { setBatches(r.data); setError(''); }).catch(err => setError(apiError(err, 'Failed to load the batches.'))), 250);
        return () => clearTimeout(t);
    }, [q, orderId]);
    const loadBatch = useCallback(() => (orderId ? trimShortagesApi.batch(orderId).then(r => setB(r.data)).catch(err => setError(apiError(err, 'Failed to load the batch.'))) : Promise.resolve()), [orderId]);
    useEffect(() => { setB(null); setF(null); setDone(''); setError(''); loadBatch(); }, [loadBatch]);
    useV3Live(() => { if (orderId) loadBatch(); });

    if (!orderId) return (
        <div>
            <p className="mb-2 text-sm text-slate-600">Which batch is short? Only batches that were handed a trim kit are here.</p>
            <div className="mb-3 max-w-xl"><SearchInput value={q} onChange={setQ} placeholder="Batch number, order or customer…" /></div>
            <ErrorBox text={error} />
            {!batches ? (!error && <Loading />) : batches.length === 0 ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4">No batch found.</p> : (
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{batches.map(x => (
                    <button key={x.trim_order_id} type="button" onClick={() => setOrderId(x.trim_order_id)} className="text-left bg-white border-2 border-slate-200 rounded-xl px-4 py-3 min-h-[76px] hover:border-indigo-400 active:bg-indigo-50">
                        <span className="text-xl font-black text-slate-900">#{x.floor_no}</span> <span className="text-sm font-semibold text-slate-500">{x.batch_code}</span>
                        <span className="block text-sm text-slate-600">{x.order_no} · {x.customer_name}</span>
                        <span className="block text-xs text-slate-500">{x.lines} · last kit {when(x.last_signed)}</span>
                    </button>))}</div>)}
        </div>
    );
    if (!b) return error ? <ErrorBox text={error} /> : <Loading />;

    const waitingFor = (item) => b.requests.find(r => r.item_id === item && ['STORE', 'MERCHANDISER'].includes(r.status));
    const pick = (i) => { setDone(''); setError(''); setF({ item: i, n: '', reason: '', note: '', line: f?.line || (b.lines.length === 1 || b.lines.filter(l => l.handed_here).length === 1 ? b.lines[0].id : '') }); };
    const i = f?.item; const unit = i ? (i.in_units ? i.purchase_uom : i.uom) : ''; const n = Number(f?.n);
    const most = i ? (i.in_units ? Math.floor(i.handed / i.factor + 1e-9) : i.handed) : 0;
    const why = !f ? '' : !(n > 0) ? 'Enter how many.' : f.reason && f.reason !== 'BOM_LOW' && n > most ? `Only ${qty(most, unit)} ${unit} was handed to this batch.` : !f.reason ? 'Tap why.' : f.reason === 'BOM_LOW' && !f.note.trim() ? 'Write how many a garment really needs.' : !f.line ? 'Tap the line.' : '';
    const send = async () => {
        setBusy(true); setError('');
        try {
            const r = (await trimShortagesApi.raise({ trim_order_id: orderId, trim_item_id: i.item_id, ...(i.in_units ? { units: n } : { qty: n }), reason: f.reason, note: f.note.trim() || undefined, production_line_id: f.line })).data;
            setDone(`${i.label}: ${qty(n, unit)} ${unit} asked — ${r.status === 'STORE' ? 'the trim store decides' : 'the merchandiser approves'}.`);
            setF(null); await loadBatch();
        } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); }
    };
    return (
        <div>
            <div className="flex items-center gap-3 mb-3">
                <button type="button" onClick={() => (f ? setF(null) : setOrderId(''))} className="p-3 rounded-xl border-2 border-slate-300 bg-white" aria-label="Back"><ArrowLeft size={20} /></button>
                <div className="min-w-0"><p className="text-xl font-black text-slate-900">#{b.floor_no} <span className="text-sm font-semibold text-slate-500">{b.batch_code}</span></p><p className="text-sm text-slate-600 truncate">{b.order_no} · {b.customer_name} · {b.trim_order_no}</p></div>
            </div>
            {done && <p className="mb-3 flex items-center gap-2 rounded-xl border-2 border-emerald-300 bg-emerald-50 px-4 py-3 font-bold text-emerald-900"><Check size={18} /> {done}</p>}
            {!f ? (<>
                <p className="mb-2 text-sm text-slate-600">Tap the item that is short.</p>
                <div className="grid gap-2 md:grid-cols-2">{b.items.map(x => { const w = waitingFor(x.item_id); return (
                    <button key={x.item_id} type="button" disabled={Boolean(w)} onClick={() => pick(x)} className={`text-left rounded-xl border-2 px-4 py-3 min-h-[72px] ${w ? 'bg-slate-50 border-slate-200 text-slate-400' : 'bg-white border-slate-200 hover:border-indigo-400 active:bg-indigo-50'}`}>
                        <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">{x.type_name}</span><span className="block font-bold text-slate-900">{x.label}</span>
                        <span className="block text-sm text-slate-600">{x.in_units ? `${qty(x.handed / x.factor)} ${x.purchase_uom}` : `${qty(x.handed, x.uom)} ${x.uom}`} handed{x.owed > 1e-9 ? <> · <b className="text-indigo-700">{x.in_units ? `${qty(x.owed / x.factor)} ${x.purchase_uom}` : `${qty(x.owed, x.uom)} ${x.uom}`} still to come</b></> : ''}{w ? ' · a request is waiting' : ''}</span>
                    </button>); })}</div>
                {b.requests.length > 0 && <div className="mt-5"><p className="mb-2 font-bold text-slate-800">Asked for this batch</p><ShortageRows rows={b.requests} perm={perm} me={me} onDone={loadBatch} cards hideOrder /></div>}
            </>) : (
                <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 space-y-5 max-w-4xl">
                    <div><p className="text-lg font-black text-slate-900">{i.label}</p><p className="text-sm text-slate-600">{qty(most, unit)} {unit} handed to this batch{i.owed > 1e-9 ? <> · <b className="text-indigo-700">{i.in_units ? qty(i.owed / i.factor) : qty(i.owed, i.uom)} {unit} still to come on its kits — ask only for more than that</b></> : ''}</p></div>
                    <div><p className="mb-2 text-sm font-bold text-slate-700">How many {unit} are short?</p>
                        <div className="flex items-center gap-2">
                            <button type="button" aria-label="One less" onClick={() => setF({ ...f, n: String(Math.max(0, (n || 0) - 1)) })} className="h-14 w-14 grid place-items-center rounded-xl border-2 border-slate-300"><Minus size={20} /></button>
                            <input aria-label="How many are short" inputMode="decimal" type="number" min="0" value={f.n} onChange={e => setF({ ...f, n: e.target.value })} className="h-14 w-36 rounded-xl border-2 border-slate-300 text-center text-2xl font-black tabular-nums focus:outline-none focus:border-indigo-500" />
                            <button type="button" aria-label="One more" onClick={() => setF({ ...f, n: String((n || 0) + 1) })} className="h-14 w-14 grid place-items-center rounded-xl border-2 border-slate-300"><Plus size={20} /></button>
                            {i.in_units && n > 0 && <span className="text-slate-600">= {qty(n * i.factor, i.uom)} {i.uom}</span>}
                        </div></div>
                    <div><p className="mb-2 text-sm font-bold text-slate-700">Why?</p><div className="grid gap-2 grid-cols-2 lg:grid-cols-4">{Object.entries(SHORTAGE_REASON).map(([k, l]) => <button key={k} type="button" onClick={() => setF({ ...f, reason: k })} className={chip(f.reason === k)}>{l}</button>)}</div></div>
                    <div><p className="mb-2 text-sm font-bold text-slate-700">Which line?</p>{b.lines.length === 0 ? <p className="text-sm text-rose-700">No active line took this batch's trims.</p> : <div className="flex flex-wrap gap-2">{b.lines.map(l => <button key={l.id} type="button" onClick={() => setF({ ...f, line: l.id })} className={chip(f.line === l.id)}>{l.name}</button>)}</div>}</div>
                    <div><p className="mb-2 text-sm font-bold text-slate-700">{f.reason === 'BOM_LOW' ? 'How many does a garment really need? *' : 'Note (optional)'}</p>
                        <input aria-label="Note" value={f.note} maxLength={500} onChange={e => setF({ ...f, note: e.target.value })} className="w-full h-12 rounded-xl border-2 border-slate-300 px-3 text-base focus:outline-none focus:border-indigo-500" placeholder={f.reason === 'BOM_LOW' ? 'e.g. 6 a garment, the BOM says 5' : ''} /></div>
                    <ErrorBox text={error} />
                    <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={busy || Boolean(why)} onClick={send} className="min-h-[56px] px-6 rounded-xl bg-indigo-600 text-white text-lg font-black disabled:bg-slate-300">{busy ? 'Sending…' : n > 0 ? `Ask for ${qty(n, unit)} ${unit}` : 'Ask'}</button>
                        {why && <span className="text-sm text-slate-500">{why}</span>}</div>
                </div>
            )}
        </div>
    );
}

export default function TrimShortagesPage() {
    const { user } = useAuth();
    const [sp, setSp] = useSearchParams();
    const [perm, setPerm] = useState(null);
    const [counts, setCounts] = useState({});
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { trimShortagesApi.permissions().then(r => setPerm(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, []);
    const tabs = perm ? tabsFor(perm) : [];
    const want = sp.get('tab');
    const tab = perm ? (tabs.includes(want) ? want : tabs[0]) : null;
    const floor = Boolean(perm && perm.raise && !perm.store && !perm.approve);
    const load = useCallback(() => {
        if (!tab || !perm?.ready) return Promise.resolve();
        trimShortagesApi.counts().then(r => setCounts(r.data)).catch(() => {});
        if (tab === 'new') return Promise.resolve();
        return trimShortagesApi.list(TABS[tab].params).then(r => { setRows(r.data); setError(''); }).catch(err => setError(apiError(err, 'Failed to load.')));
    }, [tab, perm]);
    useEffect(() => { setRows(null); load(); }, [load]);
    useV3Live(load);
    const go = (t, order) => setSp({ tab: t, ...(order ? { order } : {}) });
    return (
        <div>
            <PageHeader title="Trim shortages" subtitle={floor ? 'Trims lost, damaged or short after the kit was signed. Report it here — what is given comes in a kit to sign.'
                : 'Trims lost, damaged or short after the kit was signed. Below the batch\'s limit the trim store decides; from the limit up the merchandiser approves. Given from free stock, in a kit on the batch\'s trim order.'} />
            {perm && !perm.ready ? <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">Not switched on yet — the database update (migration 140) has to run first.</p> : (<>
                <div className="flex flex-wrap gap-1.5 mb-4">{tabs.map(t => { const c = counts[TABS[t].count]; return (
                    <button key={t} type="button" onClick={() => go(t)} className={`px-3 rounded-lg text-sm font-bold ${floor ? 'min-h-[48px]' : 'py-1.5'} ${tab === t ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                        {TABS[t].label}{c != null && <span className={`ml-1.5 tabular-nums ${c > 0 && TABS[t].bad ? (tab === t ? 'text-rose-300' : 'text-rose-600') : 'opacity-60'}`}>{c}</span>}</button>); })}</div>
                <ErrorBox text={error} />
                {!perm ? (!error && <Loading />) : tab === 'new' ? <Report orderId={sp.get('order') || ''} setOrderId={(o) => go('new', o)} perm={perm} me={user?.id} />
                    : !rows ? (!error && <Loading />) : floor && rows.length === 0 ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-4">Nothing here.</p>
                        : <ShortageRows rows={rows} perm={perm} me={user?.id} onDone={load} cards={floor} />}
            </>)}
        </div>
    );
}
