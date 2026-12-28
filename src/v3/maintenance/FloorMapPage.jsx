// Machine floor map (28 Dec 2026, migration 137; owner: "can we build map or visualise live floor layout with machines" →
// "yes sewing machines are 2 sides, add 2 floors, build phase 1 and 2"). Every machine in its seat — floor → area → side A /
// side B facing each other across the line — coloured by where it stands now: down (minutes, mechanic), repaired (the line
// confirms), PM service on, broken needle open, PM overdue / due soon, idle, working. Live: re-reads on every maintenance
// change (3.0 live signal) and every 5 minutes; the minutes tick on screen. Full screen for the maintenance desk TV.
// Tab "Floors & areas": the desk sets up floors and areas (sewing line 2 sides / section 1 side, its production line, seats).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Maximize2, Minimize2, MapPin, Plus, Pencil, X } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import { PageHeader, PrimaryButton, SecondaryButton, ErrorBox, Loading, Field, inputCls } from '../components/ui';
import Modal from '../../shared/Modal';
import { useV3Live } from '../live';
import { Chip, JOB_STATUS, MACHINE_STATUS, since, fmtTime } from './maintenanceShared';

// Where a machine stands — tile colour + the word on it (never colour alone).
export const STATE = {
    DOWN: { label: 'Down', tile: 'bg-rose-600 border-rose-700 text-white', dot: 'bg-rose-600' },
    REPAIRED: { label: 'Repaired — line to confirm', short: 'Confirm', tile: 'bg-sky-100 border-sky-500 text-sky-950', dot: 'bg-sky-400' },
    SERVICE: { label: 'PM service on', short: 'Service', tile: 'bg-indigo-100 border-indigo-500 text-indigo-950', dot: 'bg-indigo-400' },
    NEEDLE: { label: 'Broken needle open', short: 'Needle', tile: 'bg-fuchsia-100 border-fuchsia-500 text-fuchsia-950', dot: 'bg-fuchsia-400' },
    PM_OVERDUE: { label: 'PM overdue', short: 'PM late', tile: 'bg-amber-200 border-amber-500 text-amber-950', dot: 'bg-amber-400' },
    PM_DUE: { label: 'PM due soon', short: 'PM due', tile: 'bg-amber-50 border-amber-300 text-amber-900', dot: 'bg-amber-200' },
    IDLE: { label: 'Idle', short: 'Idle', tile: 'bg-slate-100 border-slate-300 text-slate-500', dot: 'bg-slate-300' },
    WORKING: { label: 'Working', short: '', tile: 'bg-emerald-50 border-emerald-300 text-emerald-950', dot: 'bg-emerald-300' },
};
export const seatText = (sides, side, no) => `${sides === 2 ? `${side}-` : ''}${String(no).padStart(2, '0')}`;
const shortNo = (no) => (no && no.length > 6 ? no.slice(-4) : no);
// compact "down for" on a tile: 47m, 2h05, 3d
const compact = (t) => { const n = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return n < 60 ? `${n}m` : n < 1440 ? `${Math.floor(n / 60)}h${String(n % 60).padStart(2, '0')}` : `${Math.floor(n / 1440)}d`; };
const tileWord = (m) => (m.state === 'DOWN' ? (m.job ? `for ${compact(m.job.reported_at)}` : '') : STATE[m.state]?.short || '');

function Tile({ m, onPick, picked }) {
    const s = STATE[m.state] || STATE.WORKING;
    return (
        <button type="button" onClick={() => onPick(m)} title={`${m.machine_no} · ${m.name}${m.type_code ? ` · ${m.type_code}` : ''} · seat ${m.seat} — ${s.label}`}
            className={`w-[66px] h-[58px] shrink-0 rounded-md border text-left px-1 py-0.5 leading-tight overflow-hidden ${s.tile} ${picked ? 'ring-2 ring-offset-1 ring-indigo-600' : 'hover:ring-2 hover:ring-indigo-300'}`}>
            <span className="flex justify-between text-[9px] opacity-75"><span>{String(m.seat_no).padStart(2, '0')}</span>{m.state === 'DOWN' ? <span className="font-black opacity-100">DOWN</span> : <span className="tabular-nums">{shortNo(m.machine_no)}</span>}</span>
            <span className="block text-[11px] font-bold truncate">{m.type_code || m.name}</span>
            <span className="block text-[10px] font-semibold truncate">{tileWord(m)}</span>
        </button>
    );
}
const EmptySeat = ({ no }) => <div className="w-[66px] h-[58px] shrink-0 rounded-md border border-dashed border-slate-300 text-[9px] text-slate-400 px-1 py-0.5" title="Empty seat">{String(no).padStart(2, '0')}</div>;

