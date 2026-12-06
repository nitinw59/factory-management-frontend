// Mechanic's phone screen (6 Dec 2026): only the jobs the desk gave them — big cards, tap to open, start / ask for a
// spare / accept it / repaired — and their preventive servicing (migration 113): planned machines, scan a machine to start
// its checklist, tick every item, done. Full screen without a menu (floor layout, as the checkers' station).
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Wrench, ClipboardCheck } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { ErrorBox, Loading } from '../components/ui';
import { useV3Live } from '../live';
import JobDetail from './JobDetail';
import { useMaintenancePermissions, Chip, JOB_STATUS, since, MachinePicker, MachineCard, mins } from './maintenanceShared';
import { PmServiceDetail, SLOT_LABEL, dayText } from './pmShared';

function Servicing({ perms, data, reload, openService }) {
    const [m, setM] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    if (!data) return <Loading />;
    const start = async (slot) => {
        setBusy(true); setError('');
        try { const r = await maintenanceApi.startPmService({ machine_id: m.id, slot }); setM(null); openService(r.data.id); }
        catch (err) { setError(apiError(err, 'Could not start the service.')); } finally { setBusy(false); }
    };
    const pickTask = (t) => setM({ id: t.machine_id, machine_no: t.machine_no, name: t.machine_name, line_name: t.line_name, area: t.area, position: t.position, type_code: t.type_code });
    const tasks = data.tasks.filter(t => !t.in_progress_id);   // one being serviced is under "In progress"
    const today = tasks.filter(t => t.planned_date <= data.today);
    const later = tasks.filter(t => t.planned_date > data.today);
    const Card = ({ t }) => (
        <button type="button" onClick={() => pickTask(t)} className={`w-full text-left bg-white border-2 rounded-xl p-3 active:bg-slate-50 ${t.missed ? 'border-rose-300' : t.planned_date === data.today ? 'border-amber-400' : 'border-slate-200'}`}>
            <div className="flex items-center justify-between gap-2"><span className="text-lg font-black">{t.machine_no}</span><span className="text-xs font-semibold text-slate-600">{t.missed ? <span className="text-rose-700">Missed {dayText(t.planned_date)}</span> : `${dayText(t.planned_date)} · ${SLOT_LABEL[t.slot]}`}</span></div>
            <p className="text-sm text-slate-600">{[t.machine_name, t.line_name || t.area, t.position].filter(Boolean).join(' · ')}</p>
            <p className="text-xs text-slate-500 mt-1">{t.schedule_name} · ~{t.minutes_per_machine} min</p>
        </button>
    );
    return (
        <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                <p className="font-bold text-slate-800">Start a service</p>
                {m ? (
                    <>
                        <MachineCard m={m} onClear={() => setM(null)} />
                        {data.friday ? <button type="button" disabled={busy} onClick={() => start('FRIDAY')} className="w-full py-3 rounded-xl bg-indigo-600 text-white font-bold text-base disabled:opacity-60">Start — Friday</button> : (
                            <div className="grid grid-cols-2 gap-2">
                                <button type="button" disabled={busy} onClick={() => start('LUNCH')} className="py-3 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-60">Lunch time</button>
                                <button type="button" disabled={busy} onClick={() => start('AFTER_SHIFT')} className="py-3 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-60">After shift</button>
                            </div>
                        )}
                    </>
                ) : <MachinePicker onPick={setM} placeholder="Scan the machine QR" />}
                <ErrorBox text={error} />
            </div>
            {data.in_progress.length > 0 && (
                <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-500 uppercase">In progress</p>
                    {data.in_progress.map(s => <button key={s.id} type="button" onClick={() => openService(s.id)} className="w-full text-left bg-white border-2 border-indigo-400 rounded-xl p-3"><span className="text-lg font-black">{s.machine_no}</span> <span className="text-sm text-slate-600">{s.service_no} · started {since(s.started_at)} ago</span></button>)}
                </div>
            )}
            <div className="space-y-2">
                <p className="text-xs font-bold text-slate-500 uppercase">Planned for today{today.some(t => t.missed) ? ' and missed' : ''} ({today.length} · {mins(today.reduce((a, t) => a + t.minutes_per_machine, 0))})</p>
                {today.length === 0 ? <p className="text-center text-slate-400 py-6 bg-white border border-slate-200 rounded-xl">Nothing planned for today.</p> : today.map(t => <Card key={t.id} t={t} />)}
            </div>
            {later.length > 0 && <div className="space-y-2"><p className="text-xs font-bold text-slate-500 uppercase">Next 7 days ({later.length})</p>{later.map(t => <Card key={t.id} t={t} />)}</div>}
            {data.done.length > 0 && (
                <div>
                    <p className="text-xs font-bold text-slate-500 uppercase mb-2">Done this week</p>
                    <ul className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                        {data.done.map(s => <li key={s.id}><button type="button" onClick={() => openService(s.id)} className="w-full text-left px-4 py-2 text-sm flex justify-between gap-2"><span><b>{s.machine_no}</b> {s.service_no}</span><span className="text-slate-500">{mins(s.minutes)}{s.followup_job_no ? ` · ${s.followup_job_no}` : ''}</span></button></li>)}
                    </ul>
                </div>
            )}
        </div>
    );
}

