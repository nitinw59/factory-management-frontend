// Machine down — line supervisor's phone / tablet (6 Dec 2026): scan the machine's QR, pick the problem, send. Below, the
// open jobs on the floor; a repaired one waits for "Running OK" or "Not fixed" here.
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, inputCls } from '../components/ui';
import { useV3Live } from '../live';
import { MachinePicker, MachineCard, PROBLEMS, Chip, JOB_STATUS, since, Block, useMaintenancePermissions } from './maintenanceShared';

export default function MachineDownPage() {
    const perms = useMaintenancePermissions();
    const [m, setM] = useState(null);
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [sent, setSent] = useState(null);
    const [jobs, setJobs] = useState(null);
    const [notes, setNotes] = useState({});
    const load = useCallback(() => maintenanceApi.floorJobs().then(r => setJobs(r.data)).catch(err => setError(apiError(err, 'Failed to load jobs.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const send = async () => {
        setBusy('send'); setError('');
        try { const r = await maintenanceApi.reportJob({ machine_id: m.id, problem, via: 'SCAN' }); setSent(r.data); setM(null); setProblem(''); load(); }
        catch (err) { setError(apiError(err, 'Could not report.')); } finally { setBusy(''); }
    };
    const confirm = async (j, ok) => {
        setBusy(`${ok ? 'ok' : 'nf'}${j.id}`); setError('');
        try { await maintenanceApi.confirm(j.id, ok, notes[j.id] || undefined); setNotes(n => ({ ...n, [j.id]: '' })); load(); }
        catch (err) { setError(apiError(err, 'That did not work.')); } finally { setBusy(''); }
    };
    return (
        <div className="max-w-xl">
            <PageHeader title="Machine down" subtitle="Scan the machine's QR, say what is wrong — the maintenance desk sends a mechanic." />
            {sent && <p className="mb-3 flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-sm"><CheckCircle2 size={16} /> {sent.job_no} sent for {sent.machine_no}.</p>}
            <ErrorBox text={error} />
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 mb-5">
                <Block label="Machine">{m ? <MachineCard m={m} onClear={() => setM(null)} /> : <MachinePicker onPick={(x) => { setM(x); setSent(null); }} />}</Block>
                {m?.open_job_no && <p className="text-sm text-rose-700 flex items-center gap-1"><AlertTriangle size={14} /> Already reported on {m.open_job_no} — no need to report again.</p>}
                <Block label="What is wrong">
                    <div className="flex flex-wrap gap-2 mb-2">{PROBLEMS.map(p => <button key={p} type="button" onClick={() => setProblem(x => (x ? `${x}, ${p.toLowerCase()}` : p))} className="text-sm px-3 py-1.5 rounded-full border border-slate-300 active:bg-slate-100">{p}</button>)}</div>
                    <textarea className={inputCls} rows={2} value={problem} onChange={e => setProblem(e.target.value)} placeholder="Or write it" />
                </Block>
                <PrimaryButton busy={busy === 'send'} disabled={!m || !problem.trim() || Boolean(m?.open_job_no) || !perms.report} onClick={send}>Send to maintenance</PrimaryButton>
            </div>

            <p className="text-xs font-bold text-slate-500 uppercase mb-2">Machines with maintenance now</p>
            {!jobs ? <Loading /> : jobs.length === 0 ? <p className="text-sm text-slate-400">None.</p> : (
                <div className="space-y-2">
                    {jobs.map(j => (
                        <div key={j.id} className={`bg-white border rounded-xl p-3 ${j.status === 'REPAIRED' ? 'border-sky-400' : 'border-slate-200'}`}>
                            <div className="flex items-center justify-between gap-2"><span className="font-bold">{j.machine_no} <span className="font-normal text-slate-600">{j.line_name || j.area}{j.position ? ` · ${j.position}` : ''}</span></span><Chip map={JOB_STATUS} value={j.status} /></div>
                            <p className="text-sm text-slate-700">{j.problem}</p>
                            <p className="text-xs text-slate-500">{j.job_no} · {j.assigned_to || 'no mechanic yet'} · {j.status === 'CLOSED' ? 'closed' : `down for ${since(j.reported_at)}`}</p>
                            {j.repair_notes && j.status === 'REPAIRED' && <p className="text-sm mt-1"><span className="text-xs font-bold text-slate-500">Mechanic: </span>{j.repair_notes}</p>}
                            {j.status === 'REPAIRED' && perms.confirm && (
                                <div className="mt-2 space-y-2">
                                    <input className={inputCls} value={notes[j.id] || ''} onChange={e => setNotes(n => ({ ...n, [j.id]: e.target.value }))} placeholder="Note (needed for Not fixed)" />
                                    <div className="flex gap-2">
                                        <PrimaryButton busy={busy === `ok${j.id}`} onClick={() => confirm(j, true)}>Running OK</PrimaryButton>
                                        <SecondaryButton disabled={busy === `nf${j.id}` || !(notes[j.id] || '').trim()} onClick={() => confirm(j, false)}>Not fixed</SecondaryButton>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
