// Preventive schedules — set by the maintenance store keeper or the factory admin (6 Dec 2026, migration 113; owner: "admin define preventive schedule"; store keeper too since 28 Dec 2026).
// One schedule per machine type (or one machine's own, replacing its type's): the checklist, every how many days, minutes per
// machine and the slots it may be done in (lunch time, after shift, Friday). "Start" spreads the machines not started yet over
// the first cycle in line order, so they don't all fall due on day one. Every change is kept in the schedule's history.
import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, Play, Pencil } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import Modal from '../../shared/Modal';
import { useLookups, MachinePicker, MachineCard, Block, fmtTime, mins } from './maintenanceShared';
import { SLOTS, SLOT_LABEL } from './pmShared';

const today = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

function ScheduleForm({ schedule, preset, types, onClose, onSaved }) {
    const isNew = !schedule;
    const [target, setTarget] = useState(schedule?.machine_id || preset?.machine ? 'machine' : 'type');
    const [typeId, setTypeId] = useState(schedule?.machine_type_id || preset?.type_id || '');
    const [machine, setMachine] = useState(null);
    const [name, setName] = useState(schedule?.name || '');
    const [freq, setFreq] = useState(schedule?.frequency_days ?? 30);
    const [minutes, setMinutes] = useState(schedule?.minutes_per_machine ?? 20);
    const [slots, setSlots] = useState(schedule?.slots || ['LUNCH', 'AFTER_SHIFT', 'FRIDAY']);
    const [items, setItems] = useState(schedule?.items?.map(i => ({ id: i.id, item: i.item })) || [{ id: null, item: '' }]);
    const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const setItem = (i, v) => setItems(xs => xs.map((x, k) => (k === i ? { ...x, item: v } : x)));
    const move = (i, d) => setItems(xs => { const a = [...xs]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
    const save = async () => {
        setBusy(true); setError('');
        const body = { name, frequency_days: Number(freq), minutes_per_machine: Number(minutes), slots, items: items.filter(x => x.item.trim()).map(x => (x.id ? { id: x.id, item: x.item } : { item: x.item })) };
        try {
            if (isNew) await maintenanceApi.createPmSchedule({ ...body, ...(target === 'type' ? { machine_type_id: typeId } : { machine_id: machine?.id }) });
            else await maintenanceApi.updatePmSchedule(schedule.id, body);
            onSaved();
        } catch (err) { setError(apiError(err, 'Could not save the schedule.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={isNew ? 'New preventive schedule' : `Edit — ${schedule.name}`} onClose={onClose}>
            <div className="space-y-3 w-[min(40rem,92vw)] max-h-[75vh] overflow-y-auto pr-1">
                {isNew ? (
                    <Block label="For">
                        <div className="flex gap-4 text-sm mb-2">
                            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'type'} onChange={() => setTarget('type')} /> A machine type (every machine of it)</label>
                            <label className="flex items-center gap-1.5"><input type="radio" checked={target === 'machine'} onChange={() => setTarget('machine')} /> One machine (its own — replaces its type's)</label>
                        </div>
                        {target === 'type'
                            ? <select className={inputCls} value={typeId} onChange={e => setTypeId(e.target.value)}><option value="">— machine type —</option>{types.map(t => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}</select>
                            : machine ? <MachineCard m={machine} onClear={() => setMachine(null)} /> : <MachinePicker onPick={setMachine} />}
                    </Block>
                ) : <p className="text-sm text-slate-600">For <b>{schedule.machine_no ? `machine ${schedule.machine_no}` : `${schedule.type_code} (${schedule.type_name})`}</b></p>}
                <Field label="Name"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Lockstitch monthly service" /></Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Every how many days"><input type="number" min={1} max={365} className={inputCls} value={freq} onChange={e => setFreq(e.target.value)} /></Field>
                    <Field label="Minutes per machine"><input type="number" min={1} max={480} className={inputCls} value={minutes} onChange={e => setMinutes(e.target.value)} /></Field>
                </div>
                <Block label="When it may be done">
                    <div className="flex gap-4 text-sm">{SLOTS.map(s => <label key={s} className="flex items-center gap-1.5"><input type="checkbox" checked={slots.includes(s)} onChange={e => setSlots(x => (e.target.checked ? [...x, s] : x.filter(y => y !== s)))} /> {SLOT_LABEL[s]}</label>)}</div>
                </Block>
                <Block label="Checklist — what the mechanic checks, one item a line" hint="Removing an item keeps it on services already done.">
                    <div className="space-y-1.5">
                        {items.map((x, i) => (
                            <div key={i} className="flex gap-1.5 items-center">
                                <span className="w-6 text-xs text-slate-500 text-right">{i + 1}.</span>
                                <input className={inputCls} value={x.item} onChange={e => setItem(i, e.target.value)} placeholder="e.g. Hook timing" />
                                <button type="button" title="Up" onClick={() => move(i, -1)} className="p-1.5 text-slate-500 hover:text-slate-900"><ArrowUp size={14} /></button>
                                <button type="button" title="Down" onClick={() => move(i, 1)} className="p-1.5 text-slate-500 hover:text-slate-900"><ArrowDown size={14} /></button>
                                <button type="button" title="Remove" onClick={() => setItems(xs => xs.filter((_, k) => k !== i))} className="p-1.5 text-rose-600 hover:text-rose-800"><Trash2 size={14} /></button>
                            </div>
                        ))}
                        <button type="button" onClick={() => setItems(xs => [...xs, { id: null, item: '' }])} className="text-sm font-semibold text-indigo-700 inline-flex items-center gap-1"><Plus size={14} /> Add item</button>
                    </div>
                </Block>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} onClick={save}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function ScheduleCard({ s, canEdit, onEdit, onChanged }) {
    const [start, setStart] = useState(today());
    const [busy, setBusy] = useState(''); const [error, setError] = useState(''); const [msg, setMsg] = useState('');
    const [showHist, setShowHist] = useState(false);
    const act = async (k, fn, ok) => { setBusy(k); setError(''); setMsg(''); try { const r = await fn(); if (ok) setMsg(ok(r.data)); onChanged(); } catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); } };
    return (
        <div className={`bg-white border rounded-xl p-4 ${s.is_active ? 'border-slate-200' : 'border-slate-200 opacity-60'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="font-bold text-slate-900">{s.name} {!s.is_active && <span className="text-xs font-bold text-slate-500">STOPPED</span>}</p>
                    <p className="text-sm text-slate-600">{s.machine_no ? <>Machine <b>{s.machine_no}</b> {s.machine_name} <span className="text-[10px] font-bold text-indigo-700">OWN</span></> : <>Type <b>{s.type_code}</b> {s.type_name}</>} · every <b>{s.frequency_days}</b> days · <b>{s.minutes_per_machine}</b> min per machine · {s.slots.map(x => SLOT_LABEL[x]).join(' / ')}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{s.machines} machine(s) · {s.not_started} not started · {s.overdue} overdue · {s.due_soon} due soon · about {mins((s.machines * s.minutes_per_machine) / Math.max(1, s.frequency_days) * 7)} a week · changed {fmtTime(s.updated_at)}{s.updated_by ? ` by ${s.updated_by}` : ''}</p>
                </div>
                {canEdit && (
                    <div className="flex gap-2">
                        <SecondaryButton onClick={() => onEdit(s)}><Pencil size={14} /> Edit</SecondaryButton>
                        <SecondaryButton disabled={busy === 'act'} onClick={() => (s.is_active ? window.confirm(`Stop "${s.name}"? Its planned services are cancelled.`) : true) && act('act', () => maintenanceApi.updatePmSchedule(s.id, { is_active: !s.is_active }))}>{s.is_active ? 'Stop' : 'Start again'}</SecondaryButton>
                    </div>
                )}
            </div>
            <ol className="mt-2 text-sm text-slate-700 list-decimal list-inside grid sm:grid-cols-2 gap-x-6">{s.items.map(i => <li key={i.id}>{i.item}</li>)}</ol>
            {canEdit && s.is_active && s.not_started > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm">
                    <span className="text-amber-900">{s.not_started} machine(s) not started. Spread them over the first {s.frequency_days} days from</span>
                    <input type="date" className="px-2 py-1 border border-slate-300 rounded-lg" min={today()} value={start} onChange={e => setStart(e.target.value)} />
                    <PrimaryButton busy={busy === 'start'} onClick={() => act('start', () => maintenanceApi.startPmSchedule(s.id, start), d => `Started ${d.started} machine(s): due from ${d.from} to ${d.to}, in line order.`)}><Play size={14} /> Start</PrimaryButton>
                </div>
            )}
            <ErrorBox text={error} />
            {msg && <p className="mt-2 text-sm text-emerald-800">{msg}</p>}
            {s.history.length > 0 && <button type="button" className="mt-2 text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => setShowHist(x => !x)}>{showHist ? 'Hide history' : `History (${s.history.length})`}</button>}
            {showHist && <ul className="mt-1 text-xs text-slate-600 space-y-0.5">{s.history.map((h, i) => <li key={i}><span className="text-slate-400">{fmtTime(h.created_at)}</span> <b>{h.action.toLowerCase()}</b> {h.detail} — {h.user_name}</li>)}</ul>}
        </div>
    );
}

export default function PmSchedulesPage() {
    const [lookups] = useLookups();
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [form, setForm] = useState(null);
    const load = useCallback(() => maintenanceApi.pmSchedules().then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load the schedules.'))), []);
    useEffect(() => { load(); }, [load]);
    if (!d) return <div><PageHeader title="Preventive schedules" /><ErrorBox text={error} />{!error && <Loading />}</div>;
    const active = d.schedules.filter(s => s.is_active);
    return (
        <div className="max-w-5xl">
            <PageHeader title="Preventive schedules" subtitle="What the mechanics check on each machine type, how often, and when (lunch time, after shift, Friday). Operators' daily cleaning and oiling is not recorded here."
                actions={d.can_edit && <PrimaryButton onClick={() => setForm({})}><Plus size={14} /> New schedule</PrimaryButton>} />
            <ErrorBox text={error} />
            {d.unscheduled.length > 0 && (
                <div className="bg-white border border-amber-300 rounded-xl px-4 py-3 mb-4 text-sm">
                    <p className="font-semibold text-amber-900 mb-1.5">Machines with no schedule — no preventive maintenance for them</p>
                    <div className="flex flex-wrap gap-1.5">{d.unscheduled.map(u => (
                        <button key={u.type_code} type="button" disabled={!d.can_edit || !u.type_id} onClick={() => setForm({ preset: { type_id: u.type_id } })}
                            className="px-2 py-0.5 rounded-full border border-amber-300 bg-amber-50 text-amber-900 disabled:cursor-default enabled:hover:bg-amber-100">{u.type_code} <b className="tabular-nums">{u.machines}</b></button>
                    ))}</div>
                    {d.unscheduled.some(u => !u.type_id) && <p className="text-xs text-slate-500 mt-1.5">Machines without a type: set the type on the floor walk (Machines), or give one its own schedule.</p>}
                </div>
            )}
            <div className="space-y-3">
                {d.schedules.length === 0 && <p className="text-center text-slate-400 py-10 bg-white border border-slate-200 rounded-xl">No schedules yet — start with the machine type you have most of.</p>}
                {d.schedules.map(s => <ScheduleCard key={s.id} s={s} canEdit={d.can_edit} onEdit={(x) => setForm({ schedule: x })} onChanged={load} />)}
            </div>
            {d.schedules.length > 0 && (
                <p className="mt-3 text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 font-semibold">
                    {active.length} active schedule(s) · {active.reduce((a, s) => a + s.machines, 0)} machine(s) · about {mins(active.reduce((a, s) => a + (s.machines * s.minutes_per_machine) / Math.max(1, s.frequency_days) * 7, 0))} of servicing a week
                </p>
            )}
            {form && <ScheduleForm schedule={form.schedule} preset={form.preset} types={lookups.types} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
        </div>
    );
}
