// One machine (6 Dec 2026): details, jobs, needle exchanges, spares issued to it, history.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Pencil, QrCode } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { useSeesPrices } from '../V3Access';
import { useMaintenancePermissions, useLookups, Chip, MACHINE_STATUS, JOB_STATUS, REASON_LABEL, mins, fmtTime } from './maintenanceShared';
import { MachineForm, printQrLabels } from './MachinesPage';
import { PM_STATE, SERVICE_STATUS, SLOT_LABEL, dayText } from './pmShared';

const Section = ({ title, children, empty }) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
        <p className="px-4 py-2 font-bold text-slate-800 border-b border-slate-100">{title}</p>
        {empty ? <p className="px-4 py-3 text-sm text-slate-400">{empty}</p> : children}
    </div>
);
const th = 'px-3 py-2 text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50';

export default function MachinePage() {
    const { id } = useParams();
    const perms = useMaintenancePermissions();
    const prices = useSeesPrices();
    const [lookups] = useLookups();
    const [m, setM] = useState(null);
    const [error, setError] = useState('');
    const [edit, setEdit] = useState(false);
    const load = useCallback(() => maintenanceApi.machine(id).then(r => setM(r.data)).catch(err => setError(apiError(err, 'Failed to load the machine.'))), [id]);
    useEffect(() => { load(); }, [load]);
    if (!m) return <div><ErrorBox text={error} />{!error && <Loading />}</div>;
    const downTotal = m.jobs.filter(j => j.status !== 'CANCELLED').reduce((s, j) => s + (j.down_minutes || 0), 0);
    const spareTotal = m.spares.reduce((s, x) => s + (x.value || 0), 0);
    return (
        <div className="max-w-6xl">
            <PageHeader title={`${m.machine_no} — ${m.name}`} subtitle={[m.type_code && `${m.type_code}${m.type_name ? ` (${m.type_name})` : ''}`, m.brand, m.model, m.line_name || m.area, m.position && `seat ${m.position}`].filter(Boolean).join(' · ')}
                actions={<>
                    <SecondaryButton onClick={() => printQrLabels([m])}><QrCode size={14} /> QR label</SecondaryButton>
                    {perms.desk && <SecondaryButton onClick={() => setEdit(true)}><Pencil size={14} /> Edit</SecondaryButton>}
                </>} />
            <div className="flex flex-wrap gap-4 mb-4 text-sm bg-white border border-slate-200 rounded-xl px-4 py-3">
                <span>Status <Chip map={MACHINE_STATUS} value={m.status} /></span>
                {m.open_job_no && <Link className="text-rose-700 font-semibold hover:underline" to={`/v3/maintenance/jobs/${m.open_job_id}`}>Open job {m.open_job_no}</Link>}
                <span>Needle: <b>{m.uses_needles ? (m.needle_code ? `${m.needle_code} × ${m.needles_per_machine}` : 'not set') : 'takes none'}</b></span>
                <span>Floor check: <b>{m.floor_checked_at ? `${fmtTime(m.floor_checked_at)}${m.floor_checked_by ? ` · ${m.floor_checked_by}` : ''}` : 'not yet'}</b></span>
                {m.legacy_asset_id && <span className="text-slate-500">2.0 asset {m.legacy_asset_id}</span>}
                {m.notes && <span className="text-slate-600">{m.notes}</span>}
            </div>

            {m.pm && (
                <Section title="Preventive maintenance">
                    <div className="px-4 py-3 flex flex-wrap gap-x-6 gap-y-1 text-sm border-b border-slate-100">
                        {m.pm.schedule_id ? <>
                            <span>Schedule: <b>{m.pm.schedule_name}</b>{m.pm.own_schedule ? ' (its own)' : ''} · every {m.pm.frequency_days} days · {m.pm.minutes_per_machine} min</span>
                            <span>Last service: <b>{dayText(m.pm.last_done_date)}</b></span>
                            <span>Next due: <b>{dayText(m.pm.due_date)}</b> <Chip map={PM_STATE} value={m.pm.state} /></span>
                            {m.pm.task_id && <span>Planned: <b>{dayText(m.pm.planned_date)}</b> · {SLOT_LABEL[m.pm.planned_slot]} · {m.pm.planned_mechanic}</span>}
                        </> : <span className="text-slate-500">No preventive schedule covers this machine{m.type_code ? ` (${m.type_code})` : ' — set its type'}.</span>}
                    </div>
                    {m.pm.services.length > 0 && (
                        <table className="w-full text-sm min-w-[800px]">
                            <thead><tr><th className={th}>Service</th><th className={th}>When</th><th className={th}>Mechanic</th><th className={th}>Slot</th><th className={th}>Result</th><th className={th}>Job</th><th className={`${th} text-right`}>Time</th></tr></thead>
                            <tbody>{m.pm.services.map(s => <tr key={s.id} className="border-t border-slate-100"><td className="px-3 py-2"><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/pm/services/${s.id}`}>{s.service_no}</Link></td>
                                <td className="px-3 py-2 whitespace-nowrap">{fmtTime(s.done_at || s.started_at)}</td><td className="px-3 py-2">{s.mechanic}</td><td className="px-3 py-2">{SLOT_LABEL[s.slot]}</td>
                                <td className="px-3 py-2">{s.status === 'DONE' ? `${s.ok} OK · ${s.fixed} fixed · ${s.needs_part} part · ${s.skipped} skipped` : <Chip map={SERVICE_STATUS} value={s.status} />}</td>
                                <td className="px-3 py-2">{s.followup_job_no ? <Link className="text-indigo-700 hover:underline" to={`/v3/maintenance/jobs/${s.followup_job_id}`}>{s.followup_job_no}</Link> : '—'}</td><td className="px-3 py-2 text-right tabular-nums">{s.status === 'DONE' ? mins(s.minutes) : '—'}</td></tr>)}</tbody>
                            <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={6}>{m.pm.services.filter(s => s.status === 'DONE').length} service(s) done (last 30)</td><td className="px-3 py-2 text-right tabular-nums">{mins(m.pm.services.reduce((a, s) => a + (s.status === 'DONE' ? s.minutes || 0 : 0), 0))}</td></tr></tfoot>
                        </table>
                    )}
                </Section>
            )}

            <Section title="Jobs" empty={m.jobs.length ? null : 'No breakdowns recorded.'}>
                <table className="w-full text-sm min-w-[800px]">
                    <thead><tr><th className={th}>Job</th><th className={th}>Reported</th><th className={th}>Problem</th><th className={th}>Mechanic</th><th className={th}>Status</th><th className={`${th} text-right`}>Down</th></tr></thead>
                    <tbody>{m.jobs.map(j => <tr key={j.id} className="border-t border-slate-100"><td className="px-3 py-2"><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/jobs/${j.id}`}>{j.job_no}</Link></td>
                        <td className="px-3 py-2 whitespace-nowrap">{fmtTime(j.reported_at)}</td><td className="px-3 py-2">{j.problem}{j.repair_notes && <span className="block text-xs text-slate-500">{j.repair_notes}</span>}</td>
                        <td className="px-3 py-2">{j.assigned_to || '—'}</td><td className="px-3 py-2"><Chip map={JOB_STATUS} value={j.status} /></td><td className="px-3 py-2 text-right tabular-nums">{mins(j.down_minutes)}</td></tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={5}>{m.jobs.length} job(s) (last 30)</td><td className="px-3 py-2 text-right tabular-nums">{mins(downTotal)}</td></tr></tfoot>
                </table>
            </Section>

            <Section title="Needle exchanges" empty={m.needle_exchanges.length ? null : 'No needle changed yet.'}>
                <table className="w-full text-sm min-w-[700px]">
                    <thead><tr><th className={th}>When</th><th className={th}>Needle</th><th className={th}>Reason</th><th className={th}>Operator</th><th className={th}>Broken needle</th><th className={th}>By</th><th className={`${th} text-right`}>Qty</th></tr></thead>
                    <tbody>{m.needle_exchanges.map(x => <tr key={x.id} className="border-t border-slate-100"><td className="px-3 py-2 whitespace-nowrap">{fmtTime(x.created_at)}</td><td className="px-3 py-2">{x.code}</td>
                        <td className="px-3 py-2">{REASON_LABEL[x.reason]}</td><td className="px-3 py-2">{x.operator_name || '—'}</td><td className="px-3 py-2">{x.bn_no || '—'}</td><td className="px-3 py-2 text-xs">{x.user_name}</td><td className="px-3 py-2 text-right tabular-nums">{x.qty}</td></tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={6}>{m.needle_exchanges.length} exchange(s) (last 40)</td><td className="px-3 py-2 text-right tabular-nums">{m.needle_exchanges.reduce((s, x) => s + x.qty, 0)}</td></tr></tfoot>
                </table>
            </Section>

            <Section title="Spares issued to this machine" empty={m.spares.length ? null : 'No spares issued.'}>
                <table className="w-full text-sm min-w-[700px]">
                    <thead><tr><th className={th}>Slip</th><th className={th}>Date</th><th className={th}>Job</th><th className={th}>Spare</th><th className={`${th} text-right`}>Qty</th>{prices && <th className={`${th} text-right`}>Value ₹</th>}</tr></thead>
                    <tbody>{m.spares.map((x, i) => <tr key={`${x.issue_id}-${i}`} className="border-t border-slate-100"><td className="px-3 py-2"><Link className="text-indigo-700 hover:underline" to={`/v3/store/issues/${x.issue_id}`}>{x.issue_no}</Link></td>
                        <td className="px-3 py-2">{x.issue_date}</td><td className="px-3 py-2">{x.job_no || '—'}</td><td className="px-3 py-2">{x.code} — {x.name}</td><td className="px-3 py-2 text-right tabular-nums">{x.qty} {x.uom}</td>
                        {prices && <td className="px-3 py-2 text-right tabular-nums">{Number(x.value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>}</tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={prices ? 5 : 5}>{m.spares.length} line(s) (last 40)</td>{prices && <td className="px-3 py-2 text-right tabular-nums">{spareTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>}</tr></tfoot>
                </table>
            </Section>

            <Section title="History" empty={m.history.length ? null : 'No history.'}>
                <ul className="divide-y divide-slate-100 text-sm">{m.history.map((h, i) => <li key={i} className="px-4 py-2 flex gap-3"><span className="text-xs text-slate-500 w-28 shrink-0">{fmtTime(h.created_at)}</span><span><b>{h.action.replace(/_/g, ' ').toLowerCase()}</b> — {h.detail} <span className="text-xs text-slate-500">{h.user_name}</span></span></li>)}</ul>
            </Section>
            {edit && <MachineForm machine={m} lookups={lookups} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} />}
        </div>
    );
}
