// Shared pieces of the Operation Bulletin screens (28 Nov 2026, migration 96).
// computeOb repeats the backend's controllers/v3/obCalc.js so the editor's figures move while the IE types;
// the server recalculates on save, and its figures are the record.

export const OB_STATUS = {
    DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
    PENDING_APPROVAL: { label: 'Waiting for approval', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    APPROVED: { label: 'In force', cls: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
    REJECTED: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-300' },
    SUPERSEDED: { label: 'Superseded', cls: 'bg-slate-50 text-slate-400 border-slate-200' },
};
export function ObStatusBadge({ status }) {
    const s = OB_STATUS[status] || OB_STATUS.DRAFT;
    return <span className={`text-[11px] font-black px-2 py-0.5 rounded border whitespace-nowrap ${s.cls}`}>{s.label}</span>;
}

export const n2 = (v) => (v == null || v === '' ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
export const n3 = (v) => (v == null || v === '' ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 }));
export const rupees = (v, dp = 2) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
export const rate4 = (v) => (v == null ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);
export const GRADES = [['A', 'A — highest skill'], ['B', 'B'], ['C', 'C']];

const r2 = (n) => Math.round(Number(n) * 100) / 100;
const r3 = (n) => Math.round(Number(n) * 1000) / 1000;
const r4 = (n) => Math.round(Number(n) * 10000) / 10000;

export function computeOb(header, ops, ratePerMin, { useFrozen = false } = {}) {
    const shift = Number(header.shift_minutes) || 0;
    const allow = 1 + (Number(header.allowance_pct) || 0) / 100;
    const sam = (o) => Number(o.sam) || 0;
    const ws = (o) => Number(o.workstations) || 0;
    const totalSam = ops.reduce((t, o) => t + sam(o), 0);
    const machineSam = ops.filter(o => o.machine_kind === 'MACHINE').reduce((t, o) => t + sam(o), 0);
    const manualSam = ops.filter(o => o.machine_kind === 'MANUAL').reduce((t, o) => t + sam(o), 0);
    const workstations = ops.reduce((t, o) => t + ws(o), 0);
    const machineWs = ops.filter(o => o.machine_kind === 'MACHINE').reduce((t, o) => t + ws(o), 0);
    const target100 = totalSam > 0 && shift > 0 ? workstations * shift / totalSam : 0;
    const targetAvg = target100 * (Number(header.avg_eff_pct) || 0) / 100;
    const targetPeak = target100 * (Number(header.peak_eff_pct) || 0) / 100;
    const takt = targetPeak > 0 ? shift / targetPeak : null;
    const rateOf = (o) => (!o.piece_rated ? 0 : useFrozen && o.rate != null ? Number(o.rate) : r4(sam(o) * (Number(ratePerMin) || 0)));
    const rows = ops.map(o => {
        const balanced = takt && sam(o) > 0 ? sam(o) * allow / takt : 0;
        const perHour = sam(o) > 0 ? 60 / (sam(o) * allow) * ws(o) : 0;
        return { balanced_ws: r2(balanced), pcs_per_hour: r2(perHour), exact: perHour, rate: rateOf(o), short_ws: r2(Math.max(0, balanced - ws(o))), under: balanced - ws(o) > 0.05 };
    });
    let b = -1;
    rows.forEach((x, i) => { if (sam(ops[i]) > 0 && (b < 0 || x.exact < rows[b].exact)) b = i; });
    // sections: consecutive operations with the same stage + section label
    const sections = [];
    ops.forEach((o, i) => {
        const key = `${o.stage_type_id || ''}|${(o.section_label || '').trim().toLowerCase()}`;
        let s = sections[sections.length - 1];
        if (!s || s.key !== key) { s = { key, label: o.section_label || o.stage_name || 'Operations', stage_name: o.stage_name || null, start: i, ops: 0, sam: 0, workstations: 0, balanced_ws: 0, rate: 0 }; sections.push(s); }
        s.ops += 1; s.sam += sam(o); s.workstations += ws(o); s.balanced_ws += rows[i].balanced_ws; s.rate += rows[i].rate; s.end = i;
    });
    return {
        totals: {
            operations: ops.length, total_sam: r3(totalSam), machine_sam: r3(machineSam), manual_sam: r3(manualSam),
            workstations: r2(workstations), machine_workstations: r2(machineWs), balanced_ws: r2(rows.reduce((t, x) => t + x.balanced_ws, 0)),
            target_100: r2(target100), target_avg: r2(targetAvg), target_peak: r2(targetPeak), takt_min: takt ? r3(takt) : null,
            per_head: { at_100: workstations ? r2(target100 / workstations) : 0, at_avg: workstations ? r2(targetAvg / workstations) : 0, at_peak: workstations ? r2(targetPeak / workstations) : 0 },
            per_machine: { at_100: machineWs ? r2(target100 / machineWs) : 0, at_avg: machineWs ? r2(targetAvg / machineWs) : 0, at_peak: machineWs ? r2(targetPeak / machineWs) : 0 },
            labour_cost: r4(rows.reduce((t, x) => t + x.rate, 0)),
            under_resourced: rows.filter(x => x.under).length,
            bottleneck: b >= 0 ? { index: b, name: ops[b].name, pcs_per_hour: rows[b].pcs_per_hour, per_shift: r2(rows[b].exact * shift / 60) } : null,
        },
        rows,
        sections: sections.map(s => ({ ...s, sam: r3(s.sam), workstations: r2(s.workstations), balanced_ws: r2(s.balanced_ws), rate: r4(s.rate) })),
    };
}
