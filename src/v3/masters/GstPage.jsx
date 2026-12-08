// Setup → GST (8 Dec 2026, migration 116). Owner: "1. are indian gst rates fixed 2. list gst rates in dropdown 3. can we have 1
// suggestion module which auto select gst rate" → "build 2 and 3".
//
//   Items without GST  every active trim / fabric / store item with no GST %, each with a suggestion and where it came from (its
//                      DTM quality, the last supplier bill, the last PO, the commonest rate in its trim type / mill + article /
//                      category). Tick, check, save — accounts, purchase or the factory admin. A DTM quality's placeholders follow it.
//   Rates              the GST rates every dropdown in 3.0 offers. The GST Council changes them by notification (GST 2.0 from
//                      22 Sep 2025: 5 % and 18 % main, 40 % luxury / sin); accounts keeps the list with the CA. A rate is never
//                      deleted — old documents carry it — it is taken out of use.
// Office page (PC): every column kept.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Wand2, Save, Plus, Percent } from 'lucide-react';
import { mastersApi, apiError } from '../api/mastersApi';
import { PageHeader, ErrorBox, Loading, PrimaryButton, SecondaryButton, SearchInput } from '../components/ui';
import GstSelect, { refreshGstRates } from '../components/GstSelect';

const KIND = { TRIM: 'Trim', FABRIC: 'Fabric', STORE: 'Store' };
const SOURCE = { BASE: 'DTM quality', INVOICE: 'Last bill', PO: 'Last PO', GROUP: 'Same group' };
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

