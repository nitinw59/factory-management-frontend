// Maintenance reports (6 Dec 2026): jobs and downtime, repeat breakdowns by machine, mechanics, machine types, spares used,
// needles changed, broken needles and counts — for a date range (default: the last 7 days).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';
import { useSeesPrices } from '../V3Access';
import { mins } from './maintenanceShared';
import { SLOT_LABEL } from './pmShared';

const th = 'px-3 py-2 text-left text-xs font-bold text-slate-500 uppercase tracking-wider bg-slate-50';
const td = 'px-3 py-1.5';
const num = 'px-3 py-1.5 text-right tabular-nums';
const inr = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const Card = ({ title, children }) => <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><p className="px-4 py-2 font-bold text-slate-800 border-b border-slate-100">{title}</p>{children}</div>;
const Stat = ({ label, value }) => <div className="bg-white border border-slate-200 rounded-xl px-4 py-3"><p className="text-xs font-semibold text-slate-500">{label}</p><p className="text-xl font-black tabular-nums">{value}</p></div>;
const Foot = ({ children }) => <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr>{children}</tr></tfoot>;
const sum = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);

export default function MaintenanceReportsPage() {
    const prices = useSeesPrices();
    const [from, setFrom] = useState(''); const [to, setTo] = useState('');
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => maintenanceApi.reports({ from: from || undefined, to: to || undefined }).then(r => { setD(r.data); if (!from) setFrom(r.data.from); if (!to) setTo(r.data.to); }).catch(err => setError(apiError(err, 'Failed to load reports.'))), [from, to]);
    useEffect(() => { load(); }, [load]);
    if (!d) return <div><PageHeader title="Maintenance reports" /><ErrorBox text={error} />{!error && <Loading />}</div>;
    const j = d.jobs; const b = d.broken;
    return (
        <div>
            <PageHeader title="Maintenance reports" subtitle={`${d.from} to ${d.to}`} actions={<div className="flex items-center gap-2 text-sm">
                <label className="flex items-center gap-1">From <input type="date" className="px-2 py-1.5 border border-slate-300 rounded-lg" value={from} onChange={e => setFrom(e.target.value)} /></label>
                <label className="flex items-center gap-1">To <input type="date" className="px-2 py-1.5 border border-slate-300 rounded-lg" value={to} onChange={e => setTo(e.target.value)} /></label></div>} />
            <ErrorBox text={error} />
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
                <Stat label="Breakdowns reported" value={j.reported} /><Stat label="Closed" value={j.closed} /><Stat label="Still open" value={j.open} />
                <Stat label="Avg time to start" value={mins(j.avg_response_min)} /><Stat label="Avg repair time" value={mins(j.avg_repair_min)} /><Stat label="Machine downtime (closed)" value={mins(j.down_min_total)} />
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
                <Card title="Machines with most breakdowns">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Machine</th><th className={th}>Type</th><th className={th}>Line / area</th><th className={`${th} text-right`}>Jobs</th><th className={`${th} text-right`}>Down</th>{prices && <th className={`${th} text-right`}>Spares ₹</th>}</tr></thead>
                        <tbody>{d.by_machine.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No breakdowns.</td></tr>}
                            {d.by_machine.map(m => <tr key={m.id} className={`border-t border-slate-100 ${m.jobs >= 3 ? 'bg-rose-50/50' : ''}`}><td className={td}><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/machines/${m.id}`}>{m.machine_no}</Link> <span className="text-xs text-slate-500">{m.name}</span></td>
                                <td className={td}>{m.type_code || '—'}</td><td className={td}>{m.place || '—'}</td><td className={num}>{m.jobs}</td><td className={num}>{mins(m.down_min)}</td>{prices && <td className={num}>{inr(m.spares_value)}</td>}</tr>)}</tbody>
                        <Foot><td className="px-3 py-2" colSpan={3}>{d.by_machine.length} machine(s)</td><td className="px-3 py-2 text-right tabular-nums">{sum(d.by_machine, 'jobs')}</td><td className="px-3 py-2 text-right tabular-nums">{mins(sum(d.by_machine, 'down_min'))}</td>{prices && <td className="px-3 py-2 text-right tabular-nums">{inr(sum(d.by_machine, 'spares_value'))}</td>}</Foot>
                    </table>
                </Card>
                <Card title="Mechanics">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Mechanic</th><th className={`${th} text-right`}>Closed</th><th className={`${th} text-right`}>Open</th><th className={`${th} text-right`}>Avg to start</th><th className={`${th} text-right`}>Avg repair</th><th className={`${th} text-right`}>Not fixed first time</th></tr></thead>
                        <tbody>{d.by_mechanic.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No jobs given to mechanics.</td></tr>}
                            {d.by_mechanic.map(m => <tr key={m.id} className="border-t border-slate-100"><td className={td}>{m.name}</td><td className={num}>{m.closed}</td><td className={num}>{m.open}</td><td className={num}>{mins(m.avg_to_start_min)}</td><td className={num}>{mins(m.avg_repair_min)}</td><td className={num}>{m.not_fixed}</td></tr>)}</tbody>
                        <Foot><td className="px-3 py-2">{d.by_mechanic.length} mechanic(s)</td><td className="px-3 py-2 text-right tabular-nums">{sum(d.by_mechanic, 'closed')}</td><td className="px-3 py-2 text-right tabular-nums">{sum(d.by_mechanic, 'open')}</td><td colSpan={2} /><td className="px-3 py-2 text-right tabular-nums">{sum(d.by_mechanic, 'not_fixed')}</td></Foot>
                    </table>
                </Card>
                <Card title="Breakdowns by machine type">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Type</th><th className={`${th} text-right`}>Jobs</th><th className={`${th} text-right`}>Down</th></tr></thead>
                        <tbody>{d.by_type.map(t => <tr key={t.type_code} className="border-t border-slate-100"><td className={td}>{t.type_code}</td><td className={num}>{t.jobs}</td><td className={num}>{mins(t.down_min)}</td></tr>)}</tbody>
                        <Foot><td className="px-3 py-2">{d.by_type.length} type(s)</td><td className="px-3 py-2 text-right tabular-nums">{sum(d.by_type, 'jobs')}</td><td className="px-3 py-2 text-right tabular-nums">{mins(sum(d.by_type, 'down_min'))}</td></Foot>
                    </table>
                </Card>
                <Card title="Spares used on jobs">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Spare</th><th className={`${th} text-right`}>Machines</th><th className={`${th} text-right`}>Qty</th>{prices && <th className={`${th} text-right`}>Value ₹</th>}</tr></thead>
                        <tbody>{d.spares.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">No spares issued on jobs.</td></tr>}
                            {d.spares.map(s => <tr key={s.code} className="border-t border-slate-100"><td className={td}>{s.code} — {s.name}</td><td className={num}>{s.machines}</td><td className={num}>{s.qty} {s.uom}</td>{prices && <td className={num}>{inr(s.value)}</td>}</tr>)}</tbody>
                        <Foot><td className="px-3 py-2">{d.spares.length} item(s)</td><td /><td />{prices && <td className="px-3 py-2 text-right tabular-nums">{inr(sum(d.spares, 'value'))}</td>}</Foot>
                    </table>
                </Card>
                <Card title="Needles changed">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Needle</th><th className={`${th} text-right`}>Blunt</th><th className={`${th} text-right`}>Bent</th><th className={`${th} text-right`}>Planned</th><th className={`${th} text-right`}>Other</th><th className={`${th} text-right`}>Broken</th><th className={`${th} text-right`}>Total</th></tr></thead>
                        <tbody>{d.needles.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No needles changed.</td></tr>}
                            {d.needles.map(n => <tr key={n.code} className="border-t border-slate-100"><td className={td}>{n.code}</td>{['blunt', 'bent', 'planned', 'other', 'broken', 'needles'].map(k => <td key={k} className={num}>{n[k]}</td>)}</tr>)}</tbody>
                        <Foot><td className="px-3 py-2">{d.needles.length} needle(s)</td>{['blunt', 'bent', 'planned', 'other', 'broken', 'needles'].map(k => <td key={k} className="px-3 py-2 text-right tabular-nums">{sum(d.needles, k)}</td>)}</Foot>
                    </table>
                </Card>
                <Card title="Broken needles">
                    <table className="w-full text-sm"><tbody>
                        {[['All pieces found', b.all_found], ['Found on re-try', b.found_on_retry], ['Released by QM', b.released], ['Scrapped', b.scrapped], ['Still open', b.open]].map(([l, v]) => <tr key={l} className="border-t border-slate-100"><td className={td}>{l}</td><td className={num}>{v}</td></tr>)}
                        <tr className="border-t border-slate-100"><td className={td}>Garments scrapped</td><td className={num}>{b.garments_scrapped}</td></tr>
                    </tbody><Foot><td className="px-3 py-2">Total broken needles</td><td className="px-3 py-2 text-right tabular-nums">{b.total}</td></Foot></table>
                </Card>
                <div className="lg:col-span-2"><Card title="Needle counts">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Date</th><th className={th}>Kind</th><th className={th}>By</th><th className={`${th} text-right`}>Items off</th><th className={`${th} text-right`}>Needles ±</th><th className={`${th} text-right`}>Scrap box ±</th><th className={th}>Note</th></tr></thead>
                        <tbody>{d.counts.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No counts in this range.</td></tr>}
                            {d.counts.map(c => <tr key={c.id} className={`border-t border-slate-100 ${c.items_off || c.box_diff ? 'bg-amber-50/50' : ''}`}><td className={td}>{c.count_date}</td><td className={td}>{c.kind === 'DAILY' ? 'Daily' : 'Weekly'}</td><td className={td}>{c.counted_by}</td><td className={num}>{c.items_off}</td><td className={num}>{c.diff_total}</td><td className={num}>{c.box_diff}</td><td className={`${td} text-xs`}>{c.note || ''}</td></tr>)}</tbody>
                        <Foot><td className="px-3 py-2" colSpan={3}>{d.counts.length} count(s) · {d.counts.filter(c => c.kind === 'DAILY').length} daily, {d.counts.filter(c => c.kind === 'WEEKLY').length} weekly</td><td className="px-3 py-2 text-right tabular-nums">{d.counts.filter(c => c.items_off).length}</td><td className="px-3 py-2 text-right tabular-nums">{sum(d.counts, 'diff_total')}</td><td className="px-3 py-2 text-right tabular-nums">{sum(d.counts, 'box_diff')}</td><td /></Foot>
                    </table>
                </Card></div>
            </div>
            {d.pm && <PmReport pm={d.pm} />}
        </div>
    );
}

// Preventive maintenance (migration 113): planned vs done on time, mechanics' time by slot, overdue now, breakdowns since.
function PmReport({ pm }) {
    const t = pm.tasks;
    const mechs = [...new Map(pm.by_mechanic.map(r => [r.id, r.name])).entries()];
    const cell = (id, slot) => { const r = pm.by_mechanic.find(x => x.id === id && x.slot === slot); return r ? `${r.services} · ${mins(r.minutes)}` : '—'; };
    const tot = (rows) => ({ services: rows.reduce((a, r) => a + r.services, 0), minutes: rows.reduce((a, r) => a + r.minutes, 0) });
    const Overdue = ({ rows, label, k }) => (
        <table className="w-full text-sm"><thead><tr><th className={th}>{label}</th><th className={`${th} text-right`}>Machines</th><th className={`${th} text-right`}>Overdue</th><th className={`${th} text-right`}>Due soon</th><th className={`${th} text-right`}>Not started</th></tr></thead>
            <tbody>{rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">No machines on a schedule.</td></tr>}
                {rows.map(r => <tr key={r[k]} className={`border-t border-slate-100 ${r.overdue ? 'bg-rose-50/40' : ''}`}><td className={td}>{r[k]}</td><td className={num}>{r.machines}</td><td className={num}>{r.overdue}</td><td className={num}>{r.due_soon}</td><td className={num}>{r.not_started}</td></tr>)}</tbody>
            <Foot><td className="px-3 py-2">{rows.length}</td>{['machines', 'overdue', 'due_soon', 'not_started'].map(x => <td key={x} className="px-3 py-2 text-right tabular-nums">{sum(rows, x)}</td>)}</Foot></table>
    );
    return (
        <div className="mt-6">
            <p className="text-lg font-black text-slate-900 mb-3">Preventive maintenance</p>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
                <Stat label="Planned in range" value={`${t.planned}${t.upcoming ? ` · ${t.upcoming} still to do` : ''}`} /><Stat label="Done on time (of those due)" value={`${t.on_time}${t.on_time + t.late + t.missed ? ` (${Math.round((t.on_time / (t.on_time + t.late + t.missed)) * 100)}%)` : ''}`} /><Stat label="Done late" value={t.late} />
                <Stat label="Missed" value={t.missed} /><Stat label="Done without a plan" value={t.unplanned} /><Stat label="Found a part / fault" value={t.with_followup} />
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
                <Card title="Mechanics' servicing time (services · time)">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Mechanic</th>{['LUNCH', 'AFTER_SHIFT', 'FRIDAY'].map(x => <th key={x} className={`${th} text-right`}>{SLOT_LABEL[x]}</th>)}<th className={`${th} text-right`}>Total</th></tr></thead>
                        <tbody>{mechs.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">No services done.</td></tr>}
                            {mechs.map(([id, name]) => { const all = tot(pm.by_mechanic.filter(r => r.id === id)); return <tr key={id} className="border-t border-slate-100"><td className={td}>{name}</td>{['LUNCH', 'AFTER_SHIFT', 'FRIDAY'].map(x => <td key={x} className={num}>{cell(id, x)}</td>)}<td className={num}>{all.services} · {mins(all.minutes)}</td></tr>; })}</tbody>
                        <Foot><td className="px-3 py-2">{mechs.length} mechanic(s)</td>{['LUNCH', 'AFTER_SHIFT', 'FRIDAY'].map(x => { const a = tot(pm.by_mechanic.filter(r => r.slot === x)); return <td key={x} className="px-3 py-2 text-right tabular-nums">{a.services} · {mins(a.minutes)}</td>; })}<td className="px-3 py-2 text-right tabular-nums">{tot(pm.by_mechanic).services} · {mins(tot(pm.by_mechanic).minutes)}</td></Foot>
                    </table>
                    <p className="px-4 py-2 text-xs text-slate-500 border-t border-slate-100">Friday is the weekly off — Friday hours are overtime or a day off in lieu (HR).</p>
                </Card>
                <Card title="Servicing now — by line"><Overdue rows={pm.overdue_by_line} label="Line" k="place" /></Card>
                <Card title="Servicing now — by machine type"><Overdue rows={pm.overdue_by_type} label="Type" k="type_code" /></Card>
                <Card title="Breakdowns before and since servicing started (same number of days, at most 90)">
                    <table className="w-full text-sm"><thead><tr><th className={th}>Machine</th><th className={th}>First service</th><th className={`${th} text-right`}>Services</th><th className={`${th} text-right`}>Days</th><th className={`${th} text-right`}>Before</th><th className={`${th} text-right`}>Since</th></tr></thead>
                        <tbody>{pm.effect.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No machine serviced yet.</td></tr>}
                            {pm.effect.map(r => <tr key={r.id} className="border-t border-slate-100"><td className={td}><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/machines/${r.id}`}>{r.machine_no}</Link> <span className="text-xs text-slate-500">{r.name}</span></td>
                                <td className={td}>{r.first_pm}</td><td className={num}>{r.services}</td><td className={num}>{r.days}</td><td className={num}>{r.before}</td><td className={`${num} ${r.since > r.before ? 'text-rose-700 font-bold' : r.since < r.before ? 'text-emerald-700 font-bold' : ''}`}>{r.since}</td></tr>)}</tbody>
                        <Foot><td className="px-3 py-2" colSpan={2}>{pm.effect.length} machine(s)</td><td className="px-3 py-2 text-right tabular-nums">{sum(pm.effect, 'services')}</td><td /><td className="px-3 py-2 text-right tabular-nums">{sum(pm.effect, 'before')}</td><td className="px-3 py-2 text-right tabular-nums">{sum(pm.effect, 'since')}</td></Foot>
                    </table>
                </Card>
            </div>
        </div>
    );
}
