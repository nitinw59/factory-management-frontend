// Setup → Department lines (2 Dec 2026, migration 107). Owner: "do we have department assigned to each operator / employee ?" →
// "build department to line mapping". The HR data files the BF sewing people by department (LINE - 1-FRONT, LINE-1-BACK …) with
// no production line; here each department is tied to the line its people work on, and a section (FRONT / BACK …). An employee
// without a line of their own then counts on their department's line in every list by line: the scan station's operators, the
// operators page and line layout, HR people / absentees / punch fixes, HR reports. Suggestions come from the names; nothing is
// mapped until saved. 2.0 is not changed. Office page (PC): every column kept.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Wand2, Save, History } from 'lucide-react';
import { mastersApi, apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading, PrimaryButton, SecondaryButton, SearchInput } from '../components/ui';
import Modal from '../../shared/Modal';

const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export default function DepartmentLinesPage() {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [edits, setEdits] = useState({});     // department id → { line_id, section, note }
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const [q, setQ] = useState('');
    const [show, setShow] = useState('people');  // people | all | unmapped
    const [log, setLog] = useState(false);
    const load = useCallback(() => mastersApi.departmentLines().then(r => { setData(r.data); setEdits({}); }).catch(err => setError(apiError(err, 'Failed to load.'))), []);
    useEffect(() => { load(); }, [load]);

    const val = (d) => edits[d.id] || { line_id: d.line_id || '', section: d.section || '', note: d.note || '' };
    const set = (d, patch) => setEdits(e => ({ ...e, [d.id]: { ...val(d), ...patch } }));
    const dirty = useMemo(() => (data?.departments || []).filter(d => { const e = edits[d.id]; return e && ((e.line_id || '') !== (d.line_id || '') || (e.section || '') !== (d.section || '') || (e.note || '') !== (d.note || '')); }), [data, edits]);
    const rows = useMemo(() => (data?.departments || []).filter(d => (show === 'all' || (show === 'people' ? d.active > 0 : !d.line_id && d.without_line > 0)) && (!q || d.name.toLowerCase().includes(q.toLowerCase()))), [data, show, q]);
    const suggestions = (data?.departments || []).filter(d => d.suggestion && !edits[d.id]);
    const lineName = (id) => data?.lines.find(l => l.id === id)?.name || '';

    const useSuggestions = () => setEdits(e => { const n = { ...e }; for (const d of suggestions) n[d.id] = { line_id: d.suggestion.line_id, section: d.suggestion.section || '', note: d.note || '' }; return n; });
    const save = async () => {
        setBusy(true); setError(''); setMsg('');
        try {
            const { data: r } = await mastersApi.saveDepartmentLines({ rows: dirty.map(d => ({ department_id: d.id, line_id: edits[d.id].line_id || null, section: edits[d.id].section || null, note: edits[d.id].note || null })) });
            setMsg(`${r.changed} department${r.changed === 1 ? '' : 's'} saved.`); await load();
        } catch (err) { setError(apiError(err, 'Not saved.')); } finally { setBusy(false); }
    };

    if (!data) return error ? <ErrorBox text={error} /> : <Loading />;
    const t = data.totals; const edit = data.may_edit;
    const peopleShown = rows.reduce((s, d) => s + d.active, 0), noLineShown = rows.reduce((s, d) => s + d.without_line, 0);
    return (
        <div>
            <PageHeader title="Department lines" subtitle="Which production line (and section) each HR department works on. Someone with no line of their own counts on their department's line — in the scan station, line layout, operators and HR lists." />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
                <Tile label="Departments mapped" value={`${t.mapped} of ${t.departments}`} />
                <Tile label="People counted on a line by department" value={t.people_on_mapped} sub="no line of their own, department mapped" />
                <Tile label="People with no line" value={t.people_unmapped} sub="department not mapped (staff, quality … may be right)" tone={t.people_unmapped ? 'amber' : null} />
                <Tile label="Active employees" value={t.active} sub="with a department" />
            </div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="w-64"><SearchInput value={q} onChange={setQ} placeholder="Find a department" /></div>
                {[['people', 'With people'], ['unmapped', 'Not mapped, people without a line'], ['all', 'All departments']].map(([k, l]) => <button key={k} type="button" onClick={() => setShow(k)} className={`px-3 py-1.5 rounded-lg border text-sm font-bold ${show === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}`}>{l}</button>)}
                <div className="ml-auto flex items-center gap-2">
                    <SecondaryButton onClick={() => setLog(true)}><History size={14} /> Changes</SecondaryButton>
                    {edit && suggestions.length > 0 && <SecondaryButton onClick={useSuggestions}><Wand2 size={14} /> Use {suggestions.length} suggestion{suggestions.length === 1 ? '' : 's'}</SecondaryButton>}
                    {edit && <PrimaryButton onClick={save} busy={busy} disabled={busy || !dirty.length}><Save size={14} /> Save {dirty.length || ''}</PrimaryButton>}
                </div>
            </div>
            <ErrorBox text={error} />
            {msg && <p className="mb-3 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[1100px]">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr>
                        <th className="px-3 py-2 text-left">Department</th><th className="px-3 py-2 text-right">Active</th><th className="px-3 py-2 text-right">No line of their own</th>
                        <th className="px-3 py-2 text-left">Line</th><th className="px-3 py-2 text-left">Section</th><th className="px-3 py-2 text-left">Note</th><th className="px-3 py-2 text-left">Suggested</th><th className="px-3 py-2 text-left">Saved</th></tr></thead>
                    <tbody>{rows.map(d => { const v = val(d); const changed = dirty.includes(d); return (
                        <tr key={d.id} className={`border-t border-slate-100 ${changed ? 'bg-amber-50/60' : ''}`}>
                            <td className="px-3 py-1.5 font-semibold text-slate-800">{d.name}{d.with_own_line > 0 && <span className="block text-[11px] font-normal text-slate-500">{d.with_own_line} have a line of their own (kept)</span>}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{d.active}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{d.without_line}</td>
                            <td className="px-3 py-1.5">{edit ? <select value={v.line_id} onChange={e => set(d, { line_id: e.target.value, ...(e.target.value ? {} : { section: '' }) })} className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white min-w-[170px]">
                                <option value="">— no line —</option>{data.lines.map(l => <option key={l.id} value={l.id}>{l.name}{l.stage_name ? ` (${l.stage_name})` : ''}</option>)}</select> : (d.line_name || '—')}</td>
                            <td className="px-3 py-1.5">{edit ? <select value={v.section} disabled={!v.line_id} onChange={e => set(d, { section: e.target.value })} className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white disabled:bg-slate-50">
                                <option value="">— any —</option>{data.sections.map(s => <option key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</option>)}</select> : (d.section || '—')}</td>
                            <td className="px-3 py-1.5">{edit ? <input value={v.note} disabled={!v.line_id} onChange={e => set(d, { note: e.target.value })} maxLength={200} className="w-48 px-2 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-50" /> : (d.note || '')}</td>
                            <td className="px-3 py-1.5 text-xs">{d.suggestion ? <button type="button" disabled={!edit} onClick={() => set(d, { line_id: d.suggestion.line_id, section: d.suggestion.section || '' })} className="text-indigo-700 font-bold hover:underline disabled:text-slate-500 disabled:no-underline">{lineName(d.suggestion.line_id)}{d.suggestion.section ? ` · ${d.suggestion.section.toLowerCase()}` : ''}</button> : <span className="text-slate-300">—</span>}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-500">{d.updated_at ? `${d.updated_by || ''} · ${when(d.updated_at)}` : ''}</td>
                        </tr>); })}
                        {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">No department matches.</td></tr>}</tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2">{rows.length} department(s) · {rows.filter(d => d.line_id).length} mapped</td><td className="px-3 py-2 text-right tabular-nums">{peopleShown}</td><td className="px-3 py-2 text-right tabular-nums">{noLineShown}</td><td colSpan={5} /></tr></tfoot>
                </table>
            </div>
            <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <p className="px-4 pt-3 text-xs font-black uppercase tracking-widest text-slate-500">Lines — people on each</p>
                <table className="w-full text-sm">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Line</th><th className="px-3 py-2 text-left">Stage</th><th className="px-3 py-2 text-right">Own line (HR)</th><th className="px-3 py-2 text-right">By department</th><th className="px-3 py-2 text-left">Departments</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
                    <tbody>{data.lines.map(l => { const ds = data.departments.filter(d => d.line_id === l.id); const byDept = ds.reduce((s, d) => s + d.without_line, 0); return (
                        <tr key={l.id} className="border-t border-slate-100"><td className="px-3 py-1.5 font-semibold">{l.name}</td><td className="px-3 py-1.5 text-slate-600">{l.stage_name || '—'}</td><td className="px-3 py-1.5 text-right tabular-nums">{l.own_people}</td><td className="px-3 py-1.5 text-right tabular-nums">{byDept}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-600">{ds.map(d => `${d.name}${d.section ? ` (${d.section.toLowerCase()})` : ''}`).join(', ') || '—'}</td><td className="px-3 py-1.5 text-right tabular-nums font-bold">{l.own_people + byDept}</td></tr>); })}</tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold"><tr><td className="px-3 py-2" colSpan={2}>{data.lines.length} line(s)</td><td className="px-3 py-2 text-right tabular-nums">{data.lines.reduce((s, l) => s + l.own_people, 0)}</td><td className="px-3 py-2 text-right tabular-nums">{t.people_on_mapped}</td><td /><td className="px-3 py-2 text-right tabular-nums">{data.lines.reduce((s, l) => s + l.own_people, 0) + t.people_on_mapped}</td></tr></tfoot>
                </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">Saved lines show after a refresh. A person's own line from the HR software always wins over their department's. 2.0 is not changed.</p>
            {log && <Modal title="Department line changes" onClose={() => setLog(false)}>
                <div className="max-h-[60vh] overflow-y-auto">
                    <table className="w-full text-sm"><thead className="text-[11px] font-bold text-slate-500 uppercase"><tr><th className="px-2 py-1.5 text-left">When</th><th className="px-2 py-1.5 text-left">Department</th><th className="px-2 py-1.5 text-left">Was</th><th className="px-2 py-1.5 text-left">Now</th><th className="px-2 py-1.5 text-left">By</th></tr></thead>
                        <tbody>{data.log.map(g => <tr key={g.id} className="border-t border-slate-100"><td className="px-2 py-1.5 whitespace-nowrap">{when(g.created_at)}</td><td className="px-2 py-1.5">{g.department}</td><td className="px-2 py-1.5 text-slate-500">{g.old_line ? `${g.old_line}${g.old_section ? ` · ${g.old_section.toLowerCase()}` : ''}` : '—'}</td><td className="px-2 py-1.5 font-semibold">{g.new_line ? `${g.new_line}${g.new_section ? ` · ${g.new_section.toLowerCase()}` : ''}` : 'no line'}</td><td className="px-2 py-1.5">{g.by_name}</td></tr>)}
                            {!data.log.length && <tr><td colSpan={5} className="px-2 py-6 text-center text-slate-400">No changes yet.</td></tr>}</tbody>
                        <tfoot className="border-t-2 border-slate-200 font-bold"><tr><td className="px-2 py-1.5" colSpan={5}>{data.log.length} change(s) (latest 50)</td></tr></tfoot>
                    </table>
                    <div className="flex justify-end mt-3"><SecondaryButton onClick={() => setLog(false)}>Close</SecondaryButton></div>
                </div>
            </Modal>}
        </div>
    );
}

function Tile({ label, value, sub, tone }) {
    return <div className={`border rounded-xl px-3 py-2 ${tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-lg font-black text-slate-900 tabular-nums">{value}</p>{sub && <p className="text-[11px] text-slate-500 truncate">{sub}</p>}</div>;
}
