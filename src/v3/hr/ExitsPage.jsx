// Exits (30 Nov 2026, migration 100; HR phase A): every person who leaves gets an exit record — last working day, how
// (resigned, stopped coming, terminated…), why (wages, travel, supervisor, better job…), the exit call, full and final,
// rehire. Never deleted (voided with the reason when someone comes back); recording it ends their ID card. "To record": the
// HR software marks them inactive with no exit here, or they are absent past the limit / said they quit. The reasons tally
// is what retention work is planned on. HR records and changes; the accountant looks (full and final).
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, UserX, Ban } from 'lucide-react';
import Modal from '../../shared/Modal';
import { hrApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { PersonPanel, ExitModal, useHrLists, fmtDate, fmtWhen, HrKpi } from './hrShared';

const TABS = [['', 'To record'], ['register', 'Register']];

export default function ExitsPage() {
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') || '';
    const lists = useHrLists();
    const [all, setAll] = useState(false);
    const [range, setRange] = useState({ from: '', to: '' });
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [person, setPerson] = useState(null);
    const [exiting, setExiting] = useState(null);
    const [voiding, setVoiding] = useState(null);
    const load = useCallback(() => { hrApi.exits({ from: range.from || undefined, to: range.to || undefined, all: all ? '1' : undefined }).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [range, all]);
    useEffect(() => { setError(''); load(); }, [load]);
    const set = (k, v) => { const p = Object.fromEntries(params.entries()); if (v) p[k] = v; else delete p[k]; setParams(p, { replace: true }); };
    const update = async (x, patch) => { setError(''); try { await hrApi.updateExit(x.id, patch); load(); } catch (err) { setError(apiError(err, 'Failed to save.')); } };
    const t = data?.totals;
    const live = (data?.register || []).filter(x => !x.voided_at);
    return (
        <div>
            <PageHeader title="Exits" subtitle="Why people leave — one record per leaver, with the reason, the exit call, full and final and rehire. Never deleted." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => set('tab', k)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${tab === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}{k === '' && t ? ` · ${t.to_record}` : ''}</button>)}
                <span className="ml-auto flex items-center gap-2 text-sm">
                    {tab === '' ? <label className="inline-flex items-center gap-2 text-slate-600"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Older ones too (all inactive with no exit)</label>
                        : data && <>Last day from <input type="date" className="px-2 py-1 border border-slate-300 rounded-lg" value={range.from || data.from} onChange={e => setRange({ ...range, from: e.target.value })} /> to <input type="date" className="px-2 py-1 border border-slate-300 rounded-lg" value={range.to || data.to} max={data.today} onChange={e => setRange({ ...range, to: e.target.value })} /></>}
                </span>
            </div>
            <ErrorBox text={error} />
            {flash && <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900"><CheckCircle2 size={16} />{flash}<button type="button" onClick={() => setFlash('')} className="ml-auto text-emerald-700 text-xs">close</button></div>}
            {!data ? (!error && <Loading />) : (<>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-3">
                    <HrKpi i={0} label="To record" value={t.to_record} sub="left with no exit record" bad={t.to_record > 0} tip={<>People who have gone but have no exit recorded in 3.0: marked inactive in the HR software (last punch in this period), absent past the "treat as left" limit, or said they have quit. Record each one with the reason — that is how we learn why people leave.</>} />
                    <HrKpi i={1} label="Exits recorded" value={t.exits} sub={`last day ${fmtDate(data.from)} – ${fmtDate(data.to)}`} tip={<>Exits recorded in 3.0 whose last working day falls in these dates (voided ones not counted). The reasons are tallied below.</>} />
                    <HrKpi i={2} label="Within 30 days" value={t.exits ? `${Math.round(t.within_30 / t.exits * 100)}%` : '—'} sub={`${t.within_30} left within 30 days of joining`} warn={t.within_30 > 0} tip={<>Of the exits recorded, the share whose last working day was within 30 calendar days of joining. A high share means people leave before they settle — buddy and the day 3 / 7 / 15 check-ins (New joiners) are aimed at this.</>} />
                    <HrKpi i={3} label="No exit call" value={t.no_call} sub="call them — the reason is the point" warn={t.no_call > 0} tip={<>Exits recorded without the exit call ticked as done. Call the person and ask the real reason (wages, supervisor, travel, another factory…) and note it on the exit.</>} />
                    <HrKpi i={4} label="Full and final pending" value={t.ff_pending} sub="dues to settle" warn={t.ff_pending > 0} tip={<>Exits whose full and final settlement (pending wages, dues) is still marked pending. Settle it in payroll, then mark it on the exit.</>} />
                </div>
                {tab === '' ? (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Person', 'Line', 'Joined', 'Last punch', 'Days worked', 'Why it shows', ''].map((h, i) => <th key={i} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>)}</tr></thead>
                            <tbody>
                                {data.to_record.map(p => (
                                    <tr key={`${p.id}-${p.why}`} className="border-t border-slate-100">
                                        <td className="px-3 py-2"><button type="button" onClick={() => setPerson(p.id)} className="font-semibold hover:text-indigo-700">{p.name}</button><span className="block text-xs text-slate-400">{p.id}{p.designation ? ` · ${p.designation}` : ''}</span></td>
                                        <td className="px-3 py-2">{p.line_name || '—'}</td>
                                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(p.joining_date)}</td>
                                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(p.last_punch)}</td>
                                        <td className="px-3 py-2 tabular-nums">{p.days_punched}</td>
                                        <td className={`px-3 py-2 text-xs ${p.why === 'INACTIVE' ? 'text-slate-600' : 'font-bold text-rose-700'}`}>{p.why_label}</td>
                                        <td className="px-3 py-2 text-right">{data.may_hr && <button type="button" onClick={() => setExiting(p)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold"><UserX size={14} /> Record exit</button>}</td>
                                    </tr>
                                ))}
                                {!data.to_record.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">Every leaver has an exit record.</td></tr>}
                            </tbody>
                            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={7}>{data.to_record.length} to record · {data.to_record.filter(p => p.why === 'INACTIVE').length} inactive in the HR software · {data.to_record.filter(p => p.why !== 'INACTIVE').length} absent past the limit or quit</td></tr></tfoot>
                        </table>
                    </div>
                ) : (<>
                    {data.by_reason.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-3 mb-3">
                            <p className="text-xs font-black uppercase tracking-widest text-slate-500 mb-2">Why people left</p>
                            <div className="space-y-1.5">{data.by_reason.map(r => <div key={r.code} className="flex items-center gap-2 text-sm"><span className="w-40 shrink-0">{r.label}</span><span className="h-4 rounded-r bg-indigo-600" style={{ width: `${Math.max(4, r.n / data.by_reason[0].n * 320)}px` }} /><span className="tabular-nums font-bold">{r.n}</span><span className="text-xs text-slate-400">{Math.round(r.n / live.length * 100)}%</span></div>)}</div>
                        </div>
                    )}
                    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200"><tr>{['Person', 'Line', 'Joined', 'Last day', 'Days', 'How', 'Why', 'Exit call', 'Full and final', 'Rehire', 'Recorded', ''].map((h, i) => <th key={i} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>)}</tr></thead>
                            <tbody>
                                {data.register.map(x => (
                                    <tr key={x.id} className={`border-t border-slate-100 align-top ${x.voided_at ? 'opacity-50' : ''}`}>
                                        <td className="px-3 py-2"><button type="button" onClick={() => setPerson(x.employee_id)} className="font-semibold hover:text-indigo-700">{x.name}</button><span className="block text-xs text-slate-400">{x.employee_id}</span></td>
                                        <td className="px-3 py-2">{x.line_name || '—'}</td>
                                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(x.joining_date)}</td>
                                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(x.last_working_day)}</td>
                                        <td className={`px-3 py-2 tabular-nums ${x.tenure_days != null && x.tenure_days <= 30 ? 'font-bold text-rose-700' : ''}`}>{x.tenure_days ?? '—'}</td>
                                        <td className="px-3 py-2">{x.type_label}</td>
                                        <td className="px-3 py-2 max-w-[220px]"><b>{x.reason_label}</b>{x.note && <span className="block text-xs text-slate-500">{x.note}</span>}{x.voided_at && <span className="block text-xs text-rose-700">voided: {x.void_reason}</span>}</td>
                                        <td className="px-3 py-2 text-xs max-w-[200px]">{x.exit_call_done ? (x.exit_call_note || 'done') : <span className="text-amber-700 font-semibold">not done</span>}</td>
                                        <td className="px-3 py-2">{data.may_hr && !x.voided_at ? <select className="text-xs border border-slate-300 rounded px-1 py-1" value={x.ff_status} onChange={e => update(x, { ff_status: e.target.value })}><option value="PENDING">Pending</option><option value="SETTLED">Settled</option><option value="NOT_DUE">Nothing due</option></select> : <span className="text-xs">{x.ff_status.toLowerCase()}</span>}</td>
                                        <td className="px-3 py-2">{data.may_hr && !x.voided_at ? <select className="text-xs border border-slate-300 rounded px-1 py-1" value={x.rehire} onChange={e => update(x, { rehire: e.target.value })}><option value="MAYBE">Maybe</option><option value="YES">Yes</option><option value="NO">No</option></select> : <span className="text-xs">{x.rehire.toLowerCase()}</span>}</td>
                                        <td className="px-3 py-2 text-xs text-slate-500 whitespace-nowrap">{x.recorded_by}<span className="block">{fmtWhen(x.recorded_at)}</span></td>
                                        <td className="px-3 py-2 text-right">{data.may_hr && !x.voided_at && <button type="button" onClick={() => setVoiding(x)} className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-lg" title="Void — came back, or recorded by mistake" aria-label="Void"><Ban size={16} /></button>}</td>
                                    </tr>
                                ))}
                                {!data.register.length && <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-400">No exits recorded in this period.</td></tr>}
                            </tbody>
                            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={12}>{t.exits} exits{t.voided ? ` (+${t.voided} voided)` : ''} · {t.within_30} within 30 days · {t.no_call} without an exit call · {t.ff_pending} full and final pending</td></tr></tfoot>
                        </table>
                    </div>
                </>)}
            </>)}
            {exiting && <ExitModal person={{ id: exiting.id, name: exiting.name, suggested_last_day: exiting.suggested_last_day, why: exiting.why }} lists={lists} onClose={() => setExiting(null)} onDone={(m) => { setExiting(null); setFlash(m); load(); }} />}
            {voiding && <VoidModal exit={voiding} onClose={() => setVoiding(null)} onDone={(m) => { setVoiding(null); setFlash(m); load(); }} />}
            {person && <PersonPanel id={person} onClose={() => setPerson(null)} onChanged={load} />}
        </div>
    );
}

function VoidModal({ exit, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { const r = await hrApi.voidExit(exit.id, reason); onDone(r.data.message); } catch (err) { setError(apiError(err, 'Failed.')); setBusy(false); } };
    return (
        <Modal title={`Void ${exit.name}'s exit`} onClose={onClose}>
            <div className="space-y-3 w-[min(440px,86vw)]">
                <p className="text-sm text-slate-600">The record stays, struck out, with your reason.</p>
                <input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="came back to work, wrong person…" autoFocus maxLength={300} />
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !reason.trim()}>Void</PrimaryButton></div>
            </div>
        </Modal>
    );
}