export default function MyJobsPage() {
    const perms = useMaintenancePermissions();
    const [tab, setTab] = useState('jobs');
    const [rows, setRows] = useState(null);
    const [done, setDone] = useState([]);
    const [pm, setPm] = useState(null);
    const [open, setOpen] = useState(null);
    const [service, setService] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => Promise.all([maintenanceApi.jobs({ status: 'open', mine: '1' }), maintenanceApi.jobs({ status: 'closed', mine: '1' }), maintenanceApi.pmMine().catch(() => ({ data: null }))])
        .then(([a, b, c]) => { setRows(a.data); setDone(b.data.slice(0, 10)); setPm(c.data); }).catch(err => setError(apiError(err, 'Failed to load your jobs.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);

    const back = (label) => <button type="button" onClick={() => { setOpen(null); setService(null); load(); }} className="mb-3 inline-flex items-center gap-1.5 text-base font-semibold text-indigo-700"><ArrowLeft size={18} /> {label}</button>;
    if (open) return <div className="max-w-xl mx-auto p-3">{back('My jobs')}<JobDetail id={open} perms={perms} compact /></div>;
    if (service) return <div className="max-w-xl mx-auto p-3">{back('Servicing')}<PmServiceDetail id={service} perms={perms} compact onChanged={(sv) => { if (sv.status !== 'IN_PROGRESS') load(); }} /></div>;
    const pmToday = pm ? pm.tasks.filter(t => t.planned_date <= pm.today && !t.in_progress_id).length + pm.in_progress.length : 0;
    return (
        <div className="max-w-xl mx-auto p-3">
            <div className="grid grid-cols-2 gap-2 mb-3">
                <button type="button" onClick={() => setTab('jobs')} className={`py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 border-2 ${tab === 'jobs' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}><Wrench size={18} /> Jobs {rows ? `(${rows.length})` : ''}</button>
                <button type="button" onClick={() => setTab('pm')} className={`py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 border-2 ${tab === 'pm' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}><ClipboardCheck size={18} /> Servicing {pm ? `(${pmToday})` : ''}</button>
            </div>
            <ErrorBox text={error} />
            {tab === 'pm' ? <Servicing perms={perms} data={pm} reload={load} openService={setService} /> : (
                <>
                    <p className="text-sm text-slate-500 mb-3">Jobs the maintenance desk gave you. Breakdowns first, servicing after. Spares: ask here, collect at the desk, then accept.</p>
                    {!rows ? <Loading /> : rows.length === 0 ? <p className="text-center text-slate-400 py-10 bg-white border border-slate-200 rounded-xl">No job for you right now.</p> : (
                        <div className="space-y-3">
                            {rows.map(j => (
                                <button key={j.id} type="button" onClick={() => setOpen(j.id)} className={`w-full text-left bg-white border-2 rounded-xl p-4 active:bg-slate-50 ${j.status === 'ASSIGNED' ? 'border-amber-400' : 'border-slate-200'}`}>
                                    <div className="flex items-center justify-between gap-2"><span className="text-lg font-black">{j.machine_no}</span><Chip map={JOB_STATUS} value={j.status} /></div>
                                    <p className="text-sm text-slate-600">{[j.machine_name, j.line_name || j.area, j.position].filter(Boolean).join(' · ')}</p>
                                    <p className="mt-2 text-base text-slate-900">{j.problem}</p>
                                    <p className="mt-1 text-xs text-slate-500">{j.job_no}{j.kind === 'SERVICE' ? ' · part after a service (machine running)' : ` · down for ${since(j.reported_at)}`}{j.spares_to_accept ? ` · ${j.spares_to_accept} spare(s) to accept` : ''}</p>
                                </button>
                            ))}
                        </div>
                    )}
                    {done.length > 0 && (
                        <div className="mt-6">
                            <p className="text-xs font-bold text-slate-500 uppercase mb-2">Recently closed</p>
                            <ul className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                                {done.map(j => <li key={j.id} className="px-4 py-2 text-sm flex justify-between gap-2"><span><b>{j.machine_no}</b> {j.problem}</span><Chip map={JOB_STATUS} value={j.status} /></li>)}
                            </ul>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
