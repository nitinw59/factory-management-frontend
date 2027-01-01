// Samples — /v3/samples (26 Nov 2026, migration 91; backend controllers/v3/samplesController.js). Fabric and trims for PP,
// size set and other samples: the merchandiser raises a sample request on an order line (garments per colour × size);
// on submit the Order BOM gives the trims (a trim order of kind SAMPLE — the trim store prepares a kit and hands it to
// sampling) and the fabric (the fabric store cuts metres off a free roll). The store records each handover (no receiver
// login yet). Everything comes from free stock and shows apart in the order's cost.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Settings2, Lock, Unlock } from 'lucide-react';
import Modal from '../../shared/Modal';
import { samplesApi } from '../api/samplesApi';
import { apiError } from '../api/mastersApi';
import { useV3Live } from '../live';
import { PageHeader, SearchInput, ErrorBox, Loading, PrimaryButton, SecondaryButton, inputCls } from '../components/ui';
import { PlanChip, Rounds, day as dayOf } from './samplePlanShared';

export const SAMPLE_STATUS = {
    DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
    SUBMITTED: { label: 'Open', cls: 'bg-sky-50 text-sky-800 border-sky-300' },
    CLOSED: { label: 'Closed', cls: 'bg-indigo-50 text-indigo-700 border-indigo-300' },
    CANCELLED: { label: 'Cancelled', cls: 'bg-slate-50 text-slate-400 border-slate-200 line-through' },
};
const TRIM_TEXT = { OPEN: 'to hand over', PARTLY_ISSUED: 'handed in part', ISSUED: 'handed over', CLOSED: 'closed', CANCELLED: 'cancelled' };
const TABS = [['approval', 'Buyer approval'], ['SUBMITTED', 'Open'], ['trims', 'Trims to hand over'], ['fabric', 'Fabric to issue'], ['DRAFT', 'Drafts'], ['CLOSED,CANCELLED', 'Done'], ['ALL', 'All']];
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—');

