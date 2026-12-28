// Trim items (v3.trim_items): one record per brand item (brand + code), with
// usage unit, purchase unit and conversion, plus on-hand stock, the movement
// ledger and stock adjustments. Listed in one card per trim type (16 Oct 2026), each with its own search.
// Export (21 Oct 2026): Excel (.xlsx) of the items shown (filters applied) or all items — an Items sheet and a By type summary.
// Requests (27 Oct 2026): the store manager and the purchase manager don't add or edit directly — the same form sends a
// request ("Send for approval"); the merchandiser / factory admin approve or reject it in the Requests panel (also
// linked from the approvals inbox as ?requests=1). Until approved a new item doesn't exist and a change isn't applied.
// 23 Nov 2026 (owner: "like we upgraded ux of stock position page … improve /v3/masters/trim-items?stock=1" → "build A and B"; a PC
// screen, every column kept): one table, sticky header, grouped by trim type (collapsed; open while searching), one search, count
// chips that filter (the store's Trim stock entry opens on In stock), Allocated / Free / On order / Last received / Last issued
// columns (server ?stock=1), a row opens its stock history, "never moved" replaces "no opening stock", totals, Excel; the chip,
// type and search in the URL, open groups and scroll kept for the session.
// Size families (5 Dec 2026, migration 110): an item the merchandiser picks on the BOM (e.g. BLACK BASE — TPP size label) whose
// real item per size is linked here (Sizes); orders get the item of each size. Never bought or stocked, so the store's stock view
// leaves families out; the master shows them with their sizes, and each size item says which family it belongs to.
// 8 Dec 2026 (owner on ?q=120tkt: "suggest ui and ux improvements" → "build phase 1 and phase 2"): a DTM quality lists its
// placeholders (read only — no stock or price, 2 Dec decision), how many are matched to a real item, and warns when they buy in
// another unit than the quality ("Bring them in line"); searching a placeholder's code or fabric finds its quality; a real item says
// which quality it was matched for. Purchase unit from a list (purchaseUnits.js) with a preview of what it means on a PO. Columns:
// no repeated trim type; Units, GST / HSN, one "Last moved"; a "Missing GST / HSN" chip. Clicking a quality opens its placeholders.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, History, Copy, FileSpreadsheet, ChevronDown, ChevronRight, Send, CheckCircle2, XCircle, Undo2, Clock, X, Ruler, AlertTriangle, Link2, RefreshCw, MapPin } from 'lucide-react';
import * as XLSX from 'xlsx';
import { DtmChip } from '../boms/dtmShared';
import Modal from '../../shared/Modal';
import { mastersApi, apiError } from '../api/mastersApi';
import { PageHeader, SearchInput, Field, inputCls, PrimaryButton, SecondaryButton, ErrorBox, ActiveBadge, Loading, fmtQty, useMastersPermissions } from '../components/ui';
import GstSelect from '../components/GstSelect';
import TrimItemPlaces from '../store/TrimItemPlaces';
import TypeHomeModal from '../store/TypeHomeModal';
import { trimLocationsApi } from '../api/trimLocationsApi';
import { PURCHASE_UNITS, FIXED_UNITS, isListedUnit, unitsText, unitPreview } from './purchaseUnits';
import { todayLocal, fmtDate } from '../salesOrders/SalesOrderStatusBadge';

const UOM_LABEL = { pcs: 'pcs', m: 'm' };
// Chips that filter (23 Nov 2026). WAITING only for those who see requests.
const VIEWS = [
    { key: 'ALL', label: 'All', test: () => true },
    { key: 'STOCK', label: 'In stock', test: it => Number(it.on_hand) > 0, tone: 'emerald' },
    { key: 'ZERO', label: 'Zero stock', test: it => !(Number(it.on_hand) > 0) && !it.is_dtm_quality && !it.is_size_family, tone: 'slate' },
    { key: 'RESERVED', label: 'Reserved', test: it => Number(it.allocated) > 0, tone: 'indigo', hint: 'some of it is allocated to orders' },
    { key: 'IDLE', label: 'No order needs it', test: it => Number(it.on_hand) > 0 && !it.needed && !it.is_dtm_quality, tone: 'amber', hint: 'in stock, no open approved order needs it — slow-moving stock' },
    { key: 'ONORDER', label: 'On order', test: it => Number(it.on_order) > 0, tone: 'sky', hint: 'on purchase orders sent to the supplier, not received yet' },
    { key: 'DTM', label: 'DTM qualities', test: it => it.is_dtm_quality, tone: 'violet' },
    { key: 'FAMILY', label: 'Size families', test: it => it.is_size_family, tone: 'violet', hint: 'picked on BOMs; orders get the item of each size', master: true },
    { key: 'NOGST', label: 'Missing GST / HSN', test: it => !it.is_size_family && (it.gst_pct == null || it.gst_pct === '' || !it.hsn_code), tone: 'amber', hint: 'no GST % or no HSN code — Setup → GST suggests the rate' },
    { key: 'INACTIVE', label: 'Inactive', test: it => !it.is_active, tone: 'rose' },
    { key: 'WAITING', label: 'Waiting for approval', test: (it, w) => w.has(String(it.id)), tone: 'amber', requests: true },
];
const TONE = { emerald: 'border-emerald-300 text-emerald-700', slate: 'border-slate-300 text-slate-600', indigo: 'border-indigo-300 text-indigo-700', amber: 'border-amber-300 text-amber-800', sky: 'border-sky-300 text-sky-700', violet: 'border-violet-300 text-violet-700', rose: 'border-rose-300 text-rose-700' };
const UI_KEY = 'v3.trimstock.ui';
const readUi = () => { try { return JSON.parse(sessionStorage.getItem(UI_KEY) || 'null') || {}; } catch { return {}; } };
const writeUi = (patch) => { try { sessionStorage.setItem(UI_KEY, JSON.stringify({ ...readUi(), ...patch })); } catch { /* private mode */ } };
const COLS = 12;
const gstOf = (x) => (x.gst_pct == null || x.gst_pct === '' ? null : Number(x.gst_pct));

const inPurchaseUnits = (it) => {
    const n = Number(it.on_hand) / Number(it.usage_per_purchase_uom);
    return `${fmtQty(Math.round(n * 100) / 100)} ${it.purchase_uom}`;
};

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const specsText = (it) => (it.spec_fields || []).filter(f => it.specs?.[f.key] !== undefined).map(f => `${f.label}: ${it.specs[f.key]}${f.unit ? ` ${f.unit}` : ''}`).join(' · ');

// Items sheet (one row per item, a Total row) and a By type summary (items, active, with stock, no opening stock; Total row).
function exportExcel(list, scope) {
    const sorted = [...list].sort((a, b) => (a.trim_type_name || '').localeCompare(b.trim_type_name || '') || a.brand.localeCompare(b.brand) || a.code.localeCompare(b.code));
    const rows = sorted.map(it => ({
        'Trim type': it.trim_type_name || '', Brand: it.brand, Code: it.code, Description: it.description || '', Specs: specsText(it),
        'DTM reference': it.dtm_reference || '', 'DTM base item': it.dtm_base_label || '',
        'Usage unit': it.usage_uom, 'Purchase unit': it.purchase_uom, 'Usage per purchase unit': Number(it.usage_per_purchase_uom),
        'On hand (usage unit)': Number(it.on_hand || 0), 'On hand (purchase units)': r2(Number(it.on_hand || 0) / Number(it.usage_per_purchase_uom || 1)),
        Allocated: Number(it.allocated || 0), Free: Number(it.free ?? it.on_hand ?? 0), 'On order (sent POs)': Number(it.on_order || 0),
        'Main place': it.place?.location_code || '', 'Other places': (it.place?.other_places || []).map(p => `${p.code} ${p.qty}`).join(', '),
        'Last received': it.last_in || '', 'Last issued': it.last_issue || '', 'Needed by an open order': it.needed ? 'yes' : '', 'Never moved': it.has_movements ? '' : 'yes',
        'Opening stock entered': it.has_opening ? 'yes' : 'no', 'DTM quality': it.is_dtm_quality ? 'yes' : '', 'HSN code': it.hsn_code || '', 'GST %': it.gst_pct != null && it.gst_pct !== '' ? Number(it.gst_pct) : '',
        Status: it.is_active ? 'Active' : 'Inactive',
    }));
    // On hand totals only add up within one unit — one Total row per usage unit.
    const units = [...new Set(sorted.map(it => it.usage_uom))].sort();
    const totals = units.map(u => ({ 'Trim type': `Total (${u})`, Brand: `${sorted.filter(it => it.usage_uom === u).length} item(s)`, 'Usage unit': u,
        'On hand (usage unit)': r2(sorted.filter(it => it.usage_uom === u).reduce((a, it) => a + Number(it.on_hand || 0), 0)) }));
    const wsItems = XLSX.utils.json_to_sheet([...rows, ...totals]);
    wsItems['!cols'] = [18, 14, 14, 28, 30, 16, 22, 10, 12, 12, 14, 14, 12, 12, 8, 10].map(w => ({ wch: w }));
    const byType = new Map();
    for (const it of sorted) {
        const k = it.trim_type_name || 'No type';
        if (!byType.has(k)) byType.set(k, { 'Trim type': k, Items: 0, Active: 0, Inactive: 0, 'With stock': 0, 'No opening stock': 0, 'DTM items': 0 });
        const t = byType.get(k);
        t.Items += 1; t[it.is_active ? 'Active' : 'Inactive'] += 1;
        if (Number(it.on_hand) > 0) t['With stock'] += 1;
        if (!it.has_opening) t['No opening stock'] += 1;
        if (it.is_dtm_quality) t['DTM items'] += 1;
    }
    const typeRows = [...byType.values()];
    const sum = (key) => typeRows.reduce((a, t) => a + t[key], 0);
    typeRows.push({ 'Trim type': 'Total', Items: sum('Items'), Active: sum('Active'), Inactive: sum('Inactive'), 'With stock': sum('With stock'), 'No opening stock': sum('No opening stock'), 'DTM items': sum('DTM items') });
    const wsTypes = XLSX.utils.json_to_sheet(typeRows);
    wsTypes['!cols'] = [22, 8, 8, 9, 11, 16, 10].map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsItems, 'Items');
    XLSX.utils.book_append_sheet(wb, wsTypes, 'By type');
    XLSX.writeFile(wb, `TrimItems-${scope === 'all' ? 'all' : 'filtered'}-${todayLocal()}.xlsx`);
}

