// Efficiency (30 Nov 2026, migration 99; operation-wise production and piece rate, phase 4): the line's day and month from the
// operation claims — the hourly board (operations × hours against target, WIP after each operation, the bottleneck), the
// operators' score sheet (earned minutes = pieces × SAM ÷ available minutes = present − breaks − lost time; per hour and the
// day) and the month (operator × day). Read only. Presence comes from the biometric punches (2.0, read only); without a punch
// the person's time on the layout counts. A line supervisor sees their own lines; the production manager, floor in-charge,
// factory admin and IE every line.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Flame, Clock3, AlertTriangle } from 'lucide-react';
import { efficiencyApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading } from '../components/ui';

const th = 'px-2 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-2 py-1.5 whitespace-nowrap';
const n0 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const n1 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const pct = (v) => (v == null ? '—' : `${n1(v)}%`);
const tone = (e) => (e == null ? 'text-slate-300' : e < 50 ? 'text-rose-700' : e < 70 ? 'text-amber-700' : 'text-emerald-700');
const chip = (e) => (e == null ? 'bg-slate-100 text-slate-400' : e < 50 ? 'bg-rose-100 text-rose-800' : e < 70 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800');
const hm = (m) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const FLAG = { NO_PUNCH: ['No punch', 'Not punched in — their time on the layout is used'], MISSED_OUT: ['No punch-out', 'Counted to the shift end'], SHARED: ['Two lines', 'Only their time on this line\'s layout counts here'], NOT_MEASURED: ['Not measured', 'No punch and not on this line\'s layout — no minutes to measure against'] };
const TABS = [['board', 'Hourly board'], ['operators', 'Operators'], ['month', 'Month']];

export default function EfficiencyPage() {
    const [params, setParams] = useSearchParams();
    const [lines, setLines] = useState(null);
    const [today, setToday] = useState('');
    const lineId = params.get('line') || '';
    const date = params.get('date') || '';
    const tab = params.get('tab') || 'board';
    const month = params.get('month') || '';
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        efficiencyApi.lines().then(r => {
            const ls = r.data.lines.filter(l => l.stage_name && !/cutting/i.test(l.stage_name));
            setLines(ls); setToday(r.data.today);
            if (!params.get('line') && ls.length) setParams({ ...Object.fromEntries(params.entries()), line: (ls.find(l => l.mine) || ls[0]).id }, { replace: true });
        }).catch(err => setError(apiError(err, 'Failed to load the lines.')));
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    const load = useCallback(() => {
        if (!lineId || tab === 'month') return;
        efficiencyApi.day(lineId, date || undefined).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load the day.')));
    }, [lineId, date, tab]);
    useEffect(() => { setData(null); setError(''); load(); }, [load]);
    useEffect(() => {   // today's board refreshes every 2 minutes
        if (tab === 'month' || (date && date !== today)) return undefined;
        const t = setInterval(load, 120000);
        return () => clearInterval(t);
    }, [load, tab, date, today]);
    const set = (k, v) => { const p = Object.fromEntries(params.entries()); if (v) p[k] = v; else delete p[k]; setParams(p, { replace: true }); };

    if (!lines) return error ? <ErrorBox text={error} /> : <Loading />;
    return (
        <div>
            <PageHeader title="Efficiency" subtitle="Minutes earned (pieces × SAM) against minutes available (present − breaks − lost time), by operation, by operator, by hour — from the scan station's claims." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {lines.map(l => <button key={l.id} type="button" onClick={() => set('line', l.id)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${l.id === lineId ? 'bg-indigo-600 text-white border-indigo-600' : l.mine ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-white text-slate-700 border-slate-200'}`}>{l.name}</button>)}
                {!lines.length && <span className="text-sm text-slate-500">No line is yours to see.</span>}
                <span className="ml-auto flex items-center gap-2">
                    {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => set('tab', k === 'board' ? '' : k)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${tab === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
                    {tab === 'month'
                        ? <input type="month" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={month || today.slice(0, 7)} max={today.slice(0, 7)} onChange={e => set('month', e.target.value === today.slice(0, 7) ? '' : e.target.value)} aria-label="Month" />
                        : <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={date || today} max={today} onChange={e => set('date', e.target.value === today ? '' : e.target.value)} aria-label="Day" />}
                </span>
            </div>
            <ErrorBox text={error} />
            {tab === 'month' ? <MonthView lineId={lineId} month={month || today.slice(0, 7)} onError={setError} />
                : !data ? (!error && <Loading />) : <DayView data={data} tab={tab} />}
        </div>
    );
}

function DayView({ data, tab }) {
    const t = data.totals;
    const lost = data.lost_by_reason.reduce((s, x) => s + x.minutes, 0);
    return (<>
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
            <Kpi label="Line efficiency" value={pct(t.efficiency)} sub="earned ÷ available" tone={t.efficiency} big />
            <Kpi label="Overall" value={pct(t.overall_efficiency)} sub="earned ÷ present (lost time not excused)" tone={t.overall_efficiency} />
            <Kpi label="Pieces" value={n0(t.pieces)} sub={`${n0(t.earned_min)} minutes earned${t.held_pieces ? ` · ${t.held_pieces} held` : ''}`} />
            <Kpi label="Available" value={hm(t.available_min)} sub={`${t.measured} of ${t.operators} people measured`} />
            <Kpi label="Lost time" value={hm(lost)} sub={data.lost_by_reason.map(x => `${x.label.split(' —')[0]} ${n0(x.minutes)}m`).join(' · ') || 'none recorded'} warn={lost > 0} link={`/v3/production/lost-time?line=${data.line.id}${data.date !== data.today ? `&date=${data.date}` : ''}`} />
            <Kpi label="To check" value={`${t.no_punch} · ${t.not_measured}`} sub="no punch (layout time used) · not measured" warn={t.no_punch + t.not_measured > 0} />
        </div>
        {tab === 'operators' ? <Operators data={data} /> : <Board data={data} />}
        <p className="mt-2 text-[11px] text-slate-400"><Clock3 size={11} className="inline -mt-0.5" /> Shift {data.clock.shift_start}–{data.clock.shift_end}{data.clock.breaks.map(b => ` · ${b.label} ${b.from}–${b.to}`).join('')} ({data.clock.working_min} working minutes; the factory admin sets it under Operation Bulletins → Settings). An hour shows the claims scanned in it — the day's figures are exact, an hour is as fresh as the last round with the tablet.{data.date === data.today ? ` Updated ${data.now}; refreshes every 2 minutes.` : ''}</p>
    </>);
}

function Board({ data }) {
    const hours = data.hours;
    const nowH = data.date === data.today ? Number(data.now.slice(0, 2)) : 99;
    const done = (i) => Number(hours[i].slice(0, 2)) < nowH;   // a finished hour is coloured against the target
    if (!data.layouts.length && !data.not_in_layout.length) return <Empty text={`No layout on ${data.line.name} this day — set one on Line layout, then the scan station records against it.`} />;
    return (<div className="space-y-4">
        {data.layouts.map(L => {
            const ops = L.operations;
            return (
                <div key={L.layout_id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-200 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        <p className="font-black text-slate-900">{L.style_code} <span className="font-semibold text-slate-500">· bulletin v{L.version_no}</span></p>
                        <p className="text-xs text-slate-600">Target <b>{n1(L.target_hr)}</b> garments an hour ({n0(L.target_day)} a day at {L.avg_eff_pct}% efficiency) · {L.totals.people} people on the layout now</p>
                        {L.capacity_bottleneck && (L.capacity_bottleneck.nobody
                            ? <p className="text-xs font-semibold text-amber-800">{ops.filter(o => !o.people && o.sam > 0).length} operation(s) have nobody placed — e.g. #{L.capacity_bottleneck.seq_no} {L.capacity_bottleneck.name}</p>
                            : <p className="text-xs text-slate-600">Can make at most <b>{n1(L.capacity_bottleneck.pcs_per_hour)}</b> an hour with today's people — limited by #{L.capacity_bottleneck.seq_no} {L.capacity_bottleneck.name}</p>)}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200"><tr>
                                <th className={th}>Operation</th><th className={`${th} text-right`}>SAM</th><th className={`${th} text-right`}>People</th><th className={`${th} text-right`} title="pieces an hour the line needs from this operation">Target / hr</th><th className={`${th} text-right`} title="what the people placed can make at 100% (with allowance)">Can make / hr</th>
                                {hours.map(h => <th key={h} className={`${th} text-right`}>{h}</th>)}
                                <th className={`${th} text-right`}>Total</th><th className={`${th} text-right`} title="pieces done here not yet done at the next operation of the same part (all days)">WIP after</th>
                            </tr></thead>
                            <tbody>
                                {ops.map(o => (
                                    <tr key={o.id} className={`border-t border-slate-100 ${o.neck ? 'bg-rose-50' : ''}`}>
                                        <td className="px-2 py-1.5 min-w-[230px] max-w-[330px]"><span className="font-semibold">#{o.seq_no} {o.name}</span>{o.part_name && <span className="text-slate-400"> · {o.part_name}</span>}
                                            {o.neck && <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-black uppercase text-rose-700"><Flame size={11} />bottleneck</span>}
                                            <span className="block text-[11px] text-slate-500 truncate">{o.on.length ? o.on.join(', ') : <span className="text-amber-700">nobody placed</span>}</span></td>
                                        <td className={`${td} text-right tabular-nums text-xs`}>{o.sam}</td>
                                        <td className={`${td} text-right tabular-nums`}>{o.people || '—'}</td>
                                        <td className={`${td} text-right tabular-nums text-xs`}>{n1(o.target_hr)}</td>
                                        <td className={`${td} text-right tabular-nums text-xs ${o.can_make_hr < o.target_hr ? 'text-rose-700 font-bold' : 'text-slate-500'}`}>{n1(o.can_make_hr)}</td>
                                        {o.hourly.map((v, i) => <td key={i} className={`${td} text-right tabular-nums ${!v ? 'text-slate-300' : done(i) ? (v < o.target_hr ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold') : 'text-slate-800'}`}>{v || '—'}</td>)}
                                        <td className={`${td} text-right tabular-nums font-black`}>{o.total}{o.held ? <span className="block text-[10px] font-semibold text-amber-700">{o.held} held</span> : null}</td>
                                        <td className={`${td} text-right tabular-nums ${o.wip_after > 0 ? 'text-slate-800' : 'text-slate-300'}`}>{o.wip_after == null ? <span className="text-[10px] text-slate-400">out</span> : o.wip_after || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                                <td className={td}>{ops.length} operations · {n0(L.totals.earned_min)} minutes earned</td><td className={td} /><td className={`${td} text-right tabular-nums`}>{L.totals.people}</td><td className={td} /><td className={td} />
                                {L.totals.hourly.map((v, i) => <td key={i} className={`${td} text-right tabular-nums`}>{v || '—'}</td>)}
                                <td className={`${td} text-right tabular-nums`}>{L.totals.pieces}</td><td className={td} />
                            </tr></tfoot>
                        </table>
                    </div>
                    <p className="px-3 py-2 text-xs text-slate-600 border-t border-slate-100">{L.output.length ? <>Out of the line today: {L.output.map(x => `${x.part_name || 'garments'} ${x.pieces}${x.per_garment > 1 ? ` (${n1(x.pieces / x.per_garment)} garments)` : ''} at ${x.operation}`).join(' · ')} <span className="text-slate-400">— the last operation{L.output.length > 1 ? ' of each part' : ''} that recorded pieces.</span></> : 'Nothing recorded yet today.'}</p>
                </div>
            );
        })}
        {data.not_in_layout.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-xl overflow-x-auto">
                <p className="px-3 py-2 text-sm font-bold text-amber-900 border-b border-amber-100"><AlertTriangle size={14} className="inline -mt-0.5" /> Claimed on operations not in this day's layout</p>
                <table className="w-full text-sm"><tbody>{data.not_in_layout.map((o, k) => (
                    <tr key={k} className="border-t border-slate-100"><td className="px-2 py-1.5 min-w-[230px]">#{o.seq_no} {o.name}{o.part_name ? <span className="text-slate-400"> · {o.part_name}</span> : ''}</td>
                        {o.hourly.map((v, i) => <td key={i} className={`${td} text-right tabular-nums ${v ? '' : 'text-slate-300'}`}>{v || '—'}</td>)}<td className={`${td} text-right font-black tabular-nums`}>{o.total}</td></tr>
                ))}</tbody></table>
            </div>
        )}
    </div>);
}

function Operators({ data }) {
    const hours = data.hours;
    const t = data.totals;
    if (!data.operators.length) return <Empty text={`Nobody was on ${data.line.name}'s layout or recorded pieces this day.`} />;
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200"><tr>
                    <th className={th}>Operator</th><th className={th}>In – out</th><th className={`${th} text-right`}>Present</th><th className={`${th} text-right`}>Lost</th><th className={`${th} text-right`}>Available</th>
                    <th className={`${th} text-right`}>Pieces</th><th className={`${th} text-right`}>Min earned</th><th className={`${th} text-right`}>Efficiency</th><th className={`${th} text-right`}>Overall</th>
                    {hours.map(h => <th key={h} className={`${th} text-right`}>{h}</th>)}
                </tr></thead>
                <tbody>{data.operators.map(o => (
                    <tr key={o.employee_id} className="border-t border-slate-100 align-top">
                        <td className="px-2 py-1.5 min-w-[220px] max-w-[320px]"><span className="font-semibold">{o.name}</span>{o.grade && <span className="ml-1 text-[10px] font-black text-slate-500 border border-slate-200 rounded px-1">{o.grade}</span>}
                            <span className="block text-[11px] text-slate-500 truncate">{o.operations.join(', ') || 'no pieces'}</span>
                            {o.flags.filter(f => FLAG[f]).map(f => <span key={f} title={FLAG[f][1]} className="mr-1 inline-block text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1">{FLAG[f][0]}</span>)}</td>
                        <td className={`${td} text-xs tabular-nums text-slate-600`}>{o.punch_in || '—'} – {o.punch_out || '—'}</td>
                        <td className={`${td} text-right tabular-nums text-xs`}>{n0(o.present_min)}</td>
                        <td className={`${td} text-right tabular-nums text-xs ${o.lost_min ? 'text-amber-800 font-semibold' : 'text-slate-300'}`} title={Object.entries(o.lost_by_reason).map(([k, v]) => `${k}: ${v}m`).join(', ')}>{o.lost_min ? n0(o.lost_min) : '—'}</td>
                        <td className={`${td} text-right tabular-nums text-xs`}>{n0(o.available_min)}</td>
                        <td className={`${td} text-right tabular-nums font-bold`}>{o.pieces}{o.held_pieces ? <span className="block text-[10px] text-amber-700">{o.held_pieces} held</span> : null}</td>
                        <td className={`${td} text-right tabular-nums`}>{n1(o.earned_min)}</td>
                        <td className={`${td} text-right`}><span className={`inline-block min-w-[56px] text-center rounded-md px-1.5 py-0.5 text-xs font-black tabular-nums ${chip(o.efficiency)}`}>{pct(o.efficiency)}</span></td>
                        <td className={`${td} text-right tabular-nums text-xs ${tone(o.overall_efficiency)}`}>{pct(o.overall_efficiency)}</td>
                        {o.hourly.map((h, i) => <td key={i} className={`${td} text-right tabular-nums text-xs ${tone(h.efficiency)}`} title={`${h.pieces} pieces, ${h.earned_min} of ${h.available_min} minutes`}>{h.efficiency == null ? (h.pieces ? h.pieces : '—') : `${Math.round(h.efficiency)}%`}{h.pieces && h.efficiency != null ? <span className="block text-[10px] text-slate-400">{h.pieces} pc</span> : null}</td>)}
                    </tr>
                ))}</tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                    <td className={td}>Line · {t.operators} people</td><td className={td} />
                    <td className={`${td} text-right tabular-nums`}>{n0(t.present_min)}</td><td className={`${td} text-right tabular-nums`}>{n0(t.lost_min)}</td><td className={`${td} text-right tabular-nums`}>{n0(t.available_min)}</td>
                    <td className={`${td} text-right tabular-nums`}>{t.pieces}</td><td className={`${td} text-right tabular-nums`}>{n1(t.earned_min)}</td>
                    <td className={`${td} text-right`}><span className={`inline-block min-w-[56px] text-center rounded-md px-1.5 py-0.5 text-xs font-black tabular-nums ${chip(t.efficiency)}`}>{pct(t.efficiency)}</span></td>
                    <td className={`${td} text-right tabular-nums text-xs`}>{pct(t.overall_efficiency)}</td>
                    {data.line_hourly.map((h, i) => <td key={i} className={`${td} text-right tabular-nums text-xs ${tone(h.efficiency)}`}>{h.efficiency == null ? '—' : `${Math.round(h.efficiency)}%`}</td>)}
                </tr></tfoot>
            </table>
            <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">Present and lost in minutes. A blank hour: not present, on a break or in lost time. Below 50% red, 50–70% amber, 70% and above green.</p>
        </div>
    );
}

function MonthView({ lineId, month, onError }) {
    const [all, setAll] = useState(false);
    const [data, setData] = useState(null);
    useEffect(() => {
        setData(null);
        efficiencyApi.month(month, all ? null : lineId).then(r => setData(r.data)).catch(err => onError(apiError(err, 'Failed to load the month.')));
    }, [lineId, month, all]);   // eslint-disable-line react-hooks/exhaustive-deps
    const days = useMemo(() => (data?.days || []).filter(d => data.totals.days[d] && (data.totals.days[d].pieces > 0 || data.totals.days[d].available_min > 0)), [data]);
    if (!data) return <Loading />;
    return (<div>
        <label className="inline-flex items-center gap-2 mb-2 text-sm text-slate-600"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Every line I see</label>
        {!data.operators.length ? <Empty text="No claims this month." /> : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200"><tr>
                        <th className={th}>Operator</th>
                        {days.map(d => <th key={d} className={`${th} text-right`}>{Number(d.slice(8))}</th>)}
                        <th className={`${th} text-right`}>Month</th><th className={`${th} text-right`}>Days</th><th className={`${th} text-right`}>Pieces</th><th className={`${th} text-right`}>Min earned</th><th className={`${th} text-right`}>Available</th>
                    </tr></thead>
                    <tbody>{data.operators.map(o => (
                        <tr key={o.employee_id} className="border-t border-slate-100">
                            <td className="px-2 py-1.5 min-w-[200px]"><span className="font-semibold">{o.name}</span>{o.grade && <span className="ml-1 text-[10px] font-black text-slate-500 border border-slate-200 rounded px-1">{o.grade}</span>}{all && <span className="block text-[11px] text-slate-500">{o.lines.join(', ')}</span>}</td>
                            {days.map(d => { const x = o.days[d]; return <td key={d} className={`${td} text-right tabular-nums text-xs ${tone(x?.efficiency)}`} title={x ? `${x.pieces} pieces, ${x.earned_min} of ${x.available_min} minutes` : ''}>{x?.efficiency == null ? (x?.pieces ? '·' : '') : Math.round(x.efficiency)}</td>; })}
                            <td className={`${td} text-right`}><span className={`inline-block min-w-[52px] text-center rounded-md px-1.5 py-0.5 text-xs font-black tabular-nums ${chip(o.total?.efficiency)}`}>{pct(o.total?.efficiency)}</span></td>
                            <td className={`${td} text-right tabular-nums text-xs`}>{o.days_worked}</td><td className={`${td} text-right tabular-nums text-xs`}>{n0(o.total?.pieces)}</td>
                            <td className={`${td} text-right tabular-nums text-xs`}>{n0(o.total?.earned_min)}</td><td className={`${td} text-right tabular-nums text-xs`}>{n0(o.total?.available_min)}</td>
                        </tr>
                    ))}</tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700">
                        {all && data.by_line.map(l => <tr key={l.line_id} className="text-xs"><td className={td}>{l.name}</td>{days.map(d => <td key={d} className={`${td} text-right tabular-nums ${tone(l.days[d]?.efficiency)}`}>{l.days[d]?.efficiency == null ? '' : Math.round(l.days[d].efficiency)}</td>)}<td className={`${td} text-right tabular-nums`}>{pct(l.total?.efficiency)}</td><td className={td} /><td className={`${td} text-right tabular-nums`}>{n0(l.total?.pieces)}</td><td className={`${td} text-right tabular-nums`}>{n0(l.total?.earned_min)}</td><td className={`${td} text-right tabular-nums`}>{n0(l.total?.available_min)}</td></tr>)}
                        <tr><td className={td}>{all ? 'All lines' : 'Line'} · {data.operators.length} people</td>
                            {days.map(d => <td key={d} className={`${td} text-right tabular-nums text-xs ${tone(data.totals.days[d]?.efficiency)}`}>{data.totals.days[d]?.efficiency == null ? '' : Math.round(data.totals.days[d].efficiency)}</td>)}
                            <td className={`${td} text-right`}><span className={`inline-block min-w-[52px] text-center rounded-md px-1.5 py-0.5 text-xs font-black tabular-nums ${chip(data.totals.total?.efficiency)}`}>{pct(data.totals.total?.efficiency)}</span></td>
                            <td className={td} /><td className={`${td} text-right tabular-nums text-xs`}>{n0(data.totals.total?.pieces)}</td><td className={`${td} text-right tabular-nums text-xs`}>{n0(data.totals.total?.earned_min)}</td><td className={`${td} text-right tabular-nums text-xs`}>{n0(data.totals.total?.available_min)}</td></tr>
                    </tfoot>
                </table>
                <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">Efficiency % per day (earned ÷ available); "·" = pieces recorded but no minutes to measure against (no punch and not on the layout). Days without claims are left out.</p>
            </div>
        )}
    </div>);
}

function Kpi({ label, value, sub, tone: e, big, warn, link }) {
    const body = <><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className={`${big ? 'text-2xl' : 'text-lg'} font-black tabular-nums ${e !== undefined ? tone(e) : 'text-slate-900'}`}>{value}</p><p className="text-[11px] text-slate-500 truncate">{sub}</p></>;
    const cls = `block border rounded-xl px-3 py-2 ${warn ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`;
    return link ? <Link to={link} className={`${cls} hover:border-indigo-300`}>{body}</Link> : <div className={cls}>{body}</div>;
}
const Empty = ({ text }) => <div className="bg-white border border-slate-200 rounded-xl px-4 py-8 text-center text-sm text-slate-500">{text}</div>;
