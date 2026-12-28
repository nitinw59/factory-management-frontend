// One final audit (27 Dec 2026, migration 135): the lot and its plan, what the audit found (defect code × severity × pieces,
// the size), the verdict as it stands against the accept numbers; Finish (passed / failed — a failed lot needs what happens next),
// Cancel (reason); a failed lot is audited again after its 100 % check (a new audit pointing at this one).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Ban, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import Modal from '../../shared/Modal';
import { qualityApi, AuditStatus, AUDITOR, fmtDateTime } from '../api/qualityApi';
import { adminApi } from '../api/adminApi';
import { apiError } from '../api/mastersApi';
import { Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';
import { PlanFields, planBody, emptyPlan } from './FinalAuditsPage';

const th = 'px-3 py-2';
const td = 'px-3 py-1.5';
const SEV = [['CRITICAL', 'Critical', 'text-rose-800'], ['MAJOR', 'Major', 'text-orange-700'], ['MINOR', 'Minor', 'text-slate-700']];

export default function FinalAuditPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [a, setA] = useState(null);
    const [perms, setPerms] = useState({});
    const [codes, setCodes] = useState([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [nf, setNf] = useState({ defect_code_id: '', severity: 'MAJOR', qty: '1', size_id: '', note: '' });
    const [cq, setCq] = useState('');
    const [ask, setAsk] = useState(null);   // { kind: 'finish' | 'cancel' | 'reaudit', text, f? }
    const load = useCallback(() => qualityApi.audit(id).then(r => setA(r.data)).catch(e => setError(apiError(e, 'Failed to load the audit.'))), [id]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        qualityApi.permissions().then(r => setPerms(r.data)).catch(() => {});
        adminApi.defectCodes().then(r => setCodes(r.data.filter(c => c.is_active))).catch(() => {});
    }, []);
    const run = async (fn) => { setBusy(true); setError(''); try { const r = await fn(); if (r?.data?.id) setA(r.data); return r?.data || true; } catch (e) { setError(apiError(e, 'Failed.')); return null; } finally { setBusy(false); } };
    const shownCodes = useMemo(() => codes.filter(c => !cq || `${c.code} ${c.category} ${c.description}`.toLowerCase().includes(cq.toLowerCase())), [codes, cq]);
    if (!a) return error ? <ErrorBox text={error} /> : <Loading />;

    const open = a.status === 'OPEN';
    const canEdit = perms.manage && open;
    const v = a.verdict;
    const add = async () => {
        const ok = await run(() => qualityApi.addDefect(id, { defect_code_id: nf.defect_code_id, severity: nf.severity, qty: Number(nf.qty), size_id: nf.size_id || undefined, note: nf.note.trim() || undefined }));
        if (ok) { setNf({ ...nf, defect_code_id: '', qty: '1', note: '' }); setCq(''); }
    };
    const bySev = (s) => a.defects.filter(x => x.severity === s).reduce((t, x) => t + x.qty, 0);
    const accept = { CRITICAL: a.accept_critical, MAJOR: a.accept_major, MINOR: a.accept_minor };
    return (
        <div>
            <Link to="/v3/quality/audits" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-indigo-600 mb-3"><ArrowLeft size={15} /> Final audits</Link>
            <div className="flex flex-wrap items-center gap-3 mb-1">
                <h1 className="text-2xl font-black text-slate-900">{a.audit_no}</h1><AuditStatus s={a.status} />
                <span className="text-sm text-slate-500">{a.order_no} · Buyer <b className="text-slate-700">{a.customer_name}</b>{a.buyer_po_no ? ` · PO ${a.buyer_po_no}` : ''} · L{a.line_no} {a.style_code} · <b className="text-slate-700">{a.colour || '—'}</b></span>
                <span className="ml-auto flex gap-2">
                    {canEdit && <SecondaryButton onClick={() => setAsk({ kind: 'cancel', text: '' })}><Ban size={14} /> Cancel audit</SecondaryButton>}
                    {perms.manage && a.status === 'FAILED' && !a.next_audit_id && <PrimaryButton onClick={() => setAsk({ kind: 'reaudit', f: emptyPlan({ lot_size: String(a.lot_size), inspection_level: a.inspection_level, aql_major: String(a.aql_major), aql_minor: String(a.aql_minor), auditor_type: a.auditor_type, auditor_name: a.auditor_name || '' }) })}><RotateCcw size={14} /> Audit again</PrimaryButton>}
                    {canEdit && <PrimaryButton busy={busy} onClick={() => setAsk({ kind: 'finish', text: '' })}>{v.pass ? <CheckCircle2 size={14} /> : <XCircle size={14} />} Finish — {v.pass ? 'passed' : 'failed'}</PrimaryButton>}
                </span>
            </div>
            <p className="text-sm text-slate-600 mb-3">
                {AUDITOR[a.auditor_type]}{a.auditor_name ? ` (${a.auditor_name})` : ''} · started {fmtDateTime(a.created_at)} by {a.created_by || '—'}
                {a.finished_at && ` · finished ${fmtDateTime(a.finished_at)} by ${a.finished_by || '—'}`}
                {a.cancelled_at && ` · cancelled ${fmtDateTime(a.cancelled_at)} by ${a.cancelled_by || '—'}: ${a.cancel_reason}`}
            </p>
            {a.chain.length > 1 && <p className="text-xs text-slate-500 mb-3">Audits of this lot: {a.chain.map((c, i) => <span key={c.id}>{i > 0 && ' → '}{c.id === a.id ? <b>{c.audit_no}</b> : <Link to={`/v3/quality/audits/${c.id}`} className="text-indigo-700 hover:underline">{c.audit_no}</Link>} <span className="lowercase">({c.status})</span></span>)}</p>}
            {a.next_audit_id && <p className="text-sm mb-3">Audited again: <Link to={`/v3/quality/audits/${a.next_audit_id}`} className="font-bold text-indigo-700 hover:underline">{a.next_audit_no}</Link></p>}
            <ErrorBox text={error} />

            <div className="grid md:grid-cols-4 gap-3 mb-4">
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Lot</p><p className="text-2xl font-black tabular-nums">{a.lot_size}</p><p className="text-xs text-slate-500">pieces offered</p></div>
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Sample</p><p className="text-2xl font-black tabular-nums">{a.sample_size}</p><p className="text-xs text-slate-500">level {a.inspection_level} · letter {a.code_letter} · AQL {a.aql_major} major / {a.aql_minor} minor{a.plan_edited ? ' · plan typed' : ''}</p></div>
                {SEV.slice(1).map(([s, l]) => {
                    const n = s === 'MAJOR' ? v.major : v.minor; const ac = accept[s];
                    return <div key={s} className={`border rounded-xl px-3 py-2.5 ${n > ac ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-white'}`}><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{l}</p><p className={`text-2xl font-black tabular-nums ${n > ac ? 'text-rose-700' : ''}`}>{n} <span className="text-base text-slate-400">/ accept {ac}</span></p><p className="text-xs text-slate-500">{n > ac ? 'over — the lot fails' : `${ac - n} more allowed`}</p></div>;
                })}
            </div>
            <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${v.pass ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-rose-300 bg-rose-50 text-rose-900'}`}>
                {open ? <><b>{v.pass ? 'Passes so far' : 'Fails'}</b>{v.critical ? ` — ${v.critical} critical (none allowed)` : ''}{!v.pass && v.fails.length ? ` — ${v.fails.join('; ')}` : ''}. Check all {a.sample_size} pieces before you finish.</>
                    : <><b>{a.status === 'PASSED' ? 'Passed' : a.status === 'FAILED' ? 'Failed' : 'Cancelled'}</b>{v.fails.length ? ` — ${v.fails.join('; ')}` : ''}{a.result_note ? ` · ${a.result_note}` : ''}</>}
            </div>
            {a.notes && <p className="text-sm text-slate-600 mb-3"><b>Notes:</b> {a.notes}</p>}

            <h2 className="font-black text-slate-800 mb-2">What the audit found</h2>
            {canEdit && (
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 mb-3">
                    <div className="grid md:grid-cols-[1fr_2fr_1fr_0.7fr_1fr] gap-3 items-end">
                        <Field label="Find code"><input className={inputCls} value={cq} onChange={e => setCq(e.target.value)} placeholder="Code, category…" /></Field>
                        <Field label="Defect code *"><select className={inputCls} value={nf.defect_code_id} onChange={e => setNf({ ...nf, defect_code_id: e.target.value })}>
                            <option value="">— pick —</option>
                            {shownCodes.map(c => <option key={c.id} value={c.id}>{c.code} · {c.description}{c.category ? ` (${c.category})` : ''}</option>)}
                        </select></Field>
                        <Field label="Severity *"><select className={inputCls} value={nf.severity} onChange={e => setNf({ ...nf, severity: e.target.value })}>{SEV.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                        <Field label="Pieces *"><input className={inputCls} type="number" min="1" value={nf.qty} onChange={e => setNf({ ...nf, qty: e.target.value })} /></Field>
                        <Field label="Size"><select className={inputCls} value={nf.size_id} onChange={e => setNf({ ...nf, size_id: e.target.value })}><option value="">—</option>{a.sizes.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                    </div>
                    <div className="flex gap-3 items-end mt-3">
                        <div className="flex-1"><Field label="Note"><input className={inputCls} value={nf.note} onChange={e => setNf({ ...nf, note: e.target.value })} placeholder="Where on the garment, carton no. …" /></Field></div>
                        <PrimaryButton busy={busy} disabled={busy || !nf.defect_code_id || !(Number(nf.qty) >= 1)} onClick={add}><Plus size={14} /> Add finding</PrimaryButton>
                    </div>
                </div>
            )}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mb-4">
                <table className="w-full text-sm min-w-[760px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr><th className={th}>Defect</th><th className={th}>Severity</th><th className={th}>Size</th><th className={`${th} text-right`}>Pieces</th><th className={th}>Note</th><th className={th}>By</th>{canEdit && <th className={th} />}</tr></thead>
                    <tbody>
                        {a.defects.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-slate-400">Nothing found{open ? ' yet' : ''}.</td></tr>}
                        {a.defects.map(x => (
                            <tr key={x.id} className="border-t border-slate-100">
                                <td className={td}><b>{x.code}</b> <span className="text-xs text-slate-600">{x.description}</span></td>
                                <td className={`${td} font-semibold ${SEV.find(s => s[0] === x.severity)?.[2]}`}>{x.severity[0] + x.severity.slice(1).toLowerCase()}</td>
                                <td className={td}>{x.size || '—'}</td>
                                <td className={`${td} text-right tabular-nums font-bold`}>{x.qty}</td>
                                <td className={`${td} text-xs`}>{x.note || ''}</td>
                                <td className={`${td} text-xs text-slate-500 whitespace-nowrap`}>{x.created_by || '—'} · {fmtDateTime(x.created_at)}</td>
                                {canEdit && <td className={td}><button type="button" className="p-1 text-slate-400 hover:text-rose-600" onClick={() => run(() => qualityApi.removeDefect(id, x.id))} aria-label={`Remove ${x.code}`}><Trash2 size={14} /></button></td>}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className={th} colSpan={3}>Total · {SEV.map(([s, l]) => `${l} ${bySev(s)}`).join(' · ')}</td><td className={`${th} text-right tabular-nums`}>{a.defects.reduce((t, x) => t + x.qty, 0)}</td><td colSpan={canEdit ? 3 : 2} /></tr></tfoot>
                </table>
            </div>

            {ask && (
                <Modal title={ask.kind === 'finish' ? `Finish ${a.audit_no} — ${v.pass ? 'passed' : 'failed'}` : ask.kind === 'cancel' ? `Cancel ${a.audit_no}` : `Audit ${a.audit_no}'s lot again`} onClose={() => setAsk(null)}>
                    <div className="space-y-3 w-[min(640px,88vw)]">
                        {ask.kind === 'finish' && <p className="text-sm text-slate-600">{v.pass ? `${v.major} major / ${v.minor} minor in ${a.sample_size} checked — within the accept numbers. The lot passes; dispatch of these ${a.lot_size} pieces stops warning.` : `The lot fails: ${v.fails.join('; ')}. Write what happens next (for example a 100 % check of the lot, then audit again).`}</p>}
                        {ask.kind === 'cancel' && <p className="text-sm text-slate-600">The audit is kept, marked cancelled; its findings stay.</p>}
                        {ask.kind === 'reaudit' ? <PlanFields f={ask.f} setF={(f) => setAsk({ ...ask, f })} />
                            : <Field label={ask.kind === 'finish' ? (v.pass ? 'Note (optional)' : 'What happens next *') : 'Reason *'}><textarea className={`${inputCls} min-h-[60px]`} value={ask.text} onChange={e => setAsk({ ...ask, text: e.target.value })} autoFocus /></Field>}
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setAsk(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy || (ask.kind !== 'reaudit' && !(ask.kind === 'finish' && v.pass) && !ask.text.trim()) || (ask.kind === 'reaudit' && !(Number(ask.f.lot_size) >= 1))} onClick={async () => {
                                if (ask.kind === 'reaudit') { const r = await run(() => qualityApi.reaudit(id, planBody(ask.f))); if (r?.id) { setAsk(null); navigate(`/v3/quality/audits/${r.id}`); } return; }
                                const r = await run(() => (ask.kind === 'finish' ? qualityApi.finish(id, ask.text.trim() || undefined) : qualityApi.cancel(id, ask.text.trim())));
                                if (r) setAsk(null);
                            }}>{ask.kind === 'finish' ? 'Finish the audit' : ask.kind === 'cancel' ? 'Cancel the audit' : 'Start the re-audit'}</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
