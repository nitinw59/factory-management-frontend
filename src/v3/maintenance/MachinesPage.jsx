// Machine list — 3.0's own (copied once from 2.0 on 6 Dec 2026). The store keeper's floor walk fills in the type, line,
// seat and the needle each machine takes, and ticks "checked on the floor". QR labels print from here (the code on the
// label is the machine no — copied machines keep their 2.0 QR).
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, QrCode, Pencil } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import Modal from '../../shared/Modal';
import { useV3Live } from '../live';
import { useMaintenancePermissions, useLookups, Chip, MACHINE_STATUS, fmtTime } from './maintenanceShared';

export function MachineForm({ machine, lookups, onClose, onSaved }) {
    const [f, setF] = useState(() => ({
        machine_no: machine?.machine_no || '', name: machine?.name || '', machine_type_id: machine?.machine_type_id || '', brand: machine?.brand || '', model: machine?.model || '',
        serial_no: machine?.serial_no || '', area: machine?.area || '', line_id: machine?.line_id || '', position: machine?.position || '', uses_needles: machine ? machine.uses_needles : true,
        needle_item_id: machine?.needle_item_id || '', needles_per_machine: machine?.needles_per_machine ?? 1, status: machine?.status || 'WORKING', notes: machine?.notes || '', floor_checked: false,
    }));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    const save = async () => {
        setBusy(true); setError('');
        const body = { ...f, needles_per_machine: Number(f.needles_per_machine) };
        if (machine?.status === 'DOWN' && body.status === 'DOWN') delete body.status;
        try { const r = machine ? await maintenanceApi.updateMachine(machine.id, body) : await maintenanceApi.createMachine(body); onSaved(r.data); }
        catch (err) { setError(apiError(err, 'Could not save the machine.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={machine ? `Machine ${machine.machine_no}` : 'Add a machine'} onClose={onClose}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-[min(48rem,92vw)]">
                <Field label="Machine no (on the QR label)"><input className={inputCls} value={f.machine_no} onChange={set('machine_no')} /></Field>
                <div className="sm:col-span-2"><Field label="Name"><input className={inputCls} value={f.name} onChange={set('name')} placeholder="e.g. JUKI-SNLS" /></Field></div>
                <Field label="Machine type"><select className={inputCls} value={f.machine_type_id} onChange={set('machine_type_id')}><option value="">— not set —</option>{lookups.types.map(t => <option key={t.id} value={t.id}>{t.code}{t.name ? ` — ${t.name}` : ''}</option>)}</select></Field>
                <Field label="Brand"><input className={inputCls} value={f.brand} onChange={set('brand')} /></Field>
                <Field label="Model"><input className={inputCls} value={f.model} onChange={set('model')} /></Field>
                <Field label="Line"><select className={inputCls} value={f.line_id} onChange={set('line_id')}><option value="">— not on a line —</option>{lookups.lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
                <Field label="Seat / position"><input className={inputCls} value={f.position} onChange={set('position')} placeholder="e.g. S12" /></Field>
                <Field label="Area" hint="Floor area / old 2.0 line"><input className={inputCls} value={f.area} onChange={set('area')} list="mnt-areas" /><datalist id="mnt-areas">{lookups.areas.map(a => <option key={a} value={a} />)}</datalist></Field>
                <div><span className="block text-xs font-bold text-slate-600 mb-1">Takes needles</span><label className="flex items-center gap-2 text-sm py-2"><input type="checkbox" checked={f.uses_needles} onChange={set('uses_needles')} /> yes, sewing needles</label></div>
                <Field label="Needle"><select className={inputCls} value={f.needle_item_id} onChange={set('needle_item_id')} disabled={!f.uses_needles}><option value="">— not set —</option>{lookups.needles.map(n => <option key={n.id} value={n.id}>{n.code} — {n.name}</option>)}</select></Field>
                <Field label="Needles on the machine"><input className={inputCls} inputMode="numeric" value={f.needles_per_machine} onChange={set('needles_per_machine')} disabled={!f.uses_needles} /></Field>
                <Field label="Serial no"><input className={inputCls} value={f.serial_no} onChange={set('serial_no')} /></Field>
                <Field label="Status" hint={machine?.status === 'DOWN' ? 'Down on a job — it comes back when the job closes' : ''}>
                    <select className={inputCls} value={f.status} onChange={set('status')} disabled={machine?.status === 'DOWN'}>{['WORKING', 'IDLE', 'SCRAPPED', ...(machine?.status === 'DOWN' ? ['DOWN'] : [])].map(s => <option key={s} value={s}>{MACHINE_STATUS[s].label}</option>)}</select>
                </Field>
                <div className="sm:col-span-3"><Field label="Notes"><textarea className={inputCls} rows={2} value={f.notes} onChange={set('notes')} /></Field></div>
                {machine && <label className="sm:col-span-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.floor_checked} onChange={set('floor_checked')} /> Checked on the floor now{machine.floor_checked_at ? ` (last: ${fmtTime(machine.floor_checked_at)}${machine.floor_checked_by ? `, ${machine.floor_checked_by}` : ''})` : ''}</label>}
                <div className="sm:col-span-3"><ErrorBox text={error} /></div>
                <div className="sm:col-span-3 flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} onClick={save}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

// QR labels: one per machine (machine no + name), printed from the browser on A4 sticker sheets or the label printer.
export async function printQrLabels(machines) {
    const QR = await import('qrcode');
    const imgs = await Promise.all(machines.map(m => QR.toDataURL(m.machine_no, { margin: 1, width: 220 })));
    const esc = (s) => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const tab = window.open('', '_blank');
    if (!tab) { window.alert('Allow pop-ups for this site to print labels.'); return; }
    tab.document.write(`<!DOCTYPE html><html><head><title>Machine QR labels</title><style>
        body{font-family:Arial,sans-serif;margin:8mm} .g{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm}
        .l{border:1px dashed #999;padding:3mm;text-align:center;page-break-inside:avoid} .l img{width:32mm;height:32mm} .n{font-weight:bold;font-size:12pt} .s{font-size:8pt;color:#333}
        @media print{.l{border:1px solid #ccc}}</style></head><body><div class="g">${machines.map((m, i) => `<div class="l"><img src="${imgs[i]}"/><div class="n">${esc(m.machine_no)}</div><div class="s">${esc(m.name)}${m.type_code ? ` · ${esc(m.type_code)}` : ''}</div></div>`).join('')}</div>
        <script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
    tab.document.close();
}

export default function MachinesPage() {
    const perms = useMaintenancePermissions();
    const [lookups, reloadLookups] = useLookups();
    const [params, setParams] = useSearchParams();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [edit, setEdit] = useState(null);
    const [picked, setPicked] = useState(() => new Set());
    const q = params.get('q') || '', status = params.get('status') || '', typeId = params.get('type_id') || '', area = params.get('area') || '', lineId = params.get('line_id') || '', unchecked = params.get('unchecked') || '';
    const setP = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
    const load = useCallback(() => maintenanceApi.machines({ q: q || undefined, status: status || undefined, type_id: typeId || undefined, area: area || undefined, line_id: lineId || undefined, unchecked: unchecked || undefined })
        .then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load machines.'))), [q, status, typeId, area, lineId, unchecked]);
    useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
    useV3Live(load);
    const rows = data?.machines || [];
    const needlesOn = rows.reduce((s, m) => s + (m.uses_needles ? Number(m.needles_per_machine || 0) : 0), 0);
    const toggle = (id) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const t = data?.totals;
    return (
        <div>
            <PageHeader title="Machines" subtitle={t ? `${t.machines} machines · ${t.down} down · ${t.idle} idle · ${t.unchecked} not checked on the floor · ${t.no_type} without a type · ${t.no_needle} without a needle set` : 'Machine list'}
                actions={<>
                    <SecondaryButton disabled={!rows.length} onClick={() => printQrLabels(picked.size ? rows.filter(m => picked.has(m.id)) : rows)}><QrCode size={14} /> Print QR labels ({picked.size || rows.length})</SecondaryButton>
                    {perms.desk && <PrimaryButton onClick={() => setEdit({})}><Plus size={14} /> Add machine</PrimaryButton>}
                </>} />
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <SearchInput value={q} onChange={v => setP('q', v)} placeholder="Machine no, name, brand, seat" />
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={status} onChange={e => setP('status', e.target.value)}><option value="">In use (not scrapped)</option>{Object.entries(MACHINE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={typeId} onChange={e => setP('type_id', e.target.value)}><option value="">Every type</option><option value="none">— no type —</option>{lookups.types.map(x => <option key={x.id} value={x.id}>{x.code}</option>)}</select>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={lineId} onChange={e => setP('line_id', e.target.value)}><option value="">Every line</option>{lookups.lines.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                <select className="px-3 py-2 text-sm border border-slate-300 rounded-lg" value={area} onChange={e => setP('area', e.target.value)}><option value="">Every area</option>{lookups.areas.map(a => <option key={a} value={a}>{a}</option>)}</select>
                <label className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={unchecked === '1'} onChange={e => setP('unchecked', e.target.checked ? '1' : '')} /> not checked on the floor</label>
            </div>
            <ErrorBox text={error} />
            {!data ? <Loading /> : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[1150px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <tr><th className="px-2 py-2.5 w-8"><input type="checkbox" aria-label="Pick all" checked={rows.length > 0 && picked.size === rows.length} onChange={e => setPicked(e.target.checked ? new Set(rows.map(r => r.id)) : new Set())} /></th>
                                <th className="px-3 py-2.5">Machine no</th><th className="px-3 py-2.5">Name</th><th className="px-3 py-2.5">Type</th><th className="px-3 py-2.5">Line / area</th><th className="px-3 py-2.5">Seat</th>
                                <th className="px-3 py-2.5">Needle</th><th className="px-3 py-2.5 text-right">Needles</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Floor check</th><th className="px-3 py-2.5" /></tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && <tr><td colSpan={11} className="px-4 py-8 text-center text-slate-400">No machines match.</td></tr>}
                            {rows.map(m => (
                                <tr key={m.id} className="border-t border-slate-100 hover:bg-slate-50">
                                    <td className="px-2 py-2"><input type="checkbox" checked={picked.has(m.id)} onChange={() => toggle(m.id)} aria-label={`Pick ${m.machine_no}`} /></td>
                                    <td className="px-3 py-2"><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/machines/${m.id}`}>{m.machine_no}</Link></td>
                                    <td className="px-3 py-2">{m.name}<span className="block text-xs text-slate-500">{[m.brand, m.model].filter(Boolean).join(' · ')}</span></td>
                                    <td className="px-3 py-2">{m.type_code || <span className="text-amber-700 text-xs font-semibold">not set</span>}</td>
                                    <td className="px-3 py-2">{m.line_name || <span className="text-slate-500">{m.area || '—'}</span>}</td>
                                    <td className="px-3 py-2">{m.position || '—'}</td>
                                    <td className="px-3 py-2">{!m.uses_needles ? <span className="text-xs text-slate-400">no needle</span> : m.needle_code || <span className="text-amber-700 text-xs font-semibold">not set</span>}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{m.uses_needles ? m.needles_per_machine : '—'}</td>
                                    <td className="px-3 py-2"><Chip map={MACHINE_STATUS} value={m.status} />{m.open_job_no && <span className="block text-xs text-rose-700">{m.open_job_no}</span>}</td>
                                    <td className="px-3 py-2 text-xs">{m.floor_checked_at ? fmtTime(m.floor_checked_at) : <span className="text-amber-700 font-semibold">not yet</span>}</td>
                                    <td className="px-3 py-2 text-right">{perms.desk && <button type="button" className="text-indigo-700 hover:underline inline-flex items-center gap-1" onClick={() => setEdit(m)}><Pencil size={13} /> Edit</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                            <tr><td /><td className="px-3 py-2" colSpan={6}>{rows.length} machine(s) · {rows.filter(m => m.uses_needles).length} take needles · {rows.filter(m => m.status === 'DOWN').length} down</td>
                                <td className="px-3 py-2 text-right tabular-nums">{needlesOn}</td><td colSpan={3} className="px-3 py-2 text-xs text-slate-500">needles on these machines</td></tr>
                        </tfoot>
                    </table>
                </div>
            )}
            {edit && <MachineForm machine={edit.id ? edit : null} lookups={lookups} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); reloadLookups(); }} />}
        </div>
    );
}
