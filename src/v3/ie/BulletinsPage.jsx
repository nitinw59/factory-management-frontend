// Operation bulletins (28 Nov 2026, migration 96; operation-wise production and piece rate, phase 1): every style's OB
// versions by status, the styles with / without a bulletin in force, and the factory's rate per SAM minute.
// The industrial engineer starts a version (from the one in force, another style's, empty, or the IE's Excel sheet);
// the factory admin approves it — that freezes the piece rates. PC screen: every column kept.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { Plus, Settings2, FileSpreadsheet } from 'lucide-react';
import Modal from '../../shared/Modal';
import { ieApi } from '../api/ieApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, useRowLink } from '../components/ui';
import { ObStatusBadge, n2, n3, rupees, rate4 } from './obShared';
import { parseObSheet } from './obSheet';
import { downloadObTemplate } from './obTemplateDownload';

const TABS = [['ALL', 'All'], ['DRAFT,REJECTED', 'To finish'], ['PENDING_APPROVAL', 'Waiting for approval'], ['APPROVED', 'In force'], ['SUPERSEDED', 'Superseded']];
const th = 'px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-3 py-2 whitespace-nowrap';

export default function BulletinsPage() {
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') === 'styles' ? 'styles' : 'bulletins';
    const status = TABS.some(([k]) => k === params.get('status')) ? params.get('status') : 'ALL';
    const missingOnly = params.get('missing') === '1';
    const [perms, setPerms] = useState({});
    const [rows, setRows] = useState(null);
    const [styles, setStyles] = useState(null);
    const [settings, setSettings] = useState(null);
    const [q, setQ] = useState('');
    const [error, setError] = useState('');
    const [creating, setCreating] = useState(null);   // { style_id? }
    const [editSettings, setEditSettings] = useState(false);
    const rowLink = useRowLink();

    const load = useCallback(() => {
        setError('');
        Promise.all([ieApi.bulletins(status === 'ALL' ? {} : { status }), ieApi.styles(), ieApi.settings()])
            .then(([b, s, st]) => { setRows(b.data); setStyles(s.data); setSettings(st.data); })
            .catch(err => setError(apiError(err, 'Failed to load the bulletins.')));
    }, [status]);
    useEffect(() => { ieApi.permissions().then(r => setPerms(r.data)).catch(() => {}); }, []);
    useEffect(() => { setRows(null); load(); }, [load]);

    const set = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });
    const match = (x) => !q || `${x.style_code} ${x.style_name || x.name || ''} ${x.buyer || ''}`.toLowerCase().includes(q.toLowerCase());
    const list = (rows || []).filter(match);
    const styleList = (styles || []).filter(s => match(s) && (!missingOnly || (s.open_orders > 0 && !s.in_force)));
    const missingCount = (styles || []).filter(s => s.open_orders > 0 && !s.in_force).length;

    return (
        <div>
            <PageHeader title="Operation bulletins"
                subtitle="Each style's operations — stage, part, grade, machine, SAM and workstations — with the targets, balance and piece rates they give. The industrial engineer prepares a version; the factory admin approves it, which freezes the rates."
                actions={perms.edit && <PrimaryButton onClick={() => setCreating({})}><Plus size={15} /> New bulletin</PrimaryButton>} />

            {settings && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mb-4 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm">
                    <span className="font-bold text-slate-700">Factory rate <span className="text-indigo-700">{rate4(settings.rate_per_sam_min)}</span> per SAM minute</span>
                    <span className="text-slate-500">New bulletins start with: {settings.shift_minutes} min shift · {n2(settings.allowance_pct)}% allowance · {n2(settings.avg_eff_pct)}% average / {n2(settings.peak_eff_pct)}% peak efficiency</span>
                    {settings.updated_by_name && <span className="text-xs text-slate-400">changed {new Date(settings.updated_at).toLocaleDateString()} by {settings.updated_by_name}</span>}
                    {perms.settings && <button type="button" onClick={() => setEditSettings(true)} className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"><Settings2 size={13} /> Change</button>}
                </div>
            )}

            <div className="flex flex-wrap gap-2 items-center mb-3">
                <button type="button" onClick={() => set({})} className={`px-3 py-1 rounded-lg text-xs font-bold border ${tab === 'bulletins' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>Bulletins</button>
                <button type="button" onClick={() => set({ tab: 'styles' })} className={`px-3 py-1 rounded-lg text-xs font-bold border ${tab === 'styles' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>
                    Styles{missingCount > 0 && <span className="ml-1.5 px-1.5 rounded bg-rose-100 text-rose-700">{missingCount} on orders without one</span>}
                </button>
                <span className="w-px h-5 bg-slate-200 mx-1" />
                {tab === 'bulletins' ? TABS.map(([k, l]) => (
                    <button key={k} type="button" onClick={() => set({ status: k === 'ALL' ? null : k })}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border ${status === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>
                )) : (
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                        <input type="checkbox" checked={missingOnly} onChange={e => set({ tab: 'styles', missing: e.target.checked ? '1' : null })} />
                        Only styles on open orders with no bulletin in force
                    </label>
                )}
                <div className="ml-auto"><SearchInput value={q} onChange={setQ} placeholder="Search style, buyer…" /></div>
            </div>
            <ErrorBox text={error} />

            {tab === 'bulletins' ? (!rows ? (!error && <Loading />) : list.length === 0 ? (
                <p className="text-sm text-slate-400 py-6">No bulletins {status === 'ALL' ? 'yet' : 'here'}.{perms.edit && status === 'ALL' && ' Start one with New bulletin — type it in or import the IE\'s Excel sheet.'}</p>
            ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>
                            <th className={th}>Style</th><th className={th}>Version</th><th className={th}>Status</th>
                            <th className={`${th} text-right`}>Operations</th><th className={`${th} text-right`}>Total SAM</th><th className={`${th} text-right`}>Workstations</th>
                            <th className={`${th} text-right`}>Labour / garment</th><th className={th}>Last step</th>
                        </tr></thead>
                        <tbody>
                            {list.map(b => (
                                <tr key={b.id} {...rowLink(`/v3/ie/bulletins/${b.id}`)} className="border-t border-slate-100 cursor-pointer hover:bg-slate-50 focus-visible:bg-indigo-50 focus:outline-none">
                                    <td className={td}><span className="font-black text-slate-800">{b.style_code}</span> <span className="text-slate-500">{b.style_name}</span>{b.buyer && <span className="text-xs text-slate-400"> · {b.buyer}</span>}</td>
                                    <td className={`${td} font-bold`}>v{b.version_no}</td>
                                    <td className={td}><ObStatusBadge status={b.status} /></td>
                                    <td className={`${td} text-right tabular-nums`}>{b.operations}</td>
                                    <td className={`${td} text-right tabular-nums font-semibold`}>{n3(b.total_sam)}</td>
                                    <td className={`${td} text-right tabular-nums`}>{n2(b.workstations)}</td>
                                    <td className={`${td} text-right tabular-nums`}>{rupees(b.labour_cost)}{!['APPROVED', 'SUPERSEDED'].includes(b.status) && <span className="text-[10px] text-slate-400"> today</span>}</td>
                                    <td className={`${td} text-xs text-slate-500`}>{b.approved_at ? `approved ${new Date(b.approved_at).toLocaleDateString()} by ${b.approved_by_name || '—'}`
                                        : b.status === 'REJECTED' ? <span className="text-rose-700">rejected: {b.reject_reason}</span>
                                        : b.submitted_at && b.status === 'PENDING_APPROVAL' ? `sent ${new Date(b.submitted_at).toLocaleDateString()} by ${b.submitted_by_name || '—'}`
                                        : `started ${new Date(b.created_at).toLocaleDateString()} by ${b.created_by_name || '—'}`}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                            <td className={td} colSpan={3}>{list.length} bulletin{list.length !== 1 ? 's' : ''} · {new Set(list.map(b => b.style_id)).size} style(s)</td>
                            <td className={`${td} text-right tabular-nums`}>{list.reduce((t, b) => t + b.operations, 0)}</td>
                            <td className={`${td} text-right text-xs font-semibold text-slate-400`} colSpan={4}>SAM and cost are per garment — not added up</td>
                        </tr></tfoot>
                    </table>
                </div>
            )) : (!styles ? (!error && <Loading />) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>
                            <th className={th}>Style</th><th className={th}>Buyer</th><th className={th}>In force</th><th className={`${th} text-right`}>Total SAM</th>
                            <th className={`${th} text-right`}>Labour / garment</th><th className={th}>Being worked on</th><th className={`${th} text-right`}>Open orders</th><th className={th} />
                        </tr></thead>
                        <tbody>
                            {styleList.map(s => (
                                <tr key={s.id} className={`border-t border-slate-100 ${!s.is_active ? 'opacity-50' : ''}`}>
                                    <td className={td}><span className="font-black text-slate-800">{s.style_code}</span> <span className="text-slate-500">{s.name}</span></td>
                                    <td className={`${td} text-slate-600`}>{s.buyer || '—'}</td>
                                    <td className={td}>{s.in_force ? <Link to={`/v3/ie/bulletins/${s.in_force.id}`} className="font-bold text-emerald-700 hover:underline">v{s.in_force.version_no}</Link>
                                        : s.open_orders > 0 ? <span className="text-xs font-bold text-rose-700">none — on {s.open_orders} open order{s.open_orders !== 1 ? 's' : ''}</span> : <span className="text-xs text-slate-400">none</span>}</td>
                                    <td className={`${td} text-right tabular-nums`}>{s.in_force ? n3(s.in_force.total_sam) : <span className="text-xs text-slate-400" title="SAM typed on the style">{s.style_sam != null ? `${n3(s.style_sam)} (style)` : '—'}</span>}</td>
                                    <td className={`${td} text-right tabular-nums`}>{s.in_force ? rupees(s.in_force.labour_cost) : '—'}</td>
                                    <td className={td}>{s.open ? <Link to={`/v3/ie/bulletins/${s.open.id}`} className="inline-flex items-center gap-2 hover:underline"><span className="font-bold">v{s.open.version_no}</span><ObStatusBadge status={s.open.status} /></Link> : <span className="text-xs text-slate-400">—</span>}</td>
                                    <td className={`${td} text-right tabular-nums`}>{s.open_orders || '—'}</td>
                                    <td className={`${td} text-right`}>{perms.edit && !s.open && s.is_active && <button type="button" onClick={() => setCreating({ style_id: s.id })} className="text-xs font-bold text-indigo-700 hover:underline">{s.in_force ? 'New version' : 'Start bulletin'}</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                            <td className={td} colSpan={2}>{styleList.length} style{styleList.length !== 1 ? 's' : ''}</td>
                            <td className={td}>{styleList.filter(s => s.in_force).length} with a bulletin in force</td>
                            <td className={td} colSpan={2} />
                            <td className={td}>{styleList.filter(s => s.open).length} being worked on</td>
                            <td className={`${td} text-right tabular-nums`}>{styleList.reduce((t, s) => t + (s.open_orders || 0), 0)}</td>
                            <td className={td} />
                        </tr></tfoot>
                    </table>
                </div>
            ))}

            {creating && <NewBulletinModal styles={styles || []} bulletins={rows || []} preset={creating} onClose={() => setCreating(null)} />}
            {editSettings && settings && <SettingsModal settings={settings} onClose={() => setEditSettings(false)} onSaved={(s) => { setSettings(s); setEditSettings(false); }} />}
        </div>
    );
}

// Start a version: from the version in force (default when there is one), another style's bulletin, or empty —
// optionally with the IE's Excel sheet imported straight away.
function NewBulletinModal({ styles, preset, onClose }) {
    const navigate = useNavigate();
    const free = styles.filter(s => s.is_active && !s.open);
    const [styleId, setStyleId] = useState(preset.style_id || '');
    const style = styles.find(s => s.id === styleId);
    const [from, setFrom] = useState('IN_FORCE');
    const [copyId, setCopyId] = useState('');
    const [all, setAll] = useState([]);
    const [file, setFile] = useState(null);   // { name, parsed }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { ieApi.bulletins({ status: 'APPROVED,SUPERSEDED' }).then(r => setAll(r.data)).catch(() => {}); }, []);
    useEffect(() => { setFrom(style?.in_force ? 'IN_FORCE' : 'EMPTY'); }, [style]);

    const pick = async (f) => {
        setError(''); setFile(null);
        if (!f) return;
        try {
            const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
            const sheet = wb.SheetNames.map(n => ({ n, p: parseObSheet(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true })) })).find(x => x.p.rows.length) || null;
            if (!sheet) { setError('No operation bulletin found in that file (looking for an "Operation Description" column with SAM).'); return; }
            setFile({ name: f.name, sheet: sheet.n, parsed: sheet.p });
            setFrom('EMPTY');
        } catch (e) { setError(`Couldn't read the file: ${e.message}`); }
    };
    const go = async () => {
        setBusy(true); setError('');
        try {
            const body = { style_id: styleId, ...(from === 'COPY' ? { copy_from_id: copyId } : from === 'EMPTY' ? { blank: true } : {}) };
            const { data: ob } = await ieApi.create(body);
            if (file) await ieApi.importSheet(ob.id, { file_name: file.name, header: file.parsed.header, rows: file.parsed.rows, expected_updated_at: ob.updated_at });
            navigate(`/v3/ie/bulletins/${ob.id}${file ? '?imported=1' : ''}`);
        } catch (err) {
            setError(apiError(err, 'Failed to start the bulletin.'));
            if (err?.response?.data?.open_id) navigate(`/v3/ie/bulletins/${err.response.data.open_id}`);
        } finally { setBusy(false); }
    };
    const sam = file ? file.parsed.rows.reduce((t, r) => t + (Number(r.sam) || 0), 0) : 0;
    return (
        <Modal title="New operation bulletin" onClose={onClose}>
            <div className="space-y-4 w-[min(640px,86vw)]">
                <Field label="Style">
                    <select className={inputCls} value={styleId} onChange={e => setStyleId(e.target.value)}>
                        <option value="">Choose…</option>
                        {free.map(s => <option key={s.id} value={s.id}>{s.style_code} · {s.name}{s.in_force ? ` (v${s.in_force.version_no} in force)` : ''}</option>)}
                    </select>
                </Field>
                {styleId && (
                    <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-600">Start from</p>
                        {style?.in_force && <label className="flex items-center gap-2 text-sm"><input type="radio" checked={from === 'IN_FORCE'} onChange={() => setFrom('IN_FORCE')} disabled={!!file} /> v{style.in_force.version_no}, the version in force (copy its operations and change them)</label>}
                        <label className="flex items-center gap-2 text-sm"><input type="radio" checked={from === 'COPY'} onChange={() => setFrom('COPY')} disabled={!!file} /> Another style's bulletin
                            {from === 'COPY' && <select className={`${inputCls} w-72 ml-2`} value={copyId} onChange={e => setCopyId(e.target.value)}>
                                <option value="">Choose…</option>
                                {all.filter(b => b.style_id !== styleId).map(b => <option key={b.id} value={b.id}>{b.style_code} v{b.version_no} · {b.operations} ops · {n3(b.total_sam)} SAM</option>)}
                            </select>}
                        </label>
                        <label className="flex items-center gap-2 text-sm"><input type="radio" checked={from === 'EMPTY'} onChange={() => setFrom('EMPTY')} /> Empty{file ? ' — filled from the Excel sheet below' : ''}</label>
                    </div>
                )}
                {styleId && (
                    <div className="border border-dashed border-slate-300 rounded-lg p-3 space-y-2">
                        <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5"><FileSpreadsheet size={14} /> Import from Excel (optional)
                            <button type="button" onClick={async () => { setError(''); try { await downloadObTemplate(styleId); } catch (err) { setError(apiError(err, 'Failed to make the template.')); } }}
                                className="ml-auto font-bold text-indigo-700 hover:underline">Download the template for {style?.style_code}</button></p>
                        <p className="text-[11px] text-slate-500">The template comes filled with the default operations (pcs rate.xlsx) matched to this style — change them in Excel (stages, parts, grades and machines are lists), save and attach it here. Or attach the IE's own operation bulletin sheet.</p>
                        <input type="file" accept=".xlsx,.xls" onChange={e => pick(e.target.files?.[0])} className="text-sm" />
                        {file && <p className="text-xs text-emerald-800 bg-emerald-50 rounded px-2 py-1.5">{file.name} · sheet “{file.sheet}”: <b>{file.parsed.rows.length} operations</b>, {n3(sam)} SAM{file.parsed.header.total_sam != null && Math.abs(file.parsed.header.total_sam - sam) > 0.01 && <> — the sheet's header says {file.parsed.header.total_sam}; the bulletin uses the operations</>}. Stages, parts and machines are matched next; you'll see what needs choosing.</p>}
                    </div>
                )}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2">
                    <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
                    <PrimaryButton onClick={go} busy={busy} disabled={busy || !styleId || (from === 'COPY' && !copyId)}>{file ? 'Start and import' : 'Start'}</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}

// working minutes of the shift clock: shift end − start − the breaks (30 Nov 2026, migration 99)
function workMin(f) {
    const m = (t) => { const x = /^(\d{1,2}):(\d{2})/.exec(t || ''); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
    const a = m(f.shift_start), b = m(f.shift_end);
    if (a == null || b == null || b <= a) return '—';
    return (b - a) - (f.breaks || []).reduce((t, x) => { const p = m(x.from), q = m(x.to); return t + (p != null && q != null && q > p ? Math.min(q, b) - Math.max(p, a) : 0); }, 0);
}

function SettingsModal({ settings, onClose, onSaved }) {
    const [f, setF] = useState({ ...settings });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const changedRate = Number(f.rate_per_sam_min) !== Number(settings.rate_per_sam_min);
    const save = async () => {
        setBusy(true); setError('');
        const { clock, updated_at, updated_by_name, ...body } = f;
        if (!settings.clock) { delete body.shift_start; delete body.shift_end; delete body.breaks; }
        try { const { data } = await ieApi.saveSettings(body); onSaved(data); } catch (err) { setError(apiError(err, 'Failed to save.')); } finally { setBusy(false); }
    };
    const inp = (k, label, hint, step = 'any') => (
        <Field label={label} hint={hint}><input type="number" step={step} min="0" className={inputCls} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })} /></Field>
    );
    return (
        <Modal title="Piece rate and bulletin defaults" onClose={onClose}>
            <div className="space-y-4 w-[min(560px,86vw)]">
                {inp('rate_per_sam_min', 'Rate per SAM minute (₹)', 'Each operation pays SAM × this rate. Bulletins already approved keep the rate they were approved with.')}
                {changedRate && <p className="text-xs text-amber-900 bg-amber-50 rounded px-2 py-1.5">Drafts and bulletins waiting for approval will use {rate4(f.rate_per_sam_min)}; the ones in force stay at their frozen rates until a new version is approved.</p>}
                <div className="grid grid-cols-2 gap-3">
                    {inp('shift_minutes', 'Shift minutes', null, '1')}
                    {inp('allowance_pct', 'Allowance %', 'Personal, fatigue, delay — the sheet\'s 1.2 = 20%')}
                    {inp('avg_eff_pct', 'Expected average efficiency %')}
                    {inp('peak_eff_pct', 'Expected peak efficiency %')}
                </div>
                <p className="text-[11px] text-slate-400">Shift, allowance and efficiencies are what a new bulletin starts with; the IE can change them per bulletin.</p>
                {settings.clock && (
                    <div className="border-t border-slate-200 pt-3 space-y-2">
                        <p className="text-sm font-bold text-slate-700">Shift clock <span className="font-normal text-slate-500">— what efficiency is measured on (Production → Efficiency)</span></p>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Shift starts"><input type="time" className={inputCls} value={f.shift_start || ''} onChange={e => setF({ ...f, shift_start: e.target.value })} /></Field>
                            <Field label="Shift ends"><input type="time" className={inputCls} value={f.shift_end || ''} onChange={e => setF({ ...f, shift_end: e.target.value })} /></Field>
                        </div>
                        <p className="text-xs font-semibold text-slate-600">Breaks (not counted as working time)</p>
                        {(f.breaks || []).map((b, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <input className={`${inputCls} w-32`} value={b.label || ''} placeholder="Lunch" onChange={e => setF({ ...f, breaks: f.breaks.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} aria-label="Break name" />
                                <input type="time" className={inputCls} value={b.from || ''} onChange={e => setF({ ...f, breaks: f.breaks.map((x, k) => (k === i ? { ...x, from: e.target.value } : x)) })} aria-label="Break from" />
                                <span className="text-slate-400">–</span>
                                <input type="time" className={inputCls} value={b.to || ''} onChange={e => setF({ ...f, breaks: f.breaks.map((x, k) => (k === i ? { ...x, to: e.target.value } : x)) })} aria-label="Break to" />
                                <button type="button" onClick={() => setF({ ...f, breaks: f.breaks.filter((_, k) => k !== i) })} className="text-xs font-bold text-rose-700 hover:underline">Remove</button>
                            </div>
                        ))}
                        {(f.breaks || []).length < 6 && <button type="button" onClick={() => setF({ ...f, breaks: [...(f.breaks || []), { label: 'Tea', from: '', to: '' }] })} className="text-xs font-bold text-indigo-700 hover:underline">+ Add a break</button>}
                        <p className="text-[11px] text-slate-400">Working minutes a day: {workMin(f)} (shift minus breaks). Keep it in line with "Shift minutes" above, which the bulletins' targets use.</p>
                    </div>
                )}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}
