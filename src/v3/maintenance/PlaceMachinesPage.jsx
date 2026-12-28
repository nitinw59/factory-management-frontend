// Place machines — the floor walk (28 Dec 2026, migration 137), on the mechanic's or store keeper's phone: pick the area, the
// side (A / B on a sewing line) and the seat, scan the machine's QR, Seat here. That also records "checked on the floor".
// The seat moves on by one after each machine, so walking down a side is: scan, Seat here, scan, Seat here …
// A seat recorded for another machine asks first: the one standing there takes it, the other goes to Not placed.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, ScanLine, Search, Minus, Plus } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, inputCls } from '../components/ui';
import CameraScan from '../components/CameraScan';
import { useV3Live } from '../live';
import { Block } from './maintenanceShared';
import { STATE, seatText } from './FloorMapPage';

export default function PlaceMachinesPage() {
    const [params, setParams] = useSearchParams();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const areaId = params.get('area') || '';
    const side = params.get('side') || 'A';
    const [seat, setSeat] = useState(1);
    const [q, setQ] = useState('');
    const [m, setM] = useState(null);
    const [camera, setCamera] = useState(false);
    const [busy, setBusy] = useState('');
    const [ask, setAsk] = useState(null);       // { occupant, message } — confirm before taking another machine's seat
    const [done, setDone] = useState(null);
    const scanRef = useRef(null);
    const setP = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
    const load = useCallback(() => maintenanceApi.floorMap().then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load the floor.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load, true, { minGapMs: 5000 });

    const areas = useMemo(() => (data ? data.floors.flatMap(f => f.areas.filter(a => a.is_active).map(a => ({ ...a, floor: f.name }))) : []), [data]);
    const area = areas.find(a => a.id === areaId) || null;
    const all = useMemo(() => (data ? data.floors.flatMap(f => f.areas.flatMap(a => a.machines.map(x => ({ ...x, area_sides: a.sides })))).concat(data.unplaced) : []), [data]);
    const occupant = area ? area.machines.find(x => x.seat_side === side && x.seat_no === seat) : null;
    const maxSeat = area?.seats_per_side || 200;
    useEffect(() => { if (area && area.sides === 1 && side !== 'A') setP('side', 'A'); });   // a one-side section
    const matches = q.trim().length >= 2 ? all.filter(x => x.machine_no.toLowerCase().includes(q.trim().toLowerCase()) || x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 10) : [];
    const pickCode = (code) => {
        const c = String(code || '').trim().toUpperCase();
        const x = all.find(y => y.machine_no.toUpperCase() === c);
        if (x) { setM(x); setQ(''); setError(''); setAsk(null); } else setError(`No machine ${c} in the list (scrapped machines have no seat).`);
    };
    const save = async (confirm = false) => {
        setBusy('seat'); setError('');
        try {
            const r = await maintenanceApi.seat(m.id, { floor_area_id: area.id, seat_side: side, seat_no: seat, confirm });
            setDone({ ...r.data, machine_no: m.machine_no });
            setAsk(null); setM(null);
            if (seat < maxSeat) setSeat(s => s + 1);
            await load();
            setTimeout(() => scanRef.current?.focus(), 50);
        } catch (err) {
            if (err?.response?.status === 409 && err.response.data?.confirm_needed) setAsk({ occupant: err.response.data.occupant, message: err.response.data.error });
            else setError(apiError(err, 'Could not place the machine.'));
        } finally { setBusy(''); }
    };
    const takeOff = async () => {
        if (!window.confirm(`Take ${m.machine_no} off the floor (it is not on any seat any more)?`)) return;
        setBusy('off'); setError('');
        try { await maintenanceApi.seat(m.id, { clear: true }); setDone({ machine_no: m.machine_no, seat: null }); setM(null); await load(); }
        catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); }
    };

    if (!data) return error ? <ErrorBox text={error} /> : <Loading />;
    if (!data.can.place) return <ErrorBox text="Placing machines is for the maintenance desk and the mechanics." />;
    const sideSeats = area ? area.machines.filter(x => x.seat_side === side) : [];
    const width = area ? Math.max(area.seats_per_side || 0, ...sideSeats.map(x => x.seat_no), seat) : 0;
    return (
        <div className="max-w-xl">
            <PageHeader title="Place machines" subtitle="Pick the seat, scan the machine's QR, Seat here. The seat moves on by one each time." />
            {done && <p className="mb-3 flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-sm"><CheckCircle2 size={16} /> {done.seat ? `${done.machine_no} → ${done.area} ${done.seat}${done.same ? ' (already there — checked)' : ''}${done.took_off ? ` · ${done.took_off} went to Not placed` : ''}` : `${done.machine_no} taken off the floor`}</p>}
            <ErrorBox text={error} />
            {areas.length === 0 ? (
                <p className="text-sm text-slate-600 bg-white border border-slate-200 rounded-xl p-4">No areas yet — the maintenance desk adds the sewing lines and sections first (Floor map → Floors & areas).</p>
            ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                    <Block label="Area">
                        <select className={`${inputCls} text-base py-3`} value={areaId} onChange={e => { setP('area', e.target.value); setSeat(1); setDone(null); }}>
                            <option value="">— pick the line or section —</option>
                            {data.floors.filter(f => f.areas.some(a => a.is_active)).map(f => <optgroup key={f.id} label={f.name}>{f.areas.filter(a => a.is_active).map(a => <option key={a.id} value={a.id}>{a.name}{a.line_name && a.line_name !== a.name ? ` (${a.line_name})` : ''} · {a.counts.machines} placed</option>)}</optgroup>)}
                        </select>
                    </Block>
                    {area && (
                        <>
                            <div className="flex flex-wrap gap-4">
                                {area.sides === 2 && (
                                    <Block label="Side">
                                        <div className="flex gap-2">{['A', 'B'].map(s => <button key={s} type="button" onClick={() => { setP('side', s); setSeat(1); }} className={`w-14 h-12 rounded-lg border text-lg font-black ${side === s ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-300 text-slate-700'}`}>{s}</button>)}</div>
                                    </Block>
                                )}
                                <Block label={`Seat no${area.seats_per_side ? ` (1 – ${area.seats_per_side})` : ''}`}>
                                    <div className="flex items-center gap-2">
                                        <button type="button" aria-label="Seat before" onClick={() => setSeat(s => Math.max(1, s - 1))} className="w-12 h-12 rounded-lg border border-slate-300 flex items-center justify-center"><Minus size={18} /></button>
                                        <input className="w-20 h-12 text-center text-xl font-bold border border-slate-300 rounded-lg" inputMode="numeric" value={seat} onChange={e => { const n = parseInt(e.target.value, 10); setSeat(Number.isFinite(n) ? Math.min(maxSeat, Math.max(1, n)) : 1); }} />
                                        <button type="button" aria-label="Next seat" onClick={() => setSeat(s => Math.min(maxSeat, s + 1))} className="w-12 h-12 rounded-lg border border-slate-300 flex items-center justify-center"><Plus size={18} /></button>
                                    </div>
                                </Block>
                            </div>
                            <p className="text-sm">Seat <span className="font-black">{area.name} {seatText(area.sides, side, seat)}</span>: {occupant ? <span>recorded <span className="font-semibold">{occupant.machine_no}</span> {occupant.type_code || occupant.name}</span> : <span className="text-slate-500">empty</span>}</p>

                            <Block label="Machine">
                                {m ? (
                                    <div className="border border-indigo-200 bg-indigo-50/50 rounded-lg px-3 py-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="font-bold">{m.machine_no} <span className="font-normal text-slate-700">{m.name}</span></p>
                                                <p className="text-xs text-slate-600">{[m.type_code, m.seat ? `now at ${m.area} ${m.seat}` : `not placed${m.area ? ` (was ${m.area})` : ''}`, STATE[m.state]?.label].filter(Boolean).join(' · ')}</p>
                                            </div>
                                            <button type="button" onClick={() => { setM(null); setAsk(null); }} className="text-xs font-semibold text-indigo-700 hover:underline">Change</button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="relative">
                                        <div className="flex gap-2">
                                            <div className="relative flex-1">
                                                <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                                <input ref={scanRef} autoFocus className={`${inputCls} pl-8 py-3 text-base`} value={q} placeholder="Scan the QR or type the machine no" onChange={e => setQ(e.target.value)}
                                                    onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { e.preventDefault(); pickCode(q); } }} />
                                            </div>
                                            <button type="button" onClick={() => setCamera(true)} className="px-4 rounded-lg border border-slate-300 text-slate-700" title="Scan with the camera"><ScanLine size={20} /></button>
                                        </div>
                                        {matches.length > 0 && (
                                            <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-72 overflow-y-auto">
                                                {matches.map(x => <button key={x.id} type="button" onClick={() => { setM(x); setQ(''); setAsk(null); }} className="w-full text-left px-3 py-2 hover:bg-indigo-50 border-b border-slate-100 last:border-0"><span className="font-semibold">{x.machine_no}</span> <span className="text-sm text-slate-600">{x.name}</span><span className="block text-xs text-slate-500">{[x.type_code, x.seat ? `${x.area} ${x.seat}` : 'not placed'].filter(Boolean).join(' · ')}</span></button>)}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </Block>
                            {ask && (
                                <div className="border border-amber-300 bg-amber-50 rounded-lg p-3 text-sm text-amber-900">
                                    <p className="flex gap-2"><AlertTriangle size={16} className="shrink-0 mt-0.5" /> {ask.message}</p>
                                    <div className="mt-2 flex gap-2"><PrimaryButton busy={busy === 'seat'} onClick={() => save(true)}>Yes, {m?.machine_no} stands here</PrimaryButton><SecondaryButton onClick={() => setAsk(null)}>Cancel</SecondaryButton></div>
                                </div>
                            )}
                            {!ask && <PrimaryButton busy={busy === 'seat'} disabled={!m} onClick={() => save(false)}>Seat here — {area.name} {seatText(area.sides, side, seat)}</PrimaryButton>}
                            {m?.seat && !ask && <button type="button" disabled={busy === 'off'} onClick={takeOff} className="ml-3 text-sm text-rose-700 hover:underline">Take it off the floor</button>}

                            <div>
                                <p className="text-xs font-bold text-slate-500 uppercase mb-1">{area.name}{area.sides === 2 ? ` side ${side}` : ''}: {sideSeats.length} placed{area.seats_per_side ? ` of ${area.seats_per_side}` : ''}</p>
                                <div className="flex flex-wrap gap-1">
                                    {Array.from({ length: width }, (_, i) => i + 1).map(no => {
                                        const x = sideSeats.find(y => y.seat_no === no);
                                        return <button key={no} type="button" onClick={() => setSeat(no)} title={x ? `${x.machine_no} · ${x.name}` : 'empty'}
                                            className={`w-10 h-9 rounded text-[11px] font-semibold border ${no === seat ? 'ring-2 ring-indigo-600' : ''} ${x ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'border-dashed border-slate-300 text-slate-400'}`}>{String(no).padStart(2, '0')}</button>;
                                    })}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            )}
            <p className="mt-4 text-sm"><Link className="text-indigo-700 hover:underline" to="/v3/maintenance/floor">Floor map</Link> · {data.totals.placed} of {data.totals.machines} machines placed</p>
            {camera && <CameraScan title="Scan the machine QR" onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); pickCode(c); }} />}
        </div>
    );
}
