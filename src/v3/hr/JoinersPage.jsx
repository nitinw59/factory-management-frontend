// New joiners (30 Nov 2026, migration 100; HR phase A): most people who leave go in their first month, so every new joiner
// gets a buddy and a check-in on day 3, 7, 15, 30, 60 and 90 — settling in fine / has a concern / may leave, with a note HR
// acts on. Survival per month's intake shows whether it is working (the deck's 30-day target). Joining date: 3.0's own, else
// the HR software's, else the first punch. A supervisor sees their own lines' joiners; HR and production everyone.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, Users } from 'lucide-react';
import Modal from '../../shared/Modal';
import { hrApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { PersonPanel, useHrLists, fmtDate, OUTCOME_TONE, DOC_LABEL, HrKpi } from './hrShared';

const TABS = [['', 'Check-ins due'], ['list', 'Joiners'], ['survival', 'Survival']];
const STATE = { DONE: 'bg-emerald-100 text-emerald-800', DUE: 'bg-amber-100 text-amber-800 font-bold', OVERDUE: 'bg-rose-100 text-rose-800 font-bold', LATER: 'bg-slate-100 text-slate-400', LEFT_BEFORE: 'bg-slate-100 text-slate-300 line-through', SKIPPED: 'bg-slate-100 text-slate-400 line-through', MISSED: 'bg-slate-100 text-slate-400' };
const BTN = { FINE: 'bg-emerald-600 hover:bg-emerald-700', CONCERN: 'bg-amber-500 hover:bg-amber-600', AT_RISK: 'bg-rose-600 hover:bg-rose-700' };

export default function JoinersPage() {
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') || '';
    const lists = useHrLists();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [person, setPerson] = useState(null);
    const [checking, setChecking] = useState(null);
    const load = useCallback(() => { hrApi.joiners(120).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, []);
    useEffect(() => { load(); }, [load]);
    const set = (k, v) => { const p = Object.fromEntries(params.entries()); if (v) p[k] = v; else delete p[k]; setParams(p, { replace: true }); };
    const t = data?.totals;
    return (
        <div>
            <PageHeader title="New joiners" subtitle="A buddy and a check-in on day 3, 7, 15, 30, 60 and 90 for everyone who joins — the first month is when most people leave." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => set('tab', k)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${tab === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}{k === '' && t?.due ? ` · ${t.due}` : ''}</button>)}
            </div>
            <ErrorBox text={error} />
            {flash && <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900"><CheckCircle2 size={16} />{flash}<button type="button" onClick={() => setFlash('')} className="ml-auto text-emerald-700 text-xs">close</button></div>}
            {!data ? (!error && <Loading />) : (<>
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
                    <HrKpi i={0} label="Joined, last 120 days" value={t.joiners} sub={`${t.on_roll} still here · ${t.left} left`}
                        tip={<>People whose joining date is in the last 120 days — the date on their HR card in 3.0, else the HR software's date of joining, else their first punch.<br /><b>Still here:</b> Active in the HR software's employee import and no exit recorded in 3.0.<br /><b>Left:</b> marked inactive by that import, or an exit recorded.<br />Someone who stopped coming but is still Active counts as still here until HR records the exit (Absentees → Treat as left).</>} />
                    <HrKpi i={1} label="Check-ins due" value={t.due} sub={`${t.overdue} overdue (3+ days late)`} warn={t.due > 0} bad={t.overdue > 0}
                        tip={<>A short talk with each new joiner on day {(data.settings.checkin_days || []).join(', ')} after joining — only for people still here.<br />Only the latest day they have reached is due; an earlier one not done is counted as missed, not due.<br /><b>Overdue:</b> more than 3 days past its day. Do them on the Due tab.</>} />
                    <HrKpi i={2} label="May leave / concern" value={t.at_risk} sub="latest check-in — act on it" bad={t.at_risk > 0}
                        tip={<>People still here whose <b>latest</b> check-in was "Has a concern" or "May leave". Talk to them, their supervisor and their buddy this week — wages, work, travel or the supervisor are the usual reasons.</>} />
                    <HrKpi i={3} label="No buddy" value={t.no_buddy} sub="joined in the last 30 days" warn={t.no_buddy > 0}
                        tip={<>People who joined in the last 30 days, are still here and have no buddy. A buddy is an experienced worker on the same line who helps them settle in the first weeks. Set it on the person's card (click their name).</>} />
                    <HrKpi i={4} label="Still here at 30 days" value={data.cohort_total.at[30] ? `${data.cohort_total.at[30].pct}%` : '—'} sub="last 6 months' intake (target 70%)"
                        tip={<>Of everyone who joined in the last 6 months and has had 30 days since joining{data.cohort_total.at[30] ? ` (${data.cohort_total.at[30].eligible} people)` : ''}, the share still working at day 30{data.cohort_total.at[30] ? ` — ${data.cohort_total.at[30].kept} people` : ''}. Someone who left before day 30 counts as lost. Target 70%. Month by month on the Survival tab.</>} />
                    <HrKpi i={5} label="Still here at 90 days" value={data.cohort_total.at[90] ? `${data.cohort_total.at[90].pct}%` : '—'} sub="last 6 months' intake"
                        tip={<>Of everyone who joined in the last 6 months and has had 90 days since joining{data.cohort_total.at[90] ? ` (${data.cohort_total.at[90].eligible} people)` : ''}, the share still working at day 90{data.cohort_total.at[90] ? ` — ${data.cohort_total.at[90].kept} people` : ''}. People who joined less than 90 days ago are not counted yet. Month by month on the Survival tab.</>} />
                </div>
                {tab === '' && <Due data={data} onPerson={setPerson} onCheck={(x, outcome) => setChecking({ ...x, outcome })} />}
                {tab === 'list' && <List data={data} onPerson={setPerson} />}
                {tab === 'survival' && <Survival data={data} />}
            </>)}
            {checking && <CheckinModal item={checking} lists={lists} onClose={() => setChecking(null)} onDone={(m) => { setChecking(null); setFlash(m); load(); }} />}
            {person && <PersonPanel id={person} onClose={() => setPerson(null)} onChanged={load} />}
        </div>
    );
}

function Due({ data, onPerson, onCheck }) {
    if (!data.due.length) return <div className="bg-white border border-slate-200 rounded-xl px-4 py-8 text-center text-slate-500">No check-ins due.</div>;
    return (
        <div className="space-y-2">
            {data.due.map(x => (
                <div key={`${x.person.id}-${x.day}`} className={`bg-white border rounded-xl p-3 ${x.state === 'OVERDUE' ? 'border-rose-200' : 'border-amber-200'}`}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className={`text-[11px] font-black uppercase px-2 py-0.5 rounded ${x.state === 'OVERDUE' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}`}>Day {x.day}</span>
                        <button type="button" onClick={() => onPerson(x.person.id)} className="text-lg font-black text-slate-900 hover:text-indigo-700">{x.person.name}</button>
                        <span className="text-sm text-slate-500">{x.person.line_name || 'no line'} · joined {fmtDate(x.person.joining_date)}{x.person.hire_source_label ? ` · ${x.person.hire_source_label}` : ''}</span>
                        <span className="text-sm text-slate-600"><Users size={13} className="inline -mt-0.5" /> {x.person.buddy_name || <span className="text-amber-700 font-semibold">no buddy</span>}</span>
                        <span className={`text-xs ${x.state === 'OVERDUE' ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>due {fmtDate(x.due)}</span>
                    </div>
                    {data.may_act && <div className="mt-2 flex flex-wrap gap-1.5">{['FINE', 'CONCERN', 'AT_RISK'].map(k => <button key={k} type="button" onClick={() => onCheck(x, k)} className={`px-4 py-2 rounded-lg text-white text-sm font-bold ${BTN[k]}`}>{k === 'FINE' ? 'Settling in fine' : k === 'CONCERN' ? 'Has a concern' : 'May leave'}</button>)}</div>}
                </div>
            ))}
        </div>
    );
}

function CheckinModal({ item, lists, onClose, onDone }) {
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const need = item.outcome !== 'FINE';
    const save = async () => {
        setBusy(true); setError('');
        try { const r = await hrApi.checkin({ employee_id: item.person.id, milestone_day: item.day, outcome: item.outcome, note: note.trim() || undefined }); onDone(r.data.message); } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    return (
        <Modal title={`${item.person.name} — day ${item.day}: ${lists?.check_outcomes?.[item.outcome] || item.outcome}`} onClose={onClose}>
            <div className="space-y-3 w-[min(480px,86vw)]">
                <p className="text-sm text-slate-600">Ask: is the work clear, is the buddy helping, any trouble with wages, travel, the supervisor or the machine? Would they tell a friend to join?</p>
                <Field label={need ? 'What is the concern?' : 'Note (optional)'}><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} maxLength={500} autoFocus placeholder={need ? 'travel too long, target too high, wage not clear…' : ''} /></Field>
                {item.outcome === 'AT_RISK' && <p className="text-xs text-rose-700">HR sees "may leave" on the joiners page — talk to them this week.</p>}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || (need && !note.trim())}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function List({ data, onPerson }) {
    const days = data.settings.checkin_days;
    const [show, setShow] = useState('HERE');
    const rows = data.list.filter(j => show === 'ALL' || (show === 'HERE' ? j.on_roll : !j.on_roll));
    return (<>
        <div className="flex gap-1.5 mb-2">{[['HERE', `Still here · ${data.totals.on_roll}`], ['LEFT', `Left · ${data.totals.left}`], ['ALL', `All · ${data.totals.joiners}`]].map(([k, l]) => <button key={k} type="button" onClick={() => setShow(k)} className={`px-3 py-1 rounded-lg text-xs font-bold border ${show === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}</div>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200"><tr>
                    {['Person', 'Line', 'Joined', 'Days', 'Hired', 'Buddy', 'Docs'].map((h, i) => <th key={i} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>)}
                    {days.map(d => <th key={d} className="px-1.5 py-2 text-center text-[11px] font-bold text-slate-500 uppercase">D{d}</th>)}
                    <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status</th>
                </tr></thead>
                <tbody>
                    {rows.map(j => (
                        <tr key={j.id} className={`border-t border-slate-100 ${j.on_roll ? '' : 'opacity-60'}`}>
                            <td className="px-3 py-2"><button type="button" onClick={() => onPerson(j.id)} className="font-semibold hover:text-indigo-700">{j.name}</button><span className="block text-xs text-slate-400">{j.id}{j.designation ? ` · ${j.designation}` : ''}</span></td>
                            <td className="px-3 py-2 whitespace-nowrap">{j.line_name || '—'}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{fmtDate(j.joining_date)}<span className="block text-[10px] text-slate-400">{j.joining_from}</span></td>
                            <td className="px-3 py-2 tabular-nums">{j.days_since}</td>
                            <td className="px-3 py-2 text-xs">{j.hire_source_label || <span className="text-slate-300">—</span>}{j.referred_by_name && <span className="block text-slate-400">by {j.referred_by_name}</span>}</td>
                            <td className="px-3 py-2 text-xs">{j.buddy_name || (j.on_roll && j.days_since <= 30 ? <span className="font-bold text-amber-700">none</span> : <span className="text-slate-300">—</span>)}</td>
                            <td className="px-3 py-2 text-xs tabular-nums" title={Object.keys(DOC_LABEL).filter(k => j.documents?.[k]).map(k => DOC_LABEL[k]).join(', ')}>{Object.keys(DOC_LABEL).filter(k => j.documents?.[k]).length}/5</td>
                            {j.milestones.map(m => <td key={m.day} className="px-1 py-2 text-center"><span title={m.check ? `${m.check.label}${m.check.note ? ` — ${m.check.note}` : ''}` : m.state === 'MISSED' ? `missed (due ${m.due})` : `due ${m.due}`} className={`inline-block min-w-[30px] rounded px-1 py-0.5 text-[10px] ${m.check ? OUTCOME_TONE[m.check.outcome] : STATE[m.state]}`}>{m.check ? (m.check.outcome === 'FINE' ? '✓' : '!') : m.state === 'DUE' ? 'due' : m.state === 'OVERDUE' ? 'late' : m.state === 'MISSED' ? '–' : '·'}</span></td>)}
                            <td className="px-3 py-2 text-xs whitespace-nowrap">{j.on_roll ? (j.latest_check && j.latest_check.outcome !== 'FINE' ? <span className="font-bold text-rose-700"><AlertTriangle size={12} className="inline -mt-0.5" /> {j.latest_check.label}</span> : <span className="text-emerald-700">on the roll</span>) : <span className="text-slate-500">left {j.exit_day ? fmtDate(j.exit_day) : `(last punch ${fmtDate(j.last_punch)})`}{j.exit_reason ? ` — ${j.exit_reason}` : ''} · {j.tenure_days} days</span>}</td>
                        </tr>
                    ))}
                    {!rows.length && <tr><td colSpan={8 + days.length} className="px-3 py-8 text-center text-slate-400">Nobody here.</td></tr>}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={8 + days.length}>{rows.length} shown · {data.totals.joiners} joiners · {data.totals.on_roll} still here · {data.totals.left} left · {data.totals.due} check-ins due</td></tr></tfoot>
            </table>
        </div>
    </>);
}

function Survival({ data }) {
    const marks = [7, 30, 60, 90];
    const cell = (x) => (x ? <span title={`${x.kept} of ${x.eligible}`} className={`font-bold ${x.pct < 50 ? 'text-rose-700' : x.pct < 70 ? 'text-amber-700' : 'text-emerald-700'}`}>{x.pct}%<span className="block text-[10px] font-normal text-slate-400">{x.kept}/{x.eligible}</span></span> : <span className="text-slate-300">—</span>);
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200"><tr>
                    <th className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Joined in</th><th className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 uppercase">Joined</th><th className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 uppercase">On roll now</th>
                    {marks.map(m => <th key={m} className="px-3 py-2 text-right text-[11px] font-bold text-slate-500 uppercase">Still here at {m} days</th>)}
                </tr></thead>
                <tbody>{data.cohorts.map(c => (
                    <tr key={c.month} className="border-t border-slate-100"><td className="px-3 py-2 font-semibold">{new Date(`${c.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</td><td className="px-3 py-2 text-right tabular-nums">{c.joined}</td><td className="px-3 py-2 text-right tabular-nums">{c.on_roll}</td>{marks.map(m => <td key={m} className="px-3 py-2 text-right tabular-nums">{cell(c.at[m])}</td>)}</tr>
                ))}</tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2">6 months</td><td className="px-3 py-2 text-right tabular-nums">{data.cohort_total.joined}</td><td className="px-3 py-2 text-right tabular-nums">{data.cohort_total.on_roll}</td>{marks.map(m => <td key={m} className="px-3 py-2 text-right tabular-nums">{cell(data.cohort_total.at[m])}</td>)}</tr></tfoot>
            </table>
            <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">Of the people who joined that month and have been here long enough to be counted: how many were still on the roll after 7, 30, 60 and 90 days. Joining date: 3.0's own, else the HR software's, else the first punch (biometric records start in December 2025, so older joiners can show their first punch instead). Target at 30 days: 70%.</p>
        </div>
    );
}