function Area({ a, onPick, pickedId, only }) {
    const width = Math.max(a.seats_per_side || 0, ...a.machines.map(m => m.seat_no), 1);
    const sides = a.sides === 2 ? ['A', 'B'] : ['A'];
    const row = (side) => {
        const at = new Map(a.machines.filter(m => m.seat_side === side).map(m => [m.seat_no, m]));
        return (
            <div className="flex items-center gap-1">
                {a.sides === 2 && <span className="w-5 shrink-0 text-xs font-black text-slate-400">{side}</span>}
                {Array.from({ length: width }, (_, i) => i + 1).map(no => {
                    const m = at.get(no);
                    if (!m) return <EmptySeat key={no} no={no} />;
                    if (only && m.state !== only) return <div key={no} className="opacity-20"><Tile m={m} onPick={onPick} /></div>;
                    return <Tile key={no} m={m} onPick={onPick} picked={pickedId === m.id} />;
                })}
            </div>
        );
    };
    const c = a.counts;
    const bad = ['DOWN', 'REPAIRED', 'SERVICE', 'NEEDLE', 'PM_OVERDUE', 'PM_DUE', 'IDLE'].filter(k => c[k]);
    return (
        <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
                <h3 className="font-bold text-slate-900">{a.name}</h3>
                <span className="text-xs text-slate-500">{[a.line_name && `line ${a.line_name}`, a.kind === 'LINE' ? 'sewing line' : 'section', a.sides === 2 ? '2 sides' : '1 side', a.seats_per_side && `${a.seats_per_side} seats a side`].filter(Boolean).join(' · ')}</span>
                <span className="text-xs text-slate-700 ml-auto">{c.machines} machine(s){bad.map(k => <span key={k}> · <span className="font-semibold">{c[k]} {STATE[k].label.toLowerCase()}</span></span>)}</span>
            </div>
            {a.machines.length === 0 && !a.seats_per_side ? <p className="text-sm text-slate-400">No machines placed here yet.</p> : (
                <div className="overflow-x-auto pb-1 space-y-1">
                    {row('A')}
                    {sides.length === 2 && <div className="ml-6 h-3 rounded bg-slate-100 text-[9px] text-slate-400 leading-3 px-2" style={{ width: width * 70 - 4 }}>work table</div>}
                    {sides.length === 2 && row('B')}
                </div>
            )}
        </div>
    );
}

