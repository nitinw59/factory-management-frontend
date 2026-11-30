// One Operation Bulletin (28 Nov 2026, migration 96). Laid out like the IE's sheet: the inputs, the figures they give
// (targets, takt, balance, bottleneck, piece rates), the operations by section with totals, the machine summary.
// A draft (or rejected) version is edited here — typed, or imported from the Excel sheet; figures move as you type
// (obShared.computeOb, the server's formulas). Send → the factory admin approves (rates frozen) or rejects with a reason.
// An approved version is never edited: "New version" copies it. PC screen: every column kept.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { ArrowDown, ArrowUp, Plus, Trash2, FileSpreadsheet, Send, Undo2, CheckCircle2, XCircle, Copy, Download, AlertTriangle, Flame, QrCode } from 'lucide-react';
import Modal from '../../shared/Modal';
import { ieApi } from '../api/ieApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import { ObStatusBadge, computeOb, n2, n3, rupees, rate4, GRADES } from './obShared';
import { parseObSheet } from './obSheet';
import { downloadObTemplate } from './obTemplateDownload';
import OperationLabelsPanel from './OperationLabelsPanel';

const EDITABLE = ['DRAFT', 'REJECTED'];
const HEAD_KEYS = ['shift_minutes', 'allowance_pct', 'avg_eff_pct', 'peak_eff_pct', 'planned_operators', 'planned_helpers', 'planned_ironers', 'notes'];
const OP_KEYS = ['name', 'section_label', 'stage_type_id', 'style_part_id', 'grade', 'machine_type_id', 'sam', 'workstations', 'piece_rated', 'notes'];
let seq = 0;
const newKey = () => `r${++seq}`;
const toRow = (o) => ({ key: newKey(), ...Object.fromEntries(OP_KEYS.map(k => [k, o[k] ?? (k === 'piece_rated' ? true : '')])), rate: o.rate ?? null });
const payloadOf = (rows) => rows.map(r => Object.fromEntries(OP_KEYS.map(k => [k, k === 'piece_rated' ? r[k] !== false : r[k] === '' ? null : r[k]])));
const headOf = (ob) => Object.fromEntries(HEAD_KEYS.map(k => [k, ob[k] ?? '']));
const th = 'px-1.5 py-2 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-1.5 py-1.5 whitespace-nowrap';
const cell = 'w-full px-1.5 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:border-indigo-500 bg-white';

