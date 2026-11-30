// Lost time (30 Nov 2026, migration 99; operation-wise production and piece rate, phase 4): the line supervisor records time
// people could not work for a reason that isn't theirs — machine breakdown, no work (waiting for bundles), power cut, style
// change / machine setting, meeting or training, other — for chosen people or the whole line. START now and STOP when work
// starts again, or "it's over" with from–to. Lost time comes off the minutes efficiency is measured on, so waiting doesn't cut
// a worker's score. Tablet first, the 2.0 workstation way: big tiles and big solid buttons, nothing to type before acting.
// The line supervisor on their own lines, today; the production manager / factory admin any day (from–to). Never deleted —
// a wrong entry is voided with the reason.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Wrench, Hourglass, ZapOff, Shuffle, Users, HelpCircle, Play, Square, Ban, Check, X, Clock3, BarChart3 } from 'lucide-react';
import Modal from '../../shared/Modal';
import { lostTimeApi, efficiencyApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox, Loading, PrimaryButton, SecondaryButton, inputCls } from '../components/ui';

const LOOK = {
    MACHINE_BREAKDOWN: { icon: Wrench, cls: 'bg-rose-600 hover:bg-rose-700', soft: 'bg-rose-50 border-rose-200 text-rose-900' },
    NO_WORK: { icon: Hourglass, cls: 'bg-amber-500 hover:bg-amber-600', soft: 'bg-amber-50 border-amber-200 text-amber-900' },
    POWER: { icon: ZapOff, cls: 'bg-slate-700 hover:bg-slate-800', soft: 'bg-slate-100 border-slate-300 text-slate-900' },
    STYLE_CHANGE: { icon: Shuffle, cls: 'bg-indigo-600 hover:bg-indigo-700', soft: 'bg-indigo-50 border-indigo-200 text-indigo-900' },
    MEETING: { icon: Users, cls: 'bg-teal-600 hover:bg-teal-700', soft: 'bg-teal-50 border-teal-200 text-teal-900' },
    OTHER: { icon: HelpCircle, cls: 'bg-slate-500 hover:bg-slate-600', soft: 'bg-slate-50 border-slate-200 text-slate-800' },
};
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`);

export default function LostTimePage() {
    const [params, setParams] = useSearchParams();
    const [lines, setLines] = useState(null);
    const [today, setToday] = useState('');
    const lineId = params.get('line') || '';
    const date = params.get('date') || '';
    const [perms, setPerms] = useState({});
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [recording, setRecording] = useState(false);
    const [voiding, setVoiding] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        Promise.all([efficiencyApi.lines(), lostTimeApi.permissions()]).then(([l, p]) => {
            const ls = l.data.lines.filter(x => x.stage_name && !/cutting/i.test(x.stage_name));
            setLines(ls); setToday(l.data.today); setPerms(p.data);
            if (!params.get('line') && ls.length) setParams({ ...Object.fromEntries(params.entries()), line: (ls.find(x => x.mine) || ls[0]).id }, { replace: true });
        }).catch(err => setError(apiError(err, 'Failed to load the lines.')));
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    const load = useCallback(() => { if (lineId) lostTimeApi.list(lineId, date || undefined).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [lineId, date]);
    useEffect(() => { setData(null); setError(''); load(); }, [load]);
    useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);   // running minutes tick
    const set = (k, v) => { const p = Object.fromEntries(params.entries()); if (v) p[k] = v; else delete p[k]; setParams(p, { replace: true }); };

    // running entries grouped: one card per reason × start × note (a whole-line entry or the people chosen together)
    const running = useMemo(() => {
        const m = new Map();
        for (const e of (data?.entries || []).filter(x => x.running)) {
            const k = `${e.reason}|${e.from}|${e.note || ''}`;
            if (!m.has(k)) m.set(k, { key: k, reason: e.reason, label: e.reason_label, from: e.from, note: e.note, minutes: e.minutes, entries: [] });
            m.get(k).entries.push(e);
        }
        return [...m.values()];
    }, [data]);
    const stopGroup = async (g) => {
        setBusy(true); setError('');
        try { for (const e of g.entries) await lostTimeApi.stop(e.id); setFlash(`${g.label} stopped — ${g.entries.length > 1 ? `${g.entries.length} people` : g.entries[0].whole_line ? 'the whole line' : g.entries[0].name}.`); load(); }
        catch (err) { setError(apiError(err, 'Failed to stop.')); } finally { setBusy(false); }
    };

    if (!lines) return error ? <ErrorBox text={error} /> : <Loading />;
    const past = data && data.date !== data.today;
    return (
        <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black text-slate-900 mr-2">Lost time</h1>
                {lines.map(l => <button key={l.id} type="button" onClick={() => set('line', l.id)} className={`px-4 py-2 rounded-xl text-base font-black border-2 ${l.id === lineId ? 'bg-indigo-600 text-white border-indigo-600' : l.mine ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-white text-slate-700 border-slate-200'}`}>{l.name}</button>)}
                <span className="ml-auto flex items-center gap-2">
                    {perms.any_day && <input type="date" className="px-2 py-2 text-sm border border-slate-300 rounded-lg" value={date || today} max={today} onChange={e => set('date', e.target.value === today ? '' : e.target.value)} aria-label="Day" />}
                    {lineId && <Link to={`/v3/production/efficiency?line=${lineId}${date ? `&date=${date}` : ''}`} className="inline-flex items-center gap-1 text-sm font-bold text-indigo-700 hover:underline"><BarChart3 size={16} /> Efficiency</Link>}
                </span>
            </div>
            <ErrorBox text={error} />
            {flash && <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-base font-semibold text-emerald-900"><Check size={20} />{flash}<button type="button" onClick={() => setFlash('')} className="ml-auto text-emerald-700" aria-label="Close"><X size={18} /></button></div>}
            {!data ? (!error && <Loading />) : (<>
                {data.may_record && (
                    <button type="button" onClick={() => { setFlash(''); setRecording(true); }} className="w-full flex items-center justify-center gap-3 rounded-2xl bg-slate-900 hover:bg-black text-white py-6 text-2xl font-black shadow">
                        <Clock3 size={28} /> RECORD LOST TIME{past ? ` — ${new Date(`${data.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}` : ''}
                    </button>
                )}
                {!data.may_record && <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-3">{past ? 'A past day\'s lost time is recorded by the production manager or the factory admin.' : `You see ${data.line.name}'s lost time; its supervisor, the floor in-charge or the production manager records it.`}</p>}

                {running.length > 0 && (
                    <div className="space-y-2">
                        <p className="text-xs font-black uppercase tracking-widest text-rose-700">Running now</p>
                        {running.map(g => { const L = LOOK[g.reason]; const Icon = L.icon; return (
                            <div key={g.key} className={`flex flex-wrap items-center gap-4 rounded-2xl border-2 px-5 py-4 ${L.soft}`}>
                                <Icon size={34} className="shrink-0" />
                                <div className="flex-1 min-w-[220px]">
                                    <p className="text-xl font-black">{g.label}{g.note ? ` — ${g.note}` : ''}</p>
                                    <p className="text-base">{g.entries[0].whole_line ? 'The whole line' : g.entries.map(e => e.name).join(', ')} · since {g.from} · <b>{mins(g.minutes)}</b></p>
                                </div>
                                {data.may_record && <button type="button" disabled={busy} onClick={() => stopGroup(g)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-4 text-xl font-black disabled:opacity-50"><Square size={22} /> STOP — working again</button>}
                            </div>
                        ); })}
                    </div>
                )}

                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-baseline gap-3">
                        <p className="font-black text-slate-900">{data.date === data.today ? 'Today' : new Date(`${data.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</p>
                        <p className="text-sm text-slate-600">{data.by_reason.map(x => `${x.label.split(' —')[0]} ${mins(x.minutes)}`).join(' · ') || 'Nothing recorded.'}</p>
                        <p className="ml-auto text-xs text-slate-400">Shift {data.clock.shift_start}–{data.clock.shift_end}{data.clock.breaks.map(b => ` · ${b.label} ${b.from}–${b.to}`).join('')}</p>
                    </div>
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>
                            {['Reason', 'Who', 'From – to', 'Minutes', 'Recorded by', ''].map((h, i) => <th key={i} className={`px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider ${h === 'Minutes' ? 'text-right' : 'text-left'}`}>{h}</th>)}
                        </tr></thead>
                        <tbody>
                            {data.entries.map(e => { const L = LOOK[e.reason]; const Icon = L.icon; return (
                                <tr key={e.id} className={`border-t border-slate-100 ${e.voided_at ? 'opacity-50' : ''}`}>
                                    <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5 font-semibold"><Icon size={15} />{e.reason_label}</span>{e.note && <span className="block text-xs text-slate-500">{e.note}</span>}{e.voided_at && <span className="block text-xs text-rose-700">voided by {e.voided_by_name}: {e.void_reason}</span>}</td>
                                    <td className="px-3 py-2">{e.whole_line ? <b>Whole line</b> : e.name}</td>
                                    <td className="px-3 py-2 tabular-nums">{e.from} – {e.running ? <span className="font-bold text-rose-700">running</span> : e.to}</td>
                                    <td className={`px-3 py-2 text-right tabular-nums font-bold ${e.voided_at ? 'line-through' : ''}`}>{e.minutes}</td>
                                    <td className="px-3 py-2 text-xs text-slate-500">{e.recorded_by_name || '—'}{e.stopped_by_name ? ` · stopped by ${e.stopped_by_name}` : ''}</td>
                                    <td className="px-3 py-2 text-right">{data.may_record && !e.voided_at && <button type="button" onClick={() => setVoiding(e)} className="p-2 rounded-lg text-rose-700 hover:bg-rose-50" title="Void — with the reason" aria-label="Void"><Ban size={18} /></button>}</td>
                                </tr>
                            ); })}
                            {!data.entries.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">No lost time recorded.</td></tr>}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                            <td className="px-3 py-2" colSpan={3}>{data.totals.entries} entr{data.totals.entries === 1 ? 'y' : 'ies'}{data.totals.running ? ` · ${data.totals.running} running` : ''}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{data.totals.minutes}</td><td className="px-3 py-2" colSpan={2}>minutes (one entry per person; whole line counts once here)</td>
                        </tr></tfoot>
                    </table>
                </div>
            </>)}
            {recording && data && <RecordFlow data={data} onClose={() => setRecording(false)} onDone={(msg) => { setRecording(false); setFlash(msg); load(); }} />}
            {voiding && <VoidModal entry={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); load(); }} />}
        </div>
    );
}

// Who → why → when, full screen, big tiles.
function RecordFlow({ data, onClose, onDone }) {
    const past = data.date !== data.today;
    const [step, setStep] = useState('who');
    const [whole, setWhole] = useState(false);
    const [chosen, setChosen] = useState(new Set());
    const [reason, setReason] = useState('');
    const [note, setNote] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [over, setOver] = useState(past);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const toggle = (id) => { setWhole(false); const s = new Set(chosen); if (s.has(id)) s.delete(id); else s.add(id); setChosen(s); };
    const save = async (running) => {
        setBusy(true); setError('');
        try {
            const body = { line_id: data.line.id, date: data.date, reason, note: note.trim() || undefined, ...(whole ? { whole_line: true } : { employee_ids: [...chosen] }) };
            if (!running) { body.from = from; body.to = to; }
            const r = await lostTimeApi.create(body);
            onDone(r.data.message);
        } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    const who = whole ? 'The whole line' : `${chosen.size} ${chosen.size === 1 ? 'person' : 'people'}`;
    return (
        <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto">
            <div className="max-w-5xl mx-auto p-4 space-y-4">
                <div className="flex items-center gap-3">
                    <p className="text-2xl font-black text-slate-900">{step === 'who' ? 'Who could not work?' : step === 'why' ? 'Why?' : 'When?'}</p>
                    <p className="text-base text-slate-500">{data.line.name}{step !== 'who' ? ` · ${who}` : ''}{step === 'when' ? ` · ${data.reasons.find(x => x.code === reason)?.label}` : ''}</p>
                    <button type="button" onClick={onClose} className="ml-auto p-3 rounded-xl bg-white border border-slate-200 text-slate-600" aria-label="Close"><X size={24} /></button>
                </div>
                <ErrorBox text={error} />
                {step === 'who' && (<>
                    <button type="button" onClick={() => { setWhole(!whole); setChosen(new Set()); }} className={`w-full rounded-2xl border-4 py-6 text-2xl font-black ${whole ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-900'}`}>{whole && <Check size={26} className="inline mr-2 -mt-1" />}WHOLE LINE</button>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {data.people.map(p => { const on = chosen.has(p.id); return (
                            <button key={p.id} type="button" onClick={() => toggle(p.id)} className={`text-left rounded-2xl border-4 px-4 py-4 min-h-[92px] ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                                <p className="text-lg font-black leading-tight">{on && <Check size={18} className="inline mr-1 -mt-1" />}{p.name}{p.grade && <span className={`ml-1 text-xs px-1 rounded ${on ? 'bg-white/20' : 'bg-slate-800 text-white'}`}>{p.grade}</span>}</p>
                                <p className={`text-sm ${on ? 'text-indigo-100' : 'text-slate-500'}`}>{p.operation || (p.present ? 'present, not placed' : 'not punched')}</p>
                            </button>
                        ); })}
                    </div>
                    {!data.people.length && <p className="text-base text-slate-500">Nobody is on the layout or punched in — choose the whole line.</p>}
                    <button type="button" disabled={!whole && !chosen.size} onClick={() => setStep('why')} className="w-full rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white py-5 text-2xl font-black disabled:opacity-40">NEXT — {who}</button>
                </>)}
                {step === 'why' && (<>
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                        {data.reasons.map(x => { const L = LOOK[x.code]; const Icon = L.icon; return (
                            <button key={x.code} type="button" onClick={() => { setReason(x.code); if (x.code !== 'OTHER') setStep('when'); }} className={`rounded-2xl text-white px-4 py-7 flex flex-col items-center gap-2 text-xl font-black ${L.cls} ${reason === x.code ? 'ring-4 ring-offset-2 ring-slate-900' : ''}`}>
                                <Icon size={40} />{x.label}
                            </button>
                        ); })}
                    </div>
                    {reason === 'OTHER' && <div className="flex gap-3"><input className={`${inputCls} text-lg py-3`} value={note} onChange={e => setNote(e.target.value)} placeholder="What happened?" autoFocus /><PrimaryButton onClick={() => setStep('when')} disabled={!note.trim()}>Next</PrimaryButton></div>}
                    <button type="button" onClick={() => setStep('who')} className="text-base font-bold text-slate-600 underline">Back</button>
                </>)}
                {step === 'when' && (<>
                    {!past && !over && (
                        <div className="grid md:grid-cols-2 gap-3">
                            <button type="button" disabled={busy} onClick={() => save(true)} className="rounded-2xl bg-rose-600 hover:bg-rose-700 text-white py-10 text-3xl font-black flex flex-col items-center gap-2 disabled:opacity-50"><Play size={40} />START NOW<span className="text-base font-semibold text-rose-100">running — STOP it when work starts again</span></button>
                            <button type="button" onClick={() => setOver(true)} className="rounded-2xl bg-white border-4 border-slate-300 text-slate-900 py-10 text-3xl font-black flex flex-col items-center gap-2"><Clock3 size={40} />IT'S OVER<span className="text-base font-semibold text-slate-500">give from and to</span></button>
                        </div>
                    )}
                    {(past || over) && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <label className="block"><span className="text-sm font-bold text-slate-600">From</span><input type="time" className="mt-1 w-full border-2 border-slate-300 rounded-xl px-3 py-4 text-3xl font-black tabular-nums" value={from} onChange={e => setFrom(e.target.value)} /></label>
                                <label className="block"><span className="text-sm font-bold text-slate-600">To</span><input type="time" className="mt-1 w-full border-2 border-slate-300 rounded-xl px-3 py-4 text-3xl font-black tabular-nums" value={to} onChange={e => setTo(e.target.value)} /></label>
                            </div>
                            <button type="button" disabled={busy || !from || !to} onClick={() => save(false)} className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-5 text-2xl font-black disabled:opacity-40">SAVE {from && to ? `${from} – ${to}` : ''}</button>
                        </div>
                    )}
                    <button type="button" onClick={() => { if (over && !past) setOver(false); else setStep('why'); }} className="text-base font-bold text-slate-600 underline">Back</button>
                </>)}
            </div>
        </div>
    );
}

function VoidModal({ entry, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { await lostTimeApi.void(entry.id, reason); onDone(); } catch (err) { setError(apiError(err, 'Failed to void.')); setBusy(false); } };
    return (
        <Modal title="Void this lost time" onClose={onClose}>
            <div className="space-y-3 w-[min(480px,86vw)]">
                <p className="text-sm text-slate-600">{entry.reason_label} · {entry.whole_line ? 'whole line' : entry.name} · {entry.from}–{entry.to || 'running'}. It is kept, struck out, with your reason, and no longer comes off anyone's minutes.</p>
                <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="wrong person, wrong time, …" autoFocus />
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !reason.trim()}>Void</PrimaryButton></div>
            </div>
        </Modal>
    );
}
