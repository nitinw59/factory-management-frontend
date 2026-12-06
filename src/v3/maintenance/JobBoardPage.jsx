// Maintenance job board — the maintenance store keeper's PC screen (6 Dec 2026): machines down, open jobs with their
// mechanic, spares waiting to be issued, broken needles open, today's needle count. Supervisors report by machine QR on
// their phones; a phoned-in breakdown is logged here.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Wrench, AlertTriangle, PackageMinus, CircleDot, ClipboardCheck, CalendarClock } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import Modal from '../../shared/Modal';
import { useV3Live } from '../live';
import { useMaintenancePermissions, useLookups, Chip, JOB_STATUS, since, mins, MachinePicker, MachineCard, PROBLEMS, Block } from './maintenanceShared';

const Tile = ({ icon: Icon, label, value, tone = 'slate', to }) => {
    const body = (
        <div className={`bg-white border rounded-xl px-4 py-3 ${tone === 'rose' ? 'border-rose-300' : tone === 'amber' ? 'border-amber-300' : 'border-slate-200'}`}>
            <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5"><Icon size={14} /> {label}</p>
            <p className={`text-2xl font-black tabular-nums ${tone === 'rose' ? 'text-rose-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900'}`}>{value}</p>
        </div>
    );
    return to ? <Link to={to} className="block hover:opacity-90">{body}</Link> : body;
};

export function LogJobModal({ onClose, onDone, mechanics = [], desk }) {
    const [m, setM] = useState(null);
    const [problem, setProblem] = useState('');
    const [assign, setAssign] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true); setError('');
        try { const r = await maintenanceApi.reportJob({ machine_id: m.id, problem, assign_to: assign || undefined }); onDone(r.data); }
        catch (err) { setError(apiError(err, 'Could not log the job.')); } finally { setBusy(false); }
    };
    return (
        <Modal title="Log a breakdown" onClose={onClose}>
            <div className="space-y-3 w-[min(36rem,90vw)]">
                <Block label="Machine">{m ? <MachineCard m={m} onClear={() => setM(null)} /> : <MachinePicker autoFocus onPick={setM} />}</Block>
                <Block label="Problem">
                    <div className="flex flex-wrap gap-1.5 mb-2">{PROBLEMS.map(p => <button key={p} type="button" onClick={() => setProblem(x => (x ? `${x}, ${p.toLowerCase()}` : p))} className="text-xs px-2 py-1 rounded-full border border-slate-300 hover:bg-slate-50">{p}</button>)}</div>
                    <textarea className={inputCls} rows={2} value={problem} onChange={e => setProblem(e.target.value)} placeholder="What the operator / supervisor says" />
                </Block>
                {desk && (
                    <Field label="Give to mechanic (optional)">
                        <select className={inputCls} value={assign} onChange={e => setAssign(e.target.value)}>
                            <option value="">— later —</option>{mechanics.map(x => <option key={x.id} value={x.id}>{x.name}{x.open_jobs ? ` (${x.open_jobs} open)` : ''}</option>)}
                        </select>
                    </Field>
                )}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={!m || !problem.trim()} onClick={save}>Log job</PrimaryButton></div>
            </div>
        </Modal>
    );
}