export default function TrimItemsPage() {
    const perms = useMastersPermissions();
    const [items, setItems] = useState(null);
    const [types, setTypes] = useState([]);
    const [params, setParams] = useSearchParams();
    const [search, setSearch] = useState(params.get('q') || '');
    const [typeFilter, setTypeFilter] = useState(params.get('type') || '');
    // The store's "Trim stock" entry (?stock=1) opens on In stock; the item master (merchandiser) on All. ?dtm=dtm (older links) → DTM.
    const [view, setView] = useState(() => (VIEWS.some(v => v.key === params.get('view')) ? params.get('view') : params.get('dtm') === 'dtm' ? 'DTM' : params.get('stock') === '1' ? 'STOCK' : 'ALL'));
    const ui = useRef(readUi());
    const uiKey = `${view}|${typeFilter}|${search.trim()}`;
    const [open, setOpen] = useState(() => (ui.current.key === uiKey && Array.isArray(ui.current.open) ? new Set(ui.current.open) : null));   // null = collapsed (open while searching)
    const scroller = useRef(null);
    const restored = useRef(false);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [ledgerItem, setLedgerItem] = useState(null);
    // where it is kept (27 Dec 2026, migration 134): the place column opens the item's places
    const [placesItem, setPlacesItem] = useState('');
    const [locPerm, setLocPerm] = useState(null);
    const [locations, setLocations] = useState([]);
    const [homeOf, setHomeOf] = useState(null);   // a type whose home is being set from its heading row (27 Dec 2026)
    useEffect(() => {
        trimLocationsApi.permissions().then(r => {
            setLocPerm(r.data);
            if (r.data.ready && r.data.view) trimLocationsApi.locations().then(x => setLocations(x.data.locations)).catch(() => setLocations([]));
        }).catch(() => setLocPerm(null));
    }, []);
    const [exportOpen, setExportOpen] = useState(false);
    const [requests, setRequests] = useState([]);
    const [notice, setNotice] = useState('');
    const [savedNote, setSavedNote] = useState('');   // a base item's DTM stand-ins that followed its purchase unit (8 Dec 2026)
    const [familyItem, setFamilyItem] = useState(null);
    const [placeholders, setPlaceholders] = useState([]);   // DTM placeholders (hidden rows) — shown under their quality
    const [phOpen, setPhOpen] = useState({});               // quality id → placeholders shown (overrides the search's auto-open)
    const [syncing, setSyncing] = useState(null);
    const stockView = params.get('stock') === '1';
    // Store manager / purchase manager: add and edit go through a request; the merchandiser / factory admin approve.
    const requestMode = !perms.trims && perms.trimRequest;
    const canAdd = perms.trimsAdd || perms.trimRequest;
    const seesRequests = perms.trimRequest || perms.trimApprove;

    const load = useCallback(() => {
        Promise.all([mastersApi.trimItems({ include: 'dtm', stock: '1' }), mastersApi.trimTypes()])
            // The store's stock view leaves size families out (never stocked); the master lists them.
            .then(([i, t]) => { setItems(i.data.filter(x => !x.dtm_base_item_id && !(stockView && x.is_size_family))); setPlaceholders(i.data.filter(x => x.dtm_base_item_id)); setTypes(t.data); })
            .catch(err => setError(apiError(err, 'Failed to load trim items.')));
    }, [stockView]);
    useEffect(() => { load(); }, [load]);
    const loadRequests = useCallback(() => {
        mastersApi.trimItemRequests().then(res => setRequests(res.data)).catch(err => setError(apiError(err, 'Failed to load trim item requests.')));
    }, []);
    useEffect(() => { if (seesRequests) loadRequests(); }, [seesRequests, loadRequests]);
    // Items with a change waiting for approval.
    const waitingChange = useMemo(() => new Set(requests.filter(r => r.kind === 'EDIT' && r.status === 'SUBMITTED').map(r => String(r.trim_item_id))), [requests]);

    // DTM placeholders by their quality, and by the real item they were matched to.
    const dtm = useMemo(() => {
        const byBase = new Map(); const byMatch = new Map();
        const add = (m, k, p) => { if (!m.has(k)) m.set(k, []); m.get(k).push(p); };
        for (const p of placeholders) { add(byBase, String(p.dtm_base_item_id), p); if (p.dtm_matched_item_id) add(byMatch, String(p.dtm_matched_item_id), p); }
        for (const list of byBase.values()) list.sort((a, b) => a.code.localeCompare(b.code));
        return { byBase, byMatch };
    }, [placeholders]);
    const phOf = useCallback((it) => dtm.byBase.get(String(it.id)) || [], [dtm]);
    // Placeholders that buy differently from their quality (unit, conversion, GST, HSN) — "68 MTR" came from such drift.
    const driftOf = useCallback((it) => phOf(it).filter(p => p.purchase_uom !== it.purchase_uom || Number(p.usage_per_purchase_uom) !== Number(it.usage_per_purchase_uom)
        || gstOf(p) !== gstOf(it) || (p.hsn_code || null) !== (it.hsn_code || null)), [phOf]);
    const q = search.trim().toLowerCase();
    const phHits = useMemo(() => (q ? new Set(placeholders.filter(p => `${p.code} ${p.dtm_reference || ''} ${p.description || ''}`.toLowerCase().includes(q)).map(p => String(p.id))) : new Set()), [placeholders, q]);
    const ownHit = (it) => Boolean(q) && `${it.brand} ${it.code} ${it.description || ''} ${it.dtm_reference || ''} ${it.trim_type_name || ''}`.toLowerCase().includes(q);
    // Opens by itself only when the search found a placeholder, not the quality itself ("120TKT-DTM-822", not "120tkt").
    const phShown = (it) => (phOpen[it.id] !== undefined ? phOpen[it.id] : !ownHit(it) && phOf(it).some(p => phHits.has(String(p.id))));
    const togglePh = (it) => setPhOpen(o => ({ ...o, [it.id]: !phShown(it) }));

    // Search and type first; the chips count within that, then filter. A placeholder's code or fabric finds its quality.
    const searched = useMemo(() => (items || []).filter(it => (!typeFilter || String(it.trim_type_id) === typeFilter)
        && (!q || ownHit(it) || phOf(it).some(p => phHits.has(String(p.id))))), [items, q, typeFilter, phOf, phHits]);   // eslint-disable-line react-hooks/exhaustive-deps
    const views = VIEWS.filter(v => (!v.requests || seesRequests) && (!v.master || !stockView));
    const counts = useMemo(() => Object.fromEntries(views.map(v => [v.key, searched.filter(it => v.test(it, waitingChange)).length])), [searched, waitingChange, seesRequests]);   // eslint-disable-line react-hooks/exhaustive-deps
    const shown = useMemo(() => searched.filter(it => (VIEWS.find(v => v.key === view) || VIEWS[0]).test(it, waitingChange)), [searched, view, waitingChange]);

    // Grouped by trim type (16 Oct 2026), types in name order; one table (23 Nov 2026).
    const groups = useMemo(() => {
        const m = new Map();
        for (const it of shown) {
            const k = String(it.trim_type_id);
            if (!m.has(k)) m.set(k, { id: k, name: it.trim_type_name || 'No type', items: [] });
            m.get(k).items.push(it);
        }
        return [...m.values()].sort((a, b) => a.name.localeCompare(b.name)).map(g => {
            const uoms = [...new Set(g.items.map(it => it.usage_uom))];
            const sum = (k) => g.items.reduce((n, it) => n + Number(it[k] || 0), 0);
            return { ...g, uom: uoms.length === 1 ? uoms[0] : null, inStock: g.items.filter(it => Number(it.on_hand) > 0).length, reserved: g.items.filter(it => Number(it.allocated) > 0).length,
                onOrder: g.items.filter(it => Number(it.on_order) > 0).length, onHand: sum('on_hand'), allocated: sum('allocated'), free: sum('free') };
        });
    }, [shown]);
    const isOpen = (g) => (open ? open.has(g.id) : Boolean(search.trim()));
    const toggle = (g) => setOpen(prev => { const n = new Set(prev || groups.filter(isOpen).map(x => x.id)); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; });
    // The page's state in the URL (replace), open groups + scroll in this session — the stock history and Back keep the place.
    useEffect(() => {
        const next = new URLSearchParams();
        if (params.get('stock') === '1') next.set('stock', '1');
        if (view !== (params.get('stock') === '1' ? 'STOCK' : 'ALL')) next.set('view', view);
        if (typeFilter) next.set('type', typeFilter);
        if (search.trim()) next.set('q', search.trim());
        if (params.get('requests')) next.set('requests', params.get('requests'));
        if (next.toString() !== params.toString()) setParams(next, { replace: true });
    }, [view, typeFilter, search]);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { writeUi({ key: uiKey, open: open ? [...open] : null }); }, [open, uiKey]);
    useLayoutEffect(() => {
        if (restored.current || !items || !scroller.current) return;
        restored.current = true;
        if (ui.current.key === uiKey && ui.current.scroll) scroller.current.scrollTop = ui.current.scroll;
    }, [items, uiKey]);
    const onScroll = (e) => { const top = e.currentTarget.scrollTop; window.requestAnimationFrame(() => writeUi({ scroll: top, key: uiKey })); };
    const pick = (k) => { setView(k); setOpen(null); if (scroller.current) scroller.current.scrollTop = 0; };

    const editingType = editing ? types.find(t => String(t.id) === String(editing.trim_type_id)) : null;
    // a type bought in its usage unit (thread in metres — 28 Dec 2026): purchase unit = usage unit, conversion 1, not editable
    const usageOnly = editingType?.buy_in_usage_unit === true;
    const toSave = () => (usageOnly ? { ...editing, purchase_uom: editing.usage_uom, usage_per_purchase_uom: 1 } : editing);

    const startNew = () => {
        const t = types.find(x => x.is_active);
        setFormError('');
        setEditing({ trim_type_id: t ? String(t.id) : '', brand: '', code: '', description: '', specs: {}, usage_uom: t?.default_usage_uom || 'pcs', purchase_uom: 'pcs', usage_per_purchase_uom: 1, hsn_code: '', gst_pct: '', is_active: true });
    };
    // Copy: a new item pre-filled from an existing one (same type, brand,
    // description, specs and units). Code is left blank (brand + code must be
    // unique); stock is never copied.
    const startCopy = (it) => {
        setFormError('');
        setEditing({
            trim_type_id: String(it.trim_type_id), brand: it.brand, code: '', description: it.description || '',
            specs: { ...(it.specs || {}) }, usage_uom: it.usage_uom, purchase_uom: it.purchase_uom,
            usage_per_purchase_uom: it.usage_per_purchase_uom, hsn_code: it.hsn_code || '', gst_pct: it.gst_pct != null ? Number(it.gst_pct) : '', is_active: true, copiedFrom: `${it.brand} ${it.code}`,
        });
    };

    const bringInLine = async (it) => {
        setSyncing(it.id); setError('');
        try {
            const { data } = await mastersApi.syncTrimStandIns(it.id);
            setSavedNote(`${it.brand} · ${it.code}: ${data.synced.length} DTM placeholder(s) brought in line — they now buy as ${unitsText(data)}, with the quality's GST and HSN. Requisitions and POs already made keep their unit.`);
            load();
        } catch (err) { setError(apiError(err, 'Could not bring the placeholders in line.')); } finally { setSyncing(null); }
    };

    const save = async () => {
        setSaving(true); setFormError('');
        try {
            if (requestMode) {
                await mastersApi.requestTrimItem({ ...toSave(), kind: editing.id ? 'EDIT' : 'NEW', trim_item_id: editing.id || undefined, note: editing.note || '' });
                setNotice(editing.id ? `Change to ${editing.brand} · ${editing.code} sent for approval.` : `New item ${editing.brand} · ${editing.code} sent for approval.`);
                setEditing(null); loadRequests();
                return;
            }
            if (editing.id) {
                const { data } = await mastersApi.updateTrimItem(editing.id, toSave());
                const synced = data?.stand_ins_synced || [];
                setSavedNote(synced.length ? `${editing.brand} · ${editing.code} saved. Its ${synced.length} DTM placeholder(s) follow — they buy as ${unitsText(data)}, with its GST and HSN: ${synced.slice(0, 8).map(x => x.code).join(', ')}${synced.length > 8 ? ` and ${synced.length - 8} more` : ''}. Requisitions and POs already made keep their unit.` : '');
            } else await mastersApi.createTrimItem(toSave());
            setEditing(null); load();
        } catch (err) {
            setFormError(apiError(err, 'Failed to save.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div>
            <PageHeader
                title={params.get('stock') === '1' ? 'Trim stock' : 'Trim items & stock'}
                subtitle="One item per brand and code. Stock is kept in the usage unit."
                actions={<>
                    <select className={`${inputCls} !w-48`} value={typeFilter} onChange={e => setTypeFilter(e.target.value)} aria-label="Filter by type">
                        <option value="">All types</option>
                        {types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <SearchInput value={search} onChange={setSearch} placeholder="Search brand, code, description, type, DTM reference" />
                    <div className="relative">
                        <SecondaryButton onClick={() => setExportOpen(o => !o)} disabled={!items || items.length === 0} aria-haspopup="menu" aria-expanded={exportOpen}><FileSpreadsheet size={15} /> Export <ChevronDown size={14} /></SecondaryButton>
                        {exportOpen && (<>
                            <div className="fixed inset-0 z-20" onClick={() => setExportOpen(false)} />
                            <div role="menu" className="absolute right-0 z-30 mt-1 w-72 bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-sm">
                                <button type="button" role="menuitem" className="w-full text-left px-3 py-2 hover:bg-slate-50 disabled:opacity-40" disabled={shown.length === 0}
                                    onClick={() => { exportExcel(shown, 'filtered'); setExportOpen(false); }}>
                                    <b className="block text-slate-800">Items shown — {shown.length}</b><span className="text-xs text-slate-500">With the chip, type and search applied (.xlsx)</span></button>
                                <button type="button" role="menuitem" className="w-full text-left px-3 py-2 hover:bg-slate-50"
                                    onClick={() => { exportExcel(items || [], 'all'); setExportOpen(false); }}>
                                    <b className="block text-slate-800">All trim items — {(items || []).length}</b><span className="text-xs text-slate-500">Every item, active and inactive (.xlsx)</span></button>
                            </div>
                        </>)}
                    </div>
                    {canAdd && <PrimaryButton onClick={startNew} disabled={types.length === 0}><Plus size={15} /> {requestMode ? 'Request new item' : 'Add item'}</PrimaryButton>}
                </>}
            />
            {perms.trimsAdd && types.length === 0 && items && <p className="text-sm text-amber-700 mb-3">Add a trim type first.</p>}
            <ErrorBox text={error} />
            {savedNote && <p className="mb-3 text-sm bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-lg px-3 py-2 flex items-center gap-2">{savedNote}<button type="button" className="ml-auto text-indigo-700 hover:text-indigo-900" onClick={() => setSavedNote('')} aria-label="Close"><X size={14} /></button></p>}
            {notice && <p className="mb-3 text-sm bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2 flex items-center gap-2"><Send size={14} /> {notice} The merchandiser or factory admin approves it — see Requests below.<button type="button" className="ml-auto text-emerald-700 hover:text-emerald-900" onClick={() => setNotice('')} aria-label="Close"><X size={14} /></button></p>}
            {seesRequests && (requests.length > 0 || params.get('requests')) && (
                <RequestsPanel requests={requests} approver={perms.trimApprove} onChanged={() => { loadRequests(); load(); }} />
            )}
            {/* Chips: counts that filter (23 Nov 2026) */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
                {views.map(v => (
                    <button key={v.key} type="button" onClick={() => pick(v.key)} title={v.hint || ''} aria-pressed={view === v.key}
                        className={`rounded-full border px-3 py-1 text-sm font-semibold ${view === v.key ? 'border-indigo-600 bg-indigo-600 text-white' : `bg-white hover:bg-slate-50 ${TONE[v.tone] || 'border-slate-300 text-slate-700'}`}`}>
                        {v.label} <span className="tabular-nums">{items ? counts[v.key] : '…'}</span>
                    </button>
                ))}
                {groups.length > 0 && <span className="ml-auto flex gap-3 text-sm">
                    <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => setOpen(new Set(groups.map(g => g.id)))}>Expand all</button>
                    <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => setOpen(new Set())}>Collapse all</button>
                </span>}
            </div>
            {!items ? <Loading /> : (
                <div ref={scroller} onScroll={onScroll} className="bg-white border border-slate-200 rounded-xl overflow-auto max-h-[calc(100vh-15rem)]">
                    <table className="w-full text-sm min-w-[1080px]">
                        <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider shadow-[0_1px_0_#e2e8f0]">
                            <tr>
                                <th className="px-2.5 py-2.5 min-w-[200px]">Brand · code</th><th className="px-2.5 py-2.5">Specs</th><th className="px-2.5 py-2.5">Units</th><th className="px-2.5 py-2.5">GST · HSN</th>
                                <th className="px-2.5 py-2.5 text-right">On hand</th><th className="px-2.5 py-2.5 text-right">Allocated</th><th className="px-2.5 py-2.5 text-right">Free</th><th className="px-2.5 py-2.5 text-right">On order</th>
                                <th className="px-2.5 py-2.5">Last moved</th><th className="px-2.5 py-2.5">Location</th><th className="px-2.5 py-2.5">Status</th><th className="px-2.5 py-2.5 w-24" />
                            </tr>
                        </thead>
                        {groups.length === 0 && <tbody><tr><td colSpan={COLS} className="px-4 py-8 text-center text-slate-400">{(items || []).length ? 'Nothing here — try another chip or clear the search.' : 'No trim items.'}</td></tr></tbody>}
                        {groups.map(g => (
                            <tbody key={g.id}>
                                <tr className="border-t border-slate-200 bg-slate-100/70 cursor-pointer hover:bg-slate-100" onClick={() => toggle(g)}>
                                    <td colSpan={COLS} className="px-3 py-2 text-left text-sm">
                                        <span className="inline-flex items-center gap-1 font-black text-slate-800">{isOpen(g) ? <ChevronDown size={15} /> : <ChevronRight size={15} />} {g.name}</span>
                                        <span className="ml-2 text-xs font-semibold text-slate-500">{g.items.length} item{g.items.length === 1 ? '' : 's'} · {g.inStock} in stock</span>
                                        {g.uom && g.onHand > 0 && <span className="ml-2 text-xs font-semibold text-slate-600">· {fmtQty(g.onHand)} {UOM_LABEL[g.uom]} on hand</span>}
                                        {g.reserved > 0 && <span className="ml-2 text-xs font-bold text-indigo-700">· {g.reserved} reserved{g.uom ? ` (${fmtQty(g.allocated)} ${UOM_LABEL[g.uom]}, ${fmtQty(g.free)} free)` : ''}</span>}
                                        {g.onOrder > 0 && <span className="ml-2 text-xs font-bold text-sky-700">· {g.onOrder} on order</span>}
                                        {locPerm?.ready && locPerm?.view && (() => {
                                            const t = types.find(x => String(x.id) === g.id);
                                            if (!t) return null;
                                            const home = t.home_location_id ? locations.find(l => l.id === String(t.home_location_id))?.code || '…' : null;
                                            return <span className="ml-3 inline-flex items-center gap-2 text-xs align-middle">
                                                {home && <span className="font-semibold text-slate-600"><MapPin size={12} className="inline -mt-0.5 mr-0.5 text-slate-400" />Home {home}</span>}
                                                {locPerm.edit && <button type="button" onClick={(e) => { e.stopPropagation(); setHomeOf(t); }}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 bg-white font-semibold text-indigo-700 hover:bg-indigo-50">
                                                    <MapPin size={12} />{home ? 'Change location' : 'Set location'}</button>}
                                            </span>;
                                        })()}
                                    </td>
                                </tr>
                                {isOpen(g) && g.items.map(it => {
                                    const u = UOM_LABEL[it.usage_uom];
                                    const ph = phOf(it); const drift = ph.length ? driftOf(it) : []; const matchedFor = dtm.byMatch.get(String(it.id)) || [];
                                    const opensPh = it.is_dtm_quality || ph.length > 0;
                                    return [
                                        <tr key={it.id} className="border-t border-slate-100 align-top cursor-pointer hover:bg-slate-50" title={opensPh ? 'Show its DTM placeholders' : 'Open its stock history'}
                                            onClick={(e) => { if (e.target.closest('button, a, input')) return; if (opensPh) togglePh(it); else setLedgerItem(it); }}>
                                            <td className="px-2.5 py-2.5">
                                                <span className="font-semibold text-slate-800">{it.brand} · {it.code}</span>
                                                {waitingChange.has(String(it.id)) && <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200"><Clock size={11} /> change waiting</span>}
                                                {it.description && <span className="block text-xs text-slate-500">{it.description}</span>}
                                                {it.is_size_family && <span className="block mt-1 text-xs text-slate-600"><span className="inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200"><Ruler size={11} /> Size family</span>{' '}
                                                    {it.size_members ? <>sizes {it.size_member_sizes}</> : <span className="text-amber-700 font-semibold">no size items linked yet</span>} — picked on BOMs, orders get the item of each size. No stock.</span>}
                                                {it.size_family_id && <span className="block mt-1 text-[11px] font-semibold text-violet-700">Size {it.size_name} of {it.size_family_label}</span>}
                                                {it.is_dtm_quality && <span className="block mt-1 text-xs text-slate-600"><DtmChip /> DTM quality: no stock. Its real items are named {it.dtm_name} + the supplier's code.</span>}
                                                {ph.length > 0 && <button type="button" onClick={() => togglePh(it)} className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-violet-700 hover:underline">
                                                    {phShown(it) ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {ph.length} placeholder{ph.length === 1 ? '' : 's'}{(() => { const m = ph.filter(p => p.dtm_matched_item_id).length; return m ? ` · ${m} matched to a real item` : ' · none matched yet'; })()}</button>}
                                                {drift.length > 0 && <span className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                                                    <AlertTriangle size={13} className="shrink-0" /> {drift.length} placeholder{drift.length === 1 ? '' : 's'} still buy{drift.length === 1 ? 's' : ''} as {[...new Set(drift.map(p => unitsText(p)))].slice(0, 2).join(' / ')} — the quality says {unitsText(it)}.
                                                    {perms.trims ? <button type="button" disabled={syncing === it.id} onClick={() => bringInLine(it)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 text-white font-bold hover:bg-amber-700 disabled:opacity-50"><RefreshCw size={12} /> Bring them in line</button>
                                                        : <span className="font-normal">The merchandiser or factory admin can bring them in line.</span>}</span>}
                                                {matchedFor.length > 0 && <span className="mt-1 flex items-center gap-1 text-xs text-violet-800"><Link2 size={12} /> real item of DTM {matchedFor[0].dtm_base_label}{matchedFor.length === 1 ? ` — for ${matchedFor[0].code}` : ` — for ${matchedFor.length} placeholders`}</span>}
                                            </td>
                                            <td className="px-2.5 py-2.5 text-xs text-slate-600">{specsText(it) || '—'}</td>
                                            <td className="px-2.5 py-2.5 text-xs text-slate-600 whitespace-nowrap">{unitsText(it)}{!isListedUnit(it.purchase_uom) && <span className="block text-[11px] font-semibold text-amber-700" title={`Units are picked from a list now: ${PURCHASE_UNITS.join(', ')}`}>"{it.purchase_uom}" — old spelling</span>}</td>
                                            <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">{it.is_size_family ? <span className="text-slate-300">—</span> : <>
                                                {gstOf(it) != null ? <span className="font-semibold text-slate-700">{gstOf(it)}%</span> : <Link to="/v3/masters/gst" className="font-semibold text-amber-700 hover:underline" title="Setup → GST suggests a rate">GST not set</Link>}
                                                <span className={`block text-[11px] ${it.hsn_code ? 'text-slate-500' : 'text-amber-700'}`}>{it.hsn_code ? `HSN ${it.hsn_code}` : 'no HSN'}</span></>}</td>
                                            <td className="px-2.5 py-2.5 text-right tabular-nums">
                                                <span className="font-bold text-slate-800">{fmtQty(it.on_hand)} {u}</span>
                                                {Number(it.usage_per_purchase_uom) !== 1 && Number(it.on_hand) > 0 && <span className="block text-xs text-slate-400">≈ {inPurchaseUnits(it)}</span>}
                                                {!it.has_movements && !it.is_dtm_quality && !it.is_size_family && <span className="block text-[11px] font-bold text-amber-600">never moved</span>}
                                            </td>
                                            <td className={`px-2.5 py-2.5 text-right tabular-nums ${Number(it.allocated) > 0 ? 'font-semibold text-indigo-700' : 'text-slate-400'}`}>{Number(it.allocated) > 0 ? fmtQty(it.allocated) : '—'}</td>
                                            <td className={`px-2.5 py-2.5 text-right tabular-nums font-semibold ${Number(it.free) < 0 ? 'text-rose-700' : ''}`}>{fmtQty(it.free ?? it.on_hand)}
                                                {Number(it.on_hand) > 0 && !it.needed && !it.is_dtm_quality && <span className="block text-[11px] font-semibold text-amber-700">no order needs it</span>}</td>
                                            <td className={`px-2.5 py-2.5 text-right tabular-nums ${Number(it.on_order) > 0 ? 'font-semibold text-sky-700' : 'text-slate-400'}`}>{Number(it.on_order) > 0 ? <>{fmtQty(it.on_order)}<span className="block text-[11px] font-normal text-slate-500">{it.on_order_pos} PO{it.on_order_pos === 1 ? '' : 's'}</span></> : '—'}</td>
                                            <td className="px-2.5 py-2.5 text-xs text-slate-600 whitespace-nowrap">{!it.last_in && !it.last_issue ? '—' : <>
                                                <span className="block">In {it.last_in ? fmtDate(it.last_in) : '—'}</span>
                                                <span className="block">Out {it.last_issue ? fmtDate(it.last_issue) : Number(it.on_hand) > 0 ? <span className="text-amber-700">never</span> : '—'}</span></>}</td>
                                            <td className="px-2.5 py-2.5 text-xs whitespace-nowrap">{!it.place || it.is_size_family || it.is_dtm_quality ? <span className="text-slate-400">—</span> : (
                                                <button type="button" onClick={() => setPlacesItem(String(it.id))} className="text-left hover:underline" title="Where it is kept">
                                                    {it.place.location_code ? <span className="block font-semibold text-slate-800">{it.place.location_code}</span>
                                                        : <span className={`block ${Number(it.on_hand) > 0 ? 'font-semibold text-amber-700' : 'text-slate-400'}`}>{Number(it.on_hand) > 0 ? 'not recorded' : 'none'}</span>}
                                                    {it.place.other_places.length > 0 && <span className="block text-slate-500">+ {it.place.other_places.map(p => p.code).join(', ')}</span>}
                                                    {it.place.open_moves > 0 && <span className="block font-semibold text-indigo-700">{it.place.open_moves} to move</span>}
                                                </button>)}</td>
                                            <td className="px-2.5 py-2.5"><ActiveBadge active={it.is_active} /></td>
                                            <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                                                <button type="button" onClick={() => setLedgerItem(it)} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100" aria-label={`Stock history of ${it.brand} ${it.code}`}><History size={15} /></button>
                                                {(perms.trims || perms.trimRequest) && <button type="button" onClick={() => { setFormError(''); setEditing({ ...it, trim_type_id: String(it.trim_type_id), description: it.description || '', note: '' }); }}
                                                    disabled={requestMode && waitingChange.has(String(it.id))} title={requestMode ? (waitingChange.has(String(it.id)) ? 'A change is already waiting for approval' : 'Request a change') : 'Edit'}
                                                    className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40" aria-label={`${requestMode ? 'Request a change to' : 'Edit'} ${it.brand} ${it.code}`}><Pencil size={15} /></button>}
                                                {perms.trims && !stockView && (it.is_size_family || (!it.size_family_id && !it.is_dtm_quality && !it.has_movements)) && (
                                                    <button type="button" onClick={() => setFamilyItem(it)} className={`p-1.5 rounded-md hover:bg-slate-100 ${it.is_size_family ? 'text-violet-700' : 'text-slate-500'}`}
                                                        aria-label={`Sizes of ${it.brand} ${it.code}`} title={it.is_size_family ? 'Size items of this family' : 'Make it a size family (one item on the BOM, its item per size on orders)'}><Ruler size={15} /></button>)}
                                                {canAdd && <button type="button" onClick={() => startCopy(it)} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100" aria-label={`Copy ${it.brand} ${it.code} into a new item`} title="Copy into a new item"><Copy size={15} /></button>}
                                            </td>
                                        </tr>,
                                        ph.length > 0 && phShown(it) && <tr key={`${it.id}-ph`} className="bg-violet-50/40"><td colSpan={COLS} className="px-6 pb-3 pt-1">
                                            <PlaceholderTable list={ph} base={it} hits={ownHit(it) ? new Set() : phHits} />
                                        </td></tr>,
                                    ];
                                })}
                            </tbody>
                        ))}
                        {shown.length > 0 && (
                            // Units differ per item, so the total counts items.
                            <tfoot className="sticky bottom-0 border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                                <tr><td colSpan={COLS} className="px-3 py-2.5">Total · {shown.length} item{shown.length === 1 ? '' : 's'} in {groups.length} type{groups.length === 1 ? '' : 's'}{view !== 'ALL' ? ` (of ${searched.length})` : ''} · <span className="text-emerald-700">{shown.filter(VIEWS[1].test).length} in stock</span> · {shown.filter(VIEWS[2].test).length} zero stock · <span className="text-indigo-700">{shown.filter(VIEWS[3].test).length} reserved</span> · <span className="text-sky-700">{shown.filter(VIEWS[5].test).length} on order</span> · <span className="text-amber-700">{shown.filter(VIEWS[4].test).length} no order needs it</span> · <span className="text-amber-700">{shown.filter(VIEWS.find(v => v.key === 'NOGST').test).length} missing GST / HSN</span>{(() => { const n = shown.reduce((a, it) => a + phOf(it).length, 0); return n ? ` · ${n} DTM placeholders under ${shown.filter(it => phOf(it).length).length} qualit${shown.filter(it => phOf(it).length).length === 1 ? 'y' : 'ies'}` : ''; })()}</td></tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            )}

            {editing && (
                <Modal title={requestMode
                    ? (editing.id ? `Request a change — ${editing.brand} · ${editing.code}` : editing.copiedFrom ? `Request a new trim item — copy of ${editing.copiedFrom}` : 'Request a new trim item')
                    : (editing.id ? 'Edit trim item' : editing.copiedFrom ? `Add trim item — copy of ${editing.copiedFrom}` : 'Add trim item')} onClose={() => setEditing(null)}>
                    <div className="space-y-4 w-[min(620px,85vw)]">
                        {requestMode && <p className="text-sm bg-sky-50 border border-sky-200 text-sky-900 rounded-lg px-3 py-2">This goes to the merchandiser or factory admin for approval. {editing.id ? 'The item keeps its current values until the change is approved.' : 'The item can be used on BOMs and purchase orders once it is approved.'}</p>}
                        <Field label="Trim type *" hint="Decides the spec fields and the usual unit.">
                            <select className={inputCls} value={editing.trim_type_id}
                                onChange={e => {
                                    const t = types.find(x => String(x.id) === e.target.value);
                                    setEditing({ ...editing, trim_type_id: e.target.value, specs: {}, usage_uom: editing.has_movements ? editing.usage_uom : (t?.default_usage_uom || editing.usage_uom) });
                                }}>
                                {types.filter(t => t.is_active || String(t.id) === String(editing.trim_type_id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Brand *" hint='As written by the brand, e.g. "Coats".'><input className={inputCls} value={editing.brand} onChange={e => setEditing({ ...editing, brand: e.target.value })} autoFocus={!editing.copiedFrom} /></Field>
                            <Field label="Code *" hint='Brand code incl. shade, e.g. "1234".'><input className={inputCls} value={editing.code} onChange={e => setEditing({ ...editing, code: e.target.value })} autoFocus={!!editing.copiedFrom} /></Field>
                        </div>
                        <Field label="Description" hint='e.g. "Navy", "Epic TKT 120".'><input className={inputCls} value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} /></Field>
                        {editingType?.spec_fields?.length > 0 && (
                            <div className="grid grid-cols-2 gap-3">
                                {editingType.spec_fields.map(f => (
                                    <Field key={f.key} label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`}>
                                        <input className={inputCls} type={f.type === 'number' ? 'number' : 'text'} value={editing.specs?.[f.key] ?? ''}
                                            onChange={e => setEditing({ ...editing, specs: { ...editing.specs, [f.key]: e.target.value } })} />
                                    </Field>
                                ))}
                            </div>
                        )}
                        <div className="grid grid-cols-3 gap-3">
                            <Field label="Usage unit *" hint={editing.has_movements ? 'Locked: stock has moved.' : 'Unit for BOM and stock.'}>
                                <select className={inputCls} value={editing.usage_uom} disabled={editing.has_movements} onChange={e => setEditing({ ...editing, usage_uom: e.target.value })}>
                                    <option value="pcs">pieces</option><option value="m">metres</option>
                                </select>
                            </Field>
                            <Field label="Purchase unit *" hint={usageOnly ? `${editingType.name} is bought in ${UOM_LABEL[editing.usage_uom]} (Trim types).` : 'What the supplier sells it in.'}>
                                <select className={inputCls} value={usageOnly ? editing.usage_uom : (editing.purchase_uom || '')} disabled={usageOnly} onChange={e => { const unit = e.target.value; const fx = FIXED_UNITS[unit]; setEditing({ ...editing, purchase_uom: unit, ...(fx && fx.usage === editing.usage_uom ? { usage_per_purchase_uom: fx.factor } : {}) }); }}>
                                    {!editing.purchase_uom && <option value="">Pick</option>}
                                    {PURCHASE_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                                    {editing.purchase_uom && !isListedUnit(editing.purchase_uom) && <option value={editing.purchase_uom}>{editing.purchase_uom} (old spelling)</option>}
                                </select>
                            </Field>
                            <Field label={`${UOM_LABEL[editing.usage_uom]} per ${usageOnly ? editing.usage_uom : (editing.purchase_uom || 'unit')} *`} hint={usageOnly ? 'Always 1.' : FIXED_UNITS[editing.purchase_uom] ? 'Fixed for this unit.' : 'e.g. 5000 m per cone.'}>
                                <input className={inputCls} type="number" min="0" step="any" value={usageOnly ? 1 : editing.usage_per_purchase_uom} disabled={usageOnly || (Boolean(FIXED_UNITS[editing.purchase_uom]) && FIXED_UNITS[editing.purchase_uom].usage === editing.usage_uom)} onChange={e => setEditing({ ...editing, usage_per_purchase_uom: e.target.value })} />
                            </Field>
                        </div>
                        {(() => {
                            const pv = usageOnly ? {} : unitPreview(editing.purchase_uom, editing.usage_per_purchase_uom, editing.usage_uom);
                            const n = editing.id ? (dtm.byBase.get(String(editing.id)) || []).length : 0;
                            return (pv.text || pv.problem || n > 0) && <div className="-mt-1 space-y-1 text-xs">
                                {pv.text && <p className="text-slate-700 bg-slate-50 border border-slate-200 rounded px-2 py-1.5">→ {pv.text}</p>}
                                {pv.problem && <p className="flex items-center gap-1 font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1.5"><AlertTriangle size={13} /> {pv.problem}</p>}
                                {n > 0 && <p className="text-violet-900 bg-violet-50 border border-violet-200 rounded px-2 py-1.5">Its {n} DTM placeholder{n === 1 ? '' : 's'} follow{n === 1 ? 's' : ''} the purchase unit, conversion, GST and HSN. Requisitions and POs already made keep their unit.</p>}
                            </div>;
                        })()}
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="HSN code" hint="4, 6 or 8 digits — printed on purchase orders."><input className={inputCls} inputMode="numeric" value={editing.hsn_code ?? ''} onChange={e => setEditing({ ...editing, hsn_code: e.target.value })} /></Field>
                            <Field label="GST %" hint="Default GST on purchase orders. Rates: Setup → GST."><GstSelect className={inputCls} allowEmpty emptyLabel="Not set" value={editing.gst_pct ?? ''} onChange={v => setEditing({ ...editing, gst_pct: v })} /></Field>
                        </div>
                        {editing.is_dtm_quality && <Field label="Quality name *" hint="Starts the name of the real items, e.g. TKT 120 33445. Items already made keep their names."><input className={inputCls} maxLength={80} value={editing.dtm_name ?? ''} onChange={e => setEditing({ ...editing, dtm_name: e.target.value })} /></Field>}
                        {editing.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.is_active} onChange={e => setEditing({ ...editing, is_active: e.target.checked })} /> Active</label>}
                        {requestMode && <Field label="Note for the approver" hint="Why it's needed, e.g. new supplier, wrong unit on the PO."><textarea className={`${inputCls} min-h-[60px]`} value={editing.note || ''} onChange={e => setEditing({ ...editing, note: e.target.value })} /></Field>}
                        <ErrorBox text={formError} />
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setEditing(null)}>Cancel</SecondaryButton>
                            <PrimaryButton onClick={save} busy={saving} disabled={saving || !editing.brand.trim() || !editing.code.trim() || !editing.trim_type_id}>{requestMode ? <><Send size={14} /> Send for approval</> : 'Save'}</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            )}

            {familyItem && <SizeFamilyModal item={familyItem} onClose={() => setFamilyItem(null)} onChanged={load} />}
            {homeOf && <TypeHomeModal type={homeOf} locations={locations} onClose={() => setHomeOf(null)}
                onDone={() => { setHomeOf(null); load(); trimLocationsApi.locations().then(x => setLocations(x.data.locations)).catch(() => {}); }} />}
            {placesItem && <TrimItemPlaces itemId={placesItem} canEdit={locPerm?.edit} onClose={() => setPlacesItem('')} onChanged={load} />}
            {ledgerItem && <LedgerModal item={ledgerItem} canAdjust={perms.stock} onClose={() => setLedgerItem(null)} onChanged={load} />}
        </div>
    );
}

const REQ_STATUS = {
    SUBMITTED: { label: 'Waiting for approval', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    APPROVED: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
    REJECTED: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-300' },
    WITHDRAWN: { label: 'Withdrawn', cls: 'bg-slate-50 text-slate-500 border-slate-300' },
};
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// Waiting requests (approvers: approve / reject; the requester: withdraw) and those decided in the last 14 days.
function RequestsPanel({ requests, approver, onChanged }) {
    const [ask, setAsk] = useState(null);   // { id, label } — reject reason
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const act = async (id, action, why) => {
        setBusy(id); setError('');
        try { await mastersApi.trimItemRequestAction(id, action, why); setAsk(null); onChanged(); }
        catch (err) { setError(apiError(err, 'Failed.')); }
        finally { setBusy(null); }
    };
    const waiting = requests.filter(r => r.status === 'SUBMITTED').length;
    // Folded to one line when nothing waits (8 Dec 2026): decided requests filled the first screen and pushed the items down.
    const [shown, setShown] = useState(waiting > 0);
    useEffect(() => { if (waiting > 0) setShown(true); }, [waiting]);
    const labelOf = (r) => (r.kind === 'EDIT' ? r.item_label : `${r.proposed?.brand} · ${r.proposed?.code}`);
    if (!shown) return (
        <button type="button" onClick={() => setShown(true)} className="mb-3 w-full flex items-center gap-2 text-left text-sm bg-white border border-slate-200 rounded-xl px-4 py-2 hover:bg-slate-50">
            <ChevronRight size={15} className="text-slate-400" /><span className="font-black text-slate-800">Trim item requests</span>
            <span className="text-xs font-semibold text-slate-500">none waiting · {requests.length} decided in the last 14 days — show</span>
        </button>);
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden mb-4">
            <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-amber-50/60 border-b border-slate-200">
                <p className="font-black text-slate-800">Trim item requests</p>
                <span className="text-xs font-semibold text-slate-500">{approver ? 'From the store manager and the purchase manager — approve to put them in the master.' : 'Your requests — the merchandiser or factory admin approves them.'}</span>
                {!waiting && <button type="button" onClick={() => setShown(false)} className="ml-auto text-xs font-bold text-indigo-700 hover:underline">Hide</button>}
            </div>
            <ErrorBox text={error} />
            <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[820px]">
                    <thead className="text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <tr><th className="px-4 py-2">Request</th><th className="px-4 py-2">What</th><th className="px-4 py-2">Asked by</th><th className="px-4 py-2">Status</th><th className="px-4 py-2 w-48" /></tr>
                    </thead>
                    <tbody>
                        {requests.length === 0 && <tr><td colSpan={5} className="px-4 py-4 text-center text-slate-400">No requests waiting or decided in the last 14 days.</td></tr>}
                        {requests.map(r => (
                            <tr key={r.id} className="border-t border-slate-100 align-top">
                                <td className="px-4 py-2.5">
                                    <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${r.kind === 'NEW' ? 'bg-teal-100 text-teal-800' : 'bg-indigo-100 text-indigo-800'}`}>{r.kind === 'NEW' ? 'New item' : 'Change'}</span>
                                    <span className="block font-semibold text-slate-800 mt-1">{labelOf(r)}</span>
                                    {r.trim_type_name && <span className="block text-xs text-slate-500">{r.trim_type_name}</span>}
                                </td>
                                <td className="px-4 py-2.5 text-xs text-slate-700">
                                    <ul className="space-y-0.5">{(r.summary || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
                                    {r.note && <p className="mt-1 text-slate-500 italic">“{r.note}”</p>}
                                </td>
                                <td className="px-4 py-2.5 text-xs text-slate-600">{r.requested_by_name || '—'}<span className="block text-slate-400">{when(r.requested_at)}</span></td>
                                <td className="px-4 py-2.5 text-xs">
                                    <span className={`text-[11px] font-black px-2 py-0.5 rounded border ${REQ_STATUS[r.status].cls}`}>{REQ_STATUS[r.status].label}</span>
                                    {r.status !== 'SUBMITTED' && <span className="block mt-1 text-slate-500">{r.decided_by_name ? `${r.decided_by_name} · ` : ''}{when(r.decided_at)}</span>}
                                    {r.decision_reason && <span className="block mt-1 text-rose-700">{r.decision_reason}</span>}
                                </td>
                                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                    {r.status === 'SUBMITTED' && approver && <>
                                        <button type="button" disabled={busy === r.id} onClick={() => { if (window.confirm(`Approve ${r.kind === 'NEW' ? 'the new item' : 'the change to'} ${labelOf(r)}?`)) act(r.id, 'approve'); }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 size={13} /> Approve</button>
                                        <button type="button" disabled={busy === r.id} onClick={() => { setReason(''); setError(''); setAsk({ id: r.id, label: labelOf(r) }); }}
                                            className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"><XCircle size={13} /> Reject</button>
                                    </>}
                                    {r.status === 'SUBMITTED' && !approver && (
                                        <button type="button" disabled={busy === r.id} onClick={() => { if (window.confirm('Withdraw this request?')) act(r.id, 'withdraw'); }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Undo2 size={13} /> Withdraw</button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                    {requests.length > 0 && (
                        <tfoot><tr className="border-t border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                            <td className="px-4 py-2" colSpan={5}>Total {requests.length} · {waiting} waiting · {requests.filter(r => r.status === 'APPROVED').length} approved · {requests.filter(r => r.status === 'REJECTED').length} rejected · {requests.filter(r => r.status === 'WITHDRAWN').length} withdrawn (last 14 days)</td>
                        </tr></tfoot>
                    )}
                </table>
            </div>
            {ask && (
                <Modal title={`Reject the request for ${ask.label}`} onClose={() => setAsk(null)}>
                    <div className="space-y-3 w-[min(440px,85vw)]">
                        <Field label="Reason *" hint="The person who asked sees it."><textarea className={`${inputCls} min-h-[80px]`} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
                        <ErrorBox text={error} />
                        <div className="flex justify-end gap-2">
                            <SecondaryButton onClick={() => setAsk(null)}>Back</SecondaryButton>
                            <PrimaryButton onClick={() => act(ask.id, 'reject', reason.trim())} busy={busy === ask.id} disabled={busy === ask.id || !reason.trim()}>Reject</PrimaryButton>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

// Sizes of a size family (5 Dec 2026, migration 110). One row per size of the sizes master: link an existing item, make a new one
// (code suggested from the other sizes), or leave it empty. Saving recalculates the approved orders whose BOMs pick the family
// (their untouched kits are remade, started ones get a "BOM changed" notice).
function SizeFamilyModal({ item, onClose, onChanged }) {
    const [data, setData] = useState(null);
    const [rows, setRows] = useState({});      // size_id → { mode: 'none' | 'link' | 'new', item_id, code, description }
    const [makeFamily, setMakeFamily] = useState(false);
    const [reason, setReason] = useState('');
    const [allSizes, setAllSizes] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);

    const take = useCallback((d) => {
        setData(d);
        setMakeFamily(d.item.is_size_family);
        setRows(Object.fromEntries(d.sizes.map(s => [s.size_id, s.member
            ? { mode: 'link', item_id: s.member.id, code: '', description: '' }
            : { mode: 'none', item_id: '', code: s.suggested_code || '', description: `SIZE ${s.name}` }])));
    }, []);
    useEffect(() => {
        mastersApi.sizeFamily(item.id).then(res => take(res.data)).catch(err => setError(apiError(err, 'Failed to load the sizes.')));
    }, [item.id, take]);

    const set = (sid, patch) => setRows(r => ({ ...r, [sid]: { ...r[sid], ...patch } }));
    const usedElsewhere = (sid) => new Set(Object.entries(rows).filter(([k, r]) => k !== sid && r.mode === 'link' && r.item_id).map(([, r]) => r.item_id));
    const linked = data ? data.sizes.filter(s => rows[s.size_id]?.mode !== 'none') : [];
    const shownSizes = data ? data.sizes.filter(s => allSizes || s.member || s.guess || rows[s.size_id]?.mode !== 'none') : [];
    const changed = data && (makeFamily !== data.item.is_size_family || data.sizes.some(s => {
        const r = rows[s.size_id];
        return s.member ? !(r.mode === 'link' && r.item_id === s.member.id) : r.mode !== 'none';
    }));
    const bad = data ? data.sizes.find(s => { const r = rows[s.size_id]; return (r.mode === 'link' && !r.item_id) || (r.mode === 'new' && !r.code.trim()); }) : null;

    const save = async () => {
        setSaving(true); setError('');
        try {
            const body = makeFamily ? {
                is_size_family: true,
                links: data.sizes.filter(s => rows[s.size_id].mode === 'link').map(s => ({ size_id: s.size_id, trim_item_id: rows[s.size_id].item_id })),
                create: data.sizes.filter(s => rows[s.size_id].mode === 'new').map(s => ({ size_id: s.size_id, code: rows[s.size_id].code.trim(), description: rows[s.size_id].description.trim() })),
                reason: reason.trim() || undefined,
            } : { is_size_family: false, reason: reason.trim() || undefined };
            const res = await mastersApi.saveSizeFamily(item.id, body);
            setResult({ summary: res.data.summary, orders: res.data.orders || [] });
            take(res.data);
            setReason('');
            onChanged();
        } catch (err) {
            setError(apiError(err, 'Failed to save the sizes.'));
        } finally {
            setSaving(false);
        }
    };

    const it = data?.item;
    const u = it ? UOM_LABEL[it.usage_uom] : '';
    return (
        <Modal title={`${item.brand} · ${item.code} — sizes`} onClose={onClose}>
            <div className="space-y-4 w-[min(860px,90vw)]">
                {!data ? (error ? <ErrorBox text={error} /> : <Loading />) : (<>
                    <p className="text-sm text-slate-600">
                        A <b>size family</b> is the item the merchandiser picks on the BOM when the right item depends on the garment size (e.g. a size label).
                        Each order then asks for the family's item of each size it carries. The family itself is never bought or stocked.
                    </p>
                    {it.size_family_id ? (
                        <p className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">This is the size {it.size_name} item of {it.family_label} — open that family to change its sizes.</p>
                    ) : (
                        <label className={`flex items-start gap-2 text-sm rounded-lg border px-3 py-2 ${makeFamily ? 'border-violet-300 bg-violet-50' : 'border-slate-200'}`}>
                            <input type="checkbox" className="mt-0.5" checked={makeFamily} disabled={(!it.is_size_family && it.has_buying) || (it.is_size_family && data.boms.length > 0)}
                                onChange={e => setMakeFamily(e.target.checked)} />
                            <span><b>{it.brand} · {it.code}</b> is a size family ({it.trim_type_name}, counted in {u})
                                {!it.is_size_family && it.has_buying && <span className="block text-xs text-rose-700">It has stock, purchasing or issues, so it is a real item — make a new item for the family and link this one to it as a size.</span>}
                                {it.is_size_family && data.boms.length > 0 && <span className="block text-xs text-slate-500">Stays a family while a BOM picks it.</span>}
                            </span>
                        </label>
                    )}
                    {makeFamily && !it.size_family_id && (<>
                        <div className="flex items-center gap-3 text-sm">
                            <p className="font-bold text-slate-700">Item per size</p>
                            <span className="text-xs text-slate-500">Sizes from the sizes master. Only items of the same trim type, counted in {u}, can be linked.</span>
                            <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-slate-600"><input type="checkbox" checked={allSizes} onChange={e => setAllSizes(e.target.checked)} /> Show all sizes</label>
                        </div>
                        <div className="border border-slate-200 rounded-lg overflow-auto max-h-[46vh]">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                                    <tr><th className="px-3 py-2 w-16">Size</th><th className="px-3 py-2 w-44">Item</th><th className="px-3 py-2">Which</th><th className="px-3 py-2 text-right w-28">On hand</th></tr>
                                </thead>
                                <tbody>
                                    {shownSizes.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">No size items yet — tick "Show all sizes" to add them.</td></tr>}
                                    {shownSizes.map(s => {
                                        const r = rows[s.size_id];
                                        const used = usedElsewhere(s.size_id);
                                        return (
                                            <tr key={s.size_id} className="border-t border-slate-100 align-top">
                                                <td className="px-3 py-2 font-black text-slate-800">{s.name}</td>
                                                <td className="px-3 py-2">
                                                    <select className={inputCls} value={r.mode} aria-label={`Size ${s.name}: link, new or none`}
                                                        onChange={e => set(s.size_id, { mode: e.target.value, item_id: e.target.value === 'link' ? (s.member?.id || s.guess?.id || '') : r.item_id })}>
                                                        <option value="none">— none —</option><option value="link">Existing item</option><option value="new">New item</option>
                                                    </select>
                                                </td>
                                                <td className="px-3 py-2">
                                                    {r.mode === 'link' && (
                                                        <select className={inputCls} value={r.item_id} onChange={e => set(s.size_id, { item_id: e.target.value })} aria-label={`Item for size ${s.name}`}>
                                                            <option value="">— pick the item —</option>
                                                            {data.candidates.filter(c => !used.has(c.id)).map(c => <option key={c.id} value={c.id}>{c.label}{c.is_active ? '' : ' (inactive)'}</option>)}
                                                        </select>
                                                    )}
                                                    {r.mode === 'new' && (
                                                        <div className="grid grid-cols-2 gap-2">
                                                            <input className={inputCls} value={r.code} maxLength={80} onChange={e => set(s.size_id, { code: e.target.value })} placeholder="Code" aria-label={`Code of the new size ${s.name} item`} />
                                                            <input className={inputCls} value={r.description} maxLength={200} onChange={e => set(s.size_id, { description: e.target.value })} placeholder="Description" aria-label={`Description of the new size ${s.name} item`} />
                                                            <span className="col-span-2 text-[11px] text-slate-500">Made as {it.brand} · {r.code || '…'} with the family's type, units, HSN and GST. No stock until it is received.</span>
                                                        </div>
                                                    )}
                                                    {r.mode === 'none' && s.guess && (
                                                        <span className="text-xs text-slate-500">Looks like <b>{s.guess.label}</b> — <button type="button" className="font-bold text-indigo-700 hover:underline" onClick={() => set(s.size_id, { mode: 'link', item_id: s.guess.id })}>link it</button></span>
                                                    )}
                                                    {r.mode === 'none' && !s.guess && <span className="text-xs text-slate-400">Orders with size {s.name} can't be planned on a BOM that picks this family.</span>}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">{s.member && r.mode === 'link' && r.item_id === s.member.id ? `${fmtQty(s.member.on_hand)} ${u}` : '—'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot className="sticky bottom-0 bg-slate-50 border-t-2 border-slate-200 text-xs font-bold text-slate-600">
                                    <tr><td colSpan={3} className="px-3 py-2">Total · {linked.length} size{linked.length === 1 ? '' : 's'} with an item ({linked.map(s => s.name).join(' ') || '—'}) of {data.sizes.length} in the sizes master</td>
                                        <td className="px-3 py-2 text-right tabular-nums">{fmtQty(data.sizes.reduce((a, s) => a + (s.member && rows[s.size_id]?.item_id === s.member.id && rows[s.size_id]?.mode === 'link' ? Number(s.member.on_hand) : 0), 0))} {u}</td></tr>
                                </tfoot>
                            </table>
                        </div>
                    </>)}
                    {(data.boms.length > 0 || data.orders.length > 0) && (
                        <div className="text-xs text-slate-600 border border-slate-200 rounded-lg px-3 py-2 space-y-1">
                            {data.boms.length > 0 && <p><b>On {data.boms.length} BOM{data.boms.length === 1 ? '' : 's'}:</b> {data.boms.map(b => `${b.style_code} v${b.version_no}${b.status === 'APPROVED' ? '' : ` (${b.status.toLowerCase()})`}`).join(', ')}</p>}
                            {data.orders.length > 0 && <p className="text-amber-800"><b>Saving recalculates {data.orders.length} approved order{data.orders.length === 1 ? '' : 's'}:</b> {data.orders.join(', ')} — trim orders not started are remade; started ones get a "BOM changed" notice.</p>}
                        </div>
                    )}
                    {result && (
                        <div className="text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2">
                            <p className="font-bold flex items-center gap-1"><CheckCircle2 size={14} /> Saved</p>
                            <ul className="list-disc ml-5 text-xs">{result.summary.map((x, i) => <li key={i}>{x}</li>)}</ul>
                            {result.orders.map(o => <p key={o.order_no} className="text-xs mt-1">{o.order_no}: {o.changed} requirement total{o.changed === 1 ? '' : 's'} changed{o.kits_remade.length ? `; trim orders remade ${o.kits_remade.join(', ')}` : ''}{o.kits_flagged.length ? `; flagged ${o.kits_flagged.join(', ')}` : ''}</p>)}
                        </div>
                    )}
                    {!it.size_family_id && <Field label="Reason (optional)" hint="Kept on the recalculated orders' history."><input className={inputCls} value={reason} maxLength={300} onChange={e => setReason(e.target.value)} /></Field>}
                    <ErrorBox text={error} />
                    {bad && <p className="text-xs font-semibold text-amber-700">Size {bad.name}: {rows[bad.size_id].mode === 'link' ? 'pick the item' : 'give the new item a code'}.</p>}
                    <div className="flex justify-end gap-2">
                        <SecondaryButton onClick={onClose}>Close</SecondaryButton>
                        {!it.size_family_id && <PrimaryButton onClick={save} busy={saving} disabled={saving || !changed || Boolean(bad)}>Save</PrimaryButton>}
                    </div>
                </>)}
            </div>
        </Modal>
    );
}

const KIND_STYLE = {
    OPENING: 'bg-indigo-50 text-indigo-700', GRN: 'bg-emerald-50 text-emerald-700', ISSUE: 'bg-amber-50 text-amber-700',
    RETURN: 'bg-sky-50 text-sky-700', ADJUSTMENT: 'bg-slate-100 text-slate-700',
};

function LedgerModal({ item, canAdjust, onClose, onChanged }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [adj, setAdj] = useState({ direction: '-', quantity: '', reason: '' });
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => {
        mastersApi.trimItemLedger(item.id).then(res => setData(res.data)).catch(err => setError(apiError(err, 'Failed to load history.')));
    }, [item.id]);
    useEffect(() => { load(); }, [load]);

    const saveAdjustment = async () => {
        setSaving(true); setError('');
        try {
            await mastersApi.postAdjustment({ trim_item_id: item.id, quantity: Number(`${adj.direction}${adj.quantity}`), reason: adj.reason });
            setAdj({ direction: '-', quantity: '', reason: '' });
            load(); onChanged();
        } catch (err) {
            setError(apiError(err, 'Failed to post the adjustment.'));
        } finally {
            setSaving(false);
        }
    };

    const unit = UOM_LABEL[item.usage_uom];
    return (
        <Modal title={`${item.brand} · ${item.code} — stock history`} onClose={onClose}>
            <div className="space-y-4 w-[min(760px,88vw)]">
                {data && <p className="text-sm text-slate-600">On hand: <span className="font-black text-slate-900">{fmtQty(data.item.on_hand)} {unit}</span>
                    {!item.is_dtm_quality && <Link to={`/v3/planning/position/TRIM/${item.id}`} className="ml-3 text-xs font-semibold text-indigo-700 hover:underline">Orders needing it · allocate →</Link>}</p>}
                {canAdjust && data?.movements?.length > 0 && (
                    <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                        <p className="text-xs font-bold text-slate-600">Adjustment (count correction, damage …)</p>
                        {data.item.allocated > 0 && <p className="text-xs text-amber-900">{fmtQty(data.item.allocated)} {unit} allocated to orders, <b>{fmtQty(Math.max(0, Number(data.item.on_hand) - data.item.allocated))} {unit} free</b>. A reduction can't take allocated stock — release it from the order (Order BOM) first.</p>}
                        <div className="flex flex-wrap items-center gap-2">
                            <select className={`${inputCls} w-28`} value={adj.direction} onChange={e => setAdj({ ...adj, direction: e.target.value })} aria-label="Add or reduce">
                                <option value="-">Reduce</option><option value="">Add</option>
                            </select>
                            <input className={`${inputCls} w-32`} type="number" min="0" step="any" placeholder={`qty (${unit})`} value={adj.quantity} onChange={e => setAdj({ ...adj, quantity: e.target.value })} />
                            <input className={`${inputCls} flex-1 min-w-[180px]`} placeholder="Reason (required)" value={adj.reason} onChange={e => setAdj({ ...adj, reason: e.target.value })} />
                            <PrimaryButton onClick={saveAdjustment} busy={saving} disabled={saving || !(Number(adj.quantity) > 0) || !adj.reason.trim()}>Post</PrimaryButton>
                        </div>
                    </div>
                )}
                <ErrorBox text={error} />
                {!data ? <Loading /> : data.movements.length === 0 ? (
                    <p className="text-sm text-slate-400 py-4 text-center">No movements yet. Enter the opening stock first.</p>
                ) : (
                    <div className="max-h-[50vh] overflow-y-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider sticky top-0">
                                <tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Kind</th><th className="px-3 py-2 text-right">Change</th><th className="px-3 py-2 text-right">Balance</th><th className="px-3 py-2">Reason · by</th></tr>
                            </thead>
                            <tbody>
                                {data.movements.map(m => (
                                    <tr key={m.id} className="border-t border-slate-100">
                                        <td className="px-3 py-2 text-xs text-slate-500 whitespace-nowrap">{new Date(m.created_at).toLocaleString()}</td>
                                        <td className="px-3 py-2"><span className={`text-[11px] font-bold px-2 py-0.5 rounded ${KIND_STYLE[m.kind]}`}>{m.kind}</span></td>
                                        <td className={`px-3 py-2 text-right tabular-nums font-semibold ${Number(m.quantity) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{Number(m.quantity) > 0 ? '+' : ''}{fmtQty(m.quantity)}</td>
                                        <td className="px-3 py-2 text-right tabular-nums">{fmtQty(m.balance_after)}</td>
                                        <td className="px-3 py-2 text-xs text-slate-600">{m.reason || '—'}{m.user_name ? ` · ${m.user_name}` : ''}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </Modal>
    );
}

// A DTM quality's placeholders (8 Dec 2026) — read only: no stock or price (owner, 2 Dec 2026: they stay as hidden rows). Each is
// the quality in one fabric's colour until a real item is matched (the supplier code on a PO, or the store's in-house link).
function PlaceholderTable({ list, base, hits }) {
    const differs = (p) => p.purchase_uom !== base.purchase_uom || Number(p.usage_per_purchase_uom) !== Number(base.usage_per_purchase_uom);
    const gst = (x) => (x.gst_pct == null || x.gst_pct === '' ? null : Number(x.gst_pct));
    const matched = list.filter(p => p.dtm_matched_item_id).length;
    const drifted = list.filter(p => differs(p) || gst(p) !== gst(base) || (p.hsn_code || null) !== (base.hsn_code || null)).length;
    return (
        <div className="bg-white border border-violet-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
                <thead className="text-[10px] font-bold uppercase tracking-wider text-violet-800 bg-violet-50"><tr>
                    <th className="px-2 py-1.5 text-left">Placeholder</th><th className="px-2 py-1.5 text-left">Colour of (fabric)</th><th className="px-2 py-1.5 text-left">Buys as</th>
                    <th className="px-2 py-1.5 text-left">GST · HSN</th><th className="px-2 py-1.5 text-left">Matched real item</th><th className="px-2 py-1.5 text-left">Status</th></tr></thead>
                <tbody>{list.map(p => (
                    <tr key={p.id} className={`border-t border-slate-100 ${hits.has(String(p.id)) ? 'bg-yellow-50' : ''}`}>
                        <td className="px-2 py-1.5 font-semibold text-slate-800 whitespace-nowrap">{p.code}</td>
                        <td className="px-2 py-1.5 text-slate-600">{p.dtm_reference || '—'}</td>
                        <td className={`px-2 py-1.5 whitespace-nowrap ${differs(p) ? 'font-semibold text-amber-800' : 'text-slate-600'}`}>{unitsText(p)}{differs(p) && <AlertTriangle size={11} className="inline ml-1" />}</td>
                        <td className={`px-2 py-1.5 whitespace-nowrap ${gst(p) !== gst(base) || (p.hsn_code || null) !== (base.hsn_code || null) ? 'font-semibold text-amber-800' : 'text-slate-600'}`}>{gst(p) != null ? `${gst(p)}%` : '—'}{p.hsn_code ? ` · ${p.hsn_code}` : ''}</td>
                        <td className="px-2 py-1.5">{p.dtm_matched_item_id ? <span className="inline-flex items-center gap-1 font-semibold text-violet-800"><Link2 size={11} /> {p.dtm_matched_label || `#${p.dtm_matched_item_id}`}{p.dtm_match_source ? <span className="font-normal text-slate-500"> · via {p.dtm_match_source === 'PO' ? 'PO supplier code' : p.dtm_match_source.toLowerCase().replace(/_/g, ' ')}</span> : null}</span> : <span className="text-slate-400">not matched yet</span>}</td>
                        <td className="px-2 py-1.5">{p.is_active ? 'active' : <span className="text-rose-700">inactive</span>}</td>
                    </tr>))}</tbody>
                <tfoot className="border-t-2 border-violet-200 bg-violet-50/60 font-bold text-violet-900"><tr><td className="px-2 py-1.5" colSpan={6}>{list.length} placeholder(s) · {matched} matched · {list.length - matched} not matched{drifted ? <span className="text-amber-800"> · {drifted} buy differently from the quality</span> : ''} — read only: no stock or price on placeholders</td></tr></tfoot>
            </table>
        </div>
    );
}
