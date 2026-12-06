// Shared bits of the 3.0 maintenance screens (6 Dec 2026): permissions, status chips, durations, machine picker.
import { useEffect, useState } from 'react';
import { ScanLine, Search } from 'lucide-react';
import { maintenanceApi } from '../api/maintenanceApi';
import { apiError } from '../api/mastersApi';
import CameraScan from '../components/CameraScan';
import { inputCls } from '../components/ui';

// A labelled block that is not a <label> (Field is one): for content with buttons — a click on a label would press the first.
export const Block = ({ label, hint, children }) => (
    <div>
        <span className="block text-xs font-bold text-slate-600 mb-1">{label}</span>
        {children}
        {hint && <span className="block text-[11px] text-slate-400 mt-1">{hint}</span>}
    </div>
);

export function useMaintenancePermissions() {
    const [p, setP] = useState({});
    useEffect(() => { maintenanceApi.permissions().then(r => setP(r.data)).catch(() => setP({})); }, []);
    return p;
}
export function useLookups() {
    const [l, setL] = useState({ types: [], lines: [], mechanics: [], needles: [], areas: [] });
    const load = () => maintenanceApi.lookups().then(r => setL(r.data)).catch(() => {});
    useEffect(() => { load(); }, []);
    return [l, load];
}

export const JOB_STATUS = {
    OPEN: { label: 'Reported', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
    ASSIGNED: { label: 'Assigned', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    IN_PROGRESS: { label: 'Mechanic working', cls: 'bg-indigo-50 text-indigo-800 border-indigo-300' },
    REPAIRED: { label: 'Repaired — confirm', cls: 'bg-sky-50 text-sky-800 border-sky-300' },
    CLOSED: { label: 'Closed', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    CANCELLED: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border-slate-300' },
};
export const MACHINE_STATUS = {
    WORKING: { label: 'Working', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    DOWN: { label: 'Down', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
    IDLE: { label: 'Idle', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
    SCRAPPED: { label: 'Scrapped', cls: 'bg-slate-200 text-slate-500 border-slate-300' },
};
export const OUTCOME = {
    ALL_FOUND: { label: 'All pieces found', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    FOUND_ON_RETRY: { label: 'Found on re-try', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    RELEASED: { label: 'Released by QM', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    SCRAPPED: { label: 'Scrapped', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
};
export const REASON_LABEL = { BLUNT: 'Blunt', BENT: 'Bent', PLANNED: 'Planned change', OTHER: 'Other', BROKEN: 'Broken' };
export const PROBLEMS = ['Thread breaking', 'Skip stitch', 'Needle breaking', 'Not stitching', 'Motor / noise', 'Oil leak', 'Trimmer not cutting', 'Tension problem', 'Feed problem', 'Electrical'];

export const Chip = ({ map, value }) => {
    const s = map[value] || { label: value, cls: 'bg-slate-100 text-slate-600 border-slate-300' };
    return <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${s.cls}`}>{s.label}</span>;
};
export const mins = (m) => {
    if (m == null) return '—';
    const n = Math.max(0, Math.round(Number(m)));
    if (n < 60) return `${n} min`;
    const h = Math.floor(n / 60);
    return h < 24 ? `${h} h ${n % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`;
};
export const since = (t) => (t ? mins((Date.now() - new Date(t).getTime()) / 60000) : '—');
export const fmtTime = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const machineText = (m) => [m.machine_no, m.machine_name || m.name, m.line_name || m.area, m.position].filter(Boolean).join(' · ');

// Pick a machine: scan its QR (handheld scanner types into the box + Enter, or the camera) or search the list.
export function MachinePicker({ value, onPick, autoFocus = false, placeholder = 'Scan the machine QR or type its no' }) {
    const [q, setQ] = useState('');
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [camera, setCamera] = useState(false);
    useEffect(() => {
        if (q.trim().length < 2) { setRows(null); return undefined; }
        const t = setTimeout(() => maintenanceApi.machines({ q: q.trim() }).then(r => setRows(r.data.machines.slice(0, 12))).catch(() => setRows([])), 250);
        return () => clearTimeout(t);
    }, [q]);
    const byCode = async (code) => {
        setError('');
        try { const r = await maintenanceApi.machineByCode(code.trim()); onPick(r.data); setQ(''); setRows(null); } catch (err) { setError(apiError(err, 'Machine not found.')); }
    };
    if (value) return null;
    return (
        <div className="relative">
            <div className="flex gap-2">
                <div className="relative flex-1">
                    <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input autoFocus={autoFocus} className={`${inputCls} pl-8`} value={q} placeholder={placeholder} onChange={e => setQ(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { e.preventDefault(); byCode(q); } }} />
                </div>
                <button type="button" onClick={() => setCamera(true)} className="px-3 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50" title="Scan with the camera"><ScanLine size={18} /></button>
            </div>
            {error && <p className="text-xs text-rose-700 mt-1">{error}</p>}
            {rows && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-72 overflow-y-auto">
                    {rows.length === 0 ? <p className="px-3 py-2 text-sm text-slate-500">No machine matches.</p> : rows.map(m => (
                        <button key={m.id} type="button" onClick={() => { onPick(m); setQ(''); setRows(null); }} className="w-full text-left px-3 py-2 hover:bg-indigo-50 border-b border-slate-100 last:border-0">
                            <span className="font-semibold">{m.machine_no}</span> <span className="text-sm text-slate-600">{m.name}</span>
                            <span className="block text-xs text-slate-500">{[m.type_code, m.line_name || m.area, m.position, MACHINE_STATUS[m.status]?.label].filter(Boolean).join(' · ')}</span>
                        </button>
                    ))}
                </div>
            )}
            {camera && <CameraScan title="Scan the machine QR" onClose={() => setCamera(false)} onCode={(c) => { setCamera(false); byCode(c); }} />}
        </div>
    );
}

// The chosen machine as a card with a "change" link.
export const MachineCard = ({ m, onClear }) => (
    <div className="flex items-start justify-between gap-3 border border-indigo-200 bg-indigo-50/50 rounded-lg px-3 py-2">
        <div>
            <p className="font-bold text-slate-900">{m.machine_no} <span className="font-normal text-slate-700">{m.name}</span></p>
            <p className="text-xs text-slate-600">{[m.type_code && `${m.type_code}${m.type_name ? ` (${m.type_name})` : ''}`, m.line_name || m.area, m.position, m.needle_code && `needle ${m.needle_code}`].filter(Boolean).join(' · ')}</p>
            {m.open_job_no && <p className="text-xs text-rose-700 font-semibold mt-0.5">Open job {m.open_job_no}</p>}
        </div>
        {onClear && <button type="button" onClick={onClear} className="text-xs font-semibold text-indigo-700 hover:underline shrink-0">Change</button>}
    </div>
);