export default function JobBoardPage() {
    const perms = useMaintenancePermissions();
    const [lookups] = useLookups();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [logOpen, setLogOpen] = useState(false);
    const [busy, setBusy] = useState('');
    const load = useCallback(() => maintenanceApi.board().then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load the job board.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const act = async (key, fn) => { setBusy(key); setError(''); try { await fn(); await load(); } catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); } };

    if (!data) return <div><PageHeader title="Maintenance — job board" /><ErrorBox text={error} />{!error && <Loading />}</div>;
    const { jobs, spares, counts, mechanics } = data;
    const downTotal = jobs.filter(j => j.kind !== 'SERVICE').reduce((s, j) => s + (j.down_minutes || 0), 0);   // a part after a service: the machine runs
    return (
        <div>
            <PageHeader title="Maintenance — job board" subtitle="Breakdowns reported by machine QR or logged here; give each to a mechanic, issue spares against the job, the supervisor confirms it runs."
                actions={<>
                    <SecondaryButton onClick={() => navigate('/v3/maintenance/needles')}><CircleDot size={14} /> Needle desk</SecondaryButton>
                    {perms.desk && <PrimaryButton onClick={() => setLogOpen(true)}><Plus size={14} /> Log a breakdown</PrimaryButton>}
                </>} />
            <ErrorBox text={error} />
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
                <Tile icon={AlertTriangle} label="Machines down" value={counts.machines_down} tone={counts.machines_down ? 'rose' : 'slate'} to="/v3/maintenance/machines?status=DOWN" />
                <Tile icon={Wrench} label="Open jobs" value={jobs.length} tone={jobs.some(j => j.status === 'OPEN') ? 'amber' : 'slate'} />
                <Tile icon={PackageMinus} label="Spares to issue" value={spares.length} tone={spares.length ? 'amber' : 'slate'} />
                <Tile icon={CircleDot} label="Broken needles open" value={`${counts.broken_open}${counts.pieces_held ? ` · ${counts.pieces_held} pcs held` : ''}`} tone={counts.broken_open ? 'rose' : 'slate'} to="/v3/maintenance/broken-needles?status=OPEN" />
                <Tile icon={CircleDot} label="Needles changed today" value={counts.needles_today} to="/v3/maintenance/needles" />
                <Tile icon={ClipboardCheck} label="Today's needle count" value={counts.daily_count_done ? 'Done' : 'Not yet'} tone={counts.daily_count_done ? 'slate' : 'amber'} to="/v3/maintenance/needles?tab=count" />
            </div>
            {data.pm && data.pm.schedules > 0 && (
                <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
                    <Tile icon={CalendarClock} label="Servicing overdue" value={data.pm.overdue} tone={data.pm.overdue ? 'rose' : 'slate'} to="/v3/maintenance/pm" />
                    <Tile icon={CalendarClock} label="Planned today" value={data.pm.planned_today} to="/v3/maintenance/pm?tab=plan" />
                    <Tile icon={CalendarClock} label="Missed (move them)" value={data.pm.missed} tone={data.pm.missed ? 'amber' : 'slate'} to="/v3/maintenance/pm?tab=plan" />
                    <Tile icon={ClipboardCheck} label="Servicing in progress" value={data.pm.in_progress} to="/v3/maintenance/pm?tab=done" />
                    <Tile icon={ClipboardCheck} label="Serviced today" value={data.pm.done_today} to="/v3/maintenance/pm?tab=done" />
                    <Tile icon={CalendarClock} label="Not started" value={data.pm.not_started} tone={data.pm.not_started ? 'amber' : 'slate'} to="/v3/maintenance/pm" />
                </div>
            )}

            <div className="flex flex-wrap gap-2 mb-3 text-sm">
                <span className="text-slate-500">Mechanics:</span>
                {mechanics.length === 0 && <span className="text-amber-700">none yet — give the Mechanic role to the mechanics (Access).</span>}
                {mechanics.map(m => <span key={m.id} className="px-2 py-0.5 rounded-full border border-slate-300 bg-white">{m.name} <b className="tabular-nums">{m.jobs}</b> on hand</span>)}
            </div>

            {spares.length > 0 && (
                <div className="bg-white border border-amber-300 rounded-xl overflow-x-auto mb-4">
                    <p className="px-3 py-2 text-sm font-bold text-amber-900 bg-amber-50 border-b border-amber-200">Spares asked for — issue on a store slip to the machine; the mechanic accepts on the phone</p>
                    <table className="w-full text-sm min-w-[820px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <tr><th className="px-3 py-2">Job</th><th className="px-3 py-2">Machine</th><th className="px-3 py-2">Spare</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">In stock</th><th className="px-3 py-2">Asked by</th><th className="px-3 py-2">Waiting</th><th className="px-3 py-2" /></tr>
                        </thead>
                        <tbody>
                            {spares.map(s => (
                                <tr key={s.id} className="border-t border-slate-100">
                                    <td className="px-3 py-2"><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/jobs/${s.job_id}`}>{s.job_no}</Link></td>
                                    <td className="px-3 py-2">{s.machine_no}</td>
                                    <td className="px-3 py-2">{s.code} — {s.name}{s.note && <span className="block text-xs text-slate-500">{s.note}</span>}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{s.qty} {s.uom}</td>
                                    <td className={`px-3 py-2 text-right tabular-nums ${s.on_hand < s.qty ? 'text-rose-700 font-bold' : ''}`}>{s.on_hand}</td>
                                    <td className="px-3 py-2">{s.requested_by}</td>
                                    <td className="px-3 py-2 whitespace-nowrap">{since(s.requested_at)}</td>
                                    <td className="px-3 py-2 text-right">{perms.desk && <PrimaryButton busy={busy === `i${s.id}`} disabled={s.on_hand < s.qty} onClick={() => act(`i${s.id}`, () => maintenanceApi.issueSpare(s.id))}>Issue</PrimaryButton>}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={8}>{spares.length} spare request(s) waiting</td></tr></tfoot>
                    </table>
                </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[1000px]">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <tr><th className="px-3 py-2.5">Job</th><th className="px-3 py-2.5">Machine</th><th className="px-3 py-2.5">Line / area</th><th className="px-3 py-2.5">Problem</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Mechanic</th><th className="px-3 py-2.5 text-right">Down for</th><th className="px-3 py-2.5">Reported by</th></tr>
                    </thead>
                    <tbody>
                        {jobs.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">No open jobs — every machine is running.</td></tr>}
                        {jobs.map(j => (
                            <tr key={j.id} className={`border-t border-slate-100 ${j.status === 'OPEN' ? 'bg-rose-50/40' : ''}`}>
                                <td className="px-3 py-2"><Link className="font-semibold text-indigo-700 hover:underline whitespace-nowrap" to={`/v3/maintenance/jobs/${j.id}`}>{j.job_no}</Link>{j.reported_via === 'SCAN' && <span className="ml-1 text-[10px] text-slate-500">scan</span>}</td>
                                <td className="px-3 py-2"><Link className="hover:underline" to={`/v3/maintenance/machines/${j.machine_id}`}><b>{j.machine_no}</b></Link> <span className="text-slate-600">{j.machine_name}</span>{j.type_code && <span className="block text-xs text-slate-500">{j.type_code}</span>}</td>
                                <td className="px-3 py-2">{j.line_name || j.area || '—'}{j.position && <span className="text-xs text-slate-500"> · {j.position}</span>}</td>
                                <td className="px-3 py-2 max-w-xs">{j.kind === 'SERVICE' && <span className="text-[10px] font-bold text-sky-700 mr-1">AFTER SERVICE</span>}{j.problem}{(j.spares_requested > 0 || j.spares_to_accept > 0) && <span className="block text-xs text-amber-700">{j.spares_requested ? `${j.spares_requested} spare(s) to issue` : ''}{j.spares_to_accept ? ` ${j.spares_to_accept} to accept` : ''}</span>}</td>
                                <td className="px-3 py-2"><Chip map={JOB_STATUS} value={j.status} /></td>
                                <td className="px-3 py-2">
                                    {perms.desk && ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(j.status) ? (
                                        <select className="px-2 py-1 text-sm border border-slate-300 rounded-lg" value={j.assigned_to_user_id || ''} disabled={busy === `a${j.id}`}
                                            onChange={e => e.target.value && act(`a${j.id}`, () => maintenanceApi.assign(j.id, e.target.value))}>
                                            <option value="">— give to —</option>{lookups.mechanics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                                        </select>
                                    ) : (j.assigned_to || '—')}
                                </td>
                                <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${j.kind !== 'SERVICE' && j.down_minutes > 120 ? 'text-rose-700 font-bold' : ''}`}>{j.kind === 'SERVICE' ? <span className="text-xs text-slate-500">running</span> : mins(j.down_minutes)}</td>
                                <td className="px-3 py-2 text-xs text-slate-600">{j.reported_by || '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                        <tr><td className="px-3 py-2" colSpan={6}>{jobs.length} open job(s) · {jobs.filter(j => j.status === 'OPEN').length} not given to a mechanic · {jobs.filter(j => j.status === 'REPAIRED').length} waiting for the supervisor · {counts.closed_today} closed today</td>
                            <td className="px-3 py-2 text-right tabular-nums">{mins(downTotal)}</td><td /></tr>
                    </tfoot>
                </table>
            </div>
            {logOpen && <LogJobModal desk={perms.desk} mechanics={lookups.mechanics} onClose={() => setLogOpen(false)} onDone={(j) => { setLogOpen(false); navigate(`/v3/maintenance/jobs/${j.id}`); }} />}
        </div>
    );
}
