// Operation claims (28 Nov 2026, migration 98; operation-wise production and piece rate, phase 3): what the line's workers
// recorded at the scan station today — by claim, by worker, by operation — with what the supervisor acts on: claims HELD
// (more than the hour's physical maximum) to confirm, claims out of sequence to look at, and a wrong claim to void (with the
// reason; kept). The line supervisor on their own lines today; the production manager / factory admin any day.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Ban, AlertTriangle } from 'lucide-react';
import Modal from '../../shared/Modal';
import { claimsApi, layoutApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const th = 'px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-3 py-2 whitespace-nowrap';
const n2 = (v) => Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const rs = (v) => `₹${Number(v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const VIEWS = [['claims', 'Claims'], ['workers', 'By worker'], ['operations', 'By operation']];
const FILTERS = [['', 'All'], ['HELD', 'Held'], ['OFF', 'Not on layout'], ['SEQ', 'Out of sequence'], ['VOIDED', 'Voided'], ['PICK', 'No card']];

export default function ClaimsPage() {
    const [params, setParams] = useSearchParams();
    const [lines, setLines] = useState(null);
    const lineId = params.get('line') || '';
    const date = params.get('date') || '';
    const view = params.get('view') || 'claims';
    const [filter, setFilter] = useState('');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [voiding, setVoiding] = useState(null);
    useEffect(() => {
        layoutApi.lines().then(r => {
            const ls = r.data.lines.filter(l => l.stage_name && !/cutting/i.test(l.stage_name));
            setLines(ls);
            if (!params.get('line') && ls.length) setParams({ line: (ls.find(l => l.mine) || ls[0]).id }, { replace: true });
        }).catch(err => setError(apiError(err, 'Failed to load the lines.')));
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    const load = useCallback(() => { if (lineId) claimsApi.list(lineId, date || undefined).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load the claims.'))); }, [lineId, date]);
    useEffect(() => { setData(null); setError(''); load(); }, [load]);
    const set = (k, v) => { const p = Object.fromEntries(params.entries()); if (v) p[k] = v; else delete p[k]; setParams(p, { replace: true }); };
    const confirm = async (c) => { try { await claimsApi.confirm(c.id); load(); } catch (err) { setError(apiError(err, 'Failed to confirm.')); } };

    if (!lines) return error ? <ErrorBox text={error} /> : <Loading />;
    const t = data?.totals;
    const list = (data?.claims || []).filter(c => !filter || (filter === 'SEQ' ? c.out_of_sequence && c.status !== 'VOIDED' : filter === 'OFF' ? c.off_layout && c.status !== 'VOIDED' : filter === 'PICK' ? c.authorised_by_name : c.status === filter));

    return (
        <div>
            <PageHeader title="Operation claims" subtitle="What the workers recorded at the scan station — confirm held claims, look at those out of sequence, void a wrong one (kept, with the reason)." />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {lines.map(l => <button key={l.id} type="button" onClick={() => set('line', l.id)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${l.id === lineId ? 'bg-indigo-600 text-white border-indigo-600' : l.mine ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-white text-slate-700 border-slate-200'}`}>{l.name}</button>)}
                <input type="date" className="ml-auto px-2 py-1.5 text-sm border border-slate-300 rounded-lg" value={date || data?.today || ''} max={data?.today || undefined} onChange={e => set('date', e.target.value === data?.today ? '' : e.target.value)} aria-label="Day" />
            </div>
            <ErrorBox text={error} />
            {!data ? (!error && <Loading />) : (<>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-3">
                    <Kpi label="Pieces" value={n2(t.pieces)} sub={`${t.claims} claims`} />
                    <Kpi label="Minutes earned" value={n2(t.earned_min)} sub="pieces × SAM" />
                    <Kpi label="At bulletin rates" value={rs(t.amount)} sub="confirmed claims" />
                    <Kpi label="Held" value={t.held} sub={`not on the layout (${t.off_layout}) or above the hour's maximum — confirm or void`} tone={t.held ? 'amber' : null} />
                    <Kpi label="Out of sequence · no card" value={`${t.out_of_sequence} · ${t.no_card}`} sub={`${t.voided} voided · ${t.bundle_picked} bundle(s) picked from the list`} tone={t.out_of_sequence ? 'amber' : null} />
                </div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                    {VIEWS.map(([k, l]) => <button key={k} type="button" onClick={() => set('view', k === 'claims' ? '' : k)} className={`px-3 py-1 rounded-lg text-xs font-bold border ${view === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
                    {view === 'claims' && <><span className="w-px h-5 bg-slate-200 mx-1" />{FILTERS.map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k)} className={`px-3 py-1 rounded-lg text-xs font-bold border ${filter === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}</>}
                    {!data.may_manage && <span className="ml-auto text-xs text-slate-400">You look only{data.date !== data.today ? ' — a past day is changed by the production manager' : ''}.</span>}
                </div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    {view === 'claims' ? (
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200"><tr>
                                <th className={th}>Time</th><th className={th}>Worker</th><th className={th}>Operation</th><th className={th}>Bundle</th><th className={th}>Size</th>
                                <th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Rate</th><th className={`${th} text-right`}>Amount</th>{data.may_manage && <th className={th} />}
                            </tr></thead>
                            <tbody>
                                {list.map(c => (
                                    <tr key={c.id} className={`border-t border-slate-100 ${c.status === 'VOIDED' ? 'opacity-50' : c.status === 'HELD' ? 'bg-amber-50' : ''}`}>
                                        <td className={`${td} text-xs text-slate-500`}>{new Date(c.claimed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                                        <td className={`${td} font-semibold`}>{c.name}</td>
                                        <td className="px-3 py-2 min-w-[220px] max-w-[340px]">#{c.seq_no} {c.operation}{c.part_name ? <span className="text-slate-400"> · {c.part_name}</span> : ''}
                                            <span className="block text-xs">{c.status === 'HELD' && <span className="block font-semibold text-amber-800">held — {c.hold_reason}</span>}
                                            {c.off_layout && c.status === 'ACTIVE' && <span className="block text-amber-800">not placed on it in the layout</span>}
                                            {c.out_of_sequence && c.status !== 'VOIDED' && <span className="block text-amber-800"><AlertTriangle size={11} className="inline -mt-0.5" /> before the previous operation</span>}
                                            {c.authorised_by_name && <span className="block text-slate-500">no card — {c.authorised_by_name}</span>}
                                            {c.worker_via === 'LAYOUT' && <span className="block text-slate-500">picked from the layout (no card)</span>}
                                            {c.status === 'VOIDED' && <span className="block text-rose-700">voided by {c.voided_by_name}: {c.void_reason}</span>}
                                            {c.confirmed_by_name && <span className="block text-emerald-700">confirmed by {c.confirmed_by_name}</span>}</span></td>
                                        <td className="px-3 py-2 font-mono text-xs max-w-[190px]">{c.bundle_code || '—'}<span className="block font-sans text-[10px] text-slate-400">{c.batch_code} · pcs {c.seq_from}–{c.seq_to}</span></td>
                                        <td className={td}>{c.size_name || '—'}</td>
                                        <td className={`${td} text-right tabular-nums font-bold ${c.status === 'VOIDED' ? 'line-through' : ''}`}>{c.qty}</td>
                                        <td className={`${td} text-right tabular-nums text-xs`}>₹{c.rate}</td>
                                        <td className={`${td} text-right tabular-nums`}>{c.status === 'ACTIVE' ? rs(c.qty * c.rate) : '—'}</td>
                                        {data.may_manage && <td className={`${td} text-right`}>{c.status !== 'VOIDED' && <span className="inline-flex gap-1">
                                            {c.status === 'HELD' && <button type="button" onClick={() => confirm(c)} className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50" title="Confirm — count it" aria-label="Confirm"><CheckCircle2 size={17} /></button>}
                                            <button type="button" onClick={() => setVoiding(c)} className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50" title="Void — with the reason" aria-label="Void"><Ban size={17} /></button>
                                        </span>}</td>}
                                    </tr>
                                ))}
                                {!list.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-sm text-slate-400">No claims{filter ? ' here' : ' on this day'}.</td></tr>}
                            </tbody>
                            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                                <td className={td} colSpan={5}>{list.length} claim{list.length !== 1 ? 's' : ''} · {new Set(list.map(c => c.employee_id)).size} worker(s)</td>
                                <td className={`${td} text-right tabular-nums`}>{list.filter(c => c.status !== 'VOIDED').reduce((s, c) => s + c.qty, 0)}</td><td className={td} />
                                <td className={`${td} text-right tabular-nums`}>{rs(list.filter(c => c.status === 'ACTIVE').reduce((s, c) => s + c.qty * c.rate, 0))}</td><td className={td} colSpan={data.may_manage ? 1 : 0} />
                            </tr></tfoot>
                        </table>
                    ) : (
                        <Groups rows={view === 'workers' ? data.by_worker : data.by_operation} first={view === 'workers' ? 'Worker' : 'Operation'} />
                    )}
                </div>
            </>)}
            {voiding && <VoidModal claim={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); load(); }} />}
        </div>
    );
}

function Kpi({ label, value, sub, tone }) {
    return <div className={`border rounded-xl px-3 py-2 ${tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-lg font-black text-slate-900 tabular-nums">{value}</p><p className="text-[11px] text-slate-500">{sub}</p></div>;
}
function Groups({ rows, first }) {
    const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
    return (
        <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200"><tr><th className={th}>{first}</th><th className={`${th} text-right`}>Claims</th><th className={`${th} text-right`}>Pieces</th><th className={`${th} text-right`}>Minutes earned</th><th className={`${th} text-right`}>At bulletin rates</th><th className={`${th} text-right`}>Held pieces</th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.key} className="border-t border-slate-100"><td className={`${td} font-semibold`}>{r.label}</td><td className={`${td} text-right tabular-nums`}>{r.claims}</td><td className={`${td} text-right tabular-nums font-bold`}>{r.pieces}</td><td className={`${td} text-right tabular-nums`}>{n2(r.earned_min)}</td><td className={`${td} text-right tabular-nums`}>{rs(r.amount)}</td><td className={`${td} text-right tabular-nums ${r.held ? 'text-amber-800 font-bold' : 'text-slate-400'}`}>{r.held || '—'}</td></tr>)}
                {!rows.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-400">Nothing yet.</td></tr>}</tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className={td}>{rows.length} {first === 'Worker' ? 'workers' : 'operations'}</td><td className={`${td} text-right tabular-nums`}>{sum('claims')}</td><td className={`${td} text-right tabular-nums`}>{sum('pieces')}</td><td className={`${td} text-right tabular-nums`}>{n2(sum('earned_min'))}</td><td className={`${td} text-right tabular-nums`}>{rs(sum('amount'))}</td><td className={`${td} text-right tabular-nums`}>{sum('held') || '—'}</td></tr></tfoot>
        </table>
    );
}
function VoidModal({ claim, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { await claimsApi.void(claim.id, reason); onDone(); } catch (err) { setError(apiError(err, 'Failed to void.')); setBusy(false); } };
    return (
        <Modal title="Void this claim" onClose={onClose}>
            <div className="space-y-3 w-[min(480px,86vw)]">
                <p className="text-sm text-slate-600">{claim.name} · #{claim.seq_no} {claim.operation} · {claim.bundle_code} · {claim.qty} pieces. The pieces become open again at this operation; the claim is kept, struck out, with your reason.</p>
                <Field label="Reason"><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="wrong bundle, wrong person, …" autoFocus /></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !reason.trim()}>Void</PrimaryButton></div>
            </div>
        </Modal>
    );
}
