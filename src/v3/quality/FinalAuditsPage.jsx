// Final audits (27 Dec 2026, migration 135): AQL audits of finished lots (order line × colour) before dispatch — the list, and a
// new audit: pick the order, the lot (finished, not yet covered by a passed audit), who audits, the level and AQLs; the plan
// (ANSI/ASQ Z1.4 single sampling, normal) shows live; a buyer's / third party's own plan may be typed over it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import Modal from '../../shared/Modal';
import { qualityApi, AuditStatus, AUDITOR, AQLS, fmtDateTime } from '../api/qualityApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, useRowLink } from '../components/ui';

const th = 'px-3 py-2';
const td = 'px-3 py-1.5';
const TABS = [['', 'All'], ['OPEN', 'Open'], ['PASSED', 'Passed'], ['FAILED', 'Failed'], ['CANCELLED', 'Cancelled']];

export default function FinalAuditsPage() {
    const [sp, setSp] = useSearchParams();
    const status = sp.get('status') || '';
    const order = sp.get('order') || '';
    const [q, setQ] = useState('');
    const [rows, setRows] = useState(null);
    const [perms, setPerms] = useState({});
    const [error, setError] = useState('');
    const [adding, setAdding] = useState(false);
    const rowLink = useRowLink();
    const load = useCallback(() => {
        setError('');
        qualityApi.audits({ status: status || undefined, order_id: order || undefined, q: q.trim() || undefined }).then(r => setRows(r.data)).catch(e => setError(apiError(e, 'Failed to load the audits.')));
    }, [status, order, q]);
    useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
    useEffect(() => { qualityApi.permissions().then(r => setPerms(r.data)).catch(() => {}); }, []);
    useEffect(() => { if (order && sp.get('new') === '1' && perms.manage) setAdding(true); }, [order, sp, perms.manage]);
    const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };

    const tot = (rows || []).reduce((a, r) => ({ lot: a.lot + r.lot_size, sample: a.sample + r.sample_size, c: a.c + r.verdict.critical, M: a.M + r.verdict.major, m: a.m + r.verdict.minor }), { lot: 0, sample: 0, c: 0, M: 0, m: 0 });
    return (
        <div>
            <PageHeader title="Final audits" subtitle="AQL audits of finished lots before dispatch — a lot is an order line × colour. Dispatch warns when what ships is not covered by a passed audit."
                actions={perms.manage && <PrimaryButton onClick={() => setAdding(true)}><Plus size={14} /> New audit</PrimaryButton>} />
            {perms.ready === false && <ErrorBox text="Final audits need database migration 135 — ask the admin to run it." />}
            <ErrorBox text={error} />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="flex rounded-lg border border-slate-300 overflow-hidden">
                    {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => set('status', k)} className={`px-3 py-1.5 text-sm font-semibold ${status === k ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>)}
                </div>
                <div className="w-72"><SearchInput value={q} onChange={setQ} placeholder="Audit, order, buyer, PO, colour…" /></div>
                {order && <span className="text-sm text-slate-600">One order only · <button type="button" className="text-indigo-700 font-semibold hover:underline" onClick={() => set('order', '')}>show all</button></span>}
            </div>
            {!rows ? <Loading /> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1100px]">
                        <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left">
                            <tr><th className={th}>Audit</th><th className={th}>Order · buyer</th><th className={th}>Line · colour</th><th className={th}>By</th><th className={`${th} text-right`}>Lot</th>
                                <th className={th}>Plan</th><th className={`${th} text-right`}>Sample</th><th className={`${th} text-right`}>Crit.</th><th className={`${th} text-right`}>Major</th><th className={`${th} text-right`}>Minor</th><th className={th}>Status</th><th className={th}>When</th></tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={12} className="px-3 py-4 text-slate-400">No audits{status ? ` ${status.toLowerCase()}` : ''}.</td></tr>}
                            {rows.map(a => (
                                <tr key={a.id} {...rowLink(`/v3/quality/audits/${a.id}`)} className="border-t border-slate-100 hover:bg-indigo-50/40 cursor-pointer">
                                    <td className={td}><Link to={`/v3/quality/audits/${a.id}`} className="font-bold text-indigo-700 hover:underline">{a.audit_no}</Link>{a.previous_audit_no && <span className="block text-xs text-slate-500">re-audit of {a.previous_audit_no}</span>}</td>
                                    <td className={td}>{a.order_no}<span className="block text-xs text-slate-500">{a.customer_name}{a.buyer_po_no ? ` · PO ${a.buyer_po_no}` : ''}</span></td>
                                    <td className={td}>L{a.line_no} {a.style_code}<span className="block text-xs text-slate-600">{a.colour || '—'}</span></td>
                                    <td className={td}>{AUDITOR[a.auditor_type]}{a.auditor_name && <span className="block text-xs text-slate-500">{a.auditor_name}</span>}</td>
                                    <td className={`${td} text-right tabular-nums`}>{a.lot_size}</td>
                                    <td className={`${td} text-xs`}>{a.inspection_level} · {a.code_letter} · AQL {a.aql_major}/{a.aql_minor}{a.plan_edited && <span className="block text-amber-700">plan typed</span>}</td>
                                    <td className={`${td} text-right tabular-nums`}>{a.sample_size}</td>
                                    <td className={`${td} text-right tabular-nums ${a.verdict.critical ? 'text-rose-700 font-bold' : ''}`}>{a.verdict.critical}</td>
                                    <td className={`${td} text-right tabular-nums ${a.verdict.major > a.accept_major ? 'text-rose-700 font-bold' : ''}`}>{a.verdict.major}<span className="text-slate-400"> / {a.accept_major}</span></td>
                                    <td className={`${td} text-right tabular-nums ${a.verdict.minor > a.accept_minor ? 'text-rose-700 font-bold' : ''}`}>{a.verdict.minor}<span className="text-slate-400"> / {a.accept_minor}</span></td>
                                    <td className={td}><AuditStatus s={a.status} />{a.status === 'FAILED' && !a.next_audit_id && <span className="block text-xs text-rose-700">audit again</span>}{a.next_audit_no && <span className="block text-xs text-slate-500">→ {a.next_audit_no}</span>}</td>
                                    <td className={`${td} text-xs whitespace-nowrap`}>{fmtDateTime(a.finished_at || a.created_at)}<span className="block text-slate-500">{a.finished_by || a.created_by}</span></td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums">
                            <td className={`${th} text-left`} colSpan={4}>Total · {rows.length} audit(s) · {rows.filter(r => r.status === 'PASSED').length} passed · {rows.filter(r => r.status === 'FAILED').length} failed</td>
                            <td className={th}>{tot.lot}</td><td /><td className={th}>{tot.sample}</td><td className={th}>{tot.c}</td><td className={th}>{tot.M}</td><td className={th}>{tot.m}</td><td colSpan={2} />
                        </tr></tfoot>
                    </table>
                </div>
            )}
            {adding && <NewAuditModal orderId={order} onClose={() => { setAdding(false); if (sp.get('new')) set('new', ''); }} />}
        </div>
    );
}

// The plan fields shared with a re-audit (FinalAuditPage)
export function PlanFields({ f, setF, lotMax }) {
    const [plan, setPlan] = useState(null);
    const [err, setErr] = useState('');
    useEffect(() => {
        const lot = Number(f.lot_size);
        if (!Number.isInteger(lot) || lot < 1) { setPlan(null); return undefined; }
        const t = setTimeout(() => qualityApi.aql({ lot, level: f.inspection_level, major: f.aql_major, minor: f.aql_minor }).then(r => { setPlan(r.data); setErr(''); }).catch(e => setErr(apiError(e, 'No plan.'))), 200);
        return () => clearTimeout(t);
    }, [f.lot_size, f.inspection_level, f.aql_major, f.aql_minor]);
    const own = f.auditor_type !== 'INTERNAL';
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label="Lot size (pcs) *" hint={lotMax != null ? `finished, not yet passed: ${lotMax}` : undefined}><input className={inputCls} type="number" min="1" value={f.lot_size} onChange={e => setF({ ...f, lot_size: e.target.value })} /></Field>
                <Field label="Inspection level"><select className={inputCls} value={f.inspection_level} onChange={e => setF({ ...f, inspection_level: e.target.value })}>{['I', 'II', 'III'].map(l => <option key={l} value={l}>{l}{l === 'II' ? ' (normal)' : ''}</option>)}</select></Field>
                <Field label="AQL major"><select className={inputCls} value={f.aql_major} onChange={e => setF({ ...f, aql_major: e.target.value })}>{AQLS.map(a => <option key={a} value={a}>{a}</option>)}</select></Field>
                <Field label="AQL minor"><select className={inputCls} value={f.aql_minor} onChange={e => setF({ ...f, aql_minor: e.target.value })}>{AQLS.map(a => <option key={a} value={a}>{a}</option>)}</select></Field>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label="Audited by"><select className={inputCls} value={f.auditor_type} onChange={e => setF({ ...f, auditor_type: e.target.value })}>{Object.entries(AUDITOR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <div className="col-span-1 sm:col-span-3"><Field label={own ? 'Inspector / agency *' : 'Inspector (optional)'}><input className={inputCls} value={f.auditor_name} onChange={e => setF({ ...f, auditor_name: e.target.value })} placeholder={own ? 'e.g. buyer QA name or the agency' : ''} /></Field></div>
            </div>
            {err && <p className="text-sm text-rose-700">{err}</p>}
            {plan && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
                    <p><b>Plan</b> — code letter <b>{plan.code_letter}</b>: check <b>{plan.sample_size}</b> of {plan.lot_size}{plan.full_check ? ' (every piece — the lot is small)' : ''}; accept <b>0</b> critical, <b>{plan.accept_major}</b> major, <b>{plan.accept_minor}</b> minor. One more than that fails the lot.</p>
                    <p className="text-xs mt-1">{own ? 'The buyer\'s / agency\'s own plan may differ — type it below (otherwise this one is used).' : 'Typing your own numbers below is recorded as a changed plan.'}</p>
                    <div className="grid grid-cols-3 gap-3 mt-2">
                        <Field label="Sample size"><input className={inputCls} type="number" min="1" value={f.sample_size} placeholder={String(plan.sample_size)} onChange={e => setF({ ...f, sample_size: e.target.value })} /></Field>
                        <Field label="Accept major"><input className={inputCls} type="number" min="0" value={f.accept_major} placeholder={String(plan.accept_major)} onChange={e => setF({ ...f, accept_major: e.target.value })} /></Field>
                        <Field label="Accept minor"><input className={inputCls} type="number" min="0" value={f.accept_minor} placeholder={String(plan.accept_minor)} onChange={e => setF({ ...f, accept_minor: e.target.value })} /></Field>
                    </div>
                </div>
            )}
            <Field label="Notes"><textarea className={`${inputCls} min-h-[50px]`} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="Cartons opened, packing checked …" /></Field>
        </div>
    );
}
export const planBody = (f) => ({
    lot_size: Number(f.lot_size), inspection_level: f.inspection_level, aql_major: Number(f.aql_major), aql_minor: Number(f.aql_minor),
    auditor_type: f.auditor_type, auditor_name: f.auditor_name.trim() || undefined, notes: f.notes.trim() || undefined,
    sample_size: f.sample_size === '' ? undefined : Number(f.sample_size), accept_major: f.accept_major === '' ? undefined : Number(f.accept_major), accept_minor: f.accept_minor === '' ? undefined : Number(f.accept_minor),
});
export const emptyPlan = (over = {}) => ({ lot_size: '', inspection_level: 'II', aql_major: '2.5', aql_minor: '4', auditor_type: 'INTERNAL', auditor_name: '', notes: '', sample_size: '', accept_major: '', accept_minor: '', ...over });

function NewAuditModal({ orderId, onClose }) {
    const navigate = useNavigate();
    const [orders, setOrders] = useState([]);
    const [oq, setOq] = useState('');
    const [oid, setOid] = useState(orderId || '');
    const [lots, setLots] = useState(null);
    const [lot, setLot] = useState(null);
    const [f, setF] = useState(emptyPlan());
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => { qualityApi.orders().then(r => setOrders(r.data)).catch(e => setErr(apiError(e, 'Failed to load orders.'))); }, []);
    useEffect(() => {
        setLots(null); setLot(null);
        if (oid) qualityApi.lots(oid).then(r => setLots(r.data.lots)).catch(e => setErr(apiError(e, 'Failed to load the lots.')));
    }, [oid]);
    const shown = useMemo(() => orders.filter(o => !oq || `${o.order_no} ${o.customer_name} ${o.buyer_po_no || ''}`.toLowerCase().includes(oq.toLowerCase())), [orders, oq]);
    const free = (l) => Math.max(0, l.finished - (l.passed_qty || 0));
    const pick = (l) => { setLot(l); setF(emptyPlan({ ...f, lot_size: String(free(l) || l.ready || '') })); };
    const save = async () => {
        setBusy(true); setErr('');
        try {
            const r = await qualityApi.createAudit({ order_id: oid, line_id: lot.line_id, garment_colour_id: lot.colour_id, ...planBody(f) });
            navigate(`/v3/quality/audits/${r.data.id}`);
        } catch (e) { setErr(apiError(e, 'Failed.')); } finally { setBusy(false); }
    };
    const T = (lots || []).reduce((a, l) => ({ o: a.o + l.ordered, f: a.f + l.finished, d: a.d + l.dispatched, r: a.r + l.ready, p: a.p + (l.passed_qty || 0) }), { o: 0, f: 0, d: 0, r: 0, p: 0 });
    return (
        <Modal title="New final audit" onClose={onClose}>
            <div className="space-y-3 w-[min(860px,90vw)]">
                <ErrorBox text={err} />
                <div className="grid sm:grid-cols-[1fr_2fr] gap-3">
                    <Field label="Find order"><input className={inputCls} value={oq} onChange={e => setOq(e.target.value)} placeholder="Order, buyer, PO…" /></Field>
                    <Field label="Sales order *"><select className={inputCls} value={oid} onChange={e => setOid(e.target.value)}>
                        <option value="">— pick an order —</option>
                        {shown.map(o => <option key={o.id} value={o.id}>{o.order_no} · {o.customer_name}{o.buyer_po_no ? ` · PO ${o.buyer_po_no}` : ''}{o.status === 'SHIPPED' ? ' (shipped)' : ''}</option>)}
                    </select></Field>
                </div>
                {oid && !lots && <Loading />}
                {lots && (
                    <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-64 overflow-y-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-right sticky top-0"><tr><th className={`${th} text-left`}>Lot: line · colour</th><th className={th}>Ordered</th><th className={th}>Finished</th><th className={th}>Dispatched</th><th className={th}>Ready</th><th className={th}>Passed</th><th className={`${th} text-left`}>Last audit</th></tr></thead>
                            <tbody>{lots.map(l => {
                                const on = lot && lot.line_id === l.line_id && lot.colour_id === l.colour_id;
                                return (
                                    <tr key={`${l.line_id}|${l.colour_id}`} onClick={() => pick(l)} className={`border-t border-slate-100 text-right tabular-nums cursor-pointer ${on ? 'bg-indigo-100' : 'hover:bg-indigo-50'}`}>
                                        <td className={`${td} text-left`}><input type="radio" readOnly checked={!!on} className="mr-2" aria-label={`Lot line ${l.line_no} ${l.colour}`} />L{l.line_no} {l.style_code} · <b>{l.colour}</b></td>
                                        <td className={td}>{l.ordered}</td><td className={td}>{l.finished}</td><td className={td}>{l.dispatched}</td><td className={`${td} text-emerald-700 font-semibold`}>{l.ready}</td>
                                        <td className={td}>{l.passed_qty || 0}</td>
                                        <td className={`${td} text-left text-xs`}>{l.last ? <>{l.last.audit_no} <AuditStatus s={l.last.status} /></> : '—'}</td>
                                    </tr>
                                );
                            })}</tbody>
                            <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums"><td className={`${th} text-left`}>Total · {lots.length} lot(s)</td><td className={th}>{T.o}</td><td className={th}>{T.f}</td><td className={th}>{T.d}</td><td className={th}>{T.r}</td><td className={th}>{T.p}</td><td /></tr></tfoot>
                        </table>
                    </div>
                )}
                {lot && <PlanFields f={f} setF={setF} lotMax={free(lot)} />}
                <div className="flex justify-end gap-2">
                    <SecondaryButton onClick={onClose}>Back</SecondaryButton>
                    <PrimaryButton busy={busy} disabled={busy || !lot || !(Number(f.lot_size) >= 1) || (f.auditor_type !== 'INTERNAL' && !f.auditor_name.trim())} onClick={save}>Start the audit</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}
