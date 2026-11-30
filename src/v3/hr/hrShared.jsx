// HR phase A shared pieces (30 Nov 2026, migration 100): the person's HR card (profile, buddy, check-ins, calls, punch fixes,
// exit, history), the exit form, a person picker. The people are 2.0's employee list (read only); 3.0 keeps what HR does.
import { useEffect, useState } from 'react';
import Modal from '../../shared/Modal';
import { hrApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { Info } from 'lucide-react';

// A number card for the HR pages with an explanation on hover — and on tap (focus), for tablets that cannot hover
// (1 Dec 2026, owner: "on mouse hover on each card show text explaining"). `i` = the card's place in a 2-column (phone)
// / 6-column (desktop) row, so the explanation opens towards the middle of the screen, never off its edge.
export function HrKpi({ label, value, sub, tip, warn, bad, onClick, on, i = 0 }) {
    const cls = `w-full h-full text-left border rounded-xl px-3 py-2 ${on ? 'ring-2 ring-indigo-500' : ''} ${bad ? 'border-rose-200 bg-rose-50' : warn ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'} ${tip ? 'cursor-help' : ''} ${onClick ? 'cursor-pointer' : ''}`;
    const body = <>
        <p className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-400">{label}{tip && <Info size={11} className="shrink-0 text-slate-300" />}</p>
        <p className="text-xl font-black text-slate-900 tabular-nums">{value}</p>
        <p className="text-[11px] text-slate-500 truncate">{sub}</p>
    </>;
    const pos = `${i % 2 ? 'right-0' : 'left-0'} ${i < 3 ? 'lg:left-0 lg:right-auto' : 'lg:right-0 lg:left-auto'}`;
    return (
        <div className="relative group">
            {onClick ? <button type="button" onClick={onClick} className={cls}>{body}</button> : <div className={cls} tabIndex={tip ? 0 : undefined}>{body}</div>}
            {tip && <div role="tooltip" className={`pointer-events-none absolute top-full mt-1.5 z-40 hidden group-hover:block group-focus-within:block w-72 max-w-[85vw] rounded-lg bg-slate-900 px-3 py-2 text-xs font-normal normal-case tracking-normal leading-relaxed text-white shadow-xl ${pos}`}>{tip}</div>}
        </div>
    );
}

export const fmtDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—');
export const fmtWhen = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export const DOC_LABEL = { aadhaar: 'Aadhaar', bank: 'Bank', photo: 'Photo', pf: 'PF', esic: 'ESIC' };
export const OUTCOME_TONE = { FINE: 'bg-emerald-100 text-emerald-800', CONCERN: 'bg-amber-100 text-amber-800', AT_RISK: 'bg-rose-100 text-rose-800' };

let listsCache = null;
export function useHrLists() {
    const [lists, setLists] = useState(listsCache);
    useEffect(() => { if (!listsCache) hrApi.lists().then(r => { listsCache = r.data; setLists(r.data); }).catch(() => {}); }, []);
    return lists;
}

// Search a person by name or number
export function PersonPicker({ value, label, onChange, all = true, placeholder = 'Name or number' }) {
    const [q, setQ] = useState('');
    const [rows, setRows] = useState([]);
    useEffect(() => {
        if (q.trim().length < 2) { setRows([]); return undefined; }
        const t = setTimeout(() => hrApi.search(q.trim(), all).then(r => setRows(r.data.filter(x => x.status === 'Active').slice(0, 8))).catch(() => setRows([])), 250);
        return () => clearTimeout(t);
    }, [q, all]);
    return (
        <div className="relative">
            {value ? (
                <div className="flex items-center gap-2 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
                    <span className="flex-1 font-semibold">{label || `#${value}`}</span>
                    <button type="button" onClick={() => onChange(null, null)} className="text-xs font-bold text-rose-700 hover:underline">Change</button>
                </div>
            ) : (
                <input className={inputCls} value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} />
            )}
            {!value && rows.length > 0 && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                    {rows.map(r => <button key={r.id} type="button" onClick={() => { onChange(r.id, r.name); setQ(''); setRows([]); }} className="block w-full text-left px-3 py-2 text-sm hover:bg-indigo-50">{r.name} <span className="text-slate-400">· {r.id}{r.line_name ? ` · ${r.line_name}` : ''}</span></button>)}
                </div>
            )}
        </div>
    );
}