function Details({ m, onClose }) {
    if (!m) return null;
    const s = STATE[m.state];
    return (
        <aside className="fixed right-4 top-20 z-30 w-[22rem] max-h-[80vh] overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-xl p-4 text-sm">
            <div className="flex items-start justify-between gap-2">
                <div><p className="font-bold text-slate-900">{m.machine_no}</p><p className="text-slate-700">{m.name}</p></div>
                <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <p className="mt-1 text-xs text-slate-600">{[m.type_code && `${m.type_code}${m.type_name ? ` (${m.type_name})` : ''}`, m.area && `${m.area} ${m.seat || ''}`].filter(Boolean).join(' · ')}</p>
            <p className="mt-2 flex items-center gap-2"><span className={`inline-block w-3 h-3 rounded-sm ${s.dot}`} /> <span className="font-semibold">{s.label}</span> <Chip map={MACHINE_STATUS} value={m.status} /></p>
            {m.job && (
                <div className="mt-3 border-t border-slate-100 pt-2">
                    <p className="flex items-center justify-between"><Link className="font-semibold text-indigo-700 hover:underline" to={`/v3/maintenance/jobs/${m.job.id}`}>{m.job.job_no}</Link><Chip map={JOB_STATUS} value={m.job.status} /></p>
                    <p className="text-slate-700">{m.job.problem}</p>
                    <p className="text-xs text-slate-500">reported {fmtTime(m.job.reported_at)} · down for {since(m.job.reported_at)} · {m.job.assigned_to || 'no mechanic yet'}</p>
                </div>
            )}
            {m.pm && (
                <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">Preventive maintenance: {m.pm.schedule_name}</p>
                    <p>{m.pm.service_in_progress ? `Service ${m.pm.service_in_progress} on now` : m.pm.due_date ? `due ${m.pm.due_date}${m.pm.days_over > 0 ? ` — ${m.pm.days_over} day(s) over` : ''}` : 'not started'}{m.pm.planned_date ? ` · planned ${m.pm.planned_date}${m.pm.planned_mechanic ? `, ${m.pm.planned_mechanic}` : ''}` : ''}</p>
                </div>
            )}
            {m.broken_needle && <p className="mt-3 border-t border-slate-100 pt-2 text-xs"><Link className="font-semibold text-fuchsia-700 hover:underline" to={`/v3/maintenance/broken-needles/${m.broken_needle.id}`}>{m.broken_needle.bn_no}</Link> broken needle still open</p>}
            <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">Checked on the floor {m.floor_checked_at ? fmtTime(m.floor_checked_at) : 'not yet'}</p>
            <div className="mt-3 flex gap-2"><Link to={`/v3/maintenance/machines/${m.id}`} className="text-xs font-semibold text-indigo-700 border border-indigo-200 rounded-lg px-2.5 py-1.5 hover:bg-indigo-50">Machine page</Link></div>
        </aside>
    );
}