export default function SamplesPage() {
    const [params, setParams] = useSearchParams();
    const [perm, setPerm] = useState(null);
    const [rows, setRows] = useState(null);
    const [search, setSearch] = useState('');
    const [error, setError] = useState('');
    const [typesOpen, setTypesOpen] = useState(false);
    useEffect(() => { samplesApi.permissions().then(r => setPerm(r.data)).catch(() => setPerm({})); }, []);
    const tab = params.get('tab') || params.get('status') || (perm ? (perm.trims && !perm.request ? 'trims' : perm.fabric && !perm.request ? 'fabric' : 'SUBMITTED') : null);
    const load = useCallback(() => {
        if (!tab || tab === 'approval') return;
        setError('');
        const status = ['trims', 'fabric'].includes(tab) ? 'SUBMITTED' : tab === 'ALL' ? undefined : tab;
        samplesApi.list({ status, q: search.trim() || undefined }).then(r => setRows(r.data)).catch(err => setError(apiError(err, 'Failed to load the samples.')));
    }, [tab, search]);
    useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
    useV3Live(load);
    const shown = !rows ? null : tab === 'trims' ? rows.filter(x => ['OPEN', 'PARTLY_ISSUED'].includes(x.trim_status)) : tab === 'fabric' ? rows.filter(x => x.fabric_open > 0) : rows;

    return (
        <div>
            <PageHeader title="Samples" subtitle="Fabric and trims for proto, fit, PP, size set and other samples. The merchandiser raises a request on an order line; the Order BOM gives what it needs. The trim store hands a kit to sampling and the fabric store cuts metres off a free roll — each records who took it. All from free stock; the order's cost shows samples apart."
                actions={<>
                    <SearchInput value={search} onChange={setSearch} placeholder="Request, order, style, customer, type" />
                    {perm?.types && <SecondaryButton onClick={() => setTypesOpen(true)}><Settings2 size={14} /> Sample types</SecondaryButton>}
                    {perm?.request && <Link to="/v3/samples/new"><PrimaryButton><Plus size={14} /> New sample request</PrimaryButton></Link>}
                </>} />
            <div className="flex flex-wrap gap-1 mb-3 border-b border-slate-200">
                {TABS.map(([k, label]) => (
                    <button key={k} type="button" onClick={() => { setRows(null); setParams({ tab: k }); }}
                        className={`px-3 py-2 text-sm font-bold border-b-2 -mb-px ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{label}</button>
                ))}
            </div>
            <ErrorBox text={error} />
            {tab === 'approval' ? <ApprovalList search={search} /> : !shown ? <Loading /> : shown.length === 0 ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6 text-center">No sample requests here.</p> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1000px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                            <th className="px-4 py-2.5">Request</th><th className="px-3 py-2.5">Type</th><th className="px-3 py-2.5">Order · line · style</th><th className="px-3 py-2.5 text-right">Garments</th>
                            <th className="px-3 py-2.5">Needed by</th><th className="px-3 py-2.5">Trims</th><th className="px-3 py-2.5">Fabric</th><th className="px-3 py-2.5">Status</th></tr></thead>
                        <tbody>{shown.map(x => {
                            const st = SAMPLE_STATUS[x.status] || SAMPLE_STATUS.DRAFT;
                            const late = x.status === 'SUBMITTED' && x.needed_by && x.needed_by < new Date().toISOString().slice(0, 10);
                            return (
                                <tr key={x.id} className="border-t border-slate-100 hover:bg-slate-50 align-top">
                                    <td className="px-4 py-2.5"><Link to={`/v3/samples/${x.id}`} className="font-bold text-indigo-700 hover:underline whitespace-nowrap">{x.request_no}</Link></td>
                                    <td className="px-3 py-2.5">{x.type_name}{x.round_no > 1 ? <span className="text-slate-500"> · round {x.round_no}</span> : ''}{!x.issues_material && <span className="block text-[11px] text-slate-500">from bulk — nothing issued</span>}</td>
                                    <td className="px-3 py-2.5">{x.order_no} · line {x.line_no}{x.style_code ? ` · ${x.style_code}` : ''}<span className="block text-xs text-slate-500">{x.customer_name}</span></td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{x.garments || 0}</td>
                                    <td className={`px-3 py-2.5 whitespace-nowrap ${late ? 'font-bold text-rose-700' : ''}`}>{day(x.needed_by)}{late ? ' · late' : ''}</td>
                                    <td className="px-3 py-2.5 text-xs">{x.trim_order_id ? <><Link to={`/v3/trim-orders/${x.trim_order_id}`} className="font-semibold text-indigo-700 hover:underline">{x.trim_order_no}</Link><span className="block text-slate-500">{TRIM_TEXT[x.trim_status] || ''}{x.open_kits ? ` · ${x.open_kits} kit(s) open` : ''}</span></> : '—'}</td>
                                    <td className="px-3 py-2.5 text-xs">{x.fabric_lines ? (x.fabric_open ? <b className="text-amber-800">{x.fabric_open} of {x.fabric_lines} to issue</b> : <span className="text-emerald-700">issued</span>) : '—'}</td>
                                    <td className="px-3 py-2.5"><span className={`text-[11px] font-black px-2 py-0.5 rounded border ${st.cls}`}>{st.label}</span></td>
                                </tr>
                            );
                        })}</tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold"><td className="px-4 py-2.5" colSpan={3}>Total · {shown.length} request(s)</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{shown.reduce((a, x) => a + (x.garments || 0), 0)}</td><td />
                            <td className="px-3 py-2.5">{shown.filter(x => ['OPEN', 'PARTLY_ISSUED'].includes(x.trim_status)).length} to hand over</td>
                            <td className="px-3 py-2.5">{shown.filter(x => x.fabric_open > 0).length} to issue</td><td /></tr></tfoot>
                    </table>
                </div>
            )}
            {typesOpen && <TypesModal onClose={() => setTypesOpen(false)} />}
        </div>
    );
}

// Sample types (factory admin): the seeded list, rename / re-order, switch off, "pulled from bulk" (no material).
function TypesModal({ onClose }) {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [add, setAdd] = useState({ name: '', issues_material: true });
    useEffect(() => { samplesApi.types(true).then(r => setRows(r.data)).catch(err => setError(apiError(err, 'Failed.'))); }, []);
    const save = async (fn) => { setError(''); try { setRows((await fn()).data); } catch (err) { setError(apiError(err, 'Failed.')); } };
    return (
        <Modal title="Sample types" onClose={onClose}>
            <div className="space-y-3 w-[min(680px,92vw)] max-h-[75vh] overflow-y-auto">
                <p className="text-xs text-slate-500">Types pulled from bulk garments (TOP, shipment) issue no fabric or trims — the request is recorded and closed. <b>Before cutting</b>: a planned sample of this type must be approved by the buyer before its line is cut (the default for new plan lines; the merchandiser can tick it on any planned sample).</p>
                {!rows ? <Loading /> : (
                    <table className="w-full text-sm">
                        <thead className="text-xs font-bold text-slate-500 uppercase text-left"><tr><th className="py-1">Order</th><th className="py-1">Name</th><th className="py-1">Issues material</th><th className="py-1">Before cutting</th><th className="py-1">Active</th></tr></thead>
                        <tbody>{rows.map(t => (
                            <tr key={t.id} className="border-t border-slate-100">
                                <td className="py-1 pr-2"><input className="w-16 px-2 py-1 border border-slate-300 rounded text-right" type="number" defaultValue={t.sort_order} onBlur={e => Number(e.target.value) !== t.sort_order && save(() => samplesApi.updateType(t.id, { ...t, sort_order: Number(e.target.value) }))} /></td>
                                <td className="py-1 pr-2"><input className={inputCls} defaultValue={t.name} onBlur={e => e.target.value.trim() && e.target.value.trim() !== t.name && save(() => samplesApi.updateType(t.id, { ...t, name: e.target.value.trim() }))} /></td>
                                <td className="py-1"><input type="checkbox" checked={t.issues_material} onChange={() => save(() => samplesApi.updateType(t.id, { ...t, issues_material: !t.issues_material }))} /></td>
                                <td className="py-1"><input type="checkbox" checked={Boolean(t.gates_cutting)} disabled={!t.issues_material} title="New plan lines of this type must be approved by the buyer before cutting" onChange={() => save(() => samplesApi.updateType(t.id, { ...t, gates_cutting: !t.gates_cutting }))} /></td>
                                <td className="py-1"><input type="checkbox" checked={t.is_active} onChange={() => save(() => samplesApi.updateType(t.id, { ...t, is_active: !t.is_active }))} /></td>
                            </tr>
                        ))}
                            <tr className="border-t-2 border-slate-200 text-xs font-bold"><td className="py-1.5" colSpan={5}>{rows.length} type(s) · {rows.filter(t => t.is_active).length} active · {rows.filter(t => !t.issues_material).length} from bulk · {rows.filter(t => t.gates_cutting).length} before cutting</td></tr></tbody>
                    </table>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                    <input className={`${inputCls} flex-1`} placeholder="New type, e.g. Wash test 2" value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} />
                    <label className="text-sm inline-flex items-center gap-1"><input type="checkbox" checked={add.issues_material} onChange={e => setAdd({ ...add, issues_material: e.target.checked })} /> issues material</label>
                    <PrimaryButton disabled={!add.name.trim()} onClick={() => save(() => samplesApi.createType({ name: add.name.trim(), issues_material: add.issues_material, sort_order: (rows?.length || 0) * 10 + 10 })).then(() => setAdd({ name: '', issues_material: true }))}>Add</PrimaryButton>
                </div>
                <ErrorBox text={error} />
                <div className="flex justify-end"><SecondaryButton onClick={onClose}>Close</SecondaryButton></div>
            </div>
        </Modal>
    );
}

// Buyer approval — every planned sample of approved orders (the sample plan, 27 Nov 2026): what holds cutting first.
const APPROVAL_CHIPS = [['missing', 'To plan'], ['waiting', 'Waiting'], ['holding', 'Holding cutting'], ['approved', 'Approved'], ['all', 'All']];
function ApprovalList({ search }) {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [params] = useSearchParams();
    const [chip, setChip] = useState(params.get('show') === 'missing' ? 'missing' : 'waiting');
    const [missing, setMissing] = useState([]);   // lines not cut yet, nothing planned and no "no sample needed" (30 Dec 2026)
    const load = useCallback(() => Promise.all([samplesApi.planAll(), samplesApi.planMissing().catch(() => ({ data: [] }))]).then(([r, m]) => { setMissing(m.data); setRows(r.data); }).catch(err => setError(apiError(err, 'Failed to load the sample plan.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    if (!rows) return error ? <ErrorBox text={error} /> : <Loading />;
    const q = search.trim().toLowerCase();
    const live = rows.filter(p => p.status === 'PLANNED');
    const of = {
        waiting: live.filter(p => p.state !== 'APPROVED'), holding: live.filter(p => p.blocks_cutting), approved: live.filter(p => p.state === 'APPROVED'), all: rows,
    };
    const toPlan = missing.filter(l => !q || [l.order_no, l.customer_name, l.style_code, l.style_name].some(x => String(x || '').toLowerCase().includes(q)));
    const shown = (of[chip] || []).filter(p => !q || [p.order_no, p.customer_name, p.style_code, p.type_name, ...p.rounds.map(r => r.request_no)].some(x => String(x || '').toLowerCase().includes(q)))
        .sort((a, b) => Number(b.blocks_cutting) - Number(a.blocks_cutting) || String(a.needed_by || '9999').localeCompare(String(b.needed_by || '9999')));
    const today = new Date().toISOString().slice(0, 10);
    return (
        <div>
            <div className="flex flex-wrap gap-2 mb-3">
                {APPROVAL_CHIPS.map(([k, label]) => (
                    <button key={k} type="button" onClick={() => setChip(k)} className={`px-3 py-1 rounded-full text-xs font-bold border ${chip === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'}`}>{label} · {k === 'missing' ? missing.length : of[k].length}</button>
                ))}
            </div>
            {chip === 'missing' ? <ToPlan rows={toPlan} /> : shown.length === 0 ? <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6 text-center">{rows.length === 0 ? 'No samples planned yet — the merchandiser plans them on the order\'s Samples tab.' : 'Nothing here.'}</p> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1100px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr>
                            <th className="px-4 py-2.5">Order · line · style</th><th className="px-3 py-2.5">Sample</th><th className="px-3 py-2.5 text-right">Garments</th><th className="px-3 py-2.5">Needed by</th>
                            <th className="px-3 py-2.5">Rounds</th><th className="px-3 py-2.5">Where it stands</th><th className="px-3 py-2.5">Cutting</th></tr></thead>
                        <tbody>{shown.map(p => {
                            const late = p.status === 'PLANNED' && p.state !== 'APPROVED' && p.needed_by && p.needed_by < today;
                            return (
                                <tr key={p.id} className={`border-t border-slate-100 align-top ${p.blocks_cutting ? 'bg-rose-50/40' : ''}`}>
                                    <td className="px-4 py-2.5"><Link to={`/v3/sales-orders/${p.order_id}?tab=samples`} className="font-bold text-indigo-700 hover:underline">{p.order_no}</Link> · line {p.line_no}{p.style_code ? ` · ${p.style_code}` : ''}<span className="block text-xs text-slate-500">{p.customer_name}</span></td>
                                    <td className="px-3 py-2.5"><b>{p.type_name}</b>{p.notes && <span className="block text-xs text-slate-500">{p.notes}</span>}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{p.garments}</td>
                                    <td className={`px-3 py-2.5 whitespace-nowrap ${late ? 'font-bold text-rose-700' : ''}`}>{dayOf(p.needed_by)}{late ? ' · late' : ''}</td>
                                    <td className="px-3 py-2.5"><Rounds rounds={p.rounds} /></td>
                                    <td className="px-3 py-2.5"><PlanChip state={p.state} /><span className="block text-xs text-slate-500 mt-0.5 max-w-[260px]">{p.state_text}</span></td>
                                    <td className="px-3 py-2.5 text-xs">{p.blocks_cutting ? <span className="inline-flex items-center gap-1 font-bold text-rose-700"><Lock size={12} /> held</span>
                                        : p.gates_cutting && p.state !== 'APPROVED' && p.released && p.status === 'PLANNED' ? <span className="inline-flex items-center gap-1 font-bold text-amber-800"><Unlock size={12} /> released</span>
                                            : p.gates_cutting ? <span className="text-emerald-700 font-bold">{p.status === 'DROPPED' ? '—' : 'free'}</span> : <span className="text-slate-400">doesn't hold</span>}</td>
                                </tr>
                            );
                        })}</tbody>
                        <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold"><td className="px-4 py-2.5" colSpan={2}>Total · {shown.length} sample(s) · {new Set(shown.map(p => p.order_id)).size} order(s)</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{shown.reduce((a, p) => a + (p.garments || 0), 0)}</td><td className="px-3 py-2.5">{shown.filter(p => p.status === 'PLANNED' && p.state !== 'APPROVED' && p.needed_by && p.needed_by < today).length} late</td><td />
                            <td className="px-3 py-2.5">{shown.filter(p => p.state === 'SENT').length} with buyer</td><td className="px-3 py-2.5">{shown.filter(p => p.blocks_cutting).length} held</td></tr></tfoot>
                    </table>
                </div>
            )}
        </div>
    );
}

// Lines of approved orders that can't start cutting: no sample planned and no "no sample needed" (nearest ship date first).
function ToPlan({ rows }) {
    if (!rows.length) return <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6 text-center">Every line not cut yet has its samples planned, or “no sample needed” recorded.</p>;
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <p className="px-4 py-2 text-sm text-rose-900 bg-rose-50 border-b border-rose-100">These lines can't start cutting. Open the order's Samples tab to plan the PP / size set, or to record “no sample needed”.</p>
            <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-4 py-2.5">Order · line</th><th className="px-3 py-2.5">Style</th><th className="px-3 py-2.5">Customer</th><th className="px-3 py-2.5 text-right">Ordered</th><th className="px-3 py-2.5">Ship date</th></tr></thead>
                <tbody>{rows.map(l => (
                    <tr key={l.line_id} className="border-t border-slate-100 hover:bg-slate-50">
                        <td className="px-4 py-2.5"><Link to={`/v3/sales-orders/${l.order_id}?tab=samples`} className="font-bold text-indigo-700 hover:underline">{l.order_no}</Link> · line {l.line_no}</td>
                        <td className="px-3 py-2.5">{l.style_code}{l.style_name && l.style_name !== l.style_code ? <span className="block text-xs text-slate-500">{l.style_name}</span> : null}</td>
                        <td className="px-3 py-2.5">{l.customer_name}</td><td className="px-3 py-2.5 text-right tabular-nums">{l.ordered.toLocaleString('en-IN')}</td><td className="px-3 py-2.5 whitespace-nowrap">{dayOf(l.ship_date)}</td>
                    </tr>
                ))}</tbody>
                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold"><td className="px-4 py-2.5" colSpan={3}>Total · {rows.length} line(s) · {new Set(rows.map(l => l.order_id)).size} order(s)</td><td className="px-3 py-2.5 text-right tabular-nums">{rows.reduce((a, l) => a + l.ordered, 0).toLocaleString('en-IN')}</td><td /></tr></tfoot>
            </table>
        </div>
    );
}
