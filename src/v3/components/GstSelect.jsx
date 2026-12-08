// GST % dropdown (8 Dec 2026, migration 116; owner: "list gst rates in dropdown"). The rates come from Setup → GST (accounts keeps
// them; GST 2.0 from 22 Sep 2025: 0 / 5 / 18 / 40 in use, 12 / 28 kept for old documents).
//
//   <GstSelect value onChange />              the rates in use; a value already on the record that is no longer in use stays
//                                             shown as "12% (old)" so an edit doesn't silently change it
//   <GstSelect all … />                       every rate, old ones too — supplier bills / direct purchase record what was charged
//   useGstRates()                             { rates, active } — read once per page load, shared by every dropdown
import React, { useEffect, useState } from 'react';
import { mastersApi } from '../api/mastersApi';

// The seeded list, used until the server answers (or if migration 116 hasn't run there).
const FALLBACK = [
    { rate: 0, label: 'Nil / exempt', is_active: true }, { rate: 5, label: '', is_active: true }, { rate: 18, label: '', is_active: true },
    { rate: 40, label: '', is_active: true }, { rate: 0.25, label: '', is_active: false }, { rate: 3, label: '', is_active: false },
    { rate: 12, label: 'Before 22 Sep 2025', is_active: false }, { rate: 28, label: 'Before 22 Sep 2025', is_active: false },
];
let cache = null;
let pending = null;
const listeners = new Set();
function load() {
    if (cache || pending) return pending;
    pending = mastersApi.gstRates()
        .then(r => { cache = Array.isArray(r.data) && r.data.length ? r.data : FALLBACK; })
        .catch(() => { cache = FALLBACK; })
        .finally(() => { pending = null; listeners.forEach(f => f(cache)); });
    return pending;
}
// After Setup → GST saves, the next dropdown reads the new list.
export function refreshGstRates(list) { cache = list || null; if (!list) load(); else listeners.forEach(f => f(cache)); }

export function useGstRates() {
    const [rates, setRates] = useState(cache || FALLBACK);
    useEffect(() => {
        listeners.add(setRates);
        if (cache) setRates(cache); else load();
        return () => listeners.delete(setRates);
    }, []);
    return { rates, active: rates.filter(r => r.is_active).map(r => Number(r.rate)).sort((a, b) => a - b) };
}

const pct = (r) => `${Number(r)}%`;

export default function GstSelect({ value, onChange, all = false, allowEmpty = false, emptyLabel = '—', className = '', disabled = false, title, ...rest }) {
    const { rates } = useGstRates();
    const v = value === '' || value === null || value === undefined ? '' : Number(value);
    const shown = rates.filter(r => all || r.is_active).map(r => Number(r.rate)).sort((a, b) => a - b);
    const known = new Map(rates.map(r => [Number(r.rate), r]));
    const extra = v !== '' && !shown.includes(v) ? v : null;   // on the record, not offered any more
    const tag = (r) => {
        const k = known.get(r);
        if (!k) return `${pct(r)} (not in the list)`;
        return !k.is_active ? `${pct(r)} (old)` : pct(r);
    };
    return (
        <select className={className} disabled={disabled} value={v === '' ? '' : String(v)} title={title || (extra !== null ? 'This rate is no longer in use — pick a current one (Setup → GST)' : undefined)}
            onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))} {...rest}>
            {(allowEmpty || v === '') && <option value="">{emptyLabel}</option>}
            {shown.map(r => <option key={r} value={String(r)}>{all ? tag(r) : pct(r)}</option>)}
            {extra !== null && <option value={String(extra)}>{tag(extra)}</option>}
        </select>
    );
}
