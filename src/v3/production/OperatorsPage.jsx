// Operators & ID cards (28 Nov 2026, migration 97; operation-wise production and piece rate, phase 2). The people are 2.0's
// employee master (read only); 3.0 keeps each operator's skill grade (A highest — the IE, production manager, factory admin)
// and the ID card they scan at the section tablet (HR, production manager, factory admin issue, reissue, end and print).
// PC screen: every column kept; totals row.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Printer, History, RefreshCw, Ban } from 'lucide-react';
import Modal from '../../shared/Modal';
import { operatorsApi } from '../api/layoutApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { printCards } from './cardPrint';

const th = 'px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-3 py-2 whitespace-nowrap';
const fmtDay = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—');

export default function OperatorsPage() {
    const [perms, setPerms] = useState({});
    const [data, setData] = useState(null);
    const [all, setAll] = useState(false);
    const [line, setLine] = useState('');
    const [noCard, setNoCard] = useState(false);
    const [q, setQ] = useState('');
    const [sel, setSel] = useState(new Set());
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [modal, setModal] = useState(null);   // { kind: 'reissue' | 'revoke' | 'history', person }
    const load = useCallback(() => operatorsApi.list(all ? { all: '1' } : {}).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load the operators.'))), [all]);
    useEffect(() => { operatorsApi.permissions().then(r => setPerms(r.data)).catch(() => {}); }, []);
    useEffect(() => { load(); }, [load]);

    const lines = useMemo(() => [...new Map((data?.people || []).filter(p => p.line_id).map(p => [p.line_id, p.line_name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [data]);
    const list = (data?.people || []).filter(p => (!line || (line === 'none' ? !p.line_id : p.line_id === line)) && (!noCard || !p.card_code)
        && (!q || `${p.name} ${p.id} ${p.designation || ''} ${p.department || ''} ${p.card_code || ''}`.toLowerCase().includes(q.toLowerCase())));
    const chosen = list.filter(p => sel.has(p.id));
    const toggle = (id) => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const run = async (what, fn) => { setBusy(what); setError(''); try { await fn(); } catch (err) { setError(apiError(err, err.message || 'Something went wrong.')); } finally { setBusy(''); } };
    const issue = () => run('issue', async () => { await operatorsApi.issue(chosen.filter(p => !p.card_code).map(p => p.id)); await load(); });
    const print = () => run('print', async () => {
        const fresh = (await operatorsApi.list(all ? { all: '1' } : {})).data.people.filter(p => sel.has(p.id) && p.card_code);
        await printCards(fresh);
    });
    const grade = (p, g) => run(`g${p.id}`, async () => { const { data: d } = await operatorsApi.setGrade(p.id, g || null, p.grade_notes || null); setData(x => ({ ...x, people: x.people.map(y => (y.id === p.id ? { ...y, grade: d.grade } : y)) })); });
    const stale = data && data.last_punch_day && data.last_punch_day < data.today;

    return (
        <div>
            <PageHeader title="Operators & ID cards"
                subtitle="The people on the lines (from the employee master), their skill grade — A highest, as on the operation bulletin — and the ID card they scan at the section tablet. Print cards on A4 and cut them."
                actions={<>
                    {perms.cards && <SecondaryButton onClick={issue} disabled={!!busy || !chosen.some(p => !p.card_code)}><CreditCard size={14} /> Issue cards ({chosen.filter(p => !p.card_code).length})</SecondaryButton>}
                    {perms.cards && <PrimaryButton onClick={print} busy={busy === 'print'} disabled={!!busy || !chosen.some(p => p.card_code)}><Printer size={14} /> Print cards ({chosen.filter(p => p.card_code).length})</PrimaryButton>}
                </>} />
            {stale && <p className="mb-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Attendance last came in for {fmtDay(data.last_punch_day)} — today's punches aren't here yet, so “Today” shows nobody.</p>}
            <div className="flex flex-wrap items-center gap-3 mb-3">
                <select className={`${inputCls} max-w-[220px]`} value={line} onChange={e => setLine(e.target.value)} aria-label="Line">
                    <option value="">Every line</option>{lines.map(([id, n]) => <option key={id} value={id}>{n}</option>)}<option value="none">Not on a line</option>
                </select>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={noCard} onChange={e => setNoCard(e.target.checked)} /> Without a card</label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Everyone active (not only production)</label>
                <div className="ml-auto"><SearchInput value={q} onChange={setQ} placeholder="Name, number, card…" /></div>
            </div>
            <ErrorBox text={error} />
            {!data ? (!error && <Loading />) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 sticky top-0"><tr>
                            <th className={th}><input type="checkbox" aria-label="Select all shown" checked={list.length > 0 && list.every(p => sel.has(p.id))} onChange={e => setSel(e.target.checked ? new Set([...sel, ...list.map(p => p.id)]) : new Set([...sel].filter(id => !list.some(p => p.id === id))))} /></th>
                            <th className={th}>Name</th><th className={th}>No.</th><th className={th}>Designation</th><th className={th}>Department</th><th className={th}>Line</th>
                            <th className={th}>Grade</th><th className={th}>ID card</th><th className={th}>Today</th><th className={th} />
                        </tr></thead>
                        <tbody>
                            {list.map(p => (
                                <tr key={p.id} className={`border-t border-slate-100 ${sel.has(p.id) ? 'bg-indigo-50/50' : ''}`}>
                                    <td className={td}><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} /></td>
                                    <td className={`${td} font-semibold text-slate-800`}>{p.name}</td>
                                    <td className={`${td} tabular-nums text-slate-500`}>{p.id}</td>
                                    <td className={`${td} text-slate-600`}>{p.designation || '—'}</td>
                                    <td className={`${td} text-slate-600`}>{p.department || '—'}</td>
                                    <td className={td}>{p.line_name || <span className="text-slate-400">—</span>}</td>
                                    <td className={td}>{perms.grade
                                        ? <select className="px-1.5 py-1 text-xs border border-slate-300 rounded" value={p.grade || ''} onChange={e => grade(p, e.target.value)} disabled={busy === `g${p.id}`} aria-label={`Grade of ${p.name}`}><option value="">—</option><option value="A">A</option><option value="B">B</option><option value="C">C</option></select>
                                        : <b>{p.grade || '—'}</b>}</td>
                                    <td className={td}>{p.card_code ? <span className="font-mono text-xs font-bold text-slate-700">{p.card_code}</span> : <span className="text-xs text-slate-400">no card</span>}</td>
                                    <td className={`${td} text-xs`}>{p.punch_in ? <span className="text-emerald-700 font-semibold">in {p.punch_in.slice(0, 5)}{p.punch_out ? ` · out ${p.punch_out.slice(0, 5)}` : ''}</span> : <span className="text-slate-400">not punched</span>}</td>
                                    <td className={`${td} text-right`}>
                                        <span className="inline-flex gap-1">
                                            {perms.cards && p.card_code && <button type="button" onClick={() => setModal({ kind: 'reissue', person: p })} className="p-1.5 rounded text-slate-500 hover:bg-slate-100" title="New card (lost / damaged)"><RefreshCw size={14} /></button>}
                                            {perms.cards && p.card_code && <button type="button" onClick={() => setModal({ kind: 'revoke', person: p })} className="p-1.5 rounded text-slate-500 hover:bg-rose-50 hover:text-rose-600" title="End the card"><Ban size={14} /></button>}
                                            <button type="button" onClick={() => setModal({ kind: 'history', person: p })} className="p-1.5 rounded text-slate-500 hover:bg-slate-100" title="Cards and grade history"><History size={14} /></button>
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                            <td className={td} />
                            <td className={td} colSpan={5}>{list.length} people · {new Set(list.map(p => p.line_id).filter(Boolean)).size} line(s)</td>
                            <td className={td}>A {list.filter(p => p.grade === 'A').length} · B {list.filter(p => p.grade === 'B').length} · C {list.filter(p => p.grade === 'C').length}</td>
                            <td className={td}>{list.filter(p => p.card_code).length} with a card</td>
                            <td className={td}>{list.filter(p => p.punch_in).length} punched</td>
                            <td className={td} />
                        </tr></tfoot>
                    </table>
                </div>
            )}
            {modal?.kind === 'reissue' && <ReasonModal title={`New card for ${modal.person.name}`} hint={`${modal.person.card_code} stops working.`} label="Reason (lost, damaged …)" action="Issue the new card"
                onClose={() => setModal(null)} onGo={async (reason) => { await operatorsApi.reissue(modal.person.id, reason); setModal(null); await load(); }} />}
            {modal?.kind === 'revoke' && <ReasonModal title={`End ${modal.person.name}'s card`} hint={`${modal.person.card_code} stops working; no new card is made.`} label="Reason (left the factory, …)" action="End the card"
                onClose={() => setModal(null)} onGo={async (reason) => { await operatorsApi.revoke(modal.person.id, reason); setModal(null); await load(); }} />}
            {modal?.kind === 'history' && <HistoryModal person={modal.person} onClose={() => setModal(null)} />}
        </div>
    );
}

function ReasonModal({ title, hint, label, action, onClose, onGo }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { await onGo(reason); } catch (err) { setError(apiError(err, 'Failed.')); setBusy(false); } };
    return (
        <Modal title={title} onClose={onClose}>
            <div className="space-y-3 w-[min(480px,86vw)]">
                <p className="text-sm text-slate-600">{hint}</p>
                <Field label={label}><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !reason.trim()}>{action}</PrimaryButton></div>
            </div>
        </Modal>
    );
}

const ACTION = { CARD_ISSUED: 'Card issued', CARD_REISSUED: 'New card', CARD_REVOKED: 'Card ended', GRADE: 'Grade' };
function HistoryModal({ person, onClose }) {
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { operatorsApi.get(person.id).then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))); }, [person.id]);
    return (
        <Modal title={`${person.name} · No. ${person.id}`} onClose={onClose}>
            <div className="space-y-4 w-[min(640px,86vw)] text-sm">
                <ErrorBox text={error} />
                {!d ? (!error && <Loading />) : <>
                    <p className="text-slate-600">{[d.designation, d.department, d.line_name].filter(Boolean).join(' · ')} · grade <b>{d.grade || '—'}</b></p>
                    <div>
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400 mb-1">Cards</p>
                        {d.cards.length === 0 ? <p className="text-slate-400">No card yet.</p> : (
                            <ul className="space-y-1">{d.cards.map(c => <li key={c.card_code}><span className="font-mono font-bold">{c.card_code}</span> — issued {new Date(c.issued_at).toLocaleDateString()} by {c.issued_by_name || '—'}{c.revoked_at ? <span className="text-rose-700"> · ended {new Date(c.revoked_at).toLocaleDateString()} ({c.revoke_reason})</span> : <span className="text-emerald-700 font-semibold"> · in use</span>}</li>)}</ul>
                        )}
                    </div>
                    <div>
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400 mb-1">History</p>
                        {d.history.length === 0 ? <p className="text-slate-400">Nothing yet.</p> : (
                            <ul className="space-y-0.5 text-xs">{d.history.map((h, i) => <li key={i}><span className="text-slate-400">{new Date(h.created_at).toLocaleString()}</span> · <b>{ACTION[h.action] || h.action}</b>{h.action === 'GRADE' ? ` ${h.details?.from || '—'} → ${h.details?.to || '—'}` : ` ${h.details?.card_code || ''}${h.details?.reason ? ` (${h.details.reason})` : ''}`} · {h.user_name || '—'}</li>)}</ul>
                        )}
                    </div>
                </>}
            </div>
        </Modal>
    );
}