export default function GstPage() {
    const [perms, setPerms] = useState(null);
    const [tab, setTab] = useState('items');
    useEffect(() => { mastersApi.gstPermissions().then(r => setPerms(r.data)).catch(() => setPerms({ rates: false, fill: false })); }, []);
    return (
        <div>
            <PageHeader title="GST" subtitle="The GST rates 3.0 offers in every dropdown, and the items that still have no GST % — with a suggestion for each." />
            <div className="flex gap-2 mb-3">
                {[['items', 'Items without GST'], ['rates', 'Rates']].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-lg border text-sm font-bold ${tab === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}`}>{l}</button>)}
            </div>
            {!perms ? <Loading /> : tab === 'items' ? <MissingItems mayFill={perms.fill} /> : <Rates mayEdit={perms.rates} />}
        </div>
    );
}

function MissingItems({ mayFill }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [q, setQ] = useState('');
    const [kind, setKind] = useState('');
    const [onlySuggested, setOnlySuggested] = useState(false);
    const [picks, setPicks] = useState({});   // key → { on, gst }
    const load = useCallback(() => mastersApi.gstMissing().then(r => { setData(r.data); setPicks({}); }).catch(err => setError(apiError(err, 'Failed to load.'))), []);
    useEffect(() => { load(); }, [load]);

    const items = useMemo(() => data?.items || [], [data]);
    const rows = useMemo(() => items.filter(i => (!kind || i.kind === kind) && (!onlySuggested || i.suggested !== null)
        && (!q || `${i.label} ${i.group || ''} ${i.hsn_code || ''}`.toLowerCase().includes(q.toLowerCase()))), [items, kind, onlySuggested, q]);
    const pick = (i) => picks[i.key] || { on: false, gst: i.suggested ?? '' };
    const setPick = (i, patch) => setPicks(p => ({ ...p, [i.key]: { ...pick(i), ...patch } }));
    const ticked = items.filter(i => { const p = picks[i.key]; return p && p.on && p.gst !== ''; });
    const tickedFollowers = ticked.reduce((s, i) => s + (i.followers || 0), 0);
    const shownSuggested = rows.filter(i => i.suggested !== null);
    const allShownOn = rows.length > 0 && rows.every(i => pick(i).on);
    const tickSuggested = () => setPicks(p => { const n = { ...p }; for (const i of shownSuggested) n[i.key] = { on: true, gst: (p[i.key] && p[i.key].gst !== '') ? p[i.key].gst : i.suggested }; return n; });
    const toggleAll = () => setPicks(p => { const n = { ...p }; for (const i of rows) n[i.key] = { ...pick(i), on: !allShownOn }; return n; });

    const save = async () => {
        setBusy(true); setError(''); setMsg('');
        try {
            const { data: r } = await mastersApi.gstFill(ticked.map(i => ({ key: i.key, gst_pct: Number(picks[i.key].gst) })));
            setMsg(`GST set on ${r.updated} item(s)${r.placeholders ? `, and ${r.placeholders} DTM placeholder(s) that follow their quality` : ''}.`);
            await load();
        } catch (err) { setError(apiError(err, 'Not saved.')); } finally { setBusy(false); }
    };

    if (!data) return error ? <ErrorBox text={error} /> : <Loading />;
    const t = data.totals;
    return (
        <div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
                <Tile label="Items without GST" value={t.items} sub={`${t.trims} trims · ${t.fabrics} fabrics · ${t.store} store`} tone={t.items ? 'amber' : null} />
                <Tile label="With a suggestion" value={`${t.with_suggestion} of ${t.items}`} sub="from a DTM quality, bill, PO or similar items" />
                <Tile label="DTM placeholders that follow" value={t.placeholders} sub="get their quality's GST when it is set" />
                <Tile label="Ticked to save" value={ticked.length} sub={tickedFollowers ? `+ ${tickedFollowers} placeholders follow` : 'tick rows, check the rate, save'} />
            </div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="w-72"><SearchInput value={q} onChange={setQ} placeholder="Find an item, group or HSN" /></div>
                {[['', 'All'], ['TRIM', 'Trims'], ['FABRIC', 'Fabrics'], ['STORE', 'Store']].map(([k, l]) => <button key={k} type="button" onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-lg border text-sm font-bold ${kind === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'}`}>{l}</button>)}
                <label className="inline-flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={onlySuggested} onChange={e => setOnlySuggested(e.target.checked)} /> Only with a suggestion</label>
                {mayFill && <div className="ml-auto flex items-center gap-2">
                    {shownSuggested.length > 0 && <SecondaryButton onClick={tickSuggested}><Wand2 size={14} /> Tick {shownSuggested.length} suggested</SecondaryButton>}
                    <PrimaryButton onClick={save} busy={busy} disabled={busy || !ticked.length}><Save size={14} /> Save {ticked.length || ''}</PrimaryButton>
                </div>}
            </div>
            <ErrorBox text={error} />
            {msg && <p className="mb-3 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[1150px]">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr>
                        {mayFill && <th className="px-3 py-2 w-8"><input type="checkbox" checked={allShownOn} onChange={toggleAll} aria-label="Tick all shown" /></th>}
                        <th className="px-3 py-2 text-left">Kind</th><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-left">Group</th><th className="px-3 py-2 text-left">HSN</th>
                        <th className="px-3 py-2 text-left">Suggested</th><th className="px-3 py-2 text-left">Why</th>{mayFill && <th className="px-3 py-2 text-left w-36">Set GST %</th>}</tr></thead>
                    <tbody>{rows.map(i => { const p = pick(i); return (
                        <tr key={i.key} className={`border-t border-slate-100 ${p.on ? 'bg-indigo-50/50' : ''}`}>
                            {mayFill && <td className="px-3 py-1.5"><input type="checkbox" checked={p.on} disabled={p.gst === ''} onChange={e => setPick(i, { on: e.target.checked })} aria-label={`Tick ${i.label}`} /></td>}
                            <td className="px-3 py-1.5 text-xs text-slate-600">{KIND[i.kind]}</td>
                            <td className="px-3 py-1.5 font-semibold text-slate-800">{i.label}{i.is_dtm_quality || i.followers > 0 ? <span className="block text-[11px] font-normal text-slate-500">DTM quality · {i.followers} placeholder(s) follow it</span> : null}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-600">{i.group || '—'}</td>
                            <td className="px-3 py-1.5 text-xs tabular-nums">{i.hsn_code || <span className="text-slate-300">—</span>}</td>
                            <td className="px-3 py-1.5 font-bold tabular-nums">{i.suggested !== null ? `${i.suggested}%` : <span className="font-normal text-slate-300">—</span>}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-600">{i.source ? <><span className="font-semibold text-slate-700">{SOURCE[i.source] || i.source}</span> · {i.ref}</> : <span className="text-slate-400">nothing to go on — pick it</span>}</td>
                            {mayFill && <td className="px-3 py-1.5"><GstSelect className="w-28 px-2 py-1.5 border border-slate-300 rounded-lg bg-white" value={p.gst} emptyLabel="Pick" onChange={v => setPick(i, { gst: v, on: v !== '' })} aria-label={`GST % of ${i.label}`} /></td>}
                        </tr>); })}
                        {!rows.length && <tr><td colSpan={mayFill ? 8 : 6} className="px-3 py-8 text-center text-slate-400">{items.length ? 'No item matches.' : 'Every active item has a GST %.'}</td></tr>}</tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr>
                        <td className="px-3 py-2" colSpan={mayFill ? 5 : 4}>{rows.length} item(s) shown · {rows.filter(i => i.followers > 0).reduce((s, i) => s + i.followers, 0)} placeholder(s) follow</td>
                        <td className="px-3 py-2" colSpan={2}>{shownSuggested.length} with a suggestion</td>
                        {mayFill && <td className="px-3 py-2">{rows.filter(i => pick(i).on && pick(i).gst !== '').length} ticked</td>}</tr></tfoot>
                </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">A suggestion is a starting point — check it against the supplier's bill or the HSN schedule. Purchase orders already made keep their GST; new lines take the item's. Every change is logged (Admin → Settings → changes).</p>
        </div>
    );
}

