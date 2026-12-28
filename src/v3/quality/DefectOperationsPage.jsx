// Defect → operation (27 Dec 2026, migration 135): per style's operation bulletin, which operation causes each defect code —
// "open seam at side" → side seam operation. With the link a piece defect traces to the operator who scanned that operation on
// the bundle (Operator quality); without it, about 7 operators touched each defective piece, so nobody is named.
// Codes seen on the style's batches in the last 180 days come first. A drop-down per code, then Save.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { qualityApi } from '../api/qualityApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, PrimaryButton, ErrorBox, Loading, inputCls } from '../components/ui';

const th = 'px-3 py-2';
const td = 'px-3 py-1.5';

export default function DefectOperationsPage() {
    const [sp, setSp] = useSearchParams();
    const obId = sp.get('ob') || '';
    const [list, setList] = useState(null);
    const [lq, setLq] = useState('');
    const [perms, setPerms] = useState({});
    const [error, setError] = useState('');
    const loadList = useCallback(() => qualityApi.bulletins().then(r => setList(r.data)).catch(e => setError(apiError(e, 'Failed to load the bulletins.'))), []);
    useEffect(() => { loadList(); qualityApi.permissions().then(r => setPerms(r.data)).catch(() => {}); }, [loadList]);
    useEffect(() => { if (!obId && list?.length) setSp({ ob: list[0].id }, { replace: true }); }, [obId, list, setSp]);
    const shown = (list || []).filter(o => !lq || `${o.style_code} ${o.style_name}`.toLowerCase().includes(lq.toLowerCase()));
    return (
        <div>
            <PageHeader title="Defect → operation" subtitle="For each style's bulletin, the operation that causes each defect code — so a defect found at a check traces to the operator who did that operation on the bundle." />
            <ErrorBox text={error} />
            {!list ? <Loading /> : (
                <div className="grid xl:grid-cols-[440px_minmax(0,1fr)] gap-4 items-start">
                    <div>
                        <div className="mb-2"><SearchInput value={lq} onChange={setLq} placeholder="Style…" /></div>
                        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-right"><tr><th className={`${th} text-left`}>Style · bulletin</th><th className={th}>Ops</th><th className={th}>Linked</th><th className={th} title="defects on the style's batches, last 90 days">Defects 90 d</th><th className={th} title="codes seen in 90 days without a link">Unlinked</th></tr></thead>
                                <tbody>
                                    {shown.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-slate-400">No bulletins.</td></tr>}
                                    {shown.map(o => (
                                        <tr key={o.id} onClick={() => setSp({ ob: o.id })} className={`border-t border-slate-100 text-right tabular-nums cursor-pointer ${o.id === obId ? 'bg-indigo-100' : 'hover:bg-indigo-50'}`}>
                                            <td className={`${td} text-left`}><b>{o.style_code}</b> <span className="text-xs text-slate-500">v{o.version_no} · {o.superseded ? `old version — scans till ${new Date(`${o.last_claim}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : o.status.toLowerCase()}</span><span className="block text-xs text-slate-600">{o.style_name}</span></td>
                                            <td className={td}>{o.operations}</td><td className={td}>{o.links}</td><td className={td}>{o.defects_90d}</td>
                                            <td className={`${td} ${o.codes_unlinked ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>{o.codes_unlinked}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums"><td className={`${th} text-left`}>Total · {shown.length}</td><td className={th}>{shown.reduce((a, o) => a + o.operations, 0)}</td><td className={th}>{shown.reduce((a, o) => a + o.links, 0)}</td><td className={th}>{shown.reduce((a, o) => a + o.defects_90d, 0)}</td><td className={th}>{shown.reduce((a, o) => a + o.codes_unlinked, 0)}</td></tr></tfoot>
                            </table>
                        </div>
                    </div>
                    {obId ? <Bulletin key={obId} obId={obId} canEdit={perms.manage} onSaved={loadList} /> : <p className="text-sm text-slate-500">Pick a bulletin.</p>}
                </div>
            )}
        </div>
    );
}

function Bulletin({ obId, canEdit, onSaved }) {
    const [d, setD] = useState(null);
    const [pick, setPick] = useState({});   // code id → op id ('' = none), only what changed
    const [q, setQ] = useState('');
    const [onlySeen, setOnlySeen] = useState(true);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => qualityApi.bulletin(obId).then(r => { setD(r.data); setPick({}); }).catch(e => setError(apiError(e, 'Failed to load the bulletin.'))), [obId]);
    useEffect(() => { load(); }, [load]);
    const byStage = useMemo(() => {
        const m = new Map();
        for (const o of d?.operations || []) { const k = o.stage || 'No stage'; if (!m.has(k)) m.set(k, []); m.get(k).push(o); }
        return [...m];
    }, [d]);
    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    const valueOf = (c) => (c.id in pick ? pick[c.id] : c.ob_operation_id || '');
    const rows = d.codes.filter(c => (!onlySeen || c.seen > 0 || c.ob_operation_id || c.id in pick) && (!q || `${c.code} ${c.category} ${c.description}`.toLowerCase().includes(q.toLowerCase())));
    const changed = Object.entries(pick).filter(([cid, op]) => (d.codes.find(c => c.id === cid)?.ob_operation_id || '') !== op);
    const opName = (id) => { const o = d.operations.find(x => x.id === id); return o ? `${o.seq_no}. ${o.name}` : ''; };
    const save = async () => {
        setBusy(true); setError(''); setMsg('');
        try {
            const r = await qualityApi.saveLinks(obId, changed.map(([cid, op]) => ({ defect_code_id: cid, ob_operation_id: op || null })));
            setMsg(`Saved — ${r.data.set} linked, ${r.data.cleared} cleared.`); await load(); onSaved();
        } catch (e) { setError(apiError(e, 'Failed.')); } finally { setBusy(false); }
    };
    const linked = d.codes.filter(c => valueOf(c)).length;
    const copy = async (v) => {
        if (!window.confirm(`Copy v${v.version_no}'s ${v.links} link(s) to v${d.ob.version_no}? Each goes to the operation of the same name and stage; codes already linked here stay as they are.`)) return;
        setBusy(true); setError(''); setMsg('');
        try { const r = await qualityApi.copyLinks(obId, v.id); setMsg(`Copied ${r.data.set} link(s)${r.data.skipped ? ` — ${r.data.skipped} not copied (already linked here, or no operation of that name)` : ''}.`); await load(); onSaved(); }
        catch (e) { setError(apiError(e, 'Failed.')); } finally { setBusy(false); }
    };
    return (
        <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
                <h2 className="font-black text-slate-800">{d.ob.style_code} <span className="font-normal text-slate-500">v{d.ob.version_no} · {d.ob.style_name} · {d.operations.length} operations</span></h2>
                <label className="text-sm text-slate-600 flex items-center gap-1.5"><input type="checkbox" checked={onlySeen} onChange={e => setOnlySeen(e.target.checked)} /> Only codes seen on this style or linked</label>
                <div className="w-60"><SearchInput value={q} onChange={setQ} placeholder="Code…" /></div>
                {canEdit && <PrimaryButton busy={busy} disabled={busy || !changed.length} onClick={save}><Save size={14} /> Save{changed.length ? ` ${changed.length} change(s)` : ''}</PrimaryButton>}
            </div>
            {canEdit && d.versions?.some(v => v.links) && (
                <p className="text-sm text-slate-600 mb-2">Other versions of the style: {d.versions.filter(v => v.links).map(v => <button key={v.id} type="button" disabled={busy || !!changed.length} onClick={() => copy(v)} className="ml-1 px-2 py-0.5 rounded border border-indigo-300 text-indigo-700 font-semibold hover:bg-indigo-50 disabled:opacity-50">Copy v{v.version_no}'s {v.links} link(s) here</button>)}
                    {d.ob.status === 'SUPERSEDED' && <span className="text-xs text-slate-500 ml-2">— bundles scanned on this old version trace through its own links.</span>}</p>
            )}
            <ErrorBox text={error} />
            {msg && <p className="text-sm text-emerald-700 mb-2">{msg}</p>}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr><th className={th}>Code</th><th className={th}>Category</th><th className={`${th} text-right`} title="on this style's batches, last 180 days">Seen 180 d</th><th className={th}>Caused by operation</th><th className={th}>Last set</th></tr></thead>
                    <tbody>
                        {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-slate-400">{onlySeen ? 'No defects seen on this style yet — untick the box to link codes ahead.' : 'No codes.'}</td></tr>}
                        {rows.map(c => {
                            const val = valueOf(c); const dirty = c.id in pick && (c.ob_operation_id || '') !== pick[c.id];
                            return (
                                <tr key={c.id} className={`border-t border-slate-100 ${dirty ? 'bg-amber-50' : ''}`}>
                                    <td className={td}><b>{c.code}</b> <span className="text-xs text-slate-600">{c.description}</span>{!c.is_active && <span className="text-xs text-slate-400"> (not in use)</span>}</td>
                                    <td className={`${td} text-xs`}>{c.category || '—'}</td>
                                    <td className={`${td} text-right tabular-nums ${c.seen ? 'font-bold' : 'text-slate-400'}`}>{c.seen}</td>
                                    <td className={td}>{canEdit ? (
                                        <select className={`${inputCls} py-1 ${!val && c.seen ? 'border-amber-400' : ''}`} value={val} onChange={e => setPick({ ...pick, [c.id]: e.target.value })} aria-label={`Operation for ${c.code}`}>
                                            <option value="">— not linked —</option>
                                            {byStage.map(([stage, ops]) => <optgroup key={stage} label={stage}>{ops.map(o => <option key={o.id} value={o.id}>{o.seq_no}. {o.name}{o.part_name ? ` (${o.part_name})` : ''}</option>)}</optgroup>)}
                                        </select>) : (val ? opName(val) : <span className="text-slate-400">not linked</span>)}</td>
                                    <td className={`${td} text-xs text-slate-500 whitespace-nowrap`}>{c.updated_by ? `${c.updated_by} · ${new Date(c.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className={th} colSpan={2}>Total · {rows.length} code(s) · {linked} linked</td><td className={`${th} text-right tabular-nums`}>{rows.reduce((a, c) => a + c.seen, 0)}</td><td colSpan={2} /></tr></tfoot>
                </table>
            </div>
            <p className="text-xs text-slate-500 mt-2">Link a code to the one operation that makes the defect. A code made by more than one operation (e.g. "uneven stitch") can stay unlinked — those defects are counted, not traced to a person.</p>
        </div>
    );
}