export default function BulletinPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const [ob, setOb] = useState(null);
    const [perms, setPerms] = useState({});
    const [machines, setMachines] = useState([]);
    const [rows, setRows] = useState([]);
    const [head, setHead] = useState({});
    const base = useRef('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [modal, setModal] = useState(null);   // 'import' | 'reject' | 'approve' | 'delete'
    const [report, setReport] = useState(null);

    const adopt = useCallback((data) => {
        setOb(data);
        const r = data.operations.map(toRow);
        const h = headOf(data);
        setRows(r); setHead(h);
        base.current = JSON.stringify([payloadOf(r), h]);
    }, []);
    const load = useCallback(() => ieApi.bulletin(id).then(r => adopt(r.data)).catch(err => setError(apiError(err, 'Failed to load the bulletin.'))), [id, adopt]);
    useEffect(() => { setOb(null); setReport(null); load(); }, [load]);
    useEffect(() => {
        ieApi.permissions().then(r => setPerms(r.data)).catch(() => {});
        ieApi.machineTypes().then(r => setMachines(r.data)).catch(() => {});
    }, []);
    useEffect(() => { if (params.get('imported') && ob) { setReport({ warnings: ob.import_warnings || [], operations: ob.operations.length, total_sam: ob.totals.total_sam }); setParams({}, { replace: true }); } }, [params, ob, setParams]);

    const editable = !!ob && perms.edit && EDITABLE.includes(ob.status);
    const dirty = !!ob && JSON.stringify([payloadOf(rows), head]) !== base.current;
    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const machineOf = useMemo(() => new Map(machines.map(m => [m.id, m])), [machines]);
    const stageOf = useMemo(() => new Map((ob?.stages || []).map(s => [s.stage_type_id, s])), [ob]);
    const stageChoices = ob ? (ob.route.length ? ob.route.map(r => ({ stage_type_id: r.stage_type_id, name: r.name, unit: r.unit })) : ob.stages) : [];
    const enriched = rows.map(r => {
        const m = machineOf.get(r.machine_type_id); const s = stageOf.get(r.stage_type_id);
        return { ...r, machine_kind: m?.kind || null, machine_code: m?.code || null, stage_name: s?.name || null, stage_unit: s?.unit || null };
    });
    const calc = ob ? computeOb(head, enriched, ob.rate_per_sam_min, { useFrozen: ob.rate_frozen && !dirty }) : null;

    // the same checks as the server (shown on the row as you type; the server checks again on send)
    const routeIds = new Set((ob?.route || []).map(r => r.stage_type_id));
    const rowProblems = (r) => {
        const p = [];
        if (!String(r.name || '').trim()) p.push('name');
        if (!r.stage_type_id) p.push('stage');
        else if (routeIds.size && !routeIds.has(r.stage_type_id)) p.push('stage not on the style\'s route');
        if (r.stage_type_id && r.stage_unit !== 'GARMENT' && !r.style_part_id) p.push('part');
        if (r.stage_unit === 'GARMENT' && r.style_part_id) p.push('no part on a garment stage');
        if (!r.grade) p.push('grade');
        if (!r.machine_type_id) p.push('machine');
        else if (machineOf.get(r.machine_type_id)?.is_active === false) p.push('machine inactive');
        if (!(Number(r.sam) > 0)) p.push('SAM');
        if (!(Number(r.workstations) > 0)) p.push('workstations');
        return p;
    };
    const problems = enriched.map((r, i) => ({ i, list: rowProblems(r) })).filter(x => x.list.length);

    const setRow = (i, patch) => setRows(rs => rs.map((r, j) => {
        if (j !== i) return r;
        const next = { ...r, ...patch };
        if (patch.stage_type_id !== undefined && stageOf.get(patch.stage_type_id)?.unit === 'GARMENT') next.style_part_id = '';
        return next;
    }));
    const insertAfter = (i) => setRows(rs => { const like = rs[i] || rs[rs.length - 1] || {}; const n = toRow({ section_label: like.section_label, stage_type_id: like.stage_type_id, style_part_id: like.style_part_id, piece_rated: true, sam: '', workstations: 1 }); const out = [...rs]; out.splice(i + 1, 0, n); return out; });
    const move = (i, d) => setRows(rs => { const j = i + d; if (j < 0 || j >= rs.length) return rs; const out = [...rs]; [out[i], out[j]] = [out[j], out[i]]; return out; });
    const remove = (i) => setRows(rs => rs.filter((_, j) => j !== i));

    const run = async (what, fn) => {
        setBusy(what); setError('');
        try { await fn(); } catch (err) {
            const d = err?.response?.data;
            setError(apiError(err, 'Something went wrong.'));
            if (d?.stale) setError(`${d.error} (Your edits are still on screen — copy what you need, then reload.)`);
        } finally { setBusy(''); }
    };
    const save = () => run('save', async () => { const { data } = await ieApi.save(id, { ...head, operations: payloadOf(rows), expected_updated_at: ob.updated_at }); adopt(data); });
    const submit = () => run('submit', async () => {
        let cur = ob;
        if (dirty) { const { data } = await ieApi.save(id, { ...head, operations: payloadOf(rows), expected_updated_at: ob.updated_at }); adopt(data); cur = data; }
        const { data } = await ieApi.submit(cur.id); adopt(data);
    });
    const withdraw = () => run('withdraw', async () => adopt((await ieApi.withdraw(id)).data));
    const newVersion = () => run('copy', async () => {
        try { const { data } = await ieApi.create({ style_id: ob.style_id, copy_from_id: ob.id }); navigate(`/v3/ie/bulletins/${data.id}`); }
        catch (err) { if (err?.response?.data?.open_id) navigate(`/v3/ie/bulletins/${err.response.data.open_id}`); else throw err; }
    });

    if (!ob) return error ? <ErrorBox text={error} /> : <Loading />;
    const t = calc.totals;
    const shortOfPeak = t.bottleneck && t.target_peak && t.bottleneck.per_shift < t.target_peak;
    const others = ob.status === 'SUPERSEDED' || ob.status === 'APPROVED';

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0">
                    <h1 className="text-2xl font-black text-slate-900 flex flex-wrap items-center gap-2">{ob.style_code} · OB v{ob.version_no} <ObStatusBadge status={ob.status} /></h1>
                    <p className="text-sm text-slate-500">{ob.style_name}{ob.buyer ? ` · ${ob.buyer}` : ''} · started {new Date(ob.created_at).toLocaleDateString()} by {ob.created_by_name || '—'}{ob.source_file ? ` · imported from ${ob.source_file}` : ''}</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <SecondaryButton onClick={() => exportExcel(ob, head, enriched, calc)} title="The bulletin with its figures, to read or print"><Download size={14} /> Excel</SecondaryButton>
                    {perms.edit && ob.status === 'APPROVED' && <SecondaryButton onClick={() => setModal('labels')} title="A QR label per operation to stick on the machine — A4 sheet or the label printer"><QrCode size={14} /> Operation labels</SecondaryButton>}
                    {editable && <SecondaryButton onClick={() => run('template', () => downloadObTemplate(ob.style_id, { versionNo: ob.version_no, head,
                        ops: enriched.map(r => ({ ...r, part_name: ob.parts.find(p => p.id === r.style_part_id)?.part_name || null })) }))} disabled={!!busy}
                        title="These operations in the upload template — edit in Excel, then Import from Excel"><FileSpreadsheet size={14} /> {busy === 'template' ? 'Making…' : 'Excel template'}</SecondaryButton>}
                    {editable && <SecondaryButton onClick={() => setModal('import')}><FileSpreadsheet size={14} /> Import from Excel</SecondaryButton>}
                    {editable && dirty && <SecondaryButton onClick={() => adopt(ob)}>Discard changes</SecondaryButton>}
                    {editable && <SecondaryButton onClick={save} disabled={!dirty || !!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</SecondaryButton>}
                    {editable && <PrimaryButton onClick={submit} busy={busy === 'submit'} disabled={!!busy || problems.length > 0 || !rows.length} title={problems.length ? 'Fix the rows marked red first' : ''}><Send size={14} /> Send for approval</PrimaryButton>}
                    {perms.edit && ob.status === 'PENDING_APPROVAL' && <SecondaryButton onClick={withdraw} disabled={!!busy}><Undo2 size={14} /> Withdraw</SecondaryButton>}
                    {perms.approve && ob.status === 'PENDING_APPROVAL' && <>
                        <SecondaryButton onClick={() => setModal('reject')}><XCircle size={14} /> Reject</SecondaryButton>
                        <PrimaryButton onClick={() => setModal('approve')}><CheckCircle2 size={14} /> Approve</PrimaryButton>
                    </>}
                    {perms.edit && others && <SecondaryButton onClick={newVersion} disabled={!!busy}><Copy size={14} /> New version</SecondaryButton>}
                    {editable && <button type="button" onClick={() => setModal('delete')} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" aria-label="Delete this draft"><Trash2 size={16} /></button>}
                </div>
            </div>
            <ErrorBox text={error} />
            {ob.status === 'REJECTED' && <Banner tone="rose" title={`Rejected by ${ob.rejected_by_name || '—'} on ${new Date(ob.rejected_at).toLocaleDateString()}`}>{ob.reject_reason} — change it and send again.</Banner>}
            {ob.status === 'PENDING_APPROVAL' && <Banner tone="amber" title={`Sent for approval on ${new Date(ob.submitted_at).toLocaleString()} by ${ob.submitted_by_name || '—'}`}>{perms.approve ? 'Approving freezes the piece rates at today\'s factory rate and makes this the version in force.' : 'The factory admin approves or rejects it. Withdraw it to change something.'}</Banner>}
            {ob.status === 'APPROVED' && <Banner tone="emerald" title={`In force — approved ${new Date(ob.approved_at).toLocaleString()} by ${ob.approved_by_name || '—'}`}>Rates frozen at {rate4(ob.rate_per_sam_min)} per SAM minute; the style's SAM is {n3(ob.total_sam)}. To change anything, start a new version.</Banner>}
            {ob.status === 'SUPERSEDED' && <Banner tone="slate" title={`Superseded on ${new Date(ob.superseded_at).toLocaleDateString()}`}>A newer version is in force — kept for batches already made on this one. Rates were {rate4(ob.rate_per_sam_min)} per SAM minute.</Banner>}
            {report && <ImportReport report={report} onClose={() => setReport(null)} />}
            {!report && (ob.import_warnings || []).length > 0 && EDITABLE.includes(ob.status) && (
                <details className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm text-amber-900">
                    <summary className="cursor-pointer font-bold">{ob.import_warnings.length} note{ob.import_warnings.length !== 1 ? 's' : ''} from the Excel import</summary>
                    <ul className="mt-1 list-disc pl-5 space-y-0.5">{ob.import_warnings.map((w, i) => <li key={i}>{w.text}</li>)}</ul>
                </details>
            )}

            {/* inputs and figures */}
            <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <p className="text-xs font-black uppercase tracking-widest text-slate-400">Inputs</p>
                    <div className="grid grid-cols-2 gap-3">
                        <HeadInput label="Shift minutes" k="shift_minutes" head={head} setHead={setHead} edit={editable} step="1" />
                        <HeadInput label="Allowance %" k="allowance_pct" head={head} setHead={setHead} edit={editable} hint="the sheet's × 1.2 = 20%" />
                        <HeadInput label="Average efficiency %" k="avg_eff_pct" head={head} setHead={setHead} edit={editable} />
                        <HeadInput label="Peak efficiency %" k="peak_eff_pct" head={head} setHead={setHead} edit={editable} />
                        <HeadInput label="Operators planned" k="planned_operators" head={head} setHead={setHead} edit={editable} step="1" />
                        <HeadInput label="Helpers planned" k="planned_helpers" head={head} setHead={setHead} edit={editable} step="1" />
                        <HeadInput label="Ironers planned" k="planned_ironers" head={head} setHead={setHead} edit={editable} step="1" />
                        <div>
                            <span className="block text-xs font-bold text-slate-600 mb-1">Rate per SAM minute</span>
                            <p className="text-sm font-black text-slate-800">{rate4(ob.rate_per_sam_min)}</p>
                            <p className="text-[11px] text-slate-400">{ob.rate_frozen ? 'frozen at approval' : 'the factory rate today — frozen when approved'}</p>
                        </div>
                    </div>
                    {(Number(head.planned_operators) || Number(head.planned_helpers) || Number(head.planned_ironers)) ? (
                        <p className={`text-xs ${Math.abs((Number(head.planned_operators) || 0) + (Number(head.planned_helpers) || 0) + (Number(head.planned_ironers) || 0) - t.workstations) > 0.01 ? 'text-amber-800' : 'text-slate-500'}`}>
                            People planned {(Number(head.planned_operators) || 0) + (Number(head.planned_helpers) || 0) + (Number(head.planned_ironers) || 0)} · workstations on the operations {n2(t.workstations)} — targets use the workstations.
                        </p>) : null}
                    {editable ? <Field label="Notes"><textarea className={inputCls} rows={2} value={head.notes || ''} onChange={e => setHead({ ...head, notes: e.target.value })} /></Field>
                        : ob.notes && <p className="text-sm text-slate-600 whitespace-pre-wrap"><span className="font-bold">Notes:</span> {ob.notes}</p>}
                </div>
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 content-start">
                    <Kpi label="Total SAM" value={n3(t.total_sam)} sub={`machine ${n3(t.machine_sam)} · manual ${n3(t.manual_sam)}`} />
                    <Kpi label="Workstations" value={n2(t.workstations)} sub={`balance needs ${n2(t.balanced_ws)}${t.under_resourced ? ` · ${t.under_resourced} operation(s) short` : ''}`} tone={t.under_resourced ? 'amber' : null} />
                    <Kpi label="Labour per garment" value={rupees(t.labour_cost)} sub={`${t.operations} operations × SAM × ${rate4(ob.rate_per_sam_min)}`} />
                    <Kpi label="Target per shift" value={`${n2(t.target_peak)} @ peak`} sub={`${n2(t.target_100)} @100% · ${n2(t.target_avg)} @ average`} />
                    <Kpi label="Takt time" value={t.takt_min ? `${n3(t.takt_min)} min` : '—'} sub="per garment, at the peak target" />
                    <Kpi label="Bottleneck" value={t.bottleneck ? `${n2(t.bottleneck.per_shift)} / shift` : '—'} tone={shortOfPeak ? 'rose' : null}
                        sub={t.bottleneck ? `${t.bottleneck.name} — ${n2(t.bottleneck.pcs_per_hour)} pcs/hr${shortOfPeak ? ' · below the peak target' : ''}` : 'add operations'} />
                    <Kpi label="Pieces per head per shift" value={`${n2(t.per_head.at_peak)} @ peak`} sub={`${n2(t.per_head.at_100)} @100% · ${n2(t.per_head.at_avg)} @ average`} />
                    <Kpi label="Pieces per machine per shift" value={`${n2(t.per_machine.at_peak)} @ peak`} sub={`${n2(t.machine_workstations)} machine workstations`} />
                </div>
            </div>

            {editable && problems.length > 0 && (
                <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"><AlertTriangle size={13} className="inline -mt-0.5 mr-1" />
                    {problems.length} operation(s) need something before sending: {problems.slice(0, 6).map(p => `#${p.i + 1} ${p.list.join(', ')}`).join(' · ')}{problems.length > 6 ? ' …' : ''}</p>
            )}

            {/* operations */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10"><tr>
                        <th className={th}>#</th><th className={`${th} min-w-[220px]`}>Operation</th><th className={th}>Section</th><th className={th}>Stage</th><th className={th}>Part</th>
                        <th className={th}>Grade</th><th className={th}>Machine</th><th className={`${th} text-right`}>SAM</th><th className={`${th} text-right`}>W/S</th>
                        <th className={`${th} text-right`} title="Balanced workstations: SAM × (1 + allowance) ÷ takt">Balanced</th><th className={`${th} text-right`} title="Pieces per hour at 100%: 60 ÷ (SAM × (1 + allowance)) × workstations">Pcs/hr</th>
                        <th className={`${th} text-center`} title="Piece-rated: paid per piece">Paid</th><th className={`${th} text-right`}>Rate</th>{editable && <th className={th} />}
                    </tr></thead>
                    <tbody>
                        {calc.sections.map((s, si) => [
                            <tr key={`s${si}`} className="bg-indigo-50/60 border-t border-indigo-100">
                                <td className={`${td} font-black text-indigo-900`} colSpan={7}>{s.label}{s.stage_name && s.stage_name !== s.label ? <span className="font-semibold text-indigo-700/70"> · {s.stage_name}</span> : null} <span className="font-semibold text-indigo-700/70">· {s.ops} op{s.ops !== 1 ? 's' : ''}</span></td>
                                <td className={`${td} text-right font-black tabular-nums text-indigo-900`}>{n3(s.sam)}</td>
                                <td className={`${td} text-right font-bold tabular-nums text-indigo-900`}>{n2(s.workstations)}</td>
                                <td className={`${td} text-right font-bold tabular-nums text-indigo-900`}>{n2(s.balanced_ws)}</td>
                                <td className={td} /><td className={td} />
                                <td className={`${td} text-right font-bold tabular-nums text-indigo-900`}>{rate4(s.rate)}</td>{editable && <td className={td} />}
                            </tr>,
                            ...enriched.slice(s.start, s.end + 1).map((r, k) => {
                                const i = s.start + k; const x = calc.rows[i]; const p = rowProblems(r); const isB = t.bottleneck?.index === i;
                                const parts = r.stage_unit === 'GARMENT' ? [] : ob.parts;
                                const mList = machines.filter(m => m.is_active || m.id === r.machine_type_id);
                                return (
                                    <tr key={r.key} className={`border-t border-slate-100 ${isB ? 'bg-amber-50' : ''} ${editable && p.length ? 'bg-rose-50/60' : ''}`}>
                                        <td className={`${td} tabular-nums font-bold ${editable && p.length ? 'text-rose-700' : 'text-slate-500'}`} title={p.length ? `Needs: ${p.join(', ')}` : ''}>{i + 1}</td>
                                        {editable ? <>
                                            <td className={td}><input className={`${cell} min-w-[170px]`} value={r.name} onChange={e => setRow(i, { name: e.target.value })} /></td>
                                            <td className={td}><input className={`${cell} min-w-[74px]`} value={r.section_label || ''} onChange={e => setRow(i, { section_label: e.target.value })} /></td>
                                            <td className={td}><select className={`${cell} min-w-[104px]`} value={r.stage_type_id || ''} onChange={e => setRow(i, { stage_type_id: e.target.value })}><option value="">—</option>{stageChoices.map(st => <option key={st.stage_type_id} value={st.stage_type_id}>{st.name}</option>)}</select></td>
                                            <td className={td}>{r.stage_unit === 'GARMENT' ? <span className="text-slate-400">garment</span>
                                                : <select className={`${cell} min-w-[84px]`} value={r.style_part_id || ''} onChange={e => setRow(i, { style_part_id: e.target.value })}><option value="">—</option>{parts.map(pt => <option key={pt.id} value={pt.id}>{pt.part_name}</option>)}</select>}</td>
                                            <td className={td}><select className={`${cell} min-w-[52px]`} value={r.grade || ''} onChange={e => setRow(i, { grade: e.target.value })}><option value="">—</option>{GRADES.map(([g]) => <option key={g} value={g}>{g}</option>)}</select></td>
                                            <td className={td}><select className={`${cell} min-w-[100px]`} value={r.machine_type_id || ''} onChange={e => setRow(i, { machine_type_id: e.target.value })}><option value="">—</option>{mList.map(m => <option key={m.id} value={m.id}>{m.code}{m.kind === 'MANUAL' ? ' · manual' : ''}</option>)}</select></td>
                                            <td className={td}><input type="number" step="0.01" min="0" className={`${cell} min-w-[58px] text-right`} value={r.sam} onChange={e => setRow(i, { sam: e.target.value })} /></td>
                                            <td className={td}><input type="number" step="0.5" min="0" className={`${cell} min-w-[48px] text-right`} value={r.workstations} onChange={e => setRow(i, { workstations: e.target.value })} /></td>
                                        </> : <>
                                            <td className={`${td} font-semibold text-slate-800`}>{r.name}{r.notes ? <span className="block text-[10px] font-normal text-slate-400">{r.notes}</span> : null}</td>
                                            <td className={`${td} text-slate-500`}>{r.section_label || '—'}</td>
                                            <td className={td}>{r.stage_name || '—'}</td>
                                            <td className={td}>{r.stage_unit === 'GARMENT' ? <span className="text-slate-400">garment</span> : ob.parts.find(pt => pt.id === r.style_part_id)?.part_name || '—'}</td>
                                            <td className={`${td} font-bold`}>{r.grade || '—'}</td>
                                            <td className={td}>{r.machine_code || '—'}{r.machine_kind === 'MANUAL' && <span className="text-slate-400"> · manual</span>}</td>
                                            <td className={`${td} text-right tabular-nums font-semibold`}>{n3(r.sam)}</td>
                                            <td className={`${td} text-right tabular-nums`}>{n2(r.workstations)}</td>
                                        </>}
                                        <td className={`${td} text-right tabular-nums ${x.under ? 'text-rose-700 font-bold' : 'text-slate-600'}`} title={x.under ? `Needs ${n2(x.short_ws)} more workstation(s) for the peak target` : ''}>{n2(x.balanced_ws)}{x.under && ' ▲'}</td>
                                        <td className={`${td} text-right tabular-nums ${isB ? 'text-amber-800 font-black' : 'text-slate-600'}`}>{isB && <Flame size={11} className="inline -mt-0.5 mr-0.5" />}{n2(x.pcs_per_hour)}</td>
                                        <td className={`${td} text-center`}>{editable ? <input type="checkbox" checked={r.piece_rated !== false} onChange={e => setRow(i, { piece_rated: e.target.checked })} aria-label="Piece-rated" /> : r.piece_rated !== false ? 'Yes' : <span className="text-slate-400">No</span>}</td>
                                        <td className={`${td} text-right tabular-nums`}>{rate4(x.rate)}</td>
                                        {editable && <td className={`${td} text-right`}>
                                            <span className="inline-flex gap-0.5 text-slate-400">
                                                <button type="button" onClick={() => move(i, -1)} className="p-0.5 hover:text-slate-700" aria-label="Move up"><ArrowUp size={13} /></button>
                                                <button type="button" onClick={() => move(i, 1)} className="p-0.5 hover:text-slate-700" aria-label="Move down"><ArrowDown size={13} /></button>
                                                <button type="button" onClick={() => insertAfter(i)} className="p-0.5 hover:text-indigo-700" aria-label="Add an operation below"><Plus size={13} /></button>
                                                <button type="button" onClick={() => remove(i)} className="p-0.5 hover:text-rose-600" aria-label="Remove"><Trash2 size={13} /></button>
                                            </span>
                                        </td>}
                                    </tr>
                                );
                            }),
                        ])}
                        {!rows.length && <tr><td colSpan={14} className="px-3 py-6 text-center text-sm text-slate-400">No operations yet{editable ? ' — add them, or import the Excel sheet.' : '.'}</td></tr>}
                    </tbody>
                    <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-800"><tr>
                        <td className={td} colSpan={7}>Total — {t.operations} operations</td>
                        <td className={`${td} text-right tabular-nums`}>{n3(t.total_sam)}</td>
                        <td className={`${td} text-right tabular-nums`}>{n2(t.workstations)}</td>
                        <td className={`${td} text-right tabular-nums`}>{n2(t.balanced_ws)}</td>
                        <td className={td} /><td className={td} />
                        <td className={`${td} text-right tabular-nums`}>{rate4(t.labour_cost)}</td>{editable && <td className={td} />}
                    </tr></tfoot>
                </table>
                {editable && <div className="px-3 py-2 border-t border-slate-100"><button type="button" onClick={() => insertAfter(rows.length - 1)} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"><Plus size={13} /> Add operation</button></div>}
            </div>

            <div className="grid lg:grid-cols-2 gap-4">
                <MachineSummary rows={enriched} />
                {ob.changes ? <Changes ch={ob.changes} dirty={dirty} /> : <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-400">The style's first bulletin — nothing to compare with.</div>}
            </div>
            <History list={ob.history} />

            {modal === 'labels' && <OperationLabelsPanel obId={ob.id} onClose={() => setModal(null)} />}
            {modal === 'import' && <ImportModal ob={ob} dirty={dirty} onClose={() => setModal(null)} onDone={(data) => { adopt(data); setReport(data.import_report); setModal(null); }} />}
            {modal === 'reject' && <RejectModal ob={ob} onClose={() => setModal(null)} onDone={(data) => { adopt(data); setModal(null); }} />}
            {modal === 'approve' && <ApproveModal ob={ob} onClose={() => setModal(null)} onDone={(data) => { adopt(data); setModal(null); }} />}
            {modal === 'delete' && (
                <Modal title={`Delete ${ob.style_code} OB v${ob.version_no}?`} onClose={() => setModal(null)}>
                    <div className="space-y-4 w-[min(480px,86vw)]">
                        <p className="text-sm text-slate-600">The draft and its {ob.operations.length} operations are deleted. Approved versions are not touched.</p>
                        <div className="flex justify-end gap-2"><SecondaryButton onClick={() => setModal(null)}>Cancel</SecondaryButton>
                            <PrimaryButton onClick={() => run('delete', async () => { await ieApi.remove(ob.id); navigate('/v3/ie/bulletins'); })} busy={busy === 'delete'}>Delete draft</PrimaryButton></div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

function Banner({ tone, title, children }) {
    const cls = { rose: 'bg-rose-50 border-rose-200 text-rose-900', amber: 'bg-amber-50 border-amber-200 text-amber-900', emerald: 'bg-emerald-50 border-emerald-200 text-emerald-900', slate: 'bg-slate-50 border-slate-200 text-slate-700' }[tone];
    return <div className={`border rounded-lg px-3 py-2 text-sm ${cls}`}><b>{title}.</b> {children}</div>;
}
function Kpi({ label, value, sub, tone }) {
    const cls = tone === 'rose' ? 'border-rose-200 bg-rose-50' : tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white';
    return (
        <div className={`border rounded-xl px-3 py-2.5 ${cls}`}>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p>
            <p className="text-lg font-black text-slate-900 tabular-nums">{value}</p>
            {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
        </div>
    );
}
function HeadInput({ label, k, head, setHead, edit, step = 'any', hint }) {
    return (
        <Field label={label} hint={edit ? hint : null}>
            {edit ? <input type="number" step={step} min="0" className={inputCls} value={head[k] ?? ''} onChange={e => setHead({ ...head, [k]: e.target.value })} />
                : <p className="text-sm font-bold text-slate-800">{head[k] === '' || head[k] == null ? '—' : n2(head[k])}</p>}
        </Field>
    );
}

// Sheet rows 99–118: per machine type, machines first, with subtotals and a total.
function MachineSummary({ rows }) {
    const by = new Map();
    for (const r of rows) {
        const k = r.machine_type_id || '—';
        if (!by.has(k)) by.set(k, { code: r.machine_code || 'No machine', kind: r.machine_kind, ops: 0, ws: 0, sam: 0 });
        const m = by.get(k); m.ops += 1; m.ws += Number(r.workstations) || 0; m.sam += Number(r.sam) || 0;
    }
    const list = [...by.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'MACHINE' ? -1 : 1) || b.ws - a.ws || a.code.localeCompare(b.code));
    const sum = (f) => list.filter(f).reduce((t, m) => ({ ops: t.ops + m.ops, ws: t.ws + m.ws, sam: t.sam + m.sam }), { ops: 0, ws: 0, sam: 0 });
    const mach = sum(m => m.kind === 'MACHINE'); const man = sum(m => m.kind === 'MANUAL'); const all = sum(() => true);
    const Row = ({ label, v, cls = '' }) => <tr className={cls}><td className={td}>{label}</td><td className={`${td} text-right tabular-nums`}>{v.ops}</td><td className={`${td} text-right tabular-nums`}>{n2(v.ws)}</td><td className={`${td} text-right tabular-nums`}>{n3(v.sam)}</td></tr>;
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <p className="px-4 pt-3 pb-2 text-xs font-black uppercase tracking-widest text-slate-400">Machines needed</p>
            <table className="w-full text-xs">
                <thead className="bg-slate-50 border-y border-slate-200"><tr><th className={th}>Machine</th><th className={`${th} text-right`}>Operations</th><th className={`${th} text-right`}>Workstations</th><th className={`${th} text-right`}>SAM</th></tr></thead>
                <tbody>{list.map(m => <Row key={m.code} label={<>{m.code}{m.kind === 'MANUAL' && <span className="text-slate-400"> · manual</span>}</>} v={m} cls="border-t border-slate-100" />)}</tbody>
                <tfoot className="border-t-2 border-slate-200 font-bold text-slate-700">
                    <Row label="Machines" v={mach} cls="bg-slate-50" />
                    <Row label="Manual work" v={man} cls="bg-slate-50" />
                    <Row label="Total" v={all} cls="bg-slate-100 font-black text-slate-800" />
                </tfoot>
            </table>
        </div>
    );
}

function Changes({ ch, dirty }) {
    const pair = (a, b, f = n2) => <><span className="text-slate-400">{f(a)}</span> → <b className={Math.abs(Number(a) - Number(b)) > 0.0005 ? 'text-indigo-800' : ''}>{f(b)}</b></>;
    return (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
            <p className="text-xs font-black uppercase tracking-widest text-slate-400">Changes from <Link to={`/v3/ie/bulletins/${ch.id}`} className="text-indigo-700 hover:underline">v{ch.version_no}</Link>{dirty && <span className="normal-case tracking-normal font-semibold text-amber-700"> · as last saved</span>}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <span>Total SAM: {pair(ch.total_sam[0], ch.total_sam[1], n3)}</span>
                <span>Labour / garment: {pair(ch.labour_cost[0], ch.labour_cost[1], rupees)}</span>
                <span>Operations: {pair(ch.operations[0], ch.operations[1])}</span>
                <span>Workstations: {pair(ch.workstations[0], ch.workstations[1])}</span>
                <span>Peak target: {pair(ch.target_peak[0], ch.target_peak[1])}</span>
                <span>Rate per SAM minute: {pair(ch.rate_per_sam_min[0], ch.rate_per_sam_min[1], rate4)}</span>
            </div>
            {!ch.added.length && !ch.removed.length && !ch.changed.length ? <p className="text-xs text-slate-400">The operations are the same.</p> : (
                <ul className="text-xs space-y-0.5 max-h-48 overflow-y-auto">
                    {ch.added.map(o => <li key={`a${o.seq_no}`}><span className="font-bold text-emerald-700">Added</span> #{o.seq_no} {o.name} · {n3(o.sam)} SAM</li>)}
                    {ch.removed.map(o => <li key={`r${o.seq_no}`}><span className="font-bold text-rose-700">Removed</span> {o.name} · {n3(o.sam)} SAM (was #{o.seq_no})</li>)}
                    {ch.changed.map(o => (
                        <li key={`c${o.seq_no}`}><span className="font-bold text-indigo-700">Changed</span> #{o.seq_no} {o.name}: {[
                            o.sam[0] !== o.sam[1] && `SAM ${n3(o.sam[0])} → ${n3(o.sam[1])}`, o.workstations[0] !== o.workstations[1] && `W/S ${n2(o.workstations[0])} → ${n2(o.workstations[1])}`,
                            o.grade[0] !== o.grade[1] && `grade ${o.grade[0] || '—'} → ${o.grade[1] || '—'}`, o.machine[0] !== o.machine[1] && `machine ${o.machine[0] || '—'} → ${o.machine[1] || '—'}`,
                            o.piece_rated[0] !== o.piece_rated[1] && (o.piece_rated[1] ? 'now piece-rated' : 'no longer piece-rated'),
                        ].filter(Boolean).join(' · ')}</li>
                    ))}
                </ul>
            )}
        </div>
    );
}

const ACTION = { CREATED: 'Started', IMPORTED: 'Imported from Excel', EDITED: 'Edited', SUBMITTED: 'Sent for approval', WITHDRAWN: 'Withdrawn', APPROVED: 'Approved', REJECTED: 'Rejected', SUPERSEDED: 'Superseded' };
function History({ list }) {
    if (!list?.length) return null;
    const detail = (h) => {
        const d = h.details || {};
        const bits = [d.operations != null && `${d.operations} operations`, d.total_sam != null && `${n3(d.total_sam)} SAM`, d.labour_cost != null && rupees(d.labour_cost),
            d.rate_per_sam_min != null && `${rate4(d.rate_per_sam_min)}/min`, d.warnings ? `${d.warnings} warning(s)` : null, d.superseded?.length ? `superseded ${d.superseded.join(', ')}` : null].filter(Boolean);
        return bits.join(' · ');
    };
    return (
        <details className="bg-white border border-slate-200 rounded-xl px-4 py-3">
            <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-slate-400">History ({list.length})</summary>
            <ul className="mt-2 space-y-1 text-xs">
                {list.map(h => <li key={h.id} className="flex flex-wrap gap-x-2"><span className="text-slate-400 w-36">{new Date(h.created_at).toLocaleString()}</span><span className="font-bold text-slate-700">{ACTION[h.action] || h.action}</span><span className="text-slate-500">{h.user_name || '—'}</span>{h.note && <span className="text-slate-600">· {h.note}</span>}{detail(h) && <span className="text-slate-400">· {detail(h)}</span>}</li>)}
            </ul>
        </details>
    );
}

function ImportReport({ report, onClose }) {
    return (
        <div className="bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-sm text-sky-950">
            <div className="flex items-start gap-2">
                <p className="font-bold">Imported {report.operations} operations · {n3(report.total_sam)} SAM.{report.warnings?.length ? ' Check these:' : ' Nothing to check — the sheet matched.'}</p>
                <button type="button" onClick={onClose} className="ml-auto text-xs font-bold text-sky-800 hover:underline">Hide</button>
            </div>
            {report.warnings?.length > 0 && <ul className="mt-1 list-disc pl-5 space-y-0.5">{report.warnings.map((w, i) => <li key={i}>{w.text}</li>)}</ul>}
        </div>
    );
}

function ImportModal({ ob, dirty, onClose, onDone }) {
    const [file, setFile] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pick = async (f) => {
        setError(''); setFile(null);
        if (!f) return;
        try {
            const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
            const sheets = wb.SheetNames.map(n => ({ n, p: parseObSheet(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true })) }));
            const found = sheets.find(x => x.p.rows.length);
            if (!found) { setError(sheets[0]?.p.error || 'No operation bulletin found in that file.'); return; }
            setFile({ name: f.name, sheet: found.n, parsed: found.p });
        } catch (e) { setError(`Couldn't read the file: ${e.message}`); }
    };
    const go = async () => {
        setBusy(true); setError('');
        try { const { data } = await ieApi.importSheet(ob.id, { file_name: file.name, header: file.parsed.header, rows: file.parsed.rows, expected_updated_at: ob.updated_at }); onDone(data); }
        catch (err) { setError(apiError(err, 'Import failed.')); } finally { setBusy(false); }
    };
    const sam = file ? file.parsed.rows.reduce((t, r) => t + (Number(r.sam) || 0), 0) : 0;
    return (
        <Modal title="Import the IE's Excel sheet" onClose={onClose}>
            <div className="space-y-4 w-[min(600px,86vw)]">
                <p className="text-sm text-slate-600">The 3.0 <b>Excel template</b> (download it with the Excel template button — Stage, Part, Grade and Machine picked from lists, so everything maps), or the IE's own sheet: a header row with <b>Operation Description</b>, Grade, Machine, SAM and No of W/s and section headings (Preparation, Back, Front, Assembly …) between the operations — sections become stages and parts are matched from the names. Every difference with the sheet's typed totals is listed.</p>
                <input type="file" accept=".xlsx,.xls" onChange={e => pick(e.target.files?.[0])} className="text-sm" />
                {file && <p className="text-xs text-emerald-800 bg-emerald-50 rounded px-2 py-1.5">{file.name} · sheet “{file.sheet}”: <b>{file.parsed.rows.length} operations</b> in {new Set(file.parsed.rows.map(r => r.section)).size} section(s), {n3(sam)} SAM.</p>}
                {file && ob.operations.length > 0 && <p className="text-xs text-amber-900 bg-amber-50 rounded px-2 py-1.5">This replaces the {ob.operations.length} operations on v{ob.version_no}{dirty ? ' — and your unsaved edits' : ''}.</p>}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !file}>Import</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function RejectModal({ ob, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { onDone((await ieApi.reject(ob.id, reason)).data); } catch (err) { setError(apiError(err, 'Failed to reject.')); } finally { setBusy(false); } };
    return (
        <Modal title={`Reject ${ob.style_code} OB v${ob.version_no}`} onClose={onClose}>
            <div className="space-y-4 w-[min(520px,86vw)]">
                <Field label="Reason (the industrial engineer sees it)"><textarea className={inputCls} rows={3} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy || !reason.trim()}>Reject</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function ApproveModal({ ob, onClose, onDone }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const go = async () => { setBusy(true); setError(''); try { onDone((await ieApi.approve(ob.id)).data); } catch (err) { setError(apiError(err, 'Failed to approve.')); } finally { setBusy(false); } };
    return (
        <Modal title={`Approve ${ob.style_code} OB v${ob.version_no}`} onClose={onClose}>
            <div className="space-y-3 w-[min(560px,86vw)] text-sm text-slate-700">
                <ul className="list-disc pl-5 space-y-1">
                    <li>Each operation's rate is frozen at SAM × <b>{rate4(ob.factory_rate)}</b> per SAM minute — <b>{rupees(ob.totals.labour_cost)}</b> labour per garment over {ob.totals.operations} operations.</li>
                    <li>The style's SAM becomes <b>{n3(ob.totals.total_sam)}</b>{ob.style_sam != null && Math.abs(ob.style_sam - ob.totals.total_sam) > 0.0005 ? ` (now ${n3(ob.style_sam)})` : ''}.</li>
                    {ob.changes && <li>v{ob.changes.version_no} is superseded (kept for batches already made on it).</li>}
                    {ob.totals.bottleneck && ob.totals.bottleneck.per_shift < ob.totals.target_peak && <li className="text-rose-800">The bottleneck ({ob.totals.bottleneck.name}) makes {n2(ob.totals.bottleneck.per_shift)} per shift — below the peak target of {n2(ob.totals.target_peak)}.</li>}
                </ul>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={go} busy={busy} disabled={busy}>Approve</PrimaryButton></div>
            </div>
        </Modal>
    );
}

// Excel: the bulletin as the IE knows it — inputs, figures, operations by section with totals, machines.
function exportExcel(ob, head, rows, calc) {
    const t = calc.totals;
    const aoa = [
        [`Operation Bulletin — ${ob.style_code} · v${ob.version_no} (${ob.status.toLowerCase().replace('_', ' ')})`], [ob.style_name || '', ob.buyer || ''], [],
        ['Shift minutes', Number(head.shift_minutes) || 0, '', 'Total SAM', t.total_sam, '', 'Target @100%', t.target_100],
        ['Allowance %', Number(head.allowance_pct) || 0, '', 'Machine SAM', t.machine_sam, '', 'Target @ average', t.target_avg],
        ['Average efficiency %', Number(head.avg_eff_pct) || 0, '', 'Manual SAM', t.manual_sam, '', 'Target @ peak', t.target_peak],
        ['Peak efficiency %', Number(head.peak_eff_pct) || 0, '', 'Workstations', t.workstations, '', 'Takt (min)', t.takt_min],
        ['Rate per SAM minute', ob.rate_per_sam_min, '', 'Labour per garment', t.labour_cost, '', 'Bottleneck / shift', t.bottleneck ? `${t.bottleneck.per_shift} (${t.bottleneck.name})` : ''],
        [],
        ['#', 'Operation', 'Section', 'Stage', 'Part', 'Grade', 'Machine', 'SAM', 'W/S', 'Balanced W/S', 'Pcs/hr @100%', 'Piece-rated', 'Rate'],
    ];
    for (const s of calc.sections) {
        aoa.push(['', s.label, '', s.stage_name || '', '', '', '', s.sam, s.workstations, s.balanced_ws, '', '', s.rate]);
        rows.slice(s.start, s.end + 1).forEach((r, k) => {
            const i = s.start + k; const x = calc.rows[i];
            aoa.push([i + 1, r.name, r.section_label || '', r.stage_name || '', r.stage_unit === 'GARMENT' ? 'garment' : ob.parts.find(p => p.id === r.style_part_id)?.part_name || '', r.grade || '', r.machine_code || '',
                Number(r.sam) || 0, Number(r.workstations) || 0, x.balanced_ws, x.pcs_per_hour, r.piece_rated !== false ? 'Yes' : 'No', x.rate]);
        });
    }
    aoa.push(['', `Total — ${t.operations} operations`, '', '', '', '', '', t.total_sam, t.workstations, t.balanced_ws, '', '', t.labour_cost]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 5 }, { wch: 38 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 6 }, { wch: 12 }, { wch: 8 }, { wch: 7 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 9 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Operation bulletin');
    XLSX.writeFile(wb, `OB ${ob.style_code} v${ob.version_no}.xlsx`);
}