// The person's HR card
export function PersonPanel({ id, onClose, onChanged }) {
    const lists = useHrLists();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(false);
    const [exitOpen, setExitOpen] = useState(false);
    const load = () => hrApi.person(id).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.')));
    useEffect(() => { setData(null); load(); }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
    const changed = () => { load(); onChanged?.(); };
    const p = data?.person;
    return (
        <Modal title={p ? `${p.name} · ${p.id}` : 'Person'} onClose={onClose}>
            <div className="w-[min(860px,92vw)] max-h-[78vh] overflow-y-auto space-y-4">
                <ErrorBox text={error} />
                {!data ? (!error && <Loading />) : (<>
                    <div className="grid sm:grid-cols-4 gap-2">
                        <Fact label="Line" value={p.line_name || '—'} sub={p.designation || p.department || ''} />
                        <Fact label="Joined" value={fmtDate(p.joining_date)} sub={p.joining_date ? `${p.days_since_joining} days ago · from ${p.joining_from}` : 'unknown — HR sets it'} />
                        <Fact label="Attendance, 30 days" value={data.attendance_30.pct == null ? '—' : `${data.attendance_30.pct}%`} sub={`${data.attendance_30.punched} of ${data.attendance_30.working_days} working days punched`} />
                        <Fact label="Status" value={p.exit_id ? 'Left' : p.status === 'Active' ? 'On the roll' : 'Inactive in HR software'} sub={p.exit_day ? `last day ${fmtDate(p.exit_day)}` : p.last_punch ? `last punch ${fmtDate(p.last_punch)}` : 'no punch yet'} tone={p.on_roll ? null : 'amber'} />
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm">
                        <div className="flex flex-wrap gap-x-6 gap-y-1">
                            <span><span className="text-slate-500">Hired:</span> <b>{p.hire_source_label || '—'}</b>{p.referred_by_name && <> — referred by <b>{p.referred_by_name}</b></>}</span>
                            <span><span className="text-slate-500">Buddy:</span> <b>{p.buddy_name || 'none'}</b></span>
                            <span><span className="text-slate-500">Documents:</span> {Object.keys(DOC_LABEL).map(k => <span key={k} className={`ml-1 text-xs px-1.5 py-0.5 rounded ${p.documents?.[k] ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-500 line-through'}`}>{DOC_LABEL[k]}</span>)}</span>
                            {p.mobile_no && <span><span className="text-slate-500">Mobile:</span> {p.mobile_no}</span>}
                        </div>
                        {p.notes && <p className="mt-1 text-slate-600">{p.notes}</p>}
                        <div className="mt-2 flex gap-3">
                            {data.may_act && <button type="button" onClick={() => setEditing(true)} className="text-xs font-bold text-indigo-700 hover:underline">{data.may_hr ? 'Edit joining, hiring, buddy, documents' : 'Set the buddy'}</button>}
                            {data.may_hr && !p.exit_id && <button type="button" onClick={() => setExitOpen(true)} className="text-xs font-bold text-rose-700 hover:underline">Record exit</button>}
                        </div>
                    </div>
                    <Section title="Check-ins" empty="No check-ins.">{data.checkins.map(c => <Row key={c.id} left={`Day ${c.milestone_day}`} chip={<span className={`text-xs px-1.5 py-0.5 rounded font-bold ${OUTCOME_TONE[c.outcome]}`}>{c.label}</span>} text={c.note} right={`${c.done_by || ''} · ${fmtWhen(c.done_at)}`} />)}</Section>
                    <Section title="Calls when absent" empty="No calls.">{data.calls.map(c => <Row key={c.id} left={fmtDate(c.work_date)} chip={<b>{c.label}</b>} text={[c.expected_back && `back ${fmtDate(c.expected_back)}`, c.note].filter(Boolean).join(' — ')} right={`${c.called_by || ''} · ${fmtWhen(c.called_at)}`} />)}</Section>
                    <Section title="Punch fixes" empty="None.">{data.fixes.map(f => <Row key={f.id} left={fmtDate(f.work_date)} chip={<b>{f.kind_label}</b>} text={`${f.punch_in || f.had_in || '—'} – ${f.punch_out || f.had_out || '—'} · ${f.reason}`} right={`${f.status === 'APPROVED' ? (f.applied_at ? 'entered in HR software' : 'approved') : f.status.toLowerCase()}${f.decision_note ? ` (${f.decision_note})` : ''}`} />)}</Section>
                    <Section title="Exit" empty="—">{data.exits.map(x => <Row key={x.id} left={fmtDate(x.last_working_day)} chip={<b className={x.voided_at ? 'line-through text-slate-400' : ''}>{x.type_label} · {x.reason_label}</b>} text={[x.note, x.exit_call_done ? `exit call: ${x.exit_call_note || 'done'}` : 'no exit call', `F&F ${x.ff_status.toLowerCase()}`, `rehire ${x.rehire.toLowerCase()}`, x.voided_at && `voided: ${x.void_reason}`].filter(Boolean).join(' · ')} right={`${x.recorded_by || ''} · ${fmtWhen(x.recorded_at)}`} />)}</Section>
                    <Section title="Last 30 days' punches" empty="No punches in the last 30 days.">
                        {data.attendance_30.days.length > 0 && <div className="flex flex-wrap gap-1 py-1 px-2">{data.attendance_30.days.map(a => <span key={a.d} title={`${a.d} ${a.i || ''}–${a.o || ''} ${a.status}`} className={`text-[11px] px-1.5 py-0.5 rounded tabular-nums ${a.i && a.o ? 'bg-emerald-50 text-emerald-800' : a.i ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-400'}`}>{a.d.slice(8)} {a.i || '—'}{a.o ? `–${a.o}` : a.i ? '–?' : ''}</span>)}</div>}
                    </Section>
                    <Section title="History" empty="Nothing yet.">{data.history.map(h => <Row key={h.id} left={h.entity.toLowerCase().replace('_', ' ')} chip={<span className="text-xs">{h.action.toLowerCase().replace('_', ' ')}</span>} text="" right={`${h.by_name || ''} · ${fmtWhen(h.created_at)}`} />)}</Section>
                </>)}
            </div>
            {editing && data && <ProfileModal data={data} lists={lists} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); changed(); }} />}
            {exitOpen && data && <ExitModal person={{ id: p.id, name: p.name, suggested_last_day: p.last_punch }} lists={lists} onClose={() => setExitOpen(false)} onDone={() => { setExitOpen(false); changed(); }} />}
        </Modal>
    );
}
function Fact({ label, value, sub, tone }) {
    return <div className={`border rounded-xl px-3 py-2 ${tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-base font-black text-slate-900">{value}</p><p className="text-[11px] text-slate-500 truncate">{sub}</p></div>;
}
function Section({ title, empty, children }) {
    const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
    return <div><p className="text-xs font-black uppercase tracking-widest text-slate-500 mb-1">{title}</p>{has ? <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">{children}</div> : <p className="text-sm text-slate-400">{empty}</p>}</div>;
}
function Row({ left, chip, text, right }) {
    return <div className="px-3 py-2 text-sm flex flex-wrap items-baseline gap-x-3"><span className="w-20 shrink-0 text-xs text-slate-500">{left}</span><span>{chip}</span><span className="flex-1 min-w-[160px] text-slate-600">{text}</span><span className="text-[11px] text-slate-400">{right}</span></div>;
}

function ProfileModal({ data, lists, onClose, onSaved }) {
    const p = data.person; const hr = data.may_hr;
    const [f, setF] = useState({ joining_date: p.doj_3 || '', hire_source: p.hire_source || '', referred_by_employee_id: p.referred_by || null, referred_name: p.referred_by_name, buddy_employee_id: p.buddy_id || null, buddy_name: p.buddy_name, documents: { ...(p.documents || {}) }, notes: p.notes || '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true); setError('');
        const body = hr ? { joining_date: f.joining_date || null, hire_source: f.hire_source || null, referred_by_employee_id: f.hire_source === 'REFERRAL' ? f.referred_by_employee_id : null, buddy_employee_id: f.buddy_employee_id, documents: f.documents, notes: f.notes } : { buddy_employee_id: f.buddy_employee_id };
        try { await hrApi.saveProfile(p.id, body); onSaved(); } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    return (
        <Modal title={`${p.name} — ${hr ? 'HR details' : 'buddy'}`} onClose={onClose}>
            <div className="space-y-3 w-[min(560px,88vw)]">
                {hr && (<>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Joining date" hint={p.doj_2 ? `HR software: ${fmtDate(p.doj_2)}` : p.first_punch ? `first punch ${fmtDate(p.first_punch)}` : 'none in the HR software'}><input type="date" className={inputCls} value={f.joining_date} max={data.today} onChange={e => setF({ ...f, joining_date: e.target.value })} /></Field>
                        <Field label="How hired"><select className={inputCls} value={f.hire_source} onChange={e => setF({ ...f, hire_source: e.target.value })}><option value="">—</option>{Object.entries(lists?.sources || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                    </div>
                    {f.hire_source === 'REFERRAL' && <Field label="Referred by"><PersonPicker value={f.referred_by_employee_id} label={f.referred_name} onChange={(id, name) => setF({ ...f, referred_by_employee_id: id, referred_name: name })} /></Field>}
                </>)}
                <Field label="Buddy" hint="an experienced operator on the same line who helps them through the first month"><PersonPicker value={f.buddy_employee_id} label={f.buddy_name} onChange={(id, name) => setF({ ...f, buddy_employee_id: id, buddy_name: name })} all={hr} /></Field>
                {hr && (<>
                    <Field label="Documents in hand"><div className="flex flex-wrap gap-3">{Object.keys(DOC_LABEL).map(k => <label key={k} className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={Boolean(f.documents[k])} onChange={e => setF({ ...f, documents: { ...f.documents, [k]: e.target.checked } })} />{DOC_LABEL[k]}</label>)}</div></Field>
                    <Field label="Notes"><input className={inputCls} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} maxLength={500} /></Field>
                </>)}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

// Record an exit (HR)
export function ExitModal({ person, lists, onClose, onDone }) {
    const [f, setF] = useState({ last_working_day: person.suggested_last_day || '', exit_type: person.why === 'ABSENT' || person.why === 'QUIT' ? 'ABSCONDED' : '', reason: person.why === 'ABSENT' ? 'NOT_REACHABLE' : '', note: '', exit_call_done: false, exit_call_note: '', ff_status: 'PENDING', rehire: 'MAYBE' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true); setError('');
        try { const r = await hrApi.recordExit({ employee_id: person.id, ...f }); onDone(r.data.message); } catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
    return (
        <Modal title={`Exit — ${person.name}`} onClose={onClose}>
            <div className="space-y-3 w-[min(600px,88vw)]">
                <div className="grid grid-cols-3 gap-3">
                    <Field label="Last working day" hint={person.suggested_last_day ? `last punch ${fmtDate(person.suggested_last_day)}` : null}><input type="date" className={inputCls} value={f.last_working_day} onChange={set('last_working_day')} /></Field>
                    <Field label="How they left"><select className={inputCls} value={f.exit_type} onChange={set('exit_type')}><option value="">Choose…</option>{Object.entries(lists?.exit_types || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                    <Field label="Why"><select className={inputCls} value={f.reason} onChange={set('reason')}><option value="">Choose…</option>{Object.entries(lists?.exit_reasons || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                </div>
                <Field label="Note" hint="what they said — the words matter when the reasons are counted"><input className={inputCls} value={f.note} onChange={set('note')} maxLength={500} /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.exit_call_done} onChange={set('exit_call_done')} /> Exit call done (2 minutes: why, would they come back, what would have kept them)</label>
                {f.exit_call_done && <input className={inputCls} value={f.exit_call_note} onChange={set('exit_call_note')} placeholder="What they said on the call" maxLength={500} />}
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Full and final"><select className={inputCls} value={f.ff_status} onChange={set('ff_status')}><option value="PENDING">Pending</option><option value="SETTLED">Settled</option><option value="NOT_DUE">Nothing due</option></select></Field>
                    <Field label="Would rehire"><select className={inputCls} value={f.rehire} onChange={set('rehire')}><option value="MAYBE">Maybe</option><option value="YES">Yes</option><option value="NO">No</option></select></Field>
                </div>
                <p className="text-xs text-slate-500">Their operator ID card stops working. The record is kept for ever — if they come back, HR voids it with the reason.</p>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || !f.last_working_day || !f.exit_type || !f.reason}>Record exit</PrimaryButton></div>
            </div>
        </Modal>
    );
}
