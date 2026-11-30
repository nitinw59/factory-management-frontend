// Machine types (28 Nov 2026, migration 96): the machines an Operation Bulletin's operations run on — SNUBT, SNEC,
// 3T O/L, B.T … — and the manual work (H.T, C.T, P.T). Machine or manual decides machine / manual SAM on the bulletin.
// Codes are compared without dots, slashes and spaces (B/H = B.H); aliases match other spellings on import (KAJ MAKING → KAJ).
// The industrial engineer and the factory admin keep it; a code on approved bulletins doesn't change.
import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import Modal from '../../shared/Modal';
import { ieApi } from '../api/ieApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, ActiveBadge } from '../components/ui';

const th = 'px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap';
const td = 'px-3 py-2';

export default function MachineTypesPage() {
    const [rows, setRows] = useState(null);
    const [perms, setPerms] = useState({});
    const [q, setQ] = useState('');
    const [error, setError] = useState('');
    const [edit, setEdit] = useState(null);
    const load = useCallback(() => ieApi.machineTypes().then(r => setRows(r.data)).catch(err => setError(apiError(err, 'Failed to load machine types.'))), []);
    useEffect(() => { load(); ieApi.permissions().then(r => setPerms(r.data)).catch(() => {}); }, [load]);
    const list = (rows || []).filter(m => !q || `${m.code} ${m.name || ''} ${(m.aliases || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
    return (
        <div>
            <PageHeader title="Machine types" subtitle="The machines and manual work on operation bulletins. Machine or manual splits a bulletin's SAM; the code is what the IE's Excel sheet uses."
                actions={perms.machines && <PrimaryButton onClick={() => setEdit({ code: '', name: '', kind: 'MACHINE', aliases: '', is_active: true })}><Plus size={15} /> Add machine type</PrimaryButton>} />
            <div className="mb-3"><SearchInput value={q} onChange={setQ} placeholder="Search code, name…" /></div>
            <ErrorBox text={error} />
            {!rows ? (!error && <Loading />) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200"><tr>
                            <th className={th}>Code</th><th className={th}>Name</th><th className={th}>Kind</th><th className={th}>Also matches (import)</th><th className={`${th} text-right`}>On bulletins</th><th className={th}>Status</th>{perms.machines && <th className={th} />}
                        </tr></thead>
                        <tbody>
                            {list.map(m => (
                                <tr key={m.id} className={`border-t border-slate-100 ${m.is_active ? '' : 'opacity-60'}`}>
                                    <td className={`${td} font-black text-slate-800`}>{m.code}</td>
                                    <td className={`${td} text-slate-600`}>{m.name || '—'}</td>
                                    <td className={td}><span className={`text-[11px] font-bold px-2 py-0.5 rounded ${m.kind === 'MANUAL' ? 'bg-amber-50 text-amber-800' : 'bg-sky-50 text-sky-800'}`}>{m.kind === 'MANUAL' ? 'Manual' : 'Machine'}</span></td>
                                    <td className={`${td} text-xs text-slate-500`}>{(m.aliases || []).join(', ') || '—'}</td>
                                    <td className={`${td} text-right tabular-nums`}>{m.used_in || '—'}</td>
                                    <td className={td}><ActiveBadge active={m.is_active} /></td>
                                    {perms.machines && <td className={`${td} text-right`}><button type="button" onClick={() => setEdit({ ...m, aliases: (m.aliases || []).join(', ') })} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100" aria-label={`Edit ${m.code}`}><Pencil size={14} /></button></td>}
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                            <td className={td} colSpan={2}>{list.length} type{list.length !== 1 ? 's' : ''} · {list.filter(m => m.is_active).length} active</td>
                            <td className={td}>{list.filter(m => m.kind === 'MACHINE').length} machine · {list.filter(m => m.kind === 'MANUAL').length} manual</td>
                            <td className={td} /><td className={`${td} text-right tabular-nums`}>{list.filter(m => m.used_in).length} in use</td><td className={td} />{perms.machines && <td className={td} />}
                        </tr></tfoot>
                    </table>
                </div>
            )}
            {edit && <EditModal m={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
        </div>
    );
}

function EditModal({ m, onClose, onSaved }) {
    const [f, setF] = useState(m);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async () => {
        setBusy(true); setError('');
        try { if (m.id) await ieApi.updateMachineType(m.id, f); else await ieApi.createMachineType(f); onSaved(); }
        catch (err) { setError(apiError(err, 'Failed to save.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={m.id ? `Machine type ${m.code}` : 'Add a machine type'} onClose={onClose}>
            <div className="space-y-3 w-[min(520px,86vw)]">
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Code" hint={m.used_in ? 'On bulletins — changes only if it isn\'t on an approved one' : 'As written on the IE\'s sheet, e.g. SNUBT, 3T O/L'}><input className={inputCls} value={f.code} onChange={e => setF({ ...f, code: e.target.value })} /></Field>
                    <Field label="Kind"><select className={inputCls} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="MACHINE">Machine</option><option value="MANUAL">Manual work (table, press, checking)</option></select></Field>
                </div>
                <Field label="Name"><input className={inputCls} value={f.name || ''} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. Single needle, under-bed trimmer" /></Field>
                <Field label="Also matches on import" hint="Other spellings, comma-separated (e.g. KAJ MAKING)"><input className={inputCls} value={f.aliases} onChange={e => setF({ ...f, aliases: e.target.value })} /></Field>
                {m.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active !== false} onChange={e => setF({ ...f, is_active: e.target.checked })} /> Active (an inactive type can't go on new operations)</label>}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={save} busy={busy} disabled={busy || !String(f.code || '').trim()}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}
