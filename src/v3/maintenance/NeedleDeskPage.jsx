// Needle desk — the maintenance store keeper's needle policy (6 Dec 2026):
//   Exchange       one old needle in, one new needle out, per machine (scan the machine QR). No old needle, no new needle.
//   Broken needle  all pieces found → closed; not all found → scan the bundle(s) on the machine: their garments are held at
//                  the next stage scan until the re-try finds the needle or QM decides (Broken needles page).
//   Scrap          used needles from the scrap box, sealed.
//   Count          daily by the store keeper, weekly by the store manager — a blind count; differences shown, the factory
//                  admin posts any stock adjustment.
//   Needle items   which store items are needles.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ScanLine, X } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import CameraScan from '../components/CameraScan';
import { useV3Live } from '../live';
import { useMaintenancePermissions, MachinePicker, MachineCard, REASON_LABEL, fmtTime, Block } from './maintenanceShared';

const TABS = [['exchange', 'Exchange'], ['broken', 'Broken needle'], ['scrap', 'Scrap box'], ['count', 'Count'], ['items', 'Needle items']];
const Done = ({ children }) => <p className="flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-sm"><CheckCircle2 size={16} /> {children}</p>;
const Toggle = ({ options, value, onChange }) => (
    <div className="flex flex-wrap gap-2">{options.map(([k, l]) => (
        <button key={String(k)} type="button" onClick={() => onChange(k)} className={`px-4 py-2 rounded-lg border text-sm font-semibold ${value === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{l}</button>
    ))}</div>
);

function ExchangeTab({ summary, onDone }) {
    const [m, setM] = useState(null);
    const [reason, setReason] = useState('');
    const [item, setItem] = useState('');
    const [operator, setOperator] = useState('');
    const [oldIn, setOldIn] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);
    const pick = (x) => { setM(x); setItem(x.needle_item_id || ''); setDone(null); setError(''); };
    const save = async () => {
        setBusy(true); setError('');
        try {
            const r = await maintenanceApi.exchange({ machine_id: m.id, reason, store_item_id: item || undefined, old_returned: oldIn, operator_name: operator || undefined });
            setDone(r.data); setM(null); setReason(''); setOldIn(false); setOperator(''); onDone();
        } catch (err) { setError(apiError(err, 'Exchange refused.')); } finally { setBusy(false); }
    };
    return (
        <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                {done && <Done>{done.qty} × {done.item} to {done.machine} · {done.left} left in stock · scrap box {done.scrap_box}</Done>}
                <Block label="Machine">{m ? <MachineCard m={m} onClear={() => setM(null)} /> : <MachinePicker autoFocus onPick={pick} />}</Block>
                {m && !m.uses_needles && <p className="text-sm text-rose-700">This machine takes no needle.</p>}
                <Block label="Why"><Toggle value={reason} onChange={setReason} options={[['BLUNT', 'Blunt'], ['BENT', 'Bent'], ['PLANNED', 'Planned change'], ['OTHER', 'Other']]} /></Block>
                <Field label="New needle"><select className={inputCls} value={item} onChange={e => setItem(e.target.value)}><option value="">— choose —</option>{summary.items.filter(i => i.is_active).map(i => <option key={i.id} value={i.id}>{i.code} — {i.name} ({i.on_hand} in stock)</option>)}</select></Field>
                <Field label="Operator (optional)"><input className={inputCls} value={operator} onChange={e => setOperator(e.target.value)} placeholder="Name" /></Field>
                <label className={`flex items-center gap-2 text-base font-semibold rounded-lg border px-3 py-2 ${oldIn ? 'border-emerald-400 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                    <input type="checkbox" className="w-5 h-5" checked={oldIn} onChange={e => setOldIn(e.target.checked)} /> Old needle received and in the scrap box</label>
                <p className="text-xs text-slate-500">No old needle, no new needle. A needle that can't be handed back (lost, broken in pieces) goes on <b>Broken needle</b>.</p>
                <ErrorBox text={error} />
                <PrimaryButton busy={busy} disabled={!m || !reason || !item || !oldIn || !m.uses_needles} onClick={save}>Give new needle</PrimaryButton>
            </div>
            <TodayLog rows={summary.today} />
        </div>
    );
}

function TodayLog({ rows }) {
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <p className="px-4 py-2 font-bold text-slate-800 border-b border-slate-100">Today</p>
            <table className="w-full text-sm min-w-[520px]">
                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="px-3 py-2">Time</th><th className="px-3 py-2">Machine</th><th className="px-3 py-2">Needle</th><th className="px-3 py-2">Why</th><th className="px-3 py-2 text-right">Qty</th></tr></thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">No needle changed today.</td></tr>}
                    {rows.map(x => <tr key={x.id} className="border-t border-slate-100"><td className="px-3 py-1.5 tabular-nums">{new Date(x.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                        <td className="px-3 py-1.5"><Link className="hover:underline" to={`/v3/maintenance/machines/${x.machine_id}`}><b>{x.machine_no}</b></Link> <span className="text-xs text-slate-500">{x.line_name || x.area}</span>{x.operator_name && <span className="block text-xs text-slate-500">{x.operator_name}</span>}</td>
                        <td className="px-3 py-1.5">{x.code}</td><td className="px-3 py-1.5">{REASON_LABEL[x.reason]}{x.bn_no && <span className="block text-xs text-rose-700">{x.bn_no}</span>}</td><td className="px-3 py-1.5 text-right tabular-nums">{x.qty}</td></tr>)}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={4}>{rows.length} exchange(s) · {rows.filter(x => x.reason === 'BROKEN').length} broken</td><td className="px-3 py-2 text-right tabular-nums">{rows.reduce((s, x) => s + x.qty, 0)}</td></tr></tfoot>
            </table>
        </div>
    );
}

function BrokenTab({ summary, onDone }) {
    const [m, setM] = useState(null);
    const [allFound, setAllFound] = useState(null);
    const [codes, setCodes] = useState([]);
    const [code, setCode] = useState('');
    const [workRef, setWorkRef] = useState('');
    const [page, setPage] = useState('');
    const [operator, setOperator] = useState('');
    const [item, setItem] = useState('');
    const [issueNew, setIssueNew] = useState(true);
    const [camera, setCamera] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);
    const codeRef = useRef(null);
    const addCode = (c) => { const v = String(c || '').trim(); if (v && !codes.includes(v)) setCodes(x => [...x, v]); setCode(''); };
    const reset = () => { setM(null); setAllFound(null); setCodes([]); setWorkRef(''); setPage(''); setOperator(''); setItem(''); setIssueNew(true); };
    const save = async () => {
        setBusy(true); setError('');
        try {
            const r = await maintenanceApi.recordBroken({ machine_id: m.id, all_found: allFound, bundle_codes: codes, work_ref: workRef || undefined, register_page: page || undefined, operator_name: operator || undefined, store_item_id: item || undefined, issue_new: issueNew });
            setDone(r.data); reset(); onDone();
        } catch (err) { setError(apiError(err, 'Could not record the broken needle.')); } finally { setBusy(false); }
    };
    return (
        <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                {done && <Done><Link className="font-bold underline" to={`/v3/maintenance/broken-needles/${done.id}`}>{done.bn_no}</Link> recorded — {done.all_found ? 'all pieces found, closed' : `${done.pieces_held_now} piece(s) of ${done.garments} garment(s) held until the re-try / QM`}. Write {done.bn_no} on the register page.</Done>}
                <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">Stop the machine. Operator and supervisor collect every piece of the needle. Tape the pieces on the broken-needle register page and sign it.</p>
                <Block label="Machine">{m ? <MachineCard m={m} onClear={() => setM(null)} /> : <MachinePicker autoFocus onPick={(x) => { setM(x); setItem(x.needle_item_id || ''); setDone(null); }} />}</Block>
                <Block label="Every piece of the needle found?"><Toggle value={allFound} onChange={setAllFound} options={[[true, 'Yes — all pieces found'], [false, 'No — pieces missing']]} /></Block>
                {allFound === false && (
                    <div className="border border-rose-300 bg-rose-50/50 rounded-lg p-3 space-y-2">
                        <p className="text-sm font-semibold text-rose-900">Scan the bundle label(s) that were on the machine — their garments are held at the next scan.</p>
                        <div className="flex gap-2">
                            <input ref={codeRef} className={inputCls} value={code} onChange={e => setCode(e.target.value)} placeholder="Bundle label, e.g. 536-BN024" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCode(code); } }} />
                            <SecondaryButton onClick={() => addCode(code)}>Add</SecondaryButton>
                            <button type="button" onClick={() => setCamera(true)} className="px-3 rounded-lg border border-slate-300" title="Camera"><ScanLine size={18} /></button>
                        </div>
                        {codes.length > 0 && <div className="flex flex-wrap gap-1.5">{codes.map(c => <span key={c} className="inline-flex items-center gap-1 text-xs font-semibold bg-white border border-rose-300 rounded px-2 py-0.5">{c}<button type="button" onClick={() => setCodes(x => x.filter(y => y !== c))}><X size={12} /></button></span>)}</div>}
                        <Field label="2.0 batch / bundle (if the work is on 2.0 — not held by the system)"><input className={inputCls} value={workRef} onChange={e => setWorkRef(e.target.value)} placeholder="e.g. 2.0 batch 247, bundle 12 — put it in the red bin" /></Field>
                    </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Register page no"><input className={inputCls} value={page} onChange={e => setPage(e.target.value)} /></Field>
                    <Field label="Operator"><input className={inputCls} value={operator} onChange={e => setOperator(e.target.value)} /></Field>
                </div>
                <Field label="New needle"><select className={inputCls} value={item} onChange={e => setItem(e.target.value)} disabled={!issueNew}><option value="">— choose —</option>{summary.items.filter(i => i.is_active).map(i => <option key={i.id} value={i.id}>{i.code} — {i.name} ({i.on_hand} in stock)</option>)}</select></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={issueNew} onChange={e => setIssueNew(e.target.checked)} /> Give the new needle now</label>
                <ErrorBox text={error} />
                <PrimaryButton busy={busy} disabled={!m || allFound === null || (issueNew && !item) || (allFound === false && !codes.length && !workRef.trim())} onClick={save}>Record broken needle</PrimaryButton>
            </div>
            <TodayLog rows={summary.today.filter(x => x.reason === 'BROKEN')} />
            {camera && <CameraScan title="Scan a bundle label" onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); addCode(c); codeRef.current?.focus(); }} />}
        </div>
    );
}

