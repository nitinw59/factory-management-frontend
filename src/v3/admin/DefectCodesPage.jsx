// Defect codes and which codes each line type's checkers see — 2.0 tables managed from 3.0 under the decided shared-masters
// exception, through 2.0's own handlers (every change logged in 3.0). The factory admin, production manager and quality manager
// keep them (as 2.0's qcRoutes, 27 Dec 2026).
// 27 Dec 2026 (owner: "/v3/admin/defect-codes has huge ui ux problem" → "build it"): one grid — codes down the side grouped by
// category, line types across with a tick per cell (2.0's matrix), select all per category × line type, one Save for every
// changed line type (inactive codes keep their links), how often each code was recorded in the last 90 days and on which line
// types, filters (on no line type, used where not ticked, not used), next code suggested, deactivate shows what checkers lose,
// reactivate, Excel export, History (code edits and line-type ticks). Fixes: the codes' line types are read from
// mapped_line_types (the page read line_types, so every code looked unmapped and a line type's dialog opened empty — saving it
// would have wiped that line type's codes).
// 28 Dec 2026 (owner: "collapse code by category and also hide deactivated code only show when user click"): categories start
// closed (a header row each: codes, use, tick-all per line type still works closed); Expand all / Collapse all; a search or a
// filter opens what it finds. Deactivated codes are hidden — "N deactivated — show" under a category, or "Show deactivated"
// for all; the Active / Inactive / All switch is gone.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Ban, RotateCcw, FileDown, Save, Undo2, ChevronRight, ChevronDown, Eye, EyeOff } from 'lucide-react';
import * as XLSX from 'xlsx';
import Modal from '../../shared/Modal';
import { adminApi } from '../api/adminApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading, SearchInput } from '../components/ui';

const byCode = (a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true, sensitivity: 'base' });
const fmtDate = (t) => (t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const fmtWhen = (t) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

// The next code of a category: its most used prefix, the highest number + 1, in that highest code's digit width.
function suggestCode(codes, category, newName) {
    const inCat = codes.filter(c => c.category === category && /^[A-Z0-9]+-\d+$/i.test(c.code));
    if (!inCat.length) { const n = (newName || category || '').replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase(); return n ? `${n}-001` : ''; }
    const count = (arr) => arr.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
    const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0];
    const prefix = top(count(inCat.map(c => c.code.split('-')[0].toUpperCase())));
    const same = inCat.filter(c => c.code.split('-')[0].toUpperCase() === prefix);
    const highest = same.reduce((a, c) => (Number(c.code.split('-')[1]) > Number(a.code.split('-')[1]) ? c : a));
    const width = highest.code.split('-')[1].length;   // A-041 → A-042 (the category's newest style)
    const taken = new Set(codes.map(c => c.code.toUpperCase()));
    let n = Number(highest.code.split('-')[1]) + 1;
    while (taken.has(`${prefix}-${String(n).padStart(width, '0')}`)) n++;
    return `${prefix}-${String(n).padStart(width, '0')}`;
}

