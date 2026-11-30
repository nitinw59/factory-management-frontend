// Trim rates (1 Dec 2026, migration 105; owner: "back to trims reconcilation there is no price or cost" → "BUILD ALL 3"): the
// price 3.0 uses for each trim — GRN average, else the last PO, else the standard rate set here (₹ per purchase unit, as
// buyers quote: a cone, a piece, a box). Most trims came in through the opening stock count and had no price; give them a
// standard rate one by one, or download the sheet, fill the Standard rate column and upload it (preview, then apply).
// Price roles see the page; the factory admin, purchase manager and accountant set rates. Every change is logged.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, Upload, History, Pencil } from 'lucide-react';
import Modal from '../../shared/Modal';
import { mastersApi, apiError } from '../api/mastersApi';
import { PageHeader, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const SRC = { GRN: ['GRN average', 'bg-emerald-50 text-emerald-800'], PO: ['last PO', 'bg-sky-50 text-sky-800'], STANDARD: ['standard rate', 'bg-indigo-50 text-indigo-800'] };
const rs = (n, d = 2) => (n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: d })}`);
const num = (n, d = 3) => (n == null ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: d }));
const SHEET_COLS = ['Item id', 'Type', 'Brand', 'Code', 'Description', 'Purchase unit', 'Usage units per purchase unit', 'Usage unit', 'Stock (usage units)', 'Price in use (per purchase unit)', 'Price from', 'Standard rate (₹ per purchase unit)'];

export default function TrimRatesPage() {
    const [show, setShow] = useState('unpriced');
    const [q, setQ] = useState('');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [flash, setFlash] = useState('');
    const [edit, setEdit] = useState(null);
    const [log, setLog] = useState(null);
    const [sheet, setSheet] = useState(null);   // { file, rows, preview }
    const fileRef = useRef(null);
    const load = useCallback(() => mastersApi.trimRates({ show }).then(r => setData(r.data)).catch(err => setError(apiError(err, 'Failed to load.'))), [show]);
    useEffect(() => { setData(null); load(); }, [load]);
    const list = (data?.list || []).filter(i => !q || `${i.type_name} ${i.brand} ${i.code} ${i.description || ''}`.toLowerCase().includes(q.toLowerCase()));
    const t = data?.totals;
    const download = async () => {
        try {
            const all = (await mastersApi.trimRates({ show: 'all' })).data.list;
            // unpriced first, then those on a standard rate, then the rest (for reference — their GRN / PO price wins anyway)
            const rank = (i) => (!i.price_source ? 0 : i.price_source === 'STANDARD' ? 1 : 2);
            const rows = [...all].sort((a, b) => rank(a) - rank(b) || a.type_name.localeCompare(b.type_name) || a.code.localeCompare(b.code))
                .map(i => [Number(i.id), i.type_name, i.brand, i.code, i.description || '', i.purchase_uom, i.per_purchase, i.usage_uom, i.on_hand, i.price_purchase, i.price_source ? SRC[i.price_source][0] : 'no price', i.standard_rate ?? '']);
            const ws = XLSX.utils.aoa_to_sheet([SHEET_COLS, ...rows]);
            ws['!cols'] = [8, 16, 14, 22, 30, 12, 10, 8, 12, 14, 14, 18].map(w => ({ wch: w }));
            const help = XLSX.utils.aoa_to_sheet([['How to fill'], ['Type the rate in the last column, in ₹ per purchase unit (a cone, a piece, a box) — the unit in the Purchase unit column.'],
                ['Leave a cell blank to keep the item as it is. Keep the Item id column as it is.'], ['A GRN average or a purchase order price, where there is one, is used before the standard rate.'], ['Upload it on Masters → Trim rates → Upload sheet.']]);
            const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Trim rates'); XLSX.utils.book_append_sheet(wb, help, 'How to fill');
            XLSX.writeFile(wb, `trim-rates-${new Date().toISOString().slice(0, 10)}.xlsx`);
        } catch (err) { setError(apiError(err, 'Failed to make the sheet.')); }
    };
    const readSheet = async (file) => {
        setError(''); setFlash('');
        try {
            const wb = XLSX.read(await file.arrayBuffer());
            const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
            const head = raw[0].map(h => String(h).trim().toLowerCase());
            const idCol = head.findIndex(h => h === 'item id'), rateCol = head.findIndex(h => h.startsWith('standard rate'));
            if (idCol < 0 || rateCol < 0) throw new Error('The sheet needs the "Item id" and "Standard rate" columns — download it from this page and fill it.');
            const rows = raw.slice(1).map((r, i) => ({ row: i + 2, item_id: String(r[idCol]).trim(), standard_rate: r[rateCol] })).filter(r => r.item_id);
            const { data: preview } = await mastersApi.importTrimRates({ rows, apply: false });
            setSheet({ file: file.name, rows, preview });
        } catch (err) { setError(err?.response ? apiError(err, 'Failed to read the sheet.') : err.message); }
        if (fileRef.current) fileRef.current.value = '';
    };
    return (
        <div>
            <PageHeader title="Trim rates" subtitle="The price used for each trim: GRN average, else the last PO, else the standard rate set here (₹ per purchase unit). It values trim kits, reconciliations and the order's trim cost." />
            {t && <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 mb-3">
                {[['Trim items', t.items, 'active'], ['GRN average', t.grn, 'priced from approved GRNs'], ['Last PO', t.po, 'priced from a purchase order'], ['Standard rate', t.standard, 'priced here'],
                    ['No price', t.unpriced, `${t.unpriced_with_stock} with stock on hand`], ['Stock value', rs(t.stock_value, 0), 'priced items only']].map(([l, v, s], i) => (
                    <div key={l} className={`border rounded-xl px-3 py-2 ${i === 4 && t.unpriced ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}><p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{l}</p><p className="text-xl font-black tabular-nums">{v}</p><p className="text-[11px] text-slate-500">{s}</p></div>))}
            </div>}
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {[['unpriced', 'No price or standard rate'], ['all', 'All items']].map(([k, l]) => <button key={k} type="button" onClick={() => setShow(k)} className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${show === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>)}
                <input className="px-2 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-64" value={q} onChange={e => setQ(e.target.value)} placeholder="Type, brand, code, description" />
                <span className="ml-auto flex gap-2">
                    <SecondaryButton onClick={download}><Download size={14} /> Download sheet</SecondaryButton>
                    {data?.may_edit && <><input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={e => e.target.files[0] && readSheet(e.target.files[0])} />
                        <PrimaryButton onClick={() => fileRef.current?.click()}><Upload size={14} /> Upload sheet</PrimaryButton></>}
                </span>
            </div>
            <ErrorBox text={error} />
            {flash && <p className="mb-3 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{flash}</p>}
            {!data ? (!error && <Loading />) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider"><tr>
                            <th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-left">Purchase unit</th><th className="px-3 py-2 text-right">Stock</th><th className="px-3 py-2 text-right">Price in use</th><th className="px-3 py-2 text-left">From</th>
                            <th className="px-3 py-2 text-right">Standard rate</th><th className="px-3 py-2 text-right">Stock value</th><th className="px-3 py-2" /></tr></thead>
                        <tbody>{list.map(i => (
                            <tr key={i.id} className="border-t border-slate-100">
                                <td className="px-3 py-1.5"><span className="font-semibold">{i.brand} · {i.code}</span><span className="block text-xs text-slate-500">{i.type_name}{i.description ? ` · ${i.description}` : ''}</span></td>
                                <td className="px-3 py-1.5 text-xs">{i.purchase_uom}<span className="block text-slate-400">= {num(i.per_purchase)} {i.usage_uom}</span></td>
                                <td className="px-3 py-1.5 text-right tabular-nums text-xs">{num(i.on_hand)} {i.usage_uom}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums">{i.price_purchase == null ? <span className="text-amber-700 font-bold">no price</span> : <>{rs(i.price_purchase, 4)}<span className="block text-[11px] text-slate-400">{rs(i.price_usage, 4)} a {i.usage_uom}</span></>}</td>
                                <td className="px-3 py-1.5">{i.price_source && <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${SRC[i.price_source][1]}`}>{SRC[i.price_source][0]}</span>}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums">{i.standard_rate == null ? '—' : rs(i.standard_rate, 4)}{i.standard_rate_at && <span className="block text-[11px] text-slate-400">{i.standard_rate_by || ''} {new Date(i.standard_rate_at).toLocaleDateString('en-IN')}</span>}</td>
                                <td className="px-3 py-1.5 text-right tabular-nums text-xs">{rs(i.stock_value, 0)}</td>
                                <td className="px-3 py-1.5 text-right whitespace-nowrap">
                                    {data.may_edit && <button type="button" onClick={() => setEdit(i)} className="p-1.5 text-slate-500 hover:text-indigo-700" title="Set the standard rate" aria-label={`Set the rate of ${i.code}`}><Pencil size={15} /></button>}
                                    <button type="button" onClick={() => mastersApi.trimRateLog(i.id).then(r => setLog({ item: i, rows: r.data })).catch(err => setError(apiError(err, 'Failed.')))} className="p-1.5 text-slate-500 hover:text-indigo-700" title="Changes" aria-label={`Changes of ${i.code}`}><History size={15} /></button>
                                </td>
                            </tr>))}
                            {!list.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">{show === 'unpriced' ? 'Every trim item has a price.' : 'Nothing here.'}</td></tr>}</tbody>
                        <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-700"><tr><td className="px-3 py-2" colSpan={6}>{list.length} item(s) · {list.filter(i => !i.price_source).length} without a price</td><td className="px-3 py-2 text-right tabular-nums">{rs(list.reduce((s, i) => s + (i.stock_value || 0), 0), 0)}</td><td /></tr></tfoot>
                    </table>
                </div>
            )}
            {edit && <EditModal item={edit} onClose={() => setEdit(null)} onDone={(m) => { setEdit(null); setFlash(m); load(); }} />}
            {log && <Modal title={`Standard rate changes — ${log.item.brand} · ${log.item.code}`} onClose={() => setLog(null)}>
                <div className="w-[min(560px,88vw)] text-sm">{log.rows.length ? <ul className="space-y-1">{log.rows.map(l => <li key={l.id}><b>{l.old_rate == null ? '—' : rs(l.old_rate, 4)} → {l.new_rate == null ? 'cleared' : rs(l.new_rate, 4)}</b> <span className="text-slate-500">{l.source === 'IMPORT' ? 'sheet' : 'by hand'} · {l.by_name || '—'} · {new Date(l.created_at).toLocaleString('en-IN')}{l.note ? ` · ${l.note}` : ''}</span></li>)}</ul> : <p className="text-slate-400">No changes yet.</p>}</div>
            </Modal>}
            {sheet && <SheetModal sheet={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); setFlash(m); load(); }} />}
        </div>
    );
}

function EditModal({ item, onClose, onDone }) {
    const [rate, setRate] = useState(item.standard_rate ?? '');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const save = async (clear = false) => {
        setBusy(true); setError('');
        try { await mastersApi.saveTrimRate(item.id, { standard_rate: clear ? null : rate, note: note.trim() || undefined }); onDone(`${item.code}: ${clear ? 'standard rate cleared' : `standard rate ₹${rate} a ${item.purchase_uom}`}.`); }
        catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    return (
        <Modal title={`Standard rate — ${item.brand} · ${item.code}`} onClose={onClose}>
            <div className="w-[min(480px,86vw)] space-y-3">
                <p className="text-sm text-slate-600">{item.description || item.type_name} · bought by the <b>{item.purchase_uom}</b> ({num(item.per_purchase)} {item.usage_uom}).{item.price_source && item.price_source !== 'STANDARD' ? ` It has a ${SRC[item.price_source][0]} price (${rs(item.price_purchase, 4)}), which is used first.` : ''}</p>
                <Field label={`₹ per ${item.purchase_uom}`} hint={rate ? `= ₹${(Number(rate) / item.per_purchase).toFixed(4)} a ${item.usage_uom}` : 'blank = no standard rate'}><input type="number" min="0" step="0.0001" className={inputCls} value={rate} onChange={e => setRate(e.target.value)} autoFocus /></Field>
                <Field label="Note (optional)"><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="supplier quote, last bill, 2.0 price…" /></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2">{item.standard_rate != null && <SecondaryButton onClick={() => save(true)} disabled={busy}>Clear</SecondaryButton>}<SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={() => save(false)} busy={busy} disabled={busy || !(Number(rate) > 0)}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}

function SheetModal({ sheet, onClose, onDone }) {
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const p = sheet.preview;
    const n = p.added.length + p.changed.length + p.cleared.length;
    const apply = async () => {
        setBusy(true); setError('');
        try { await mastersApi.importTrimRates({ rows: sheet.rows, note: note.trim() || `Sheet ${sheet.file}`, apply: true }); onDone(`${n} standard rate(s) saved from ${sheet.file}.`); }
        catch (err) { setError(apiError(err, 'Failed to save.')); setBusy(false); }
    };
    const List = ({ title, rows, tone }) => rows.length ? (<div><p className={`text-xs font-black uppercase tracking-widest mb-1 ${tone}`}>{title} ({rows.length})</p>
        <ul className="text-sm space-y-0.5 max-h-40 overflow-y-auto">{rows.map(r => <li key={r.item_id}><b>{r.code}</b> <span className="text-slate-500">{r.description || ''}</span> — {r.from == null ? '' : `₹${r.from} → `}{r.to == null ? 'cleared' : `₹${r.to}`} a {r.purchase_uom}</li>)}</ul></div>) : null;
    return (
        <Modal title={`Sheet — ${sheet.file}`} onClose={onClose}>
            <div className="w-[min(680px,90vw)] space-y-3">
                <p className="text-sm text-slate-600">{sheet.rows.length} row(s): <b>{p.added.length}</b> new, <b>{p.changed.length}</b> changed, {p.same} the same, {p.blank} left blank{p.errors.length ? <>, <b className="text-rose-700">{p.errors.length} with errors</b></> : ''}.</p>
                {p.errors.length > 0 && <div className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 max-h-40 overflow-y-auto">{p.errors.map((e, i) => <p key={i}>Row {e.row}: {e.error}</p>)}</div>}
                <List title="New standard rates" rows={p.added} tone="text-emerald-700" />
                <List title="Changed" rows={p.changed} tone="text-indigo-700" />
                <Field label="Note for the log (optional)"><input className={inputCls} value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder={`Sheet ${sheet.file}`} /></Field>
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton onClick={apply} busy={busy} disabled={busy || !n || p.errors.length > 0}>Save {n} rate(s)</PrimaryButton></div>
            </div>
        </Modal>
    );
}