function Legend({ totals, only, setOnly }) {
    return (
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
            {Object.entries(STATE).map(([k, s]) => (
                <button key={k} type="button" onClick={() => setOnly(only === k ? '' : k)} aria-pressed={only === k}
                    className={`inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg border ${only === k ? 'border-indigo-500 bg-indigo-50 font-semibold' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
                    <span className={`inline-block w-3 h-3 rounded-sm ${s.dot}`} /> {s.label} <span className="tabular-nums font-bold">{totals?.[k] ?? 0}</span>
                </button>
            ))}
            {only && <button type="button" className="text-xs text-indigo-700 hover:underline" onClick={() => setOnly('')}>show all</button>}
        </div>
    );
}

const COLS = ['DOWN', 'REPAIRED', 'SERVICE', 'NEEDLE', 'PM_OVERDUE', 'PM_DUE', 'IDLE', 'WORKING'];
function ByArea({ data }) {
    const rows = data.floors.flatMap(f => f.areas.map(a => ({ floor: f.name, ...a })));
    const t = data.totals;
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto mt-6">
            <table className="w-full text-sm min-w-[1000px]">
                <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                    <tr><th className="px-3 py-2.5">Floor</th><th className="px-3 py-2.5">Area</th><th className="px-3 py-2.5">Line</th><th className="px-3 py-2.5 text-right">Machines</th>
                        {COLS.map(k => <th key={k} className="px-2 py-2.5 text-right">{STATE[k].short || STATE[k].label}</th>)}</tr>
                </thead>
                <tbody>
                    {rows.map(a => (
                        <tr key={a.id} className="border-t border-slate-100">
                            <td className="px-3 py-2 text-slate-600">{a.floor}</td><td className="px-3 py-2 font-semibold">{a.name}</td><td className="px-3 py-2 text-slate-600">{a.line_name || '—'}</td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">{a.counts.machines}</td>
                            {COLS.map(k => <td key={k} className={`px-2 py-2 text-right tabular-nums ${a.counts[k] && k !== 'WORKING' ? 'font-bold text-slate-900' : 'text-slate-400'}`}>{a.counts[k] || '—'}</td>)}
                        </tr>
                    ))}
                    <tr className="border-t border-slate-100 bg-amber-50/40">
                        <td className="px-3 py-2 text-slate-600" colSpan={3}>Not placed yet</td><td className="px-3 py-2 text-right tabular-nums font-semibold">{t.unplaced}</td>
                        {COLS.map(k => { const n = data.unplaced.filter(m => m.state === k).length; return <td key={k} className={`px-2 py-2 text-right tabular-nums ${n && k !== 'WORKING' ? 'font-bold' : 'text-slate-400'}`}>{n || '—'}</td>; })}
                    </tr>
                </tbody>
                <tfoot className="bg-slate-50 font-semibold border-t border-slate-200">
                    <tr><td className="px-3 py-2" colSpan={3}>Total · {t.placed} placed, {t.unplaced} not placed</td><td className="px-3 py-2 text-right tabular-nums">{t.machines}</td>
                        {COLS.map(k => <td key={k} className="px-2 py-2 text-right tabular-nums">{t[k] || '—'}</td>)}</tr>
                </tfoot>
            </table>
        </div>
    );
}

function Unplaced({ data, canPlace }) {
    const [open, setOpen] = useState(false);
    if (!data.unplaced.length) return null;
    return (
        <div className="mt-6 bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-3">
                <p className="font-semibold text-amber-900">{data.unplaced.length} machine(s) not placed yet</p>
                <p className="text-xs text-amber-800">{data.unplaced_by_area.map(g => `${g.area} ${g.machines}`).join(' · ')}</p>
                <span className="ml-auto flex gap-2">
                    <SecondaryButton onClick={() => setOpen(o => !o)}>{open ? 'Hide the list' : 'Show the list'}</SecondaryButton>
                    {canPlace && <Link to="/v3/maintenance/floor/place" className="inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 px-3 py-2 rounded-lg"><MapPin size={14} /> Place machines</Link>}
                </span>
            </div>
            {open && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {data.unplaced.map(m => <Link key={m.id} to={`/v3/maintenance/machines/${m.id}`} className={`text-xs px-2 py-1 rounded border ${STATE[m.state].tile}`} title={`${m.machine_no} · ${m.name} · ${STATE[m.state].label}`}>{m.machine_no} · {m.type_code || m.name}{m.area ? ` · ${m.area}` : ''}</Link>)}
                </div>
            )}
        </div>
    );
}

// ── Floors & areas (the desk's setup) ──
function AreaForm({ area, floors, lines, onClose, onSaved }) {
    const [f, setF] = useState(() => ({ floor_id: area?.floor_id || floors.find(x => x.is_active)?.id || '', name: area?.name || '', kind: area?.kind || 'LINE', sides: area?.sides || 2,
        seats_per_side: area?.seats_per_side || '', line_id: area?.line_id || '', sort_order: area?.sort_order || 1, notes: area?.notes || '', is_active: area ? area.is_active : true }));
    const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    const save = async () => {
        setBusy(true); setError('');
        try { await maintenanceApi.saveArea(area?.id, { ...f, sides: Number(f.sides), sort_order: Number(f.sort_order) || 1 }); onSaved(); }
        catch (err) { setError(apiError(err, 'Could not save the area.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={area ? `Area ${area.name}` : 'Add an area'} onClose={onClose}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-[min(40rem,92vw)]">
                <Field label="Floor"><select className={inputCls} value={f.floor_id} onChange={set('floor_id')}>{floors.filter(x => x.is_active || x.id === f.floor_id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
                <Field label="Name"><input className={inputCls} value={f.name} onChange={set('name')} placeholder="e.g. LINE-1 or FINISHING" /></Field>
                <Field label="Kind"><select className={inputCls} value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value, sides: e.target.value === 'LINE' ? 2 : 1 }))}><option value="LINE">Sewing line</option><option value="SECTION">Section (cutting, preparatory, finishing …)</option></select></Field>
                <Field label="Sides" hint="A sewing line: machines on side A and side B, facing each other"><select className={inputCls} value={f.sides} onChange={set('sides')}><option value={2}>2 sides — A and B</option><option value={1}>1 side</option></select></Field>
                <Field label="Seats a side" hint="Empty seats show on the map; leave blank to show only the seats used"><input className={inputCls} inputMode="numeric" value={f.seats_per_side} onChange={set('seats_per_side')} /></Field>
                <Field label="Production line" hint="Optional: the line this area is"><select className={inputCls} value={f.line_id} onChange={set('line_id')}><option value="">— none —</option>{lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
                <Field label="Order on the floor"><input className={inputCls} inputMode="numeric" value={f.sort_order} onChange={set('sort_order')} /></Field>
                <Field label="Notes"><input className={inputCls} value={f.notes} onChange={set('notes')} /></Field>
                {area && <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={set('is_active')} /> In use (an area with machines in its seats can't be closed)</label>}
                <div className="sm:col-span-2"><ErrorBox text={error} /></div>
                <div className="sm:col-span-2 flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={!f.name.trim() || !f.floor_id} onClick={save}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}
function FloorForm({ floor, onClose, onSaved }) {
    const [f, setF] = useState(() => ({ name: floor?.name || '', sort_order: floor?.sort_order || 1, is_active: floor ? floor.is_active : true }));
    const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const save = async () => {
        setBusy(true); setError('');
        try { await maintenanceApi.saveFloor(floor?.id, { ...f, sort_order: Number(f.sort_order) || 1 }); onSaved(); }
        catch (err) { setError(apiError(err, 'Could not save the floor.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={floor ? `Floor ${floor.name}` : 'Add a floor'} onClose={onClose}>
            <div className="space-y-3 w-[min(26rem,92vw)]">
                <Field label="Name"><input className={inputCls} value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} placeholder="e.g. Ground floor" /></Field>
                <Field label="Order"><input className={inputCls} inputMode="numeric" value={f.sort_order} onChange={e => setF(x => ({ ...x, sort_order: e.target.value }))} /></Field>
                {floor && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={e => setF(x => ({ ...x, is_active: e.target.checked }))} /> In use</label>}
                <ErrorBox text={error} />
                <div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton><PrimaryButton busy={busy} disabled={!f.name.trim()} onClick={save}>Save</PrimaryButton></div>
            </div>
        </Modal>
    );
}
function Setup({ reloadMap }) {
    const [d, setD] = useState(null); const [error, setError] = useState('');
    const [editArea, setEditArea] = useState(null); const [editFloor, setEditFloor] = useState(null);
    const load = useCallback(() => maintenanceApi.floorAreas().then(r => setD(r.data)).catch(err => setError(apiError(err, 'Failed to load floors and areas.'))), []);
    useEffect(() => { load(); }, [load]);
    if (!d) return error ? <ErrorBox text={error} /> : <Loading />;
    const floorName = Object.fromEntries(d.floors.map(f => [f.id, f.name]));
    const areas = [...d.areas].sort((a, b) => (d.floors.findIndex(f => f.id === a.floor_id) - d.floors.findIndex(f => f.id === b.floor_id)) || a.sort_order - b.sort_order);
    const saved = () => { setEditArea(null); setEditFloor(null); load(); reloadMap(); };
    return (
        <div className="space-y-6">
            <ErrorBox text={error} />
            <section>
                <div className="flex items-center justify-between mb-2"><h2 className="font-bold text-slate-800">Floors</h2>{d.can.setup && <SecondaryButton onClick={() => setEditFloor({})}><Plus size={14} /> Add floor</SecondaryButton>}</div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2.5">Order</th><th className="px-3 py-2.5">Floor</th><th className="px-3 py-2.5 text-right">Areas</th><th className="px-3 py-2.5 text-right">Machines placed</th><th className="px-3 py-2.5">In use</th><th className="px-3 py-2.5" /></tr></thead>
                        <tbody>{d.floors.map(f => { const fa = d.areas.filter(a => a.floor_id === f.id); return (
                            <tr key={f.id} className="border-t border-slate-100"><td className="px-3 py-2 tabular-nums">{f.sort_order}</td><td className="px-3 py-2 font-semibold">{f.name}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{fa.filter(a => a.is_active).length}</td><td className="px-3 py-2 text-right tabular-nums">{fa.reduce((s, a) => s + a.machines, 0)}</td>
                                <td className="px-3 py-2">{f.is_active ? 'yes' : 'closed'}</td>
                                <td className="px-3 py-2 text-right">{d.can.setup && <button type="button" className="text-indigo-700 hover:underline inline-flex items-center gap-1" onClick={() => setEditFloor(f)}><Pencil size={13} /> Edit</button>}</td></tr>); })}</tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={2}>{d.floors.length} floor(s)</td><td className="px-3 py-2 text-right tabular-nums">{d.areas.filter(a => a.is_active).length}</td><td className="px-3 py-2 text-right tabular-nums">{d.areas.reduce((s, a) => s + a.machines, 0)}</td><td colSpan={2} /></tr></tfoot>
                    </table>
                </div>
            </section>
            <section>
                <div className="flex items-center justify-between mb-2"><h2 className="font-bold text-slate-800">Areas</h2>{d.can.setup && <PrimaryButton onClick={() => setEditArea({})}><Plus size={14} /> Add area</PrimaryButton>}</div>
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[900px]">
                        <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase tracking-wider"><tr><th className="px-3 py-2.5">Floor</th><th className="px-3 py-2.5 text-right">Order</th><th className="px-3 py-2.5">Area</th><th className="px-3 py-2.5">Kind</th><th className="px-3 py-2.5">Sides</th><th className="px-3 py-2.5 text-right">Seats a side</th><th className="px-3 py-2.5">Production line</th><th className="px-3 py-2.5 text-right">Machines</th><th className="px-3 py-2.5">In use</th><th className="px-3 py-2.5" /></tr></thead>
                        <tbody>
                            {areas.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">No areas yet — add each sewing line and section, then walk the floor with Place machines.</td></tr>}
                            {areas.map(a => (
                                <tr key={a.id} className={`border-t border-slate-100 ${a.is_active ? '' : 'text-slate-400'}`}>
                                    <td className="px-3 py-2">{floorName[a.floor_id]}</td><td className="px-3 py-2 text-right tabular-nums">{a.sort_order}</td><td className="px-3 py-2 font-semibold">{a.name}</td>
                                    <td className="px-3 py-2">{a.kind === 'LINE' ? 'Sewing line' : 'Section'}</td><td className="px-3 py-2">{a.sides === 2 ? 'A and B' : 'one'}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{a.seats_per_side || '—'}</td><td className="px-3 py-2">{a.line_name || '—'}</td><td className="px-3 py-2 text-right tabular-nums">{a.machines}</td>
                                    <td className="px-3 py-2">{a.is_active ? 'yes' : 'closed'}</td>
                                    <td className="px-3 py-2 text-right">{d.can.setup && <button type="button" className="text-indigo-700 hover:underline inline-flex items-center gap-1" onClick={() => setEditArea(a)}><Pencil size={13} /> Edit</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold border-t border-slate-200"><tr><td className="px-3 py-2" colSpan={5}>{areas.filter(a => a.is_active).length} area(s) in use</td><td className="px-3 py-2 text-right tabular-nums">{areas.reduce((s, a) => s + (a.is_active ? (a.seats_per_side || 0) * a.sides : 0), 0) || '—'}</td><td className="px-3 py-2 text-xs text-slate-500">seats set on the lines</td><td className="px-3 py-2 text-right tabular-nums">{areas.reduce((s, a) => s + a.machines, 0)}</td><td colSpan={2} /></tr></tfoot>
                    </table>
                </div>
            </section>
            {editArea && <AreaForm area={editArea.id ? editArea : null} floors={d.floors} lines={d.lines} onClose={() => setEditArea(null)} onSaved={saved} />}
            {editFloor && <FloorForm floor={editFloor.id ? editFloor : null} onClose={() => setEditFloor(null)} onSaved={saved} />}
        </div>
    );
}

export default function FloorMapPage() {
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') === 'setup' ? 'setup' : 'map';
    const floorSel = params.get('floor') || '';
    const setP = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [picked, setPicked] = useState(null);
    const [only, setOnly] = useState('');
    const [, tick] = useState(0);
    const [full, setFull] = useState(false);
    const box = useRef(null);
    const load = useCallback(() => maintenanceApi.floorMap().then(r => { setData(r.data); setError(''); }).catch(err => setError(apiError(err, 'Failed to load the floor map.'))), []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load, true, { minGapMs: 5000 });
    useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);   // "down for" minutes
    useEffect(() => { const f = () => setFull(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
    const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else box.current?.requestFullscreen?.(); };
    // the picked machine follows the data (live)
    const pickedNow = useMemo(() => {
        if (!picked || !data) return null;
        return data.floors.flatMap(f => f.areas.flatMap(a => a.machines)).concat(data.unplaced).find(m => m.id === picked) || null;
    }, [picked, data]);
    const floors = data ? data.floors.filter(f => f.areas.length || f.is_active) : [];
    const shown = floors.filter(f => !floorSel || f.id === floorSel);
    const t = data?.totals;
    return (
        <div ref={box} className={full ? 'bg-slate-50 p-4 overflow-y-auto h-screen' : ''}>
            <PageHeader title="Floor map"
                subtitle={t ? `${t.machines} machines · ${t.placed} placed · ${t.DOWN} down · ${t.REPAIRED} to confirm · ${t.PM_OVERDUE} PM overdue — live, ${new Date(data.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Machines on the floor, live'}
                actions={<>
                    {data?.can.place && !full && <Link to="/v3/maintenance/floor/place" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 border border-slate-300 hover:border-indigo-400 px-3 py-2 rounded-lg"><MapPin size={14} /> Place machines</Link>}
                    {tab === 'map' && <SecondaryButton onClick={toggleFull}>{full ? <><Minimize2 size={14} /> Exit full screen</> : <><Maximize2 size={14} /> Full screen</>}</SecondaryButton>}
                </>} />
            {!full && (
                <div className="flex gap-1 border-b border-slate-200 mb-4">
                    {[['map', 'Map'], ['setup', 'Floors & areas']].map(([k, l]) => (
                        <button key={k} type="button" onClick={() => setP('tab', k === 'map' ? '' : k)} className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
                    ))}
                </div>
            )}
            <ErrorBox text={error} />
            {tab === 'setup' ? <Setup reloadMap={load} /> : !data ? (!error && <Loading />) : (
                <>
                    <div className="flex flex-wrap items-center gap-1.5 mb-3">
                        <button type="button" onClick={() => setP('floor', '')} className={`px-3 py-1.5 text-sm rounded-lg border ${!floorSel ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-300 text-slate-700'}`}>All floors</button>
                        {floors.map(f => <button key={f.id} type="button" onClick={() => setP('floor', f.id)} className={`px-3 py-1.5 text-sm rounded-lg border ${floorSel === f.id ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-300 text-slate-700'}`}>{f.name} <span className="tabular-nums opacity-75">{f.counts.machines}</span></button>)}
                    </div>
                    <Legend totals={t} only={only} setOnly={setOnly} />
                    {floors.every(f => !f.areas.length) && (
                        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
                            No areas on the floors yet. {data.can.setup ? <>Add each sewing line and section under <button type="button" className="text-indigo-700 font-semibold hover:underline" onClick={() => setP('tab', 'setup')}>Floors & areas</button>, then walk the floor with Place machines.</> : 'The maintenance desk adds them under Floors & areas.'}
                        </div>
                    )}
                    <div className="space-y-6">
                        {shown.filter(f => f.areas.length).map(f => (
                            <section key={f.id}>
                                <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 mb-2">{f.name} <span className="font-semibold normal-case tracking-normal">· {f.counts.machines} machine(s){f.counts.DOWN ? ` · ${f.counts.DOWN} down` : ''}</span></h2>
                                <div className="space-y-3">{f.areas.map(a => <Area key={a.id} a={a} onPick={m => setPicked(p => (p === m.id ? null : m.id))} pickedId={picked} only={only} />)}</div>
                            </section>
                        ))}
                    </div>
                    {!full && <ByArea data={data} />}
                    {!full && <Unplaced data={data} canPlace={data.can.place} />}
                    <Details m={pickedNow} onClose={() => setPicked(null)} />
                </>
            )}
        </div>
    );
}