export default function DefectCodesPage() {
    const [codes, setCodes] = useState(null);
    const [types, setTypes] = useState([]);
    const [orig, setOrig] = useState({});      // line type id → Set(code id), as saved
    const [ticks, setTicks] = useState({});    // the same, as edited
    const [days, setDays] = useState(90);
    const [usage, setUsage] = useState(new Map());   // code id → { n, last, by: Map(line type id → n) }
    const [q, setQ] = useState('');
    const [openCats, setOpenCats] = useState(new Set());   // categories opened by hand
    const [showOff, setShowOff] = useState(false);         // deactivated codes of every category
    const [offCats, setOffCats] = useState(new Set());     // categories whose deactivated codes are shown
    const [only, setOnly] = useState('');      // '' | 'UNLINKED' | 'USED_OFF' | 'UNUSED'
    const [tab, setTab] = useState('codes');
    const [edit, setEdit] = useState(null);
    const [off, setOff] = useState(null);      // the code to deactivate
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [tick, setTick] = useState(0);
    const origRef = useRef({});

    // a reload keeps ticks not yet saved (adding or editing a code reloads the list); after a save they match and nothing changes
    const load = useCallback(async () => {
        setError('');
        try {
            const [c, t] = await Promise.all([adminApi.defectCodes(), adminApi.lineTypes()]);
            const lts = t.data || [];
            const m = Object.fromEntries(lts.map(lt => [String(lt.id), new Set()]));
            for (const dc of c.data || []) for (const x of dc.mapped_line_types || []) if (x && x.line_type_id != null) (m[String(x.line_type_id)] ||= new Set()).add(String(dc.id));
            setCodes((c.data || []).map(dc => ({ ...dc, id: String(dc.id) })));
            setTypes(lts.map(lt => ({ ...lt, id: String(lt.id) })));
            const was = origRef.current;
            setTicks(prev => Object.fromEntries(Object.entries(m).map(([k, v]) => {
                const n = new Set(v); const p = prev[k]; const o = was[k];
                if (p && o) { for (const x of p) if (!o.has(x)) n.add(x); for (const x of o) if (!p.has(x)) n.delete(x); }
                return [k, n];
            })));
            origRef.current = m;
            setOrig(m);
            setTick(x => x + 1);
        } catch (err) { setError(apiError(err, 'Failed to load defect codes.')); }
    }, []);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        adminApi.defectUsage(days).then(r => {
            const m = new Map();
            for (const x of r.data.rows) {
                const e = m.get(x.defect_code_id) || { n: 0, last: null, by: new Map() };
                e.n += x.n; if (!e.last || x.last_at > e.last) e.last = x.last_at;
                if (x.line_type_id) e.by.set(x.line_type_id, (e.by.get(x.line_type_id) || 0) + x.n);
                m.set(x.defect_code_id, e);
            }
            setUsage(m);
        }).catch(() => setUsage(new Map()));
    }, [days, tick]);

    const changed = useMemo(() => types.filter(lt => !sameSet(ticks[lt.id] || new Set(), orig[lt.id] || new Set())), [types, ticks, orig]);
    useEffect(() => {
        if (!changed.length) return undefined;
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [changed.length]);

    const usedOf = (id) => usage.get(id) || { n: 0, last: null, by: new Map() };
    const linkedTo = (id) => types.filter(lt => ticks[lt.id]?.has(id));
    const usedOff = (c) => [...usedOf(c.id).by].filter(([lt]) => types.some(t => t.id === lt) && !ticks[lt]?.has(c.id));
    const matched = useMemo(() => {
        if (!codes) return [];
        const s = q.trim().toLowerCase();
        return codes.filter(c => (!s || `${c.code} ${c.category} ${c.description}`.toLowerCase().includes(s))
            && (only !== 'UNLINKED' || !linkedTo(c.id).length)
            && (only !== 'USED_OFF' || usedOff(c).length)
            && (only !== 'UNUSED' || !usedOf(c.id).n)).sort(byCode);
    }, [codes, q, only, ticks, usage, types]);   // eslint-disable-line react-hooks/exhaustive-deps
    // per category: its active codes, its deactivated ones, and those of them in view (shown by a click)
    const bands = useMemo(() => {
        const m = new Map();
        for (const c of matched) { const k = c.category || '—'; if (!m.has(k)) m.set(k, []); m.get(k).push(c); }
        return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([cat, all]) => {
            const dead = all.filter(c => !c.is_active);
            const deadOpen = showOff || offCats.has(cat);
            return { cat, live: all.filter(c => c.is_active), dead, list: deadOpen ? all : all.filter(c => c.is_active), deadOpen };
        });
    }, [matched, showOff, offCats]);
    const shown = useMemo(() => bands.flatMap(b => b.list), [bands]);   // the codes counted in the totals
    const searching = Boolean(q.trim() || only);
    const isOpen = (cat) => searching || openCats.has(cat);
    const flip = (setter, cat) => setter(prev => { const n = new Set(prev); if (n.has(cat)) n.delete(cat); else n.add(cat); return n; });
    const categories = useMemo(() => [...new Set((codes || []).map(c => c.category).filter(Boolean))].sort(), [codes]);

    const toggle = (lt, ids, on) => setTicks(t => { const n = new Set(t[lt]); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return { ...t, [lt]: n }; });
    const delta = (lt) => { const a = ticks[lt.id] || new Set(); const b = orig[lt.id] || new Set(); return { add: [...a].filter(x => !b.has(x)).length, del: [...b].filter(x => !a.has(x)).length }; };
    const saveAll = async () => {
        setBusy(true); setError(''); setMsg('');
        const done = [];
        try {
            for (const lt of changed) { await adminApi.setLineTypeDefects(lt.id, [...ticks[lt.id]]); done.push(lt.type_name); }
            setMsg(`Saved: ${done.join(', ')}. Checkers on those lines see the new list (2.0 and 3.0).`);
        } catch (err) { setError(`${done.length ? `Saved ${done.join(', ')}; ` : ''}${apiError(err, 'Failed to save.')}`); }
        finally { setBusy(false); await load(); }
    };
    const exportXlsx = () => {
        const all = [...(codes || [])].sort((a, b) => String(a.category).localeCompare(String(b.category)) || byCode(a, b));
        const grid = all.map(c => ({ Category: c.category, Code: c.code, Description: c.description, Active: c.is_active ? 'yes' : 'no', [`Used ${days} d`]: usedOf(c.id).n,
            ...Object.fromEntries(types.map(lt => [lt.type_name, orig[lt.id]?.has(c.id) ? '✓' : ''])), 'Line types': types.filter(lt => orig[lt.id]?.has(c.id)).length }));
        const links = all.flatMap(c => types.filter(lt => orig[lt.id]?.has(c.id)).map(lt => ({ 'Line type': lt.type_name, Category: c.category, Code: c.code, Description: c.description, Active: c.is_active ? 'yes' : 'no', [`Used here ${days} d`]: usedOf(c.id).by.get(lt.id) || 0 })));
        const summary = [...types.map(lt => ({ 'Line type': lt.type_name, 'Codes ticked': orig[lt.id]?.size || 0 })), { 'Line type': 'Total', 'Codes ticked': types.reduce((a, lt) => a + (orig[lt.id]?.size || 0), 0) }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(grid), 'Codes x line types');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(links.length ? links : [{ 'Line type': '' }]), 'Links');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Per line type');
        XLSX.writeFile(wb, `defect-codes-${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    if (!codes) return error ? <ErrorBox text={error} /> : <Loading />;
    const activeCount = codes.filter(c => c.is_active).length;
    const counts = { UNLINKED: codes.filter(c => c.is_active && !linkedTo(c.id).length).length, USED_OFF: codes.filter(c => usedOff(c).length).length, UNUSED: codes.filter(c => c.is_active && !usedOf(c.id).n).length };
    const th = 'px-2 py-2';
    const totalUsed = shown.reduce((a, c) => a + usedOf(c.id).n, 0);
    return (
        <div>
            <PageHeader title="Defect codes" subtitle={`${activeCount} active of ${codes.length} · shared with 2.0 — the codes ticked for a line type are what checkers on its lines choose from, in 2.0 and 3.0.`}
                actions={<>
                    <SecondaryButton onClick={exportXlsx}><FileDown size={14} /> Excel</SecondaryButton>
                    <PrimaryButton onClick={() => setEdit({ category: '', newCategory: '', code: '', description: '', is_active: true, lineTypes: new Set() })}><Plus size={14} /> Add code</PrimaryButton>
                </>} />
            <div className="flex gap-1 mb-3 border-b border-slate-200">
                {[['codes', 'Codes × line types'], ['history', 'History']].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`px-3 py-2 text-sm font-semibold -mb-px border-b-2 ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>)}
            </div>
            <ErrorBox text={error} />
            {msg && <p className="mb-3 text-sm text-emerald-700">{msg}</p>}
            {tab === 'history' ? <History codes={codes} types={types} tick={tick} /> : <>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                    <div className="w-72"><SearchInput value={q} onChange={setQ} placeholder="Code, description, category…" /></div>
                    <button type="button" onClick={() => { setShowOff(v => !v); setOffCats(new Set()); }} aria-pressed={showOff}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-semibold border ${showOff ? 'bg-slate-700 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
                        {showOff ? <EyeOff size={14} /> : <Eye size={14} />} {showOff ? 'Hide' : 'Show'} deactivated · {codes.length - activeCount}
                    </button>
                    <span className="flex gap-1 text-sm">
                        <button type="button" disabled={searching} onClick={() => setOpenCats(new Set(bands.map(b => b.cat)))} className="px-2 py-1.5 font-semibold text-indigo-700 hover:underline disabled:text-slate-400 disabled:no-underline">Expand all</button>
                        <button type="button" disabled={searching} onClick={() => setOpenCats(new Set())} className="px-2 py-1.5 font-semibold text-indigo-700 hover:underline disabled:text-slate-400 disabled:no-underline">Collapse all</button>
                    </span>
                    {[['UNLINKED', 'On no line type'], ['USED_OFF', 'Used where not ticked'], ['UNUSED', `Not used in ${days} d`]].map(([k, l]) => (
                        <button key={k} type="button" onClick={() => setOnly(only === k ? '' : k)} className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${only === k ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{l} · {counts[k]}</button>
                    ))}
                    <label className="ml-auto text-sm text-slate-600 flex items-center gap-1.5">Use over
                        <select className="px-2 py-1 border border-slate-300 rounded-lg text-sm" value={days} onChange={e => setDays(Number(e.target.value))}>{[30, 90, 180, 365].map(d => <option key={d} value={d}>{d} days</option>)}</select>
                    </label>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-290px)] min-h-[320px]">
                    <table className="w-full text-sm border-separate border-spacing-0">
                        <thead className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <tr>
                                <th className={`${th} sticky top-0 left-0 z-30 bg-slate-50 border-b border-slate-200 text-left min-w-[300px]`}>Code · description</th>
                                <th className={`${th} sticky top-0 z-20 bg-slate-50 border-b border-slate-200 text-right w-20`} title={`times recorded at checks in the last ${days} days, 2.0 + 3.0`}>Used {days} d</th>
                                {types.map(lt => { const d = delta(lt); const ch = d.add || d.del; return (
                                    <th key={lt.id} className={`${th} sticky top-0 z-20 border-b border-slate-200 text-center w-24 normal-case ${ch ? 'bg-amber-100' : 'bg-slate-50'}`}>
                                        <span className="block text-xs font-black text-slate-700 uppercase leading-tight">{lt.type_name}</span>
                                        <span className="block text-[11px] font-semibold text-slate-500 tracking-normal">{ticks[lt.id]?.size || 0} ticked</span>
                                        {ch ? <span className="block text-[11px] font-bold text-amber-800 tracking-normal">{d.add ? `+${d.add}` : ''}{d.add && d.del ? ' ' : ''}{d.del ? `−${d.del}` : ''} not saved</span> : null}
                                    </th>
                                ); })}
                                <th className={`${th} sticky top-0 z-20 bg-slate-50 border-b border-slate-200 text-right w-16`} title="line types the code is ticked for">Total</th>
                                <th className={`${th} sticky top-0 z-20 bg-slate-50 border-b border-slate-200 w-44`} />
                            </tr>
                        </thead>
                        <tbody>
                            {bands.length === 0 && <tr><td colSpan={types.length + 4} className="px-3 py-6 text-slate-400">No codes match.</td></tr>}
                            {bands.map(({ cat, live: liveCodes, dead, list, deadOpen }) => {
                                const live = liveCodes.map(c => c.id);
                                const opened = isOpen(cat);
                                return (
                                    <Fragment key={cat}>
                                        <tr className="bg-slate-100">
                                            <td className="px-1 py-1 sticky left-0 z-10 bg-slate-100 border-b border-slate-200">
                                                <button type="button" onClick={() => !searching && flip(setOpenCats, cat)} aria-expanded={opened} title={searching ? 'Open while searching / filtering' : opened ? 'Collapse' : 'Expand'}
                                                    className="w-full flex items-center gap-1 px-1 py-0.5 rounded text-left hover:bg-slate-200">
                                                    {opened ? <ChevronDown size={14} className="shrink-0 text-slate-500" /> : <ChevronRight size={14} className="shrink-0 text-slate-500" />}
                                                    <span className="font-black text-slate-700 text-xs uppercase tracking-widest">{cat}</span>
                                                    <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">· {liveCodes.length} code(s){dead.length ? ` · ${dead.length} deactivated` : ''}{opened && !dead.length ? ' — tick all' : ''}</span>
                                                </button>
                                            </td>
                                            <td className="border-b border-slate-200 px-2 text-right tabular-nums text-xs font-bold text-slate-500">{list.reduce((a, c) => a + usedOf(c.id).n, 0)}</td>
                                            {types.map(lt => {
                                                const n = live.filter(id => ticks[lt.id]?.has(id)).length;
                                                return <td key={lt.id} className="border-b border-slate-200 text-center">{live.length > 0 && <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={n === live.length} ref={el => { if (el) el.indeterminate = n > 0 && n < live.length; }} onChange={() => toggle(lt.id, live, n < live.length)} aria-label={`All ${cat} for ${lt.type_name}`} title={`${n} of ${live.length} ticked`} />}</td>;
                                            })}
                                            <td className="border-b border-slate-200" colSpan={2} />
                                        </tr>
                                        {opened && list.map(c => {
                                            const u = usedOf(c.id); const lks = linkedTo(c.id).length;
                                            return (
                                                <tr key={c.id} className={`group ${c.is_active ? 'hover:bg-indigo-50/50' : 'text-slate-400 bg-slate-50/60'}`}>
                                                    <td className="px-2 py-1.5 sticky left-0 z-10 bg-white group-hover:bg-indigo-50 border-b border-slate-100">
                                                        <span className="font-mono font-bold text-slate-900">{c.code}</span> <span className={c.is_active ? 'text-slate-700' : ''}>{c.description}</span>
                                                        {!c.is_active && <span className="ml-1 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[11px] font-bold">inactive</span>}
                                                    </td>
                                                    <td className="px-2 py-1.5 border-b border-slate-100 text-right tabular-nums" title={u.n ? `last ${fmtDate(u.last)} · ${types.filter(lt => u.by.get(lt.id)).map(lt => `${lt.type_name} ${u.by.get(lt.id)}`).join(', ')}` : 'not recorded'}>
                                                        {u.n ? <b className="text-slate-800">{u.n}</b> : <span className="text-slate-300">0</span>}
                                                    </td>
                                                    {types.map(lt => {
                                                        const on = !!ticks[lt.id]?.has(c.id); const was = !!orig[lt.id]?.has(c.id); const here = u.by.get(lt.id) || 0;
                                                        return (
                                                            <td key={lt.id} className={`border-b border-slate-100 text-center ${on !== was ? 'bg-amber-100' : ''}`} title={`${lt.type_name}${here ? ` — recorded ${here}× here` : ''}${on !== was ? ' — not saved' : ''}`}>
                                                                <label className="inline-flex items-center justify-center w-full h-8 cursor-pointer gap-1">
                                                                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={on} disabled={!c.is_active && !on} onChange={() => toggle(lt.id, [c.id], !on)} aria-label={`${c.code} on ${lt.type_name}`} />
                                                                    {here > 0 && !on && <span className="text-[10px] font-bold text-amber-700" title={`recorded ${here}× on ${lt.type_name} but not ticked`}>{here}</span>}
                                                                </label>
                                                            </td>
                                                        );
                                                    })}
                                                    <td className={`px-2 py-1.5 border-b border-slate-100 text-right tabular-nums ${c.is_active && !lks ? 'text-amber-700 font-bold' : ''}`}>{lks}</td>
                                                    <td className="px-2 py-1 border-b border-slate-100 text-right whitespace-nowrap">
                                                        <button type="button" className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-indigo-700" onClick={() => setEdit({ id: c.id, category: c.category, newCategory: '', code: c.code, description: c.description, is_active: c.is_active })}><Pencil size={12} /> Edit</button>
                                                        {c.is_active
                                                            ? <button type="button" className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => setOff(c)}><Ban size={12} /> Deactivate</button>
                                                            : <button type="button" disabled={busy} className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-emerald-700 hover:bg-emerald-50" onClick={async () => { setBusy(true); setError(''); try { await adminApi.saveDefectCode(c.id, { category: c.category, code: c.code, description: c.description, is_active: true }); setMsg(`${c.code} is active again — tick the line types that should see it.`); await load(); } catch (err) { setError(apiError(err, 'Failed.')); } finally { setBusy(false); } }}><RotateCcw size={12} /> Reactivate</button>}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        {opened && dead.length > 0 && !showOff && (
                                            <tr><td colSpan={types.length + 4} className="px-2 py-1 sticky left-0 border-b border-slate-100">
                                                <button type="button" onClick={() => flip(setOffCats, cat)} className="inline-flex items-center gap-1 pl-5 text-xs font-semibold text-slate-500 hover:text-indigo-700">
                                                    {deadOpen ? <EyeOff size={12} /> : <Eye size={12} />} {deadOpen ? `Hide the ${dead.length} deactivated` : `${dead.length} deactivated — show`}
                                                </button>
                                            </td></tr>
                                        )}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                        <tfoot className="font-black text-slate-800">
                            <tr>
                                <td className="px-2 py-2 sticky bottom-0 left-0 z-30 bg-slate-50 border-t-2 border-slate-200">Total · {shown.length} code(s) in {bands.length} categor{bands.length === 1 ? 'y' : 'ies'}</td>
                                <td className="px-2 py-2 sticky bottom-0 z-20 bg-slate-50 border-t-2 border-slate-200 text-right tabular-nums">{totalUsed}</td>
                                {types.map(lt => <td key={lt.id} className="px-2 py-2 sticky bottom-0 z-20 bg-slate-50 border-t-2 border-slate-200 text-center tabular-nums">{shown.filter(c => ticks[lt.id]?.has(c.id)).length}</td>)}
                                <td className="px-2 py-2 sticky bottom-0 z-20 bg-slate-50 border-t-2 border-slate-200 text-right tabular-nums">{shown.reduce((a, c) => a + linkedTo(c.id).length, 0)}</td>
                                <td className="sticky bottom-0 z-20 bg-slate-50 border-t-2 border-slate-200" />
                            </tr>
                        </tfoot>
                    </table>
                </div>
                <p className="mt-2 text-xs text-slate-500">An amber number beside an empty box: the code was recorded that many times on that line type but isn't ticked for it (recorded before it was taken off, or on 2.0). Inactive codes keep their ticks when you save; untick them to remove.</p>
                {changed.length > 0 && (
                    <div className="sticky bottom-0 z-40 mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 shadow-lg">
                        <p className="text-sm text-amber-900"><b>Not saved:</b> {changed.map(lt => { const d = delta(lt); return `${lt.type_name} ${d.add ? `+${d.add}` : ''}${d.add && d.del ? ' ' : ''}${d.del ? `−${d.del}` : ''}`; }).join(' · ')}</p>
                        <span className="ml-auto flex gap-2">
                            <SecondaryButton onClick={() => setTicks(Object.fromEntries(Object.entries(orig).map(([k, v]) => [k, new Set(v)])))} disabled={busy}><Undo2 size={14} /> Undo changes</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy} onClick={saveAll}><Save size={14} /> Save {changed.length} line type(s)</PrimaryButton>
                        </span>
                    </div>
                )}
            </>}

            {edit && <EditCode edit={edit} setEdit={setEdit} codes={codes} categories={categories} types={types} usage={edit.id ? usedOf(edit.id) : null}
                onSaved={async (text, newId, lineTypes) => {
                    if (newId && lineTypes?.size) {
                        for (const lt of lineTypes) await adminApi.setLineTypeDefects(lt, [...(orig[lt] || new Set()), String(newId)]);
                    }
                    setEdit(null); setMsg(text); await load();
                }} />}
            {off && (
                <Modal title={`Deactivate ${off.code}?`} onClose={() => setOff(null)}>
                    <div className="space-y-3 w-[min(520px,85vw)] text-sm text-slate-700">
                        <p><b className="font-mono">{off.code}</b> {off.description}</p>
                        {usedOf(off.id).n
                            ? <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">Recorded <b>{usedOf(off.id).n}</b> time(s) in the last {days} days, last on {fmtDate(usedOf(off.id).last)} — checkers are using it.</p>
                            : <p className="text-slate-500">Not recorded in the last {days} days.</p>}
                        <p>{linkedTo(off.id).length ? <>Checkers on <b>{linkedTo(off.id).map(lt => lt.type_name).join(', ')}</b> can no longer pick it (2.0 and 3.0).</> : 'It is not ticked for any line type.'} Defects already recorded keep it; it can be reactivated.</p>
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setOff(null)}>Back</SecondaryButton>
                            <PrimaryButton busy={busy} disabled={busy} onClick={async () => {
                                setBusy(true); setError('');
                                try { await adminApi.deactivateDefectCode(off.id); setMsg(`${off.code} deactivated.`); setOff(null); await load(); }
                                catch (err) { setError(apiError(err, 'Failed.')); setOff(null); } finally { setBusy(false); }
                            }}>Deactivate</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

function EditCode({ edit, setEdit, codes, categories, types, usage, onSaved }) {
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const isNew = !edit.id;
    const catName = edit.category === '__NEW' ? edit.newCategory.trim().toUpperCase() : edit.category;
    const setCat = (category, newCategory = edit.newCategory) => {
        const nextCat = category === '__NEW' ? newCategory.trim().toUpperCase() : category;
        setEdit({ ...edit, category, newCategory, code: isNew ? suggestCode(codes, nextCat, newCategory) : edit.code });
    };
    const dup = codes.find(c => c.id !== edit.id && c.code.toUpperCase() === edit.code.trim().toUpperCase());
    const save = async () => {
        setBusy(true); setErr('');
        try {
            const r = await adminApi.saveDefectCode(edit.id, { category: catName, code: edit.code.trim().toUpperCase(), description: edit.description.trim(), is_active: edit.is_active });
            await onSaved(`${edit.code.trim().toUpperCase()} ${isNew ? 'added' : 'saved'}.`, isNew ? r.data?.id : null, edit.lineTypes);
        } catch (e) { setErr(apiError(e, 'Failed.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={isNew ? 'Add defect code' : `Edit ${edit.code}`} onClose={() => setEdit(null)}>
            <div className="space-y-3 w-[min(560px,88vw)]">
                <div className="grid sm:grid-cols-2 gap-3">
                    <Field label="Category *"><select className={inputCls} value={edit.category} onChange={e => setCat(e.target.value)}>
                        <option value="">— pick —</option>{categories.map(c => <option key={c} value={c}>{c}</option>)}<option value="__NEW">+ New category…</option>
                    </select></Field>
                    {edit.category === '__NEW'
                        ? <Field label="New category *"><input className={`${inputCls} uppercase`} value={edit.newCategory} onChange={e => setCat('__NEW', e.target.value)} placeholder="e.g. EMBROIDERY" autoFocus /></Field>
                        : <div />}
                    <Field label="Code *" hint={isNew && edit.code ? 'suggested — the next in this category' : undefined}><input className={`${inputCls} font-mono uppercase`} value={edit.code} onChange={e => setEdit({ ...edit, code: e.target.value })} /></Field>
                    <div className="flex items-end">{dup && <p className="text-sm text-rose-700 pb-2">{dup.code} already exists ({dup.description}{dup.is_active ? '' : ', inactive'}).</p>}</div>
                </div>
                <Field label="Description *"><input className={inputCls} value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} placeholder="What the checker sees, e.g. OPEN SIDE SEAM" /></Field>
                {isNew ? (
                    <Field label="Checkers who see it (line types)">
                        <div className="flex flex-wrap gap-x-4 gap-y-1">{types.map(lt => (
                            <label key={lt.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-indigo-600" checked={edit.lineTypes.has(lt.id)} onChange={e => { const s = new Set(edit.lineTypes); if (e.target.checked) s.add(lt.id); else s.delete(lt.id); setEdit({ ...edit, lineTypes: s }); }} /> {lt.type_name}</label>
                        ))}</div>
                    </Field>
                ) : (
                    <div className="flex items-center gap-4 text-sm">
                        <label className="flex items-center gap-2"><input type="checkbox" className="accent-indigo-600" checked={edit.is_active} onChange={e => setEdit({ ...edit, is_active: e.target.checked })} /> Active</label>
                        {usage && <span className="text-slate-500">{usage.n ? `recorded ${usage.n}× recently, last ${fmtDate(usage.last)} — a new name shows on those defects too` : 'not recorded recently'}</span>}
                    </div>
                )}
                <ErrorBox text={err} />
                <div className="flex justify-end gap-2">
                    <SecondaryButton onClick={() => setEdit(null)}>Cancel</SecondaryButton>
                    <PrimaryButton busy={busy} disabled={busy || !catName || !edit.code.trim() || !edit.description.trim() || !!dup} onClick={save}>{isNew ? 'Add code' : 'Save'}</PrimaryButton>
                </div>
            </div>
        </Modal>
    );
}

// Changes made in 3.0: code edits, and which codes each line type shows (ticks added / taken off).
function History({ codes, types, tick }) {
    const [rows, setRows] = useState(null);
    useEffect(() => {
        Promise.all([adminApi.log('DEFECT_CODE'), adminApi.log('LINE_TYPE')]).then(([a, b]) => setRows([...a.data, ...b.data].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)))))
            .catch(() => setRows([]));
    }, [tick]);
    if (!rows) return <Loading />;
    const codeOf = new Map(codes.map(c => [c.id, c.code]));
    const typeOf = new Map(types.map(t => [t.id, t.type_name]));
    const fields = { code: 'Code', category: 'Category', description: 'Description', is_active: 'Active', type_name: 'Name' };
    const what = (r) => {
        const b = r.before || {}; const a = r.after || {};
        if (r.entity === 'LINE_TYPE' && (a.defect_code_ids || b.defect_code_ids)) {
            const was = new Set(b.defect_code_ids || []); const now = new Set(a.defect_code_ids || []);
            const add = [...now].filter(x => !was.has(x)).map(x => codeOf.get(x) || `#${x}`); const del = [...was].filter(x => !now.has(x)).map(x => codeOf.get(x) || `#${x}`);
            const other = Object.keys(fields).filter(k => k in a && a[k] !== b[k]).map(k => `${fields[k]}: ${b[k] ?? '—'} → ${a[k] ?? '—'}`);
            return [add.length ? `ticked ${add.join(', ')}` : '', del.length ? `taken off ${del.join(', ')}` : '', ...other].filter(Boolean).join(' · ') || 'no change to the codes';
        }
        if (!r.before) return `added — ${a.category} · ${a.description}`;
        return Object.keys(fields).filter(k => k in a && a[k] !== b[k]).map(k => `${fields[k]}: ${String(b[k] ?? '—')} → ${String(a[k] ?? '—')}`).join(' · ') || r.action.toLowerCase();
    };
    const relevant = rows.filter(r => r.entity === 'DEFECT_CODE' || (r.after?.defect_code_ids || r.before?.defect_code_ids));
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
                <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left"><tr><th className="px-3 py-2">When</th><th className="px-3 py-2">What</th><th className="px-3 py-2">Change</th><th className="px-3 py-2">By</th></tr></thead>
                <tbody>
                    {relevant.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-slate-400">No changes made in 3.0 yet.</td></tr>}
                    {relevant.map(r => (
                        <tr key={`${r.entity}${r.id}`} className="border-t border-slate-100 align-top">
                            <td className="px-3 py-1.5 text-xs whitespace-nowrap text-slate-500">{fmtWhen(r.created_at)}</td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{r.entity === 'LINE_TYPE' ? <><b>{typeOf.get(String(r.entity_id)) || r.after?.type_name || `line type #${r.entity_id}`}</b> <span className="text-xs text-slate-500">codes</span></> : <b className="font-mono">{r.after?.code || r.before?.code || codeOf.get(String(r.entity_id)) || `#${r.entity_id}`}</b>}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-700">{what(r)}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-500 whitespace-nowrap">{r.by_name || '—'}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black"><td className="px-3 py-2" colSpan={4}>Total · {relevant.length} change(s){rows.length >= 300 ? ' (latest 300 of each)' : ''}</td></tr></tfoot>
            </table>
        </div>
    );
}