function Rates({ mayEdit }) {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const [orig, setOrig] = useState([]);
    const [adding, setAdding] = useState('');
    const load = useCallback(() => mastersApi.gstRates().then(r => { setRows(r.data.map(x => ({ ...x }))); setOrig(r.data); }).catch(err => setError(apiError(err, 'Failed to load.'))), []);
    useEffect(() => { load(); }, [load]);
    const set = (rate, patch) => setRows(rs => rs.map(r => (r.rate === rate ? { ...r, ...patch } : r)));
    const dirty = rows && (rows.length !== orig.length || rows.some(r => { const o = orig.find(x => x.rate === r.rate); return !o || o.label !== r.label || o.is_active !== r.is_active || Number(o.sort_no) !== Number(r.sort_no); }));
    const add = () => {
        const n = Number(adding);
        if (adding === '' || !Number.isFinite(n) || n < 0 || n > 40) { setError('A GST rate is between 0 and 40.'); return; }
        if (rows.some(r => r.rate === n)) { setError(`${n}% is already in the list.`); return; }
        setError(''); setRows(rs => [...rs, { rate: n, label: '', is_active: true, sort_no: (Math.max(0, ...rs.map(r => Number(r.sort_no) || 0)) + 10), isNew: true }]); setAdding('');
    };
    const save = async () => {
        setBusy(true); setError(''); setMsg('');
        try {
            const { data } = await mastersApi.saveGstRates(rows.map(r => ({ rate: r.rate, label: r.label, is_active: r.is_active, sort_no: Number(r.sort_no) || 0 })));
            setMsg(data.changes.length ? `Saved: ${data.changes.join('; ')}.` : 'Saved — nothing changed.');
            refreshGstRates(data.rates); setRows(data.rates.map(x => ({ ...x }))); setOrig(data.rates);
        } catch (err) { setError(apiError(err, 'Not saved.')); } finally { setBusy(false); }
    };
    if (!rows) return error ? <ErrorBox text={error} /> : <Loading />;
    const sorted = [...rows].sort((a, b) => (b.is_active - a.is_active) || (Number(a.sort_no) - Number(b.sort_no)) || (a.rate - b.rate));
    return (
        <div className="max-w-5xl">
            <div className="mb-3 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                GST rates are set by the GST Council for each HSN code and change by notification. Since GST 2.0 (22 Sep 2025) most goods are at <b>5%</b> or <b>18%</b>, with <b>40%</b> for luxury and sin goods; 12% and 28% were removed for most goods.
                Rates in use show in every GST dropdown (items, purchase orders). Supplier bills and direct purchases show all rates, old ones too, because they record what the supplier charged. Confirm changes with the CA.
            </div>
            {mayEdit && <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="inline-flex items-center gap-1"><input className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg text-right" type="number" min="0" max="40" step="0.01" value={adding} onChange={e => setAdding(e.target.value)} placeholder="e.g. 7.5" aria-label="New rate" /><Percent size={14} className="text-slate-400" /></div>
                <SecondaryButton onClick={add}><Plus size={14} /> Add rate</SecondaryButton>
                <div className="ml-auto"><PrimaryButton onClick={save} busy={busy} disabled={busy || !dirty}><Save size={14} /> Save</PrimaryButton></div>
            </div>}
            <ErrorBox text={error} />
            {msg && <p className="mb-3 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{msg}</p>}
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2 text-right w-24">Rate</th><th className="px-3 py-2 text-left">What it is for</th><th className="px-3 py-2 text-left w-28">In use</th><th className="px-3 py-2 text-right w-24">Order</th><th className="px-3 py-2 text-left">Changed</th></tr></thead>
                    <tbody>{sorted.map(r => (
                        <tr key={r.rate} className={`border-t border-slate-100 ${r.is_active ? '' : 'text-slate-500'}`}>
                            <td className="px-3 py-1.5 text-right font-black tabular-nums">{r.rate}%</td>
                            <td className="px-3 py-1.5">{mayEdit ? <input className="w-full px-2 py-1.5 border border-slate-300 rounded-lg" maxLength={120} value={r.label || ''} onChange={e => set(r.rate, { label: e.target.value })} aria-label={`What ${r.rate}% is for`} /> : (r.label || '—')}</td>
                            <td className="px-3 py-1.5">{mayEdit ? <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={r.is_active} onChange={e => set(r.rate, { is_active: e.target.checked })} /> {r.is_active ? 'in use' : 'old'}</label> : (r.is_active ? 'in use' : 'old')}</td>
                            <td className="px-3 py-1.5 text-right">{mayEdit ? <input className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg text-right" type="number" step="1" value={r.sort_no} onChange={e => set(r.rate, { sort_no: e.target.value })} aria-label={`Order of ${r.rate}%`} /> : r.sort_no}</td>
                            <td className="px-3 py-1.5 text-xs text-slate-500">{r.isNew ? 'new — not saved' : r.updated_by_name ? `${r.updated_by_name} · ${when(r.updated_at)}` : 'as set up'}</td>
                        </tr>))}</tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={5}>{rows.length} rate(s) · {rows.filter(r => r.is_active).length} in use: {sorted.filter(r => r.is_active).map(r => `${r.rate}%`).join(', ')}</td></tr></tfoot>
                </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">A rate is never deleted — purchase orders and bills already made carry it. Untick "In use" to take it out of the dropdowns. {mayEdit ? '' : 'Accounts or the factory admin keep this list.'}</p>
        </div>
    );
}

function Tile({ label, value, sub, tone }) {
    return <div className={`border rounded-xl px-3 py-2 ${tone === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p><p className="text-lg font-black text-slate-900 tabular-nums">{value}</p>{sub && <p className="text-[11px] text-slate-500 truncate">{sub}</p>}</div>;
}