function ScrapTab({ summary, onDone }) {
    const [qty, setQty] = useState('');
    const [seal, setSeal] = useState('');
    const [rows, setRows] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);
    const load = useCallback(() => maintenanceApi.scraps().then(r => setRows(r.data)).catch(() => {}), []);
    useEffect(() => { load(); }, [load]);
    const save = async () => {
        setBusy(true); setError('');
        try { const r = await maintenanceApi.scrap({ qty: Number(qty), seal_ref: seal || undefined }); setDone(r.data); setQty(''); setSeal(''); load(); onDone(); }
        catch (err) { setError(apiError(err, 'Could not scrap.')); } finally { setBusy(false); }
    };
    return (
        <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <p className="text-sm">Used needles in the scrap box by the records: <b className="text-lg tabular-nums">{summary.scrap_box}</b></p>
                {done && <Done>{done.qty} needle(s) scrapped{done.seal_ref ? ` in ${done.seal_ref}` : ''} · {done.scrap_box} left in the box</Done>}
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Needles scrapped"><input className={inputCls} inputMode="numeric" value={qty} onChange={e => setQty(e.target.value)} /></Field>
                    <Field label="Sealed container / bag no"><input className={inputCls} value={seal} onChange={e => setSeal(e.target.value)} /></Field>
                </div>
                <ErrorBox text={error} />
                <PrimaryButton busy={busy} disabled={!(Number(qty) > 0)} onClick={save}>Scrap</PrimaryButton>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Container</th><th className="px-3 py-2">By</th><th className="px-3 py-2 text-right">Needles</th></tr></thead>
                    <tbody>{rows.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">Nothing scrapped yet.</td></tr>}
                        {rows.map(r => <tr key={r.id} className="border-t border-slate-100"><td className="px-3 py-1.5">{fmtTime(r.created_at)}</td><td className="px-3 py-1.5">{r.seal_ref || '—'}</td><td className="px-3 py-1.5">{r.user_name}</td><td className="px-3 py-1.5 text-right tabular-nums">{r.qty}</td></tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={3}>{rows.length} scrap(s)</td><td className="px-3 py-2 text-right tabular-nums">{rows.reduce((s, r) => s + r.qty, 0)}</td></tr></tfoot>
                </table>
            </div>
        </div>
    );
}

function CountTab({ summary, perms, onDone }) {
    const kinds = [...(perms.desk ? [['DAILY', 'Daily count (store keeper)']] : []), ...(perms.weekly_count ? [['WEEKLY', 'Weekly count (store manager)']] : [])];
    const [picked, setKind] = useState('');
    const kind = picked || kinds[0]?.[0] || '';
    const [counted, setCounted] = useState({});
    const [box, setBox] = useState('');
    const [note, setNote] = useState('');
    const [rows, setRows] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);
    const items = summary.items.filter(i => i.is_active);
    const load = useCallback(() => maintenanceApi.counts().then(r => setRows(r.data)).catch(() => {}), []);
    useEffect(() => { load(); }, [load]);
    const save = async () => {
        setBusy(true); setError('');
        try {
            const r = await maintenanceApi.postCount({ kind, lines: items.map(i => ({ store_item_id: i.id, counted_qty: Number(counted[i.id]) })), scrap_box_counted: Number(box), note: note || undefined });
            setDone(r.data); setCounted({}); setBox(''); setNote(''); load(); onDone();
        } catch (err) { setError(apiError(err, 'Count not saved.')); } finally { setBusy(false); }
    };
    const ready = items.length > 0 && items.every(i => counted[i.id] !== undefined && counted[i.id] !== '') && box !== '';
    return (
        <div className="space-y-4">
            {kinds.length === 0 ? <p className="text-sm text-slate-500">Counts are done by the store keeper (daily) and the store manager (weekly).</p> : (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 max-w-3xl">
                    {kinds.length > 1 && <Toggle value={kind} onChange={setKind} options={kinds} />}
                    <p className="text-sm text-slate-600">Count what is physically in the box — the system figure is shown only after you save (blind count).</p>
                    {done && <Done>{done.kind === 'DAILY' ? 'Daily' : 'Weekly'} count saved. {done.differences.length ? `Differences: ${done.differences.map(d => `${d.code} ${d.diff > 0 ? '+' : ''}${d.diff} (system ${d.system}, counted ${d.counted})`).join('; ')} — the factory admin posts the stock adjustment.` : 'No difference on needles.'} Scrap box: system {done.scrap_box.system}, counted {done.scrap_box.counted}.</Done>}
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="px-3 py-2">Needle</th><th className="px-3 py-2 w-40">Counted (new)</th></tr></thead>
                        <tbody>
                            {items.map(i => <tr key={i.id} className="border-t border-slate-100"><td className="px-3 py-1.5">{i.code} — {i.name}</td>
                                <td className="px-3 py-1.5"><input className={inputCls} inputMode="numeric" value={counted[i.id] ?? ''} onChange={e => setCounted(c => ({ ...c, [i.id]: e.target.value }))} /></td></tr>)}
                            <tr className="border-t border-slate-200 bg-amber-50/50"><td className="px-3 py-1.5 font-semibold">Used needles in the scrap box</td><td className="px-3 py-1.5"><input className={inputCls} inputMode="numeric" value={box} onChange={e => setBox(e.target.value)} /></td></tr>
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2">{items.length} needle item(s)</td><td className="px-3 py-2 tabular-nums">{items.reduce((s, i) => s + (Number(counted[i.id]) || 0), 0)} new</td></tr></tfoot>
                    </table>
                    <Field label="Note (needed when the count differs)"><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></Field>
                    <ErrorBox text={error} />
                    <PrimaryButton busy={busy} disabled={!ready || !kind} onClick={save}>Save count</PrimaryButton>
                </div>
            )}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <p className="px-4 py-2 font-bold text-slate-800 border-b border-slate-100">Counts</p>
                <table className="w-full text-sm min-w-[760px]">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Kind</th><th className="px-3 py-2">By</th><th className="px-3 py-2 text-right">Items off</th><th className="px-3 py-2 text-right">Needles ±</th><th className="px-3 py-2 text-right">Scrap box ±</th><th className="px-3 py-2">Note</th></tr></thead>
                    <tbody>{rows.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No count yet.</td></tr>}
                        {rows.map(r => <tr key={r.id} className={`border-t border-slate-100 ${r.items_off || r.scrap_box_counted !== r.scrap_box_system ? 'bg-amber-50/50' : ''}`}><td className="px-3 py-1.5">{r.count_date}</td><td className="px-3 py-1.5">{r.kind === 'DAILY' ? 'Daily' : 'Weekly'}</td><td className="px-3 py-1.5">{r.counted_by}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{r.items_off}</td><td className="px-3 py-1.5 text-right tabular-nums">{r.diff_total > 0 ? '+' : ''}{r.diff_total}</td><td className="px-3 py-1.5 text-right tabular-nums">{r.scrap_box_counted - r.scrap_box_system}</td><td className="px-3 py-1.5 text-xs">{r.note || ''}</td></tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={3}>{rows.length} count(s)</td><td className="px-3 py-2 text-right tabular-nums">{rows.filter(r => r.items_off).length} with a difference</td><td className="px-3 py-2 text-right tabular-nums">{rows.reduce((s, r) => s + r.diff_total, 0)}</td><td colSpan={2} /></tr></tfoot>
                </table>
            </div>
        </div>
    );
}

function ItemsTab({ summary, perms, onDone }) {
    const [q, setQ] = useState('');
    const [rows, setRows] = useState([]);
    const [error, setError] = useState('');
    useEffect(() => {
        if (q.trim().length < 2) { setRows([]); return undefined; }
        const t = setTimeout(() => maintenanceApi.spareItems(q.trim()).then(r => setRows(r.data.filter(x => !summary.items.some(i => i.id === x.id)))).catch(() => setRows([])), 250);
        return () => clearTimeout(t);
    }, [q, summary.items]);
    const mark = async (id, on) => { setError(''); try { await maintenanceApi.markNeedle(id, on); setQ(''); onDone(); } catch (err) { setError(apiError(err, 'Could not change.')); } };
    const tot = (k) => summary.items.reduce((s, i) => s + Number(i[k] || 0), 0);
    return (
        <div className="space-y-4">
            <ErrorBox text={error} />
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[760px]">
                    <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase"><tr><th className="px-3 py-2">Needle</th><th className="px-3 py-2 text-right">In stock</th><th className="px-3 py-2 text-right">Minimum</th><th className="px-3 py-2 text-right">Machines</th><th className="px-3 py-2 text-right">On machines</th><th className="px-3 py-2 text-right">Changed today</th><th className="px-3 py-2" /></tr></thead>
                    <tbody>{summary.items.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No needle items — find them below and mark them.</td></tr>}
                        {summary.items.map(i => <tr key={i.id} className="border-t border-slate-100"><td className="px-3 py-1.5">{i.code} — {i.name}{!i.is_active && <span className="ml-1 text-xs text-slate-400">inactive</span>}</td>
                            <td className={`px-3 py-1.5 text-right tabular-nums ${i.on_hand <= i.min_stock ? 'text-rose-700 font-bold' : ''}`}>{i.on_hand}</td><td className="px-3 py-1.5 text-right tabular-nums">{i.min_stock}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{i.machines}</td><td className="px-3 py-1.5 text-right tabular-nums">{i.on_machines}</td><td className="px-3 py-1.5 text-right tabular-nums">{i.out_today}</td>
                            <td className="px-3 py-1.5 text-right">{perms.desk && <button type="button" className="text-xs text-slate-500 hover:text-rose-700" onClick={() => window.confirm(`${i.code} is not a needle?`) && mark(i.id, false)}>Not a needle</button>}</td></tr>)}</tbody>
                    <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2">{summary.items.length} needle item(s)</td><td className="px-3 py-2 text-right tabular-nums">{tot('on_hand')}</td><td /><td className="px-3 py-2 text-right tabular-nums">{tot('machines')}</td><td className="px-3 py-2 text-right tabular-nums">{tot('on_machines')}</td><td className="px-3 py-2 text-right tabular-nums">{tot('out_today')}</td><td /></tr></tfoot>
                </table>
            </div>
            {perms.desk && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 max-w-2xl">
                    <Field label="Mark another store item as a needle"><input className={inputCls} value={q} onChange={e => setQ(e.target.value)} placeholder="Search spares: code or name" /></Field>
                    {rows.length > 0 && <ul className="mt-2 divide-y divide-slate-100 border border-slate-200 rounded-lg">{rows.map(r => <li key={r.id} className="px-3 py-2 flex justify-between items-center text-sm"><span><b>{r.code}</b> {r.name}</span><SecondaryButton onClick={() => mark(r.id, true)}>It's a needle</SecondaryButton></li>)}</ul>}
                    <p className="text-xs text-slate-500 mt-2">New needle sizes are added as store items first (Spares & general items).</p>
                </div>
            )}
        </div>
    );
}

export default function NeedleDeskPage() {
    const perms = useMaintenancePermissions();
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') || (perms.desk === false && perms.weekly_count ? 'count' : 'exchange');
    const [summary, setSummary] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => maintenanceApi.needles().then(r => setSummary(r.data)).catch(err => setError(apiError(err, 'Failed to load the needle desk.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);
    const lowItems = summary?.items.filter(i => i.is_active && i.on_hand <= i.min_stock) || [];
    return (
        <div>
            <PageHeader title="Needle desk" subtitle="Needle policy: one old needle in, one new out · broken needles recorded with every piece · used needles scrapped sealed · counted daily and weekly." />
            <ErrorBox text={error} />
            {summary && (
                <div className="flex flex-wrap gap-2 mb-3 text-sm">
                    <span className="px-3 py-1 rounded-full bg-white border border-slate-200">Changed today <b>{summary.today.reduce((s, x) => s + x.qty, 0)}</b></span>
                    <span className="px-3 py-1 rounded-full bg-white border border-slate-200">Scrap box <b>{summary.scrap_box}</b></span>
                    <span className={`px-3 py-1 rounded-full border ${summary.daily_count_done ? 'bg-white border-slate-200' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>Today's count <b>{summary.daily_count_done ? 'done' : 'not yet'}</b></span>
                    {lowItems.length > 0 && <span className="px-3 py-1 rounded-full bg-rose-50 border border-rose-300 text-rose-800">Low: {lowItems.map(i => `${i.code} (${i.on_hand})`).join(', ')}</span>}
                    <Link to="/v3/maintenance/broken-needles?status=OPEN" className="px-3 py-1 rounded-full bg-white border border-slate-200 hover:bg-slate-50">Broken-needle register →</Link>
                </div>
            )}
            <div className="flex gap-1 border-b border-slate-200 mb-4">
                {TABS.filter(([k]) => perms.desk || k === 'count' || k === 'items').map(([k, l]) => <button key={k} type="button" onClick={() => setParams({ tab: k }, { replace: true })}
                    className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>{l}</button>)}
            </div>
            {!summary ? <Loading /> : tab === 'broken' ? <BrokenTab summary={summary} onDone={load} /> : tab === 'scrap' ? <ScrapTab summary={summary} onDone={load} />
                : tab === 'count' ? <CountTab summary={summary} perms={perms} onDone={load} /> : tab === 'items' ? <ItemsTab summary={summary} perms={perms} onDone={load} /> : <ExchangeTab summary={summary} onDone={load} />}
        </div>
    );
}
