// Absentee desk (30 Nov 2026, migration 100; HR phase A): who is absent today, how many working days, what they said when
// called — call every absent person the same day; past the visit days → a supervisor visits; past the limit (or "has quit")
// → treat as left and record the exit. Missed punches are put right here: the supervisor asks, HR approves, then enters it in
// the HR software (payroll and the biometric devices stay there). A supervisor sees the people of their own lines; HR,
// the production manager and the floor in-charge everyone. Tablet-friendly: one card per person, big outcome buttons.
// Report (1 Dec 2026): the desk over a period — per day, per person, per line, the call log; Excel. Punch fixes by period.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { ChevronDown, ChevronRight, PhoneCall, AlertTriangle, CheckCircle2, XCircle, ClipboardCheck, Settings2, Download, UserX, Info } from 'lucide-react';
import Modal from '../../shared/Modal';
import { hrApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { PersonPanel, ExitModal, useHrLists, fmtDate, fmtWhen, HrKpi } from './hrShared';

const TABS = [['', 'Absent'], ['missed', 'Missed punches'], ['fixes', 'Punch fixes'], ['report', 'Report']];
const LEVEL = { LEFT: ['Treat as left', 'bg-rose-600 text-white'], VISIT: ['Visit', 'bg-amber-500 text-white'], CALL: ['Call', 'bg-slate-200 text-slate-700'] };
const OUT_BTN = { COMING: 'bg-emerald-600 hover:bg-emerald-700', SICK: 'bg-sky-600 hover:bg-sky-700', LEAVE: 'bg-indigo-600 hover:bg-indigo-700', FAMILY: 'bg-violet-600 hover:bg-violet-700', QUIT: 'bg-rose-600 hover:bg-rose-700', NOT_REACHABLE: 'bg-slate-600 hover:bg-slate-700', WRONG_NUMBER: 'bg-slate-500 hover:bg-slate-600', OTHER: 'bg-slate-400 hover:bg-slate-500' };
// The day's absentees by reason (owner, 3 Jan 2027: "group by reason"): what still needs HR first, then the reasons known.
// Every absent person is in exactly one group — today's last call decides; someone an earlier call covers is "carried".
const NO_REASON = ['NOT_REACHABLE', 'WRONG_NUMBER'];
const GROUPS = [
    ['NOT_CALLED', 'Not called yet', 'call them today'], ['LEFT_NOT_CALLED', 'Not called — past the limit', 'treat as left, record the exit'],
    ['NOT_REACHABLE', null, 'no reason yet, try again'], ['WRONG_NUMBER', null, 'no reason yet, find the right number'],
    ['QUIT', null, 'record the exit'], ['OTHER'], ['FAMILY'], ['LEAVE'], ['SICK'], ['COMING'],
];
const groupOf = (a) => (a.carried ? 'CARRIED' : a.called_today ? a.last_call.outcome : a.level === 'LEFT' ? 'LEFT_NOT_CALLED' : 'NOT_CALLED');
const reasonKnown = (a) => !['NOT_CALLED', 'LEFT_NOT_CALLED', ...NO_REASON].includes(groupOf(a));
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function AbsenteesPage() {
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') || '';
    const date = params.get('date') || '';
    const lists = useHrLists();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [person, setPerson] = useState(null);
    const [settings, setSettings] = useState(false);
    const load = useCallback(() => { hrApi.absentees(date || undefined).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [date]);
    useEffect(() => { setError(''); load(); }, [load]);
    const set = (k, v) => { const p = Object.fromEntries(params.entries()); if (v) p[k] = v; else delete p[k]; setParams(p, { replace: true }); };
    const today = data?.today || '';
    return (
        <div>
            <PageHeader title="Absentees" subtitle="Call everyone absent the same day; visit after a few days; treat as left after the limit. Put missed punches right — HR approves and enters them in the HR software." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => set('tab', k)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${tab === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
                <span className="ml-auto flex items-center gap-2">
                    {data?.may_hr && <button type="button" onClick={() => setSettings(true)} className="inline-flex items-center gap-1 text-sm font-bold text-slate-600 hover:text-indigo-700"><Settings2 size={15} /> Settings</button>}
                    {(tab === '' || tab === 'missed') && <input type="date" className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={date || today} max={today} onChange={e => set('date', e.target.value === today ? '' : e.target.value)} aria-label="Day" />}
                </span>
            </div>
            <ErrorBox text={error} />
            {flash && <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900"><CheckCircle2 size={16} />{flash}<button type="button" onClick={() => setFlash('')} className="ml-auto text-emerald-700 text-xs">close</button></div>}
            {!data ? (!error && <Loading />) : tab === 'missed' ? <Missed date={date || today} lists={lists} onFlash={setFlash} onPerson={setPerson} />
                : tab === 'fixes' ? <Fixes today={today} onFlash={setFlash} onPerson={setPerson} />
                : tab === 'report' ? <Report today={today} params={params} setParams={setParams} lists={lists} onPerson={setPerson} onDay={(d) => setParams({ date: d }, { replace: false })} /> : <Absent data={data} lists={lists} reload={load} onFlash={setFlash} onPerson={setPerson} />}
            {person && <PersonPanel id={person} onClose={() => setPerson(null)} onChanged={load} />}
            {settings && <SettingsModal onClose={() => setSettings(false)} onSaved={() => { setSettings(false); load(); }} />}
        </div>
    );
}

function Absent({ data, lists, reload, onFlash, onPerson }) {
    const [filter, setFilter] = useState('');
    const [line, setLine] = useState('');
    const [calling, setCalling] = useState(null);   // { person, outcome }
    const [exiting, setExiting] = useState(null);
    const [showCarried, setShowCarried] = useState(false);
    const [open, setOpen] = useState({});   // group → opened / folded by hand
    const [error, setError] = useState('');
    const carry = async (a, skip) => {
        setError('');
        try { const r = await hrApi.carry(skip ? a.carried.id : a.carry_skipped.id, skip ? { date: data.date, skip: true } : { skip: false }); onFlash(r.data.message); reload(); }
        catch (err) { setError(apiError(err, 'Failed.')); }
    };
    if (data.off) return <div className="bg-white border border-slate-200 rounded-xl px-4 py-8 text-center text-slate-500">{fmtDate(data.date)} is a {data.off} — nobody is absent.</div>;
    const t = data.totals; const feed = data.feed;
    const list = data.list.filter(a => (!line || (a.line_name || 'No line') === line) && (!filter || (filter === 'NOT_CALLED' ? !a.called_today && !a.carried && a.level !== 'LEFT' : a.level === filter)));
    // everyone an earlier call still covers, in one row (owner, 2 Jan 2027: "collapse all carried into 1 summary row"), soonest back first
    const carried = list.filter(a => a.carried).sort((a, b) => String(a.carried.expected_back || '9').localeCompare(String(b.carried.expected_back || '9')) || a.name.localeCompare(b.name));
    const carriedBy = [...carried.reduce((m, a) => m.set(a.carried.label, (m.get(a.carried.label) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
    const dueToday = carried.filter(a => a.carried.expected_back === data.date).length;   // the day they said they would be back, and still no punch
    const nextBack = carried.find(a => a.carried.expected_back > data.date)?.carried.expected_back;
    const groups = GROUPS.map(([k, label, todo]) => ({ k, label: label || lists?.call_outcomes?.[k] || k, todo, people: list.filter(a => groupOf(a) === k) })).filter(g => g.people.length);
    const isOpen = (k) => open[k] ?? (['NOT_CALLED', 'LEFT_NOT_CALLED'].includes(k) || Boolean(filter));   // the people nobody called are open (owner, 3 Jan 2027), the rest folded; a clicked box opens what it shows
    const known = data.list.filter(reasonKnown).length;
    const noReason = data.list.filter(a => NO_REASON.includes(groupOf(a))).length;
    const card = (a) => (
        <div key={a.id} className={`bg-white border rounded-xl p-3 ${a.level === 'LEFT' ? 'border-rose-200' : a.level === 'VISIT' ? 'border-amber-200' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`text-[11px] font-black uppercase px-2 py-0.5 rounded ${LEVEL[a.level][1]}`}>{LEVEL[a.level][0]}</span>
                <button type="button" onClick={() => onPerson(a.id)} className="text-lg font-black text-slate-900 hover:text-indigo-700">{a.name}</button>
                <span className="text-sm text-slate-500">{a.id} · {a.line_name || 'no line'}{a.designation ? ` · ${a.designation}` : ''}</span>
                <span className="text-sm font-bold text-slate-700">{a.never_punched ? 'never punched' : `${a.days_absent} working day${a.days_absent === 1 ? '' : 's'} absent`}</span>
                <span className="text-xs text-slate-400">{a.last_punch ? `last punch ${fmtDate(a.last_punch)}` : ''}</span>
                {a.mobile_no && <a href={`tel:${a.mobile_no}`} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><PhoneCall size={15} />{a.mobile_no}</a>}
            </div>
            {a.carried ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-900">
                    <CheckCircle2 size={16} className="shrink-0" />
                    <span><b>Carried: {a.carried.label}</b>{a.carried.expected_back ? ` — back ${fmtDate(a.carried.expected_back)}` : ''}{a.carried.note ? ` — ${a.carried.note}` : ''} <span className="text-xs text-emerald-700">(called {fmtDate(a.carried.work_date)}{a.carried.called_by ? ` by ${a.carried.called_by}` : ''} — counts for today, no call needed)</span></span>
                    {data.may_act && data.totals.can_skip && <button type="button" onClick={() => carry(a, true)} className="ml-auto px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-xs font-bold text-emerald-800 hover:bg-emerald-100" title="Stop carrying this call from today — they need a fresh call, and the visit / left alerts apply again">Skip — call again</button>}
                </div>
            ) : a.carry_skipped ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
                    <AlertTriangle size={16} className="shrink-0" />
                    <span>The {fmtDate(a.carry_skipped.work_date)} call ({a.carry_skipped.label}{a.carry_skipped.expected_back ? `, back ${fmtDate(a.carry_skipped.expected_back)}` : ''}) was skipped from {fmtDate(a.carry_skipped.stop_from)}{a.carry_skipped.stopped_by ? ` by ${a.carry_skipped.stopped_by}` : ''} — <b>call them</b>.</span>
                    {data.may_act && <button type="button" onClick={() => carry(a, false)} className="ml-auto text-xs font-bold text-amber-800 hover:underline">Undo skip</button>}
                </div>
            ) : a.last_call && <p className={`mt-1 text-sm ${a.covered ? 'text-emerald-700' : 'text-slate-600'}`}><b>{a.last_call.label}</b>{a.last_call.expected_back ? ` — back ${fmtDate(a.last_call.expected_back)}` : ''}{a.last_call.note ? ` — ${a.last_call.note}` : ''} <span className="text-xs text-slate-400">({a.last_call.called_by}, {fmtWhen(a.last_call.called_at)}{a.calls.length > 1 ? `; ${a.calls.length} calls this absence` : ''})</span></p>}
            {data.may_act && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(lists?.call_outcomes || {}).map(([k, l]) => <button key={k} type="button" onClick={() => setCalling({ person: a, outcome: k })} className={`px-3 py-2 rounded-lg text-white text-sm font-bold ${OUT_BTN[k]}`}>{l}</button>)}
                    {a.level === 'LEFT' && data.may_hr && <button type="button" onClick={() => setExiting({ id: a.id, name: a.name, suggested_last_day: a.last_punch, why: a.last_call?.outcome === 'QUIT' ? 'QUIT' : 'ABSENT' })} className="ml-auto px-3 py-2 rounded-lg border-2 border-rose-600 text-rose-700 text-sm font-black inline-flex items-center gap-1"><UserX size={16} /> Record exit</button>}
                    {a.level === 'LEFT' && !data.may_hr && <span className="ml-auto text-sm font-semibold text-rose-700">Tell HR to record the exit</span>}
                </div>
            )}
        </div>
    );
    return (<>
        {feed.punched === 0 && <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900"><AlertTriangle size={18} className="shrink-0 mt-0.5" /><span><b>No punches have come in for {fmtDate(data.date)} yet</b> — the attendance import from the HR software may be late, so everyone shows absent. Last punch day received: {fmtDate(feed.last_day)}{feed.last_import ? ` (imported ${feed.last_import})` : ''}.</span></div>}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
            <HrKpi i={0} label="On the roll" value={t.on_roll} sub={`${t.present} present`} tip={<>Everyone Active in the HR software's employee import, with no exit recorded in 3.0, who had joined by this day{data.may_hr ? '' : ' — on your lines'}.<br /><b>Present:</b> punched in this day, or a "worked, not punched" fix has been asked for.</>} />
            <HrKpi i={1} label="Attendance" value={t.attendance_pct == null ? '—' : `${t.attendance_pct}%`} sub={feed.punched ? `latest punch-in ${feed.latest_in || '—'}` : 'no punches yet'} tip={<>Present ÷ on the roll.<br /><b>Latest punch-in:</b> the latest punch time received for this day — it shows how fresh the attendance import from the HR software is. Before the import comes in, everyone shows absent.</>} />
            <HrKpi i={2} label="Absent" value={t.absent} sub={`${known} reason known · ${t.absent - known} not`} tip={<>On the roll with no punch this day (weekly off and holidays are never absent days).<br /><b>Reason known:</b> {known} — a call this day gave a reason, or an earlier call still covers them.<br /><b>Not known:</b> {t.absent - known} — {noReason} called but not reached, {t.absent - known - noReason} not called.<br /><b>Calls:</b> {t.called} called, {t.carried} carried.<br /><b>Called:</b> a call outcome has been recorded for this day.<br /><b>Carried:</b> no call today, but an earlier call's expected-back date has not come yet — that call counts for today (it can be skipped on the person's card).</>} />
            <HrKpi i={3} label="Not called yet" value={t.not_called} sub="call them today" tip={<>Absent, no call recorded for this day yet, no earlier call carrying to today, and not "treat as left". Call every absent person the same day — click to show only them.</>} warn={t.not_called > 0} onClick={() => setFilter(filter === 'NOT_CALLED' ? '' : 'NOT_CALLED')} on={filter === 'NOT_CALLED'} />
            <HrKpi i={4} label="Visit" value={t.visit} tip={<>Absent {data.settings.visit_after_days} or more working days in a row (since their last punch; weekly off and holidays skipped) and no call covering it (an expected-back date still to come). A supervisor visits or calls the family. Click to show only them.</>} sub={`absent ${data.settings.visit_after_days}+ working days`} warn={t.visit > 0} onClick={() => setFilter(filter === 'VISIT' ? '' : 'VISIT')} on={filter === 'VISIT'} />
            <HrKpi i={5} label="Treat as left" value={t.left} tip={<>Absent {data.settings.left_after_days} or more working days and not covered by a call — or they said they have quit. HR records the exit with the reason (button on the card); they then drop off the roll. Click to show only them.</>} sub={`${data.settings.left_after_days}+ days, or has quit`} bad={t.left > 0} onClick={() => setFilter(filter === 'LEFT' ? '' : 'LEFT')} on={filter === 'LEFT'} />
        </div>
        <ErrorBox text={error} />
        {data.by_line.length > 1 && <div className="flex flex-wrap gap-1.5 mb-3">{[{ line: '', n: data.list.length }, ...data.by_line].map(x => <button key={x.line || 'all'} type="button" onClick={() => setLine(x.line)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${line === x.line ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{x.line || 'All lines'} · {x.n}</button>)}</div>}
        <div className="space-y-2">
            {groups.map(g => (
                <div key={g.k} className={`rounded-xl border ${g.todo ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-slate-200 bg-slate-50 text-slate-800'}`}>
                    <button type="button" onClick={() => setOpen(o => ({ ...o, [g.k]: !isOpen(g.k) }))} aria-expanded={isOpen(g.k)} className="w-full px-3 py-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-left text-sm">
                        {isOpen(g.k) ? <ChevronDown size={18} className="shrink-0" /> : <ChevronRight size={18} className="shrink-0" />}
                        <b className="text-base">{g.people.length} {g.label}</b>
                        {g.todo && <span>{g.todo}</span>}
                        <span className="ml-auto text-xs font-bold">{isOpen(g.k) ? 'Hide' : 'Show'}</span>
                    </button>
                    {isOpen(g.k) && <div className="px-2 pb-2 space-y-2">{g.people.map(card)}</div>}
                </div>
            ))}
            {carried.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900">
                    <button type="button" onClick={() => setShowCarried(x => !x)} aria-expanded={showCarried} className="w-full px-3 py-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-left text-sm">
                        {showCarried ? <ChevronDown size={18} className="shrink-0" /> : <ChevronRight size={18} className="shrink-0" />}
                        <b className="text-base">{carried.length} carried — no call needed today</b>
                        <span>{carriedBy.map(([label, n]) => `${label} ${n}`).join(' · ')}</span>
{dueToday > 0 && <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-bold">{dueToday} due back {data.date === data.today ? 'today' : 'this day'}, not in</span>}
                        {nextBack && <span className="text-emerald-700">{dueToday ? 'then' : 'next back'} {fmtDate(nextBack)}</span>}
                        <span className="ml-auto text-xs font-bold">{showCarried ? 'Hide' : 'Show'}</span>
                    </button>
                    {showCarried && <div className="px-2 pb-2 space-y-2">{carried.map(card)}</div>}
                </div>
            )}
            {!list.length && <div className="bg-white border border-slate-200 rounded-xl px-4 py-8 text-center text-slate-500">{data.list.length ? 'Nobody here.' : 'Nobody absent.'}</div>}
        </div>
        {calling && <CallModal {...calling} date={data.date} lists={lists} onClose={() => setCalling(null)} onDone={(m) => { setCalling(null); onFlash(m); reload(); }} />}
        {exiting && <ExitModal person={exiting} lists={lists} onClose={() => setExiting(null)} onDone={(m) => { setExiting(null); onFlash(m); reload(); }} />}
    </>);
}

function CallModal({ person, outcome, date, lists, onClose, onDone }) {
    // a person with a carried (or skipped) call: start from that call's expected-back date and note (owner, 1 Dec 2026)
    const prev = person.carried || person.carry_skipped || null;
    const nextDay = (() => { const x = new Date(`${date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })();
    const [back, setBack] = useState(prev?.expected_back && prev.expected_back >= nextDay ? prev.expected_back : '');
    const [note, setNote] = useState(prev?.note || '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const label = lists?.call_outcomes?.[outcome] || outcome;
    const needNote = outcome === 'OTHER';
    const askBack = ['COMING', 'SICK', 'LEAVE', 'FAMILY'].includes(outcome);
    const next = (() => { const x = new Date(`${date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })();
    const save = async () => {
        setBusy(true); setError('');
        try { const r = await hrApi.call({ employee_id: person.id, date, outcome, expected_back: back || (outcome === 'COMING' ? next : undefined), note: note.trim() || undefined }); onDone(r.data.message); } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    return (
        <Modal title={`${person.name}: ${label}`} onClose={onClose}>
            <div className="space-y-3 w-[min(460px,86vw)]">
                {prev && <p className="text-xs text-slate-500">Filled in from the {fmtDate(prev.work_date)} call ({prev.label}) — change what has changed.</p>}
                {askBack && <Field label="Expected back" hint={outcome === 'COMING' ? 'tomorrow unless you change it' : 'covers the days until then — no visit alert'}><input type="date" className={inputCls} value={back || (outcome === 'COMING' ? next : '')} min={next} onChange={e => setBack(e.target.value)} /></Field>}
                <Field label={needNote ? 'What did they say?' : 'Note (optional)'}><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} maxLength={500} autoFocus placeholder={outcome === 'QUIT' ? 'why — wages, travel, other factory…' : ''} /></Field>
                {outcome === 'QUIT' && <p className="text-xs text-rose-700">They will show as "treat as left" — HR records the exit and the reason.</p>}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || (needNote && !note.trim())}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function Missed({ date, lists, onFlash, onPerson }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [fixing, setFixing] = useState(null);
    const load = useCallback(() => { hrApi.missed(date).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [date]);
    useEffect(() => { setData(null); load(); }, [load]);
    if (!data) return error ? <ErrorBox text={error} /> : <Loading />;
    // (29 Dec 2026, phase 3) in, no out — but the day was imported before their shift ended (or they're still at work): not yet a missed punch
    const notYet = (m) => m.state === 'OUT_NOT_IMPORTED' || m.state === 'AT_WORK';
    const pending = data.list.filter(m => notYet(m) && !m.fix).length;
    return (<>
        <p className="text-sm text-slate-600 mb-2">{fmtDate(data.date)}: people who punched in without a punch-out, and people who worked (pieces scanned or on the line layout) with no punch at all. A missed punch costs the worker a day's pay unless it is put right.</p>
        {pending > 0 && <p className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{pending} of these punched in, but the day was imported before their shift ended (or they are still at work) — their punch-out is probably just not imported yet. <Link to="/v3/hr/imports" className="font-bold text-indigo-700 hover:underline">Import the day again</Link> after the shift before putting them right.</p>}
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Person', 'Line', 'What is missing', 'Seen', ''].map((h, i) => <th key={i} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">{h}</th>)}</tr></thead>
                <tbody>
                    {data.list.map(m => (
                        <tr key={`${m.id}-${m.kind}`} className="border-t border-slate-100">
                            <td className="px-3 py-2"><button type="button" onClick={() => onPerson(m.id)} className="font-semibold hover:text-indigo-700">{m.name}</button> <span className="text-xs text-slate-400">{m.id}</span></td>
                            <td className="px-3 py-2">{m.line_name || '—'}</td>
                            <td className="px-3 py-2">{m.kind_label}</td>
                            <td className="px-3 py-2 text-slate-600">{m.punch_in ? `in ${m.punch_in}, no out` : m.why}{notYet(m) && <span className="block text-[11px] font-semibold text-sky-700">{m.state === 'AT_WORK' ? 'still at work' : 'out not imported yet'}</span>}</td>
                            <td className="px-3 py-2 text-right">{m.fix ? <span className="text-xs font-bold text-emerald-700">fix {m.fix.status.toLowerCase()}</span> : notYet(m)
                                ? <button type="button" onClick={() => setFixing(m)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-xs font-bold">Put right anyway</button>
                                : <button type="button" onClick={() => setFixing(m)} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold">Put right</button>}</td>
                        </tr>
                    ))}
                    {!data.list.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">No missed punches.</td></tr>}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={5}>{data.list.length - pending} missed{pending ? ` · ${pending} out not imported yet` : ''} · {data.list.filter(m => m.fix).length} put right</td></tr></tfoot>
            </table>
        </div>
        {fixing && <FixModal row={fixing} date={data.date} lists={lists} onClose={() => setFixing(null)} onDone={(m) => { setFixing(null); onFlash(m); load(); }} />}
    </>);
}

function FixModal({ row, date, lists, onClose, onDone }) {
    const [kind, setKind] = useState(row.kind);
    const [pin, setPin] = useState(row.punch_in || '09:00');
    const [pout, setPout] = useState('18:00');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true); setError('');
        try { const r = await hrApi.requestFix({ employee_id: row.id, work_date: date, kind, punch_in: kind === 'MISSED_OUT' ? undefined : pin, punch_out: kind === 'MISSED_IN' ? undefined : pout, reason }); onDone(r.data.message); } catch (err) { setError(apiError(err, 'Failed to send.')); setBusy(false); }
    };
    return (
        <Modal title={`Put right — ${row.name}, ${fmtDate(date)}`} onClose={onClose}>
            <div className="space-y-3 w-[min(480px,86vw)]">
                <Field label="What was missed"><select className={inputCls} value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(lists?.fix_kinds || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <div className="grid grid-cols-2 gap-3">
                    {kind !== 'MISSED_OUT' ? <Field label="In"><input type="time" className={inputCls} value={pin} onChange={e => setPin(e.target.value)} /></Field> : <Field label="In (punched)"><input className={inputCls} value={row.punch_in || ''} disabled /></Field>}
                    {kind !== 'MISSED_IN' && <Field label="Out"><input type="time" className={inputCls} value={pout} onChange={e => setPout(e.target.value)} /></Field>}
                </div>
                <Field label="Why"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="forgot, finger not read, machine down…" maxLength={300} autoFocus /></Field>
                <p className="text-xs text-slate-500">HR approves it and enters it in the HR software, where payroll runs.</p>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || !reason.trim()}>Send to HR</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function Fixes({ today, onFlash, onPerson }) {
    const [status, setStatus] = useState('OPEN');
    const [range, setRange] = useState({ from: '', to: '' });   // empty → the last 45 days
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [rejecting, setRejecting] = useState(null);
    const load = useCallback(() => { hrApi.fixes({ status, from: range.from || undefined, to: range.to || undefined }).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [status, range]);
    useEffect(() => { setData(null); load(); }, [load]);
    const act = async (fn, msg) => { setError(''); try { await fn(); onFlash(msg); load(); } catch (err) { setError(apiError(err, 'Failed.')); } };
    const toEnter = useMemo(() => (data?.list || []).filter(f => f.status === 'APPROVED' && !f.applied_at), [data]);
    const download = () => {
        const ws = XLSX.utils.json_to_sheet(toEnter.map(f => ({ 'Employee no.': Number(f.employee_id), Name: f.name, Line: f.line_name || '', Date: f.work_date, What: f.kind_label, In: f.punch_in || f.had_in || '', Out: f.punch_out || f.had_out || '', Reason: f.reason, 'Approved by': f.decided_by || '' })));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Punch fixes'); XLSX.writeFile(wb, `punch-fixes-to-enter-${data.today}.xlsx`);
    };
    return (<>
        <div className="flex flex-wrap items-center gap-2 mb-2">
            {[['OPEN', 'Open'], ['REQUESTED', 'To approve'], ['TO_ENTER', 'To enter in HR software'], ['ALL', 'All']].map(([k, l]) => <button key={k} type="button" onClick={() => setStatus(k)} className={`px-3 py-1 rounded-lg text-xs font-bold border ${status === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
            <DateRange from={range.from || data?.from || ''} to={range.to || data?.to || ''} max={today} onChange={(f, t) => setRange({ from: f, to: t })} />
            {(range.from || range.to) && <button type="button" onClick={() => setRange({ from: '', to: '' })} className="text-xs font-bold text-slate-500 hover:text-indigo-700">last 45 days</button>}
            {data?.may_hr && toEnter.length > 0 && <button type="button" onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel of {toEnter.length} to enter</button>}
        </div>
        <ErrorBox text={error} />
        {!data ? (!error && <Loading />) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Day', 'Person', 'What', 'In – out', 'Reason', 'Asked by', 'Status', ''].map((h, i) => <th key={i} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>)}</tr></thead>
                    <tbody>
                        {data.list.map(f => (
                            <tr key={f.id} className={`border-t border-slate-100 ${f.status === 'REJECTED' ? 'opacity-50' : ''}`}>
                                <td className="px-3 py-2 whitespace-nowrap">{fmtDate(f.work_date)}</td>
                                <td className="px-3 py-2"><button type="button" onClick={() => onPerson(f.employee_id)} className="font-semibold hover:text-indigo-700">{f.name}</button><span className="block text-xs text-slate-400">{f.employee_id} · {f.line_name || 'no line'}</span></td>
                                <td className="px-3 py-2">{f.kind_label}</td>
                                <td className="px-3 py-2 tabular-nums whitespace-nowrap">{f.punch_in || f.had_in || '—'} – {f.punch_out || f.had_out || '—'}</td>
                                <td className="px-3 py-2 text-slate-600 max-w-[220px]">{f.reason}</td>
                                <td className="px-3 py-2 text-xs text-slate-500">{f.requested_by || '—'}<span className="block">{fmtWhen(f.requested_at)}</span></td>
                                <td className="px-3 py-2 text-xs">{f.status === 'REQUESTED' ? <span className="font-bold text-amber-700">to approve</span> : f.status === 'REJECTED' ? <span className="text-rose-700">rejected — {f.decision_note}</span> : f.applied_at ? <span className="text-emerald-700">entered by {f.applied_by}</span> : <span className="font-bold text-indigo-700">approved — enter in HR software</span>}</td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">{data.may_hr && f.status === 'REQUESTED' && <><button type="button" onClick={() => act(() => hrApi.decideFix(f.id, true), 'Approved — enter it in the HR software.')} className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg" title="Approve" aria-label="Approve"><CheckCircle2 size={18} /></button><button type="button" onClick={() => setRejecting(f)} className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-lg" title="Reject" aria-label="Reject"><XCircle size={18} /></button></>}
                                    {data.may_hr && f.status === 'APPROVED' && !f.applied_at && <button type="button" onClick={() => act(() => hrApi.enteredFix(f.id), 'Marked entered in the HR software.')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"><ClipboardCheck size={14} /> Entered</button>}</td>
                            </tr>
                        ))}
                        {!data.list.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">Nothing here.</td></tr>}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={8}>{data.totals.total} fixes · {data.totals.requested} to approve · {data.totals.to_enter} to enter in the HR software</td></tr></tfoot>
                </table>
            </div>
        )}
        {rejecting && <RejectModal fix={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); onFlash('Rejected.'); load(); }} />}
    </>);
}
function RejectModal({ fix, onClose, onDone }) {
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { await hrApi.decideFix(fix.id, false, note); onDone(); } catch (err) { setError(apiError(err, 'Failed.')); setBusy(false); } };
    return (
        <Modal title={`Reject — ${fix.name}, ${fmtDate(fix.work_date)}`} onClose={onClose}>
            <div className="space-y-3 w-[min(440px,86vw)]">
                <input className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="why — was on leave, not seen on the line…" autoFocus maxLength={300} />
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !note.trim()}>Reject</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function SettingsModal({ onClose, onSaved }) {
    const [f, setF] = useState(null);
    const [holiday, setHoliday] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { hrApi.settings().then(r => setF({ ...r.data, checkin_text: r.data.checkin_days.join(', ') })).catch(err => setError(apiError(err, 'Failed to load.'))); }, []);
    const save = async () => {
        setBusy(true); setError('');
        try { await hrApi.saveSettings({ weekly_off_dow: Number(f.weekly_off_dow), holidays: f.holidays, visit_after_days: Number(f.visit_after_days), left_after_days: Number(f.left_after_days), checkin_days: f.checkin_text.split(/[,\s]+/).filter(Boolean).map(Number) }); onSaved(); }
        catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    return (
        <Modal title="HR settings" onClose={onClose}>
            <div className="space-y-3 w-[min(520px,88vw)]">
                {!f ? (error ? <ErrorBox text={error} /> : <Loading />) : (<>
                    <div className="grid grid-cols-3 gap-3">
                        <Field label="Weekly off"><select className={inputCls} value={f.weekly_off_dow} onChange={e => setF({ ...f, weekly_off_dow: e.target.value })}>{DOW.map((d, i) => <option key={i} value={i}>{d}</option>)}</select></Field>
                        <Field label="Visit after" hint="working days absent"><input type="number" min="1" className={inputCls} value={f.visit_after_days} onChange={e => setF({ ...f, visit_after_days: e.target.value })} /></Field>
                        <Field label="Treat as left after" hint="working days absent"><input type="number" min="2" className={inputCls} value={f.left_after_days} onChange={e => setF({ ...f, left_after_days: e.target.value })} /></Field>
                    </div>
                    <Field label="Joiner check-ins on days" hint="after joining, comma separated"><input className={inputCls} value={f.checkin_text} onChange={e => setF({ ...f, checkin_text: e.target.value })} /></Field>
                    <Field label="Holidays" hint="not counted as absent days">
                        <div className="flex flex-wrap gap-1.5 mb-2">{f.holidays.map(h => <span key={h} className="inline-flex items-center gap-1 text-xs bg-slate-100 rounded px-2 py-1">{fmtDate(h)}<button type="button" onClick={() => setF({ ...f, holidays: f.holidays.filter(x => x !== h) })} className="text-rose-700 font-bold">×</button></span>)}{!f.holidays.length && <span className="text-xs text-slate-400">none</span>}</div>
                        <div className="flex gap-2"><input type="date" className={inputCls} value={holiday} onChange={e => setHoliday(e.target.value)} /><SecondaryButton onClick={() => { if (holiday && !f.holidays.includes(holiday)) setF({ ...f, holidays: [...f.holidays, holiday].sort() }); setHoliday(''); }}>Add</SecondaryButton></div>
                    </Field>
                    <ErrorBox text={error} />
                    <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy}>Save</PrimaryButton></div>
                </>)}
            </div>
        </Modal>
    );
}

// From–to with quick picks. Dates are YYYY-MM-DD strings (IST day, as the server).
const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
const shift = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return ymd(x); };
function quickRanges(today) {
    if (!today) return [];
    const t = new Date(`${today}T00:00:00`);
    const lastEnd = ymd(new Date(t.getFullYear(), t.getMonth(), 0));
    return [['Today', today, today], ['Last 7 days', shift(today, -6), today], ['Last 30 days', shift(today, -29), today], ['This month', `${today.slice(0, 7)}-01`, today], ['Last month', `${lastEnd.slice(0, 7)}-01`, lastEnd]];
}
function DateRange({ from, to, max, onChange, quick = false }) {
    const cls = 'px-2 py-1 text-sm border border-slate-300 rounded-lg bg-white';
    return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
            <input type="date" className={cls} value={from} max={to || max} onChange={e => e.target.value && onChange(e.target.value, to)} aria-label="From" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" className={cls} value={to} min={from} max={max} onChange={e => e.target.value && onChange(from, e.target.value)} aria-label="To" />
            {quick && quickRanges(max).map(([l, f, t]) => <button key={l} type="button" onClick={() => onChange(f, t)} className={`px-2 py-1 rounded-lg text-xs font-bold border ${from === f && to === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
        </span>
    );
}

const VIEWS = [['days', 'By day'], ['people', 'By person'], ['lines', 'By line'], ['quits', 'Has quit'], ['away', 'Away long'], ['calls', 'Call log']];
const pctTxt = (v) => (v == null ? '—' : `${v}%`);
const wd = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' });
const Th = ({ children, right }) => <th className={`px-2.5 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Td = ({ children, right, cls = '' }) => <td className={`px-2.5 py-1.5 ${right ? 'text-right tabular-nums' : ''} ${cls}`}>{children}</td>;
const STATUS = { ON_ROLL: ['on roll', 'text-emerald-700'], INACTIVE: ['inactive', 'text-slate-500'], LEFT: ['left', 'text-rose-700'] };

const QUIT_STATUS = { TO_REPORT: ['Report to HR', 'bg-rose-100 text-rose-800'], EXIT_RECORDED: ['Exit recorded', 'bg-emerald-100 text-emerald-800'], INACTIVE: ['Inactive in HR software', 'bg-slate-100 text-slate-600'] };

// The desk over a period: what happened to every absent person-day — called that day, covered by an earlier call (expected
// back still to come), has quit, past the "treat as left" limit with no exit recorded, or nobody called.
function Report({ today, params, setParams, lists, onPerson, onDay }) {
    // opens on today (owner, 2 Jan 2027)
    const to = params.get('to') || today;
    const from = params.get('from') || to;
    const view = params.get('view') || 'days';
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [q, setQ] = useState('');
    const [line, setLine] = useState('');
    const [only, setOnly] = useState('');
    const [outcome, setOutcome] = useState('');
    const [withGone, setWithGone] = useState(false);   // has quit: also those already off the roll
    const [withCarried, setWithCarried] = useState(true);   // the call log fills each carried day with the last call (owner, 1 Dec 2026)
    const setP = (patch) => { const p = Object.fromEntries(params.entries()); for (const [k, v] of Object.entries(patch)) { if (v) p[k] = v; else delete p[k]; } setParams(p, { replace: true }); };
    useEffect(() => {
        if (!from || !to) return;
        setData(null); setError('');
        hrApi.absenceReport(from, to).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
    }, [from, to]);
    const t = data?.totals;
    // no day counted → the absence is not known yet: a dash, never a zero
    const none = Boolean(t) && !t.counted_days;
    const fig = (v) => (none ? '—' : v);
    const awayTxt = (p) => p.days_away ?? (p.days_since == null ? 'not known' : `over ${data.left_after_days * 4} days`);   // long gone: not counted day by day
    const pf = (p, v) => (p.days_on_roll ? v : '—');   // none of this person's days counted
    const noneTxt = t?.working_days ? 'attendance not in yet' : 'no working day here';
    const callsOn = useMemo(() => (data?.calls || []).reduce((m, c) => ({ ...m, [c.work_date]: (m[c.work_date] || 0) + 1 }), {}), [data]);
    // the cards count people, and always the people their list shows (owner, 2 Jan 2027); days go in the small text
    const hit = (p, k) => (k === 'contacted' ? p.called + p.covered : p[k]) > 0;
    const nPeople = (k) => (data?.people || []).filter(p => hit(p, k)).length;
    const dayTxt = (n) => `${n} absent day${n === 1 ? '' : 's'}`;
    const openList = (v) => { setQ(''); setLine(''); setP({ view: v }); };
    const openCalls = () => { setQ(''); setLine(''); setOutcome(''); setP({ view: 'calls' }); };
    const lines = useMemo(() => [...new Set([...(data?.people || []), ...(data?.quits || []), ...(data?.away || [])].map(p => p.line_name || 'No line'))].sort(), [data]);
    const people = (data?.people || []).filter(p => (!line || (p.line_name || 'No line') === line) && (!only || hit(p, only))
        && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id === q.trim()));
    const logRows = useMemo(() => [...(data?.calls || []), ...(withCarried ? data?.carried || [] : [])]
        .sort((a, b) => b.work_date.localeCompare(a.work_date) || Boolean(a.carried_from) - Boolean(b.carried_from) || (a.name || '').localeCompare(b.name || '')), [data, withCarried]);
    const calls = logRows.filter(c => (!outcome || c.outcome === outcome) && (!line || (c.line_name || 'No line') === line)
        && (!q || (c.name || '').toLowerCase().includes(q.toLowerCase()) || c.employee_id === q.trim()));
    const quits = (data?.quits || []).filter(p => (withGone || p.status === 'TO_REPORT') && (!line || (p.line_name || 'No line') === line) && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id === q.trim()));
    const away = (data?.away || []).filter(p => (!line || (p.line_name || 'No line') === line) && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id === q.trim()));
    const toReport = (data?.quits || []).filter(p => p.status === 'TO_REPORT').length;
    const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
    const download = () => {
        const wb = XLSX.utils.book_new();
        const add = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
        add('Summary', [
            ['Period', `${data.from} to ${data.to}`], ['Working days', t.working_days], ['Days counted (attendance in)', t.counted_days], ['Days not counted (attendance not in)', t.no_data_days],
            ['People absent', fig(nPeople('days_absent'))], ['People called or carried', fig(nPeople('contacted'))], ['People nobody called (at least one day)', fig(nPeople('not_called'))], ['Now: has quit, to report to HR (people)', toReport], [`Now: away ${data.left_after_days}+ working days, no exit (people)`, data.away.length],
            ['Days on the roll', fig(t.on_roll)], ['Days present', fig(t.present)], ['Days absent', fig(t.absent)], ['Attendance % (whole roll)', t.attendance_pct],
            ['Attendance % (working roll: without has quit / past the limit)', t.attendance_working_pct], ['Absent days — called that day', fig(t.called)], ['Absent days — carried (an earlier call, expected back still to come)', fig(t.covered)],
            ['Absent days — has quit, exit not recorded', fig(t.quit)], [`Absent days — past ${data.left_after_days} working days, exit not recorded`, fig(t.past_limit)], ['Absent days — nobody called', fig(t.not_called)],
            ['Calls recorded', t.calls], ...data.outcomes.map(o => [`Calls — ${o.label}`, o.calls]),
        ].map(([k, v]) => ({ Item: k, Value: v })));
        add('By day', [...data.days.map(d => ({ Date: d.date, Day: wd(d.date), 'Attendance in': d.no_data ? `no (${d.punched} punched)` : 'yes', 'Calls recorded': callsOn[d.date] || 0, ...(d.no_data ? {} : { 'On roll': d.on_roll, Present: d.present, Absent: d.absent, Called: d.called, Carried: d.covered, 'Has quit': d.quit, 'Past limit': d.past_limit, 'Not called': d.not_called }), 'Attendance %': d.attendance_pct, 'Working attendance %': d.attendance_working_pct })),
            { Date: 'Total', 'Calls recorded': sum(data.days.map(d => ({ n: callsOn[d.date] })), 'n'), ...(none ? {} : { 'On roll': t.on_roll, Present: t.present, Absent: t.absent, Called: t.called, Carried: t.covered, 'Has quit': t.quit, 'Past limit': t.past_limit, 'Not called': t.not_called }), 'Attendance %': t.attendance_pct, 'Working attendance %': t.attendance_working_pct }]);
        add('By person', data.people.map(p => ({ 'Employee no.': Number(p.id), Name: p.name, Line: p.line_name || '', Mobile: p.mobile_no || '', 'Days on roll': p.days_on_roll, 'Days absent': p.days_absent, 'Absence %': p.absence_pct, Spells: p.spells, 'Longest spell': p.longest, Called: p.called, Carried: p.covered, 'Has quit': p.quit, 'Past limit': p.past_limit, 'Not called': p.not_called, Calls: Object.values(p.outcomes).reduce((a, b) => a + b, 0), 'Last call': p.last_call ? `${p.last_call.label} (${p.last_call.work_date})` : '', 'Last note': p.last_call?.note || '', 'Last punch': p.last_punch || '', Status: STATUS[p.status][0] + (p.exit_day ? ` ${p.exit_day}` : '') })));
        add('By line', [...data.lines.map(l => ({ Line: l.line, People: l.people, 'Person-days': l.on_roll, Present: l.present, Absent: l.absent, 'Absence %': l.absence_pct, 'Working absence %': l.working_absence_pct, Called: l.called, Carried: l.covered, 'Has quit': l.quit, 'Past limit': l.past_limit, 'Not called': l.not_called })),
            { Line: 'Total', People: sum(data.lines, 'people'), 'Person-days': t.on_roll, Present: t.present, Absent: t.absent, 'Absence %': t.absence_pct, Called: t.called, Carried: t.covered, 'Has quit': t.quit, 'Past limit': t.past_limit, 'Not called': t.not_called }]);
        add('Has quit', data.quits.map(p => ({ HR: QUIT_STATUS[p.status][0] + (p.exit_day ? ` ${p.exit_day}` : ''), 'Employee no.': Number(p.id), Name: p.name, Designation: p.designation || '', Line: p.line_name || '', Mobile: p.mobile_no || '', 'Last worked': p.last_worked || '', 'Said has quit on': p.said_on, Note: p.note || '', 'Called by': p.called_by || '', 'Later call': p.later ? `${p.later.label} (${p.later.work_date})${p.later.note ? ` — ${p.later.note}` : ''}` : '' })));
        add(`Away ${data.left_after_days}+ days`, data.away.map(p => ({ 'Employee no.': Number(p.id), Name: p.name, Designation: p.designation || '', Line: p.line_name || '', Mobile: p.mobile_no || '', 'Last worked': p.last_worked || 'never punched', 'Working days away': awayTxt(p), 'Last call': p.last_call ? `${p.last_call.label} (${p.last_call.work_date})` : 'no call', Note: p.last_call?.note || '' })));
        add('Call log', [...data.calls, ...data.carried].sort((a, b) => b.work_date.localeCompare(a.work_date)).map(c => ({ 'Absent on': c.work_date, 'Carried from': c.carried_from || '', 'Employee no.': Number(c.employee_id), Name: c.name || '', Line: c.line_name || '', Outcome: c.label, 'Expected back': c.expected_back || '', Note: c.note || '', 'Called by': c.called_by || '', 'Called at': fmtWhen(c.called_at) })));
        XLSX.writeFile(wb, `absentee-report-${data.from}-to-${data.to}.xlsx`);
    };
    const kpi = (i, label, value, sub, tip, extra = {}) => <HrKpi i={i} label={label} value={value} sub={sub} tip={tip} {...extra} />;
    const goPeople = (k) => { setOnly(k); setQ(''); setLine(''); setP({ view: 'people' }); };
    const onP = (k) => view === 'people' && only === k;
    return (<>
        <div className="flex flex-wrap items-center gap-2 mb-3">
            <DateRange from={from} to={to} max={today} quick onChange={(f, tt) => setP({ from: f, to: tt })} />
            {data && <button type="button" onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel</button>}
        </div>
        <ErrorBox text={error} />
        {!data ? (!error && <Loading />) : (<>
            {t.no_data_days > 0 && <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900"><AlertTriangle size={16} className="shrink-0 mt-0.5" /><span><b>{t.no_data_days} working day{t.no_data_days === 1 ? '' : 's'} not counted</b> — the attendance from the HR software is not in for {t.no_data_days === 1 ? 'it' : 'them'} (import it on HR imports). Counted: {t.counted_days} of {t.working_days} working days{t.off_days ? `; ${t.off_days} weekly off / holiday days left out` : ''}.</span></div>}
            <div className="grid xl:grid-cols-[5fr_2fr] gap-3 mb-2">
                <section>
                    <h2 className="mb-1 text-xs font-bold text-slate-600">In this period</h2>
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
                        {kpi(0, 'Attendance', pctTxt(t.attendance_pct), none ? noneTxt : `working roll ${pctTxt(t.attendance_working_pct)}`, <>Of everyone on the roll, how much of the time they were present, over the {t.counted_days} days whose attendance is in.<br /><b>Working roll:</b> the same, leaving out people who have quit or are past the limit with no exit recorded — people who have in fact gone.</>)}
                        {kpi(1, 'People absent', fig(nPeople('days_absent')), none ? noneTxt : dayTxt(t.absent), <>People absent at least once, {t.avg_absent_per_day ?? '—'} a day on average. Away 3 days = 1 person, 3 absent days. Click for the people.</>, { onClick: () => goPeople('days_absent'), on: onP('days_absent') })}
                        {kpi(2, 'Called / carried', fig(nPeople('contacted')), none ? noneTxt : `people · ${dayTxt(t.called + t.covered)}`, <>People with a call for an absent day, or an earlier call that still covered it (an expected-back date still to come). {pctTxt(t.call_rate_pct)} of the absent days that needed a call.<br />Someone called on one day and missed on another is on this card and on Nobody called. Click for the people.</>, { onClick: () => goPeople('contacted'), on: onP('contacted') })}
                        {kpi(3, 'Nobody called', fig(nPeople('not_called')), none ? noneTxt : `people · ${dayTxt(t.not_called)}`, <>People with at least one absent day that nobody called about and no earlier call covered. Click for the people.</>, { warn: t.not_called > 0, onClick: () => goPeople('not_called'), on: onP('not_called') })}
                        {kpi(4, 'Calls recorded', t.calls, 'open the call log', <>Every call recorded for an absent day in this period, whether or not that day's attendance is in. Two calls to one person = 2. Click for the call log.</>, { onClick: openCalls, on: view === 'calls' })}
                    </div>
                </section>
                <section>
                    <h2 className="mb-1 text-xs font-bold text-slate-600">For HR to close now <span className="font-normal text-slate-500">— whatever the period</span></h2>
                    <div className="grid grid-cols-2 gap-2">
                        {kpi(5, 'Has quit', toReport, 'people to report to HR', <>Said "Has quit" when called and still on the roll. Click for the list.</>, { bad: toReport > 0, onClick: () => openList('quits'), on: view === 'quits' })}
                        {kpi(6, `Away ${data.left_after_days}+ days`, data.away.length, 'people, no exit recorded', <>Still on the roll and away {data.left_after_days} or more working days in a row{data.away_as_at ? `, up to ${fmtDate(data.away_as_at)} (the last attendance in)` : ''}. Not counted: people on the Has quit list, and people whose last call gave a date still to come. Click for the list.</>, { bad: data.away.length > 0, onClick: () => openList('away'), on: view === 'away' })}
                    </div>
                </section>
            </div>
            <p className="mb-3 text-xs text-slate-500 flex items-start gap-1"><Info size={13} className="shrink-0 mt-0.5" />Working roll leaves out people who have quit or are past the limit but are not exited yet — the absence the floor can still act on. {data.outcomes.length ? `Calls: ${data.outcomes.map(o => `${o.label} ${o.calls}`).join(' · ')}.` : ''}</p>
            <div className="flex flex-wrap items-center gap-2 mb-2">
                {VIEWS.map(([k, l]) => <button key={k} type="button" onClick={() => setP({ view: k === 'days' ? '' : k })} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${view === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{k === 'away' ? `Away ${data.left_after_days}+ days` : l}</button>)}
                {(view === 'people' || view === 'calls' || view === 'quits' || view === 'away') && <>
                    <input className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-48" value={q} onChange={e => setQ(e.target.value)} placeholder="Name or number" />
                    {lines.length > 1 && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={line} onChange={e => setLine(e.target.value)}><option value="">All lines</option>{lines.map(l => <option key={l} value={l}>{l}</option>)}</select>}
                </>}
                {view === 'people' && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={only} onChange={e => setOnly(e.target.value)}><option value="">Everyone absent or called</option><option value="days_absent">Absent</option><option value="not_called">Nobody called</option><option value="contacted">Called or carried</option><option value="called">Called</option><option value="covered">Carried</option></select>}
                {view === 'quits' && <label className="inline-flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={withGone} onChange={e => setWithGone(e.target.checked)} /> Also show already off the roll ({data.quits.length - toReport})</label>}
                {view === 'calls' && <label className="inline-flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={withCarried} onChange={e => setWithCarried(e.target.checked)} /> Fill carried days</label>}
                {view === 'calls' && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={outcome} onChange={e => setOutcome(e.target.value)}><option value="">Every outcome</option>{Object.entries(lists?.call_outcomes || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
            </div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                {view === 'days' && (<>
                    <p className="px-3 py-2 text-xs text-slate-500 border-b border-slate-100">Each row is people on that day. The total adds the days up: one person away 5 days counts 5.</p>
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Day</Th><Th right>On roll</Th><Th right>Present</Th><Th right>Absent</Th><Th right>Called</Th><Th right>Carried</Th><Th right>Has quit</Th><Th right>Past limit</Th><Th right>Not called</Th><Th right>Attendance</Th><Th right>Working roll</Th></tr></thead>
                        <tbody>{data.days.map(d => d.no_data ? (
                            <tr key={d.date} className="border-t border-slate-100 text-slate-400"><Td cls="whitespace-nowrap"><button type="button" onClick={() => onDay(d.date)} className="font-semibold hover:text-indigo-700" title="Open the desk for this day">{fmtDate(d.date)}</button> <span className="text-xs">{wd(d.date)}</span></Td><td colSpan={10} className="px-3 py-1.5 text-xs italic">attendance not in{d.punched ? ` (${d.punched} punched)` : ''} — not counted{callsOn[d.date] ? <> · <button type="button" onClick={openCalls} className="font-bold not-italic text-indigo-700 hover:underline">{callsOn[d.date]} call{callsOn[d.date] === 1 ? '' : 's'} recorded</button></> : ''}</td></tr>
                        ) : (
                            <tr key={d.date} className="border-t border-slate-100 hover:bg-slate-50">
                                <Td cls="whitespace-nowrap"><button type="button" onClick={() => onDay(d.date)} className="font-semibold hover:text-indigo-700" title="Open the desk for this day">{fmtDate(d.date)}</button> <span className="text-xs text-slate-400">{wd(d.date)}</span></Td>
                                <Td right>{d.on_roll}</Td><Td right>{d.present}</Td><Td right cls="font-bold">{d.absent}</Td><Td right>{d.called}</Td><Td right>{d.covered}</Td>
                                <Td right cls={d.quit ? 'text-rose-700' : ''}>{d.quit}</Td><Td right cls={d.past_limit ? 'text-rose-700' : ''}>{d.past_limit}</Td><Td right cls={d.not_called ? 'text-amber-700 font-bold' : ''}>{d.not_called}</Td>
                                <Td right>{pctTxt(d.attendance_pct)}</Td><Td right cls="font-bold">{pctTxt(d.attendance_working_pct)}</Td>
                            </tr>))}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><Td cls="whitespace-nowrap">{t.counted_days} day{t.counted_days === 1 ? '' : 's'} counted</Td><Td right>{fig(t.on_roll)}</Td><Td right>{fig(t.present)}</Td><Td right>{fig(t.absent)}</Td><Td right>{fig(t.called)}</Td><Td right>{fig(t.covered)}</Td><Td right>{fig(t.quit)}</Td><Td right>{fig(t.past_limit)}</Td><Td right>{fig(t.not_called)}</Td><Td right>{pctTxt(t.attendance_pct)}</Td><Td right>{pctTxt(t.attendance_working_pct)}</Td></tr></tfoot>
                    </table>
                </>)}
                {view === 'people' && (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Person</Th><Th>Line</Th><Th right>Days on roll</Th><Th right>Days absent</Th><Th right>%</Th><Th right>Spells</Th><Th right>Longest</Th><Th right>Called</Th><Th right>Carried</Th><Th right>Not called</Th><Th right>Gone, no exit</Th><Th>Last call</Th></tr></thead>
                        <tbody>{people.map(p => (
                            <tr key={p.id} className="border-t border-slate-100">
                                <Td><button type="button" onClick={() => onPerson(p.id)} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{p.name}</button><span className="block text-xs text-slate-400 whitespace-nowrap">{p.id}{p.mobile_no ? ` · ${p.mobile_no}` : ''}{p.status !== 'ON_ROLL' && <b className={`ml-1 ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}{p.exit_day ? ` ${fmtDate(p.exit_day)}` : ''}</b>}</span></Td>
                                <Td cls="text-xs whitespace-nowrap">{p.line_name || '—'}</Td>
                                <Td right>{pf(p, p.days_on_roll)}</Td><Td right cls="font-bold">{pf(p, p.days_absent)}</Td><Td right>{pctTxt(p.absence_pct)}</Td><Td right>{pf(p, p.spells)}</Td><Td right>{pf(p, p.longest)}</Td>
                                <Td right>{pf(p, p.called)}</Td><Td right>{pf(p, p.covered)}</Td><Td right cls={p.not_called ? 'text-amber-700 font-bold' : ''}>{pf(p, p.not_called)}</Td><Td right cls={p.past_limit ? 'text-rose-700' : ''}>{pf(p, p.past_limit + p.quit)}</Td>
                                <Td cls="text-xs min-w-[150px] max-w-[220px]">{p.last_call ? <><b>{p.last_call.label}</b> {fmtDate(p.last_call.work_date)}{p.last_call.expected_back ? ` → back ${fmtDate(p.last_call.expected_back)}` : ''}{p.last_call.note ? <span className="block text-slate-500">{p.last_call.note}</span> : null}</> : <span className="text-slate-300">no call</span>}</Td>
                            </tr>))}
                            {!people.length && <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><Td>{people.length} people</Td><Td /><Td right>{fig(sum(people, 'days_on_roll'))}</Td><Td right>{fig(sum(people, 'days_absent'))}</Td><Td /><Td right>{fig(sum(people, 'spells'))}</Td><Td /><Td right>{fig(sum(people, 'called'))}</Td><Td right>{fig(sum(people, 'covered'))}</Td><Td right>{fig(sum(people, 'not_called'))}</Td><Td right>{fig(sum(people, 'past_limit') + sum(people, 'quit'))}</Td><Td /></tr></tfoot>
                    </table>
                )}
                {view === 'lines' && (<>
                    <p className="px-3 py-2 text-xs text-slate-500 border-b border-slate-100">Counted in days, not people: one person away 5 days counts 5.</p>
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Line / department</Th><Th right>People</Th><Th right>Days on roll</Th><Th right>Days present</Th><Th right>Days absent</Th><Th right>Absence</Th><Th right>Working roll</Th><Th right>Called</Th><Th right>Carried</Th><Th right>Has quit</Th><Th right>Past limit</Th><Th right>Not called</Th></tr></thead>
                        <tbody>{data.lines.map(l => (
                            <tr key={l.line} className="border-t border-slate-100">
                                <Td><button type="button" onClick={() => { setLine(l.line); setOnly(''); setP({ view: 'people' }); }} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{l.line}</button></Td>
                                <Td right>{l.people}</Td><Td right>{l.on_roll}</Td><Td right>{l.present}</Td><Td right cls="font-bold">{l.absent}</Td><Td right>{pctTxt(l.absence_pct)}</Td><Td right cls="font-bold">{pctTxt(l.working_absence_pct)}</Td>
                                <Td right>{l.called}</Td><Td right>{l.covered}</Td><Td right cls={l.quit ? 'text-rose-700' : ''}>{l.quit}</Td><Td right cls={l.past_limit ? 'text-rose-700' : ''}>{l.past_limit}</Td><Td right cls={l.not_called ? 'text-amber-700 font-bold' : ''}>{l.not_called}</Td>
                            </tr>))}
                            {!data.lines.length && <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-400">{none ? `Nothing to count — ${noneTxt}.` : 'Nobody here.'}</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><Td>{data.lines.length} lines</Td><Td right>{sum(data.lines, 'people')}</Td><Td right>{fig(t.on_roll)}</Td><Td right>{fig(t.present)}</Td><Td right>{fig(t.absent)}</Td><Td right>{pctTxt(t.absence_pct)}</Td><Td right>{pctTxt(t.working_roll ? Math.round((t.absent - t.quit - t.past_limit) / t.working_roll * 1000) / 10 : null)}</Td><Td right>{fig(t.called)}</Td><Td right>{fig(t.covered)}</Td><Td right>{fig(t.quit)}</Td><Td right>{fig(t.past_limit)}</Td><Td right>{fig(t.not_called)}</Td></tr></tfoot>
                    </table>
                </>)}
                {view === 'quits' && (<>
                    <p className="px-3 py-2 text-xs text-slate-500 border-b border-slate-100"><b className="text-slate-700">Report to HR</b> = said "Has quit" when called and is still on the roll; listed whatever the period, until HR records the exit. People already off the roll can be added above, for calls in this period. Anyone who came back, or gave another reason on a later call, is left out.</p>
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Person</Th><Th>Mobile</Th><Th>Line</Th><Th>Last worked</Th><Th>Said has quit</Th><Th>What they said</Th><Th>Later call</Th><Th>HR</Th></tr></thead>
                        <tbody>{quits.map(p => (
                            <tr key={p.id} className="border-t border-slate-100">
                                <Td><button type="button" onClick={() => onPerson(p.id)} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{p.name}</button><span className="block text-xs text-slate-400 whitespace-nowrap">{p.id}{p.designation ? ` · ${p.designation}` : ''}</span></Td>
                                <Td cls="whitespace-nowrap tabular-nums">{p.mobile_no || '—'}</Td>
                                <Td cls="text-xs whitespace-nowrap">{p.line_name || '—'}</Td>
                                <Td cls="whitespace-nowrap">{p.last_worked ? fmtDate(p.last_worked) : 'never punched'}</Td>
                                <Td cls="whitespace-nowrap">{fmtDate(p.said_on)}<span className="block text-xs text-slate-500">{p.called_by || '—'}</span></Td>
                                <Td cls="text-slate-600 max-w-[260px]">{p.note || '—'}</Td>
                                <Td cls="text-xs">{p.later ? <><b>{p.later.label}</b> {fmtDate(p.later.work_date)}{p.later.note ? <span className="block text-slate-500">{p.later.note}</span> : null}</> : '—'}</Td>
                                <Td cls="whitespace-nowrap"><span className={`inline-block rounded px-2 py-0.5 text-xs font-bold ${QUIT_STATUS[p.status][1]}`}>{QUIT_STATUS[p.status][0]}{p.exit_day ? ` · last day ${fmtDate(p.exit_day)}` : ''}</span></Td>
                            </tr>))}
                            {!quits.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">Nobody to report.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={8}>{quits.length} {quits.length === 1 ? 'person' : 'people'} · {quits.filter(p => p.status === 'TO_REPORT').length} to report to HR{withGone ? ` · ${quits.filter(p => p.status !== 'TO_REPORT').length} already off the roll` : ''}</td></tr></tfoot>
                    </table>
                </>)}
                {view === 'away' && (<>
                    <p className="px-3 py-2 text-xs text-slate-500 border-b border-slate-100">Still on the roll and away <b className="text-slate-700">{data.left_after_days} or more working days</b> in a row{data.away_as_at ? `, up to ${fmtDate(data.away_as_at)} (the last attendance in)` : ''}, whatever the period above. HR: confirm and record the exit (open the person). Left out: people on the Has quit list, and people whose last call gave a date still to come.</p>
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Person</Th><Th>Mobile</Th><Th>Line</Th><Th>Last worked</Th><Th right>Working days away</Th><Th>Last call</Th></tr></thead>
                        <tbody>{away.map(p => (
                            <tr key={p.id} className="border-t border-slate-100">
                                <Td><button type="button" onClick={() => onPerson(p.id)} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{p.name}</button><span className="block text-xs text-slate-400 whitespace-nowrap">{p.id}{p.designation ? ` · ${p.designation}` : ''}</span></Td>
                                <Td cls="whitespace-nowrap tabular-nums">{p.mobile_no || '—'}</Td>
                                <Td cls="text-xs whitespace-nowrap">{p.line_name || '—'}</Td>
                                <Td cls="whitespace-nowrap">{p.last_worked ? fmtDate(p.last_worked) : <>never punched{p.joining_date ? <span className="block text-xs text-slate-500">joined {fmtDate(p.joining_date)}</span> : null}</>}</Td>
                                <Td right cls="font-bold">{awayTxt(p)}</Td>
                                <Td cls="text-xs max-w-[280px]">{p.last_call ? <><b>{p.last_call.label}</b> {fmtDate(p.last_call.work_date)}{p.last_call.expected_back ? ` → back ${fmtDate(p.last_call.expected_back)}` : ''}<span className="block text-slate-500">{[p.last_call.note, p.last_call.called_by].filter(Boolean).join(' · ')}</span></> : 'no call'}</Td>
                            </tr>))}
                            {!away.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={6}>{away.length} {away.length === 1 ? 'person' : 'people'} · {away.filter(p => !p.last_call).length} with no call</td></tr></tfoot>
                    </table>
                </>)}
                {view === 'calls' && (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Absent on</Th><Th>Person</Th><Th>Line</Th><Th>Outcome</Th><Th>Expected back</Th><Th>Note</Th><Th>Called by</Th></tr></thead>
                        <tbody>{calls.map(c => (
                            <tr key={c.id} className={`border-t border-slate-100 ${c.carried_from ? 'bg-emerald-50/40' : ''}`}>
                                <Td cls="whitespace-nowrap">{fmtDate(c.work_date)}{c.carried_from && <span className="block text-[11px] font-bold text-emerald-700">carried from {fmtDate(c.carried_from)}</span>}</Td>
                                <Td><button type="button" onClick={() => onPerson(c.employee_id)} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{c.name || `#${c.employee_id}`}</button> <span className="text-xs text-slate-400">{c.employee_id}</span></Td>
                                <Td cls="text-xs whitespace-nowrap">{c.line_name || '—'}</Td>
                                <Td cls={`font-bold ${c.outcome === 'QUIT' ? 'text-rose-700' : ''}`}>{c.label}</Td>
                                <Td cls="whitespace-nowrap">{c.expected_back ? fmtDate(c.expected_back) : '—'}</Td>
                                <Td cls="text-slate-600 max-w-[260px]">{c.note || '—'}</Td>
                                <Td cls="text-xs text-slate-500">{c.called_by || '—'}<span className="block">{fmtWhen(c.called_at)}</span></Td>
                            </tr>))}
                            {!calls.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">No calls recorded in this period.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={7}>{calls.filter(c => !c.carried_from).length} call{calls.filter(c => !c.carried_from).length === 1 ? '' : 's'}{calls.some(c => c.carried_from) ? ` + ${calls.filter(c => c.carried_from).length} carried day${calls.filter(c => c.carried_from).length === 1 ? '' : 's'}` : ''} · {new Set(calls.map(c => c.employee_id)).size} {new Set(calls.map(c => c.employee_id)).size === 1 ? 'person' : 'people'}{calls.length ? ` · ${Object.entries(calls.reduce((m, c) => ({ ...m, [c.label]: (m[c.label] || 0) + 1 }), {})).map(([l, n]) => `${l} ${n}`).join(' · ')}` : ''}</td></tr></tfoot>
                    </table>
                )}
            </div>
        </>)}
    </>);
}

