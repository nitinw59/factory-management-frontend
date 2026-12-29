// Absentee desk (30 Nov 2026, migration 100; HR phase A): who is absent today, how many working days, what they said when
// called — call every absent person the same day; past the visit days → a supervisor visits; past the limit (or "has quit")
// → treat as left and record the exit. Missed punches are put right here: the supervisor asks, HR approves, then enters it in
// the HR software (payroll and the biometric devices stay there). A supervisor sees the people of their own lines; HR,
// the production manager and the floor in-charge everyone. Tablet-friendly: one card per person, big outcome buttons.
// Report (1 Dec 2026): the desk over a period — per day, per person, per line, the call log; Excel. Punch fixes by period.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { PhoneCall, AlertTriangle, CheckCircle2, XCircle, ClipboardCheck, Settings2, Download, UserX, Info } from 'lucide-react';
import Modal from '../../shared/Modal';
import { hrApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { PersonPanel, ExitModal, useHrLists, fmtDate, fmtWhen, HrKpi } from './hrShared';

const TABS = [['', 'Absent'], ['missed', 'Missed punches'], ['fixes', 'Punch fixes'], ['report', 'Report']];
const LEVEL = { LEFT: ['Treat as left', 'bg-rose-600 text-white'], VISIT: ['Visit', 'bg-amber-500 text-white'], CALL: ['Call', 'bg-slate-200 text-slate-700'] };
const OUT_BTN = { COMING: 'bg-emerald-600 hover:bg-emerald-700', SICK: 'bg-sky-600 hover:bg-sky-700', LEAVE: 'bg-indigo-600 hover:bg-indigo-700', FAMILY: 'bg-violet-600 hover:bg-violet-700', QUIT: 'bg-rose-600 hover:bg-rose-700', NOT_REACHABLE: 'bg-slate-600 hover:bg-slate-700', WRONG_NUMBER: 'bg-slate-500 hover:bg-slate-600', OTHER: 'bg-slate-400 hover:bg-slate-500' };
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
    const [error, setError] = useState('');
    const carry = async (a, skip) => {
        setError('');
        try { const r = await hrApi.carry(skip ? a.carried.id : a.carry_skipped.id, skip ? { date: data.date, skip: true } : { skip: false }); onFlash(r.data.message); reload(); }
        catch (err) { setError(apiError(err, 'Failed.')); }
    };
    if (data.off) return <div className="bg-white border border-slate-200 rounded-xl px-4 py-8 text-center text-slate-500">{fmtDate(data.date)} is a {data.off} — nobody is absent.</div>;
    const t = data.totals; const feed = data.feed;
    const list = data.list.filter(a => (!line || (a.line_name || 'No line') === line) && (!filter || (filter === 'NOT_CALLED' ? !a.called_today && !a.carried && a.level !== 'LEFT' : a.level === filter)));
    return (<>
        {feed.punched === 0 && <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900"><AlertTriangle size={18} className="shrink-0 mt-0.5" /><span><b>No punches have come in for {fmtDate(data.date)} yet</b> — the attendance import from the HR software may be late, so everyone shows absent. Last punch day received: {fmtDate(feed.last_day)}{feed.last_import ? ` (imported ${feed.last_import})` : ''}.</span></div>}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
            <HrKpi i={0} label="On the roll" value={t.on_roll} sub={`${t.present} present`} tip={<>Everyone Active in the HR software's employee import, with no exit recorded in 3.0, who had joined by this day{data.may_hr ? '' : ' — on your lines'}.<br /><b>Present:</b> punched in this day, or a "worked, not punched" fix has been asked for.</>} />
            <HrKpi i={1} label="Attendance" value={t.attendance_pct == null ? '—' : `${t.attendance_pct}%`} sub={feed.punched ? `latest punch-in ${feed.latest_in || '—'}` : 'no punches yet'} tip={<>Present ÷ on the roll.<br /><b>Latest punch-in:</b> the latest punch time received for this day — it shows how fresh the attendance import from the HR software is. Before the import comes in, everyone shows absent.</>} />
            <HrKpi i={2} label="Absent" value={t.absent} sub={`${t.called} called${t.carried ? ` · ${t.carried} carried` : ''}`} tip={<>On the roll with no punch this day (weekly off and holidays are never absent days).<br /><b>Called:</b> a call outcome has been recorded for this day.<br /><b>Carried:</b> no call today, but an earlier call's expected-back date has not come yet — that call counts for today (it can be skipped on the person's card).</>} />
            <HrKpi i={3} label="Not called yet" value={t.not_called} sub="call them today" tip={<>Absent, no call recorded for this day yet, no earlier call carrying to today, and not "treat as left". Call every absent person the same day — click to show only them.</>} warn={t.not_called > 0} onClick={() => setFilter(filter === 'NOT_CALLED' ? '' : 'NOT_CALLED')} on={filter === 'NOT_CALLED'} />
            <HrKpi i={4} label="Visit" value={t.visit} tip={<>Absent {data.settings.visit_after_days} or more working days in a row (since their last punch; weekly off and holidays skipped) and no call covering it (an expected-back date still to come). A supervisor visits or calls the family. Click to show only them.</>} sub={`absent ${data.settings.visit_after_days}+ working days`} warn={t.visit > 0} onClick={() => setFilter(filter === 'VISIT' ? '' : 'VISIT')} on={filter === 'VISIT'} />
            <HrKpi i={5} label="Treat as left" value={t.left} tip={<>Absent {data.settings.left_after_days} or more working days and not covered by a call — or they said they have quit. HR records the exit with the reason (button on the card); they then drop off the roll. Click to show only them.</>} sub={`${data.settings.left_after_days}+ days, or has quit`} bad={t.left > 0} onClick={() => setFilter(filter === 'LEFT' ? '' : 'LEFT')} on={filter === 'LEFT'} />
        </div>
        <ErrorBox text={error} />
        {data.by_line.length > 1 && <div className="flex flex-wrap gap-1.5 mb-3">{[{ line: '', n: data.list.length }, ...data.by_line].map(x => <button key={x.line || 'all'} type="button" onClick={() => setLine(x.line)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${line === x.line ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{x.line || 'All lines'} · {x.n}</button>)}</div>}
        <div className="space-y-2">
            {list.map(a => (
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
            ))}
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
    return [['Last 7 days', shift(today, -6), today], ['Last 30 days', shift(today, -29), today], ['This month', `${today.slice(0, 7)}-01`, today], ['Last month', `${lastEnd.slice(0, 7)}-01`, lastEnd]];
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

const VIEWS = [['days', 'By day'], ['people', 'By person'], ['lines', 'By line'], ['calls', 'Call log']];
const pctTxt = (v) => (v == null ? '—' : `${v}%`);
const wd = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' });
const Th = ({ children, right }) => <th className={`px-2.5 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Td = ({ children, right, cls = '' }) => <td className={`px-2.5 py-1.5 ${right ? 'text-right tabular-nums' : ''} ${cls}`}>{children}</td>;
const STATUS = { ON_ROLL: ['on roll', 'text-emerald-700'], INACTIVE: ['inactive', 'text-slate-500'], LEFT: ['left', 'text-rose-700'] };

// The desk over a period: what happened to every absent person-day — called that day, covered by an earlier call (expected
// back still to come), has quit, past the "treat as left" limit with no exit recorded, or nobody called.
function Report({ today, params, setParams, lists, onPerson, onDay }) {
    const from = params.get('from') || (today ? `${today.slice(0, 7)}-01` : '');
    const to = params.get('to') || today;
    const view = params.get('view') || 'days';
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [q, setQ] = useState('');
    const [line, setLine] = useState('');
    const [only, setOnly] = useState('');
    const [outcome, setOutcome] = useState('');
    const [withCarried, setWithCarried] = useState(true);   // the call log fills each carried day with the last call (owner, 1 Dec 2026)
    const setP = (patch) => { const p = Object.fromEntries(params.entries()); for (const [k, v] of Object.entries(patch)) { if (v) p[k] = v; else delete p[k]; } setParams(p, { replace: true }); };
    useEffect(() => {
        if (!from || !to) return;
        setData(null); setError('');
        hrApi.absenceReport(from, to).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
    }, [from, to]);
    const t = data?.totals;
    const lines = useMemo(() => [...new Set((data?.people || []).map(p => p.line_name || 'No line'))].sort(), [data]);
    const people = (data?.people || []).filter(p => (!line || (p.line_name || 'No line') === line) && (!only || p[only] > 0)
        && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.id === q.trim()));
    const logRows = useMemo(() => [...(data?.calls || []), ...(withCarried ? data?.carried || [] : [])]
        .sort((a, b) => b.work_date.localeCompare(a.work_date) || Boolean(a.carried_from) - Boolean(b.carried_from) || (a.name || '').localeCompare(b.name || '')), [data, withCarried]);
    const calls = logRows.filter(c => (!outcome || c.outcome === outcome) && (!line || (c.line_name || 'No line') === line)
        && (!q || (c.name || '').toLowerCase().includes(q.toLowerCase()) || c.employee_id === q.trim()));
    const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
    const download = () => {
        const wb = XLSX.utils.book_new();
        const add = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
        add('Summary', [
            ['Period', `${data.from} to ${data.to}`], ['Working days', t.working_days], ['Days counted (attendance in)', t.counted_days], ['Days not counted (attendance not in)', t.no_data_days],
            ['Person-days on the roll', t.on_roll], ['Present', t.present], ['Absent', t.absent], ['Attendance % (whole roll)', t.attendance_pct],
            ['Attendance % (working roll: without has quit / past the limit)', t.attendance_working_pct], ['Absent — called that day', t.called], ['Absent — carried (an earlier call, expected back still to come)', t.covered],
            ['Absent — has quit, exit not recorded', t.quit], [`Absent — past ${data.left_after_days} working days, exit not recorded`, t.past_limit], ['Absent — nobody called', t.not_called],
            ['Calls recorded', t.calls], ...data.outcomes.map(o => [`Calls — ${o.label}`, o.calls]),
        ].map(([k, v]) => ({ Item: k, Value: v })));
        add('By day', [...data.days.map(d => ({ Date: d.date, Day: wd(d.date), 'Attendance in': d.no_data ? `no (${d.punched} punched)` : 'yes', 'On roll': d.on_roll, Present: d.present, Absent: d.absent, Called: d.called, Carried: d.covered, 'Has quit': d.quit, 'Past limit': d.past_limit, 'Not called': d.not_called, 'Attendance %': d.attendance_pct, 'Working attendance %': d.attendance_working_pct })),
            { Date: 'Total', 'On roll': t.on_roll, Present: t.present, Absent: t.absent, Called: t.called, Carried: t.covered, 'Has quit': t.quit, 'Past limit': t.past_limit, 'Not called': t.not_called, 'Attendance %': t.attendance_pct, 'Working attendance %': t.attendance_working_pct }]);
        add('By person', data.people.map(p => ({ 'Employee no.': Number(p.id), Name: p.name, Line: p.line_name || '', Mobile: p.mobile_no || '', 'Days on roll': p.days_on_roll, 'Days absent': p.days_absent, 'Absence %': p.absence_pct, Spells: p.spells, 'Longest spell': p.longest, Called: p.called, Carried: p.covered, 'Has quit': p.quit, 'Past limit': p.past_limit, 'Not called': p.not_called, Calls: Object.values(p.outcomes).reduce((a, b) => a + b, 0), 'Last call': p.last_call ? `${p.last_call.label} (${p.last_call.work_date})` : '', 'Last note': p.last_call?.note || '', 'Last punch': p.last_punch || '', Status: STATUS[p.status][0] + (p.exit_day ? ` ${p.exit_day}` : '') })));
        add('By line', [...data.lines.map(l => ({ Line: l.line, People: l.people, 'Person-days': l.on_roll, Present: l.present, Absent: l.absent, 'Absence %': l.absence_pct, 'Working absence %': l.working_absence_pct, Called: l.called, Carried: l.covered, 'Has quit': l.quit, 'Past limit': l.past_limit, 'Not called': l.not_called })),
            { Line: 'Total', People: sum(data.lines, 'people'), 'Person-days': t.on_roll, Present: t.present, Absent: t.absent, 'Absence %': t.absence_pct, Called: t.called, Carried: t.covered, 'Has quit': t.quit, 'Past limit': t.past_limit, 'Not called': t.not_called }]);
        add('Call log', [...data.calls, ...data.carried].sort((a, b) => b.work_date.localeCompare(a.work_date)).map(c => ({ 'Absent on': c.work_date, 'Carried from': c.carried_from || '', 'Employee no.': Number(c.employee_id), Name: c.name || '', Line: c.line_name || '', Outcome: c.label, 'Expected back': c.expected_back || '', Note: c.note || '', 'Called by': c.called_by || '', 'Called at': fmtWhen(c.called_at) })));
        XLSX.writeFile(wb, `absentee-report-${data.from}-to-${data.to}.xlsx`);
    };
    const kpi = (i, label, value, sub, tip, extra = {}) => <HrKpi i={i} label={label} value={value} sub={sub} tip={tip} {...extra} />;
    const goPeople = (k) => { setOnly(only === k ? '' : k); setP({ view: 'people' }); };
    return (<>
        <div className="flex flex-wrap items-center gap-2 mb-3">
            <DateRange from={from} to={to} max={today} quick onChange={(f, tt) => setP({ from: f, to: tt })} />
            {data && <button type="button" onClick={download} className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-indigo-700"><Download size={15} /> Excel</button>}
        </div>
        <ErrorBox text={error} />
        {!data ? (!error && <Loading />) : (<>
            {t.no_data_days > 0 && <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900"><AlertTriangle size={16} className="shrink-0 mt-0.5" /><span><b>{t.no_data_days} working day{t.no_data_days === 1 ? '' : 's'} not counted</b> — the attendance from the HR software is not in for {t.no_data_days === 1 ? 'it' : 'them'} (import it on HR imports). Counted: {t.counted_days} of {t.working_days} working days{t.off_days ? `; ${t.off_days} weekly off / holiday days left out` : ''}.</span></div>}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-2">
                {kpi(0, 'Attendance', pctTxt(t.attendance_pct), `working roll ${pctTxt(t.attendance_working_pct)}`, <>Present person-days ÷ person-days on the roll, over the {t.counted_days} days whose attendance is in.<br /><b>Working roll:</b> the same, leaving out the days of people who have quit or are past the limit with no exit recorded — people who have in fact gone. That is the absence the floor can still act on.</>)}
                {kpi(1, 'Absent person-days', t.absent, `${t.avg_absent_per_day ?? '—'} a day · ${t.people_absent} people`, <>One person absent on one working day = 1. Average a day over the counted days, and how many different people were absent at least once.</>)}
                {kpi(2, 'Called / carried', t.called + t.covered, `${pctTxt(t.call_rate_pct)} of the absences to call`, <><b>Called:</b> a call recorded for that absent day.<br /><b>Carried:</b> no call that day, but an earlier call gave an expected-back date that had not come yet (sick till Friday) — that call counts, and the Call log shows it on each such day. A skipped carry does not count.<br />% of the absent days that needed a call (not counting has quit / past the limit). Click for the people.</>, { onClick: () => goPeople('called'), on: only === 'called' })}
                {kpi(3, 'Nobody called', t.not_called, 'person-days missed', <>Absent days with no call that day and no earlier call carrying to them — follow-ups that were missed. Click for the people.</>, { warn: t.not_called > 0, onClick: () => goPeople('not_called'), on: only === 'not_called' })}
                {kpi(4, 'Has quit — no exit', t.quit, 'person-days; record the exits', <>Absent days of people whose call said "Has quit", while HR has not recorded the exit yet. Record their exits (Exits) so they leave the roll. Click for the people.</>, { bad: t.quit > 0, onClick: () => goPeople('quit'), on: only === 'quit' })}
                {kpi(5, 'Past the limit — no exit', t.past_limit, `absent ${data.left_after_days}+ working days`, <>Absent days of people away {data.left_after_days} or more working days in a row (counting only days whose attendance is in), with no call carrying to it and no exit recorded — almost always people who have left. Record their exits. Click for the people.</>, { bad: t.past_limit > 0, onClick: () => goPeople('past_limit'), on: only === 'past_limit' })}
            </div>
            <p className="mb-3 text-xs text-slate-500 flex items-start gap-1"><Info size={13} className="shrink-0 mt-0.5" />Working roll leaves out people who have quit or are past the limit but are not exited yet — the absence the floor can still act on. {t.calls} call{t.calls === 1 ? '' : 's'} recorded{data.outcomes.length ? `: ${data.outcomes.map(o => `${o.label} ${o.calls}`).join(' · ')}` : ''}.</p>
            <div className="flex flex-wrap items-center gap-2 mb-2">
                {VIEWS.map(([k, l]) => <button key={k} type="button" onClick={() => setP({ view: k === 'days' ? '' : k })} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${view === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
                {(view === 'people' || view === 'calls') && <>
                    <input className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-48" value={q} onChange={e => setQ(e.target.value)} placeholder="Name or number" />
                    {lines.length > 1 && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={line} onChange={e => setLine(e.target.value)}><option value="">All lines</option>{lines.map(l => <option key={l} value={l}>{l}</option>)}</select>}
                </>}
                {view === 'people' && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={only} onChange={e => setOnly(e.target.value)}><option value="">Everyone absent</option><option value="not_called">Nobody called</option><option value="called">Called</option><option value="covered">Carried</option><option value="quit">Has quit</option><option value="past_limit">Past the limit</option></select>}
                {view === 'calls' && <label className="inline-flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={withCarried} onChange={e => setWithCarried(e.target.checked)} /> Fill carried days</label>}
                {view === 'calls' && <select className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" value={outcome} onChange={e => setOutcome(e.target.value)}><option value="">Every outcome</option>{Object.entries(lists?.call_outcomes || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
            </div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                {view === 'days' && (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Day</Th><Th right>On roll</Th><Th right>Present</Th><Th right>Absent</Th><Th right>Called</Th><Th right>Carried</Th><Th right>Has quit</Th><Th right>Past limit</Th><Th right>Not called</Th><Th right>Attendance</Th><Th right>Working roll</Th></tr></thead>
                        <tbody>{data.days.map(d => d.no_data ? (
                            <tr key={d.date} className="border-t border-slate-100 text-slate-400"><Td>{fmtDate(d.date)} <span className="text-xs">{wd(d.date)}</span></Td><td colSpan={10} className="px-3 py-1.5 text-xs italic">attendance not in{d.punched ? ` (${d.punched} punched)` : ''} — not counted</td></tr>
                        ) : (
                            <tr key={d.date} className="border-t border-slate-100 hover:bg-slate-50">
                                <Td><button type="button" onClick={() => onDay(d.date)} className="font-semibold hover:text-indigo-700" title="Open the desk for this day">{fmtDate(d.date)}</button> <span className="text-xs text-slate-400">{wd(d.date)}</span></Td>
                                <Td right>{d.on_roll}</Td><Td right>{d.present}</Td><Td right cls="font-bold">{d.absent}</Td><Td right>{d.called}</Td><Td right>{d.covered}</Td>
                                <Td right cls={d.quit ? 'text-rose-700' : ''}>{d.quit}</Td><Td right cls={d.past_limit ? 'text-rose-700' : ''}>{d.past_limit}</Td><Td right cls={d.not_called ? 'text-amber-700 font-bold' : ''}>{d.not_called}</Td>
                                <Td right>{pctTxt(d.attendance_pct)}</Td><Td right cls="font-bold">{pctTxt(d.attendance_working_pct)}</Td>
                            </tr>))}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><Td>{t.counted_days} days</Td><Td right>{t.on_roll}</Td><Td right>{t.present}</Td><Td right>{t.absent}</Td><Td right>{t.called}</Td><Td right>{t.covered}</Td><Td right>{t.quit}</Td><Td right>{t.past_limit}</Td><Td right>{t.not_called}</Td><Td right>{pctTxt(t.attendance_pct)}</Td><Td right>{pctTxt(t.attendance_working_pct)}</Td></tr></tfoot>
                    </table>
                )}
                {view === 'people' && (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Person</Th><Th>Line</Th><Th right>On roll</Th><Th right>Absent</Th><Th right>%</Th><Th right>Spells</Th><Th right>Longest</Th><Th right>Called</Th><Th right>Carried</Th><Th right>Not called</Th><Th right>Gone, no exit</Th><Th>Last call</Th></tr></thead>
                        <tbody>{people.map(p => (
                            <tr key={p.id} className="border-t border-slate-100">
                                <Td><button type="button" onClick={() => onPerson(p.id)} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{p.name}</button><span className="block text-xs text-slate-400 whitespace-nowrap">{p.id}{p.mobile_no ? ` · ${p.mobile_no}` : ''}{p.status !== 'ON_ROLL' && <b className={`ml-1 ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}{p.exit_day ? ` ${fmtDate(p.exit_day)}` : ''}</b>}</span></Td>
                                <Td cls="text-xs whitespace-nowrap">{p.line_name || '—'}</Td>
                                <Td right>{p.days_on_roll}</Td><Td right cls="font-bold">{p.days_absent}</Td><Td right>{pctTxt(p.absence_pct)}</Td><Td right>{p.spells}</Td><Td right>{p.longest}</Td>
                                <Td right>{p.called}</Td><Td right>{p.covered}</Td><Td right cls={p.not_called ? 'text-amber-700 font-bold' : ''}>{p.not_called}</Td><Td right cls={p.past_limit ? 'text-rose-700' : ''}>{p.past_limit + p.quit}</Td>
                                <Td cls="text-xs min-w-[150px] max-w-[220px]">{p.last_call ? <><b>{p.last_call.label}</b> {fmtDate(p.last_call.work_date)}{p.last_call.expected_back ? ` → back ${fmtDate(p.last_call.expected_back)}` : ''}{p.last_call.note ? <span className="block text-slate-500">{p.last_call.note}</span> : null}</> : <span className="text-slate-300">no call</span>}</Td>
                            </tr>))}
                            {!people.length && <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><Td>{people.length} people</Td><Td /><Td right>{sum(people, 'days_on_roll')}</Td><Td right>{sum(people, 'days_absent')}</Td><Td /><Td right>{sum(people, 'spells')}</Td><Td /><Td right>{sum(people, 'called')}</Td><Td right>{sum(people, 'covered')}</Td><Td right>{sum(people, 'not_called')}</Td><Td right>{sum(people, 'past_limit') + sum(people, 'quit')}</Td><Td /></tr></tfoot>
                    </table>
                )}
                {view === 'lines' && (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr><Th>Line / department</Th><Th right>People</Th><Th right>Person-days</Th><Th right>Present</Th><Th right>Absent</Th><Th right>Absence</Th><Th right>Working roll</Th><Th right>Called</Th><Th right>Carried</Th><Th right>Has quit</Th><Th right>Past limit</Th><Th right>Not called</Th></tr></thead>
                        <tbody>{data.lines.map(l => (
                            <tr key={l.line} className="border-t border-slate-100">
                                <Td><button type="button" onClick={() => { setLine(l.line); setOnly(''); setP({ view: 'people' }); }} className="font-semibold text-left whitespace-nowrap hover:text-indigo-700">{l.line}</button></Td>
                                <Td right>{l.people}</Td><Td right>{l.on_roll}</Td><Td right>{l.present}</Td><Td right cls="font-bold">{l.absent}</Td><Td right>{pctTxt(l.absence_pct)}</Td><Td right cls="font-bold">{pctTxt(l.working_absence_pct)}</Td>
                                <Td right>{l.called}</Td><Td right>{l.covered}</Td><Td right cls={l.quit ? 'text-rose-700' : ''}>{l.quit}</Td><Td right cls={l.past_limit ? 'text-rose-700' : ''}>{l.past_limit}</Td><Td right cls={l.not_called ? 'text-amber-700 font-bold' : ''}>{l.not_called}</Td>
                            </tr>))}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><Td>{data.lines.length} lines</Td><Td right>{sum(data.lines, 'people')}</Td><Td right>{t.on_roll}</Td><Td right>{t.present}</Td><Td right>{t.absent}</Td><Td right>{pctTxt(t.absence_pct)}</Td><Td right>{pctTxt(t.working_roll ? Math.round((t.absent - t.quit - t.past_limit) / t.working_roll * 1000) / 10 : null)}</Td><Td right>{t.called}</Td><Td right>{t.covered}</Td><Td right>{t.quit}</Td><Td right>{t.past_limit}</Td><Td right>{t.not_called}</Td></tr></tfoot>
                    </table>
                )}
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

