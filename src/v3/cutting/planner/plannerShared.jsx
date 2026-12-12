// Shared bits of the cutting planner's pages (11 Dec 2026).
export const STAGE = {
    NONE: ['No plan', 'bg-slate-100 text-slate-600 border-slate-200'],
    DRAFT: ['Draft', 'bg-sky-50 text-sky-800 border-sky-200'],
    RETURNED: ['Sent back', 'bg-rose-50 text-rose-800 border-rose-200'],
    SUBMITTED: ['With cutting manager', 'bg-amber-50 text-amber-800 border-amber-200'],
    APPROVED: ['Approved', 'bg-emerald-50 text-emerald-800 border-emerald-200'],
    SUPERSEDED: ['Superseded', 'bg-slate-50 text-slate-500 border-slate-200'],
    DISCARDED: ['Discarded', 'bg-slate-50 text-slate-400 border-slate-200'],
    BELOW: ['Below the order', 'bg-rose-600 text-white border-rose-600'],
};
export const StageBadge = ({ status }) => {
    const [label, cls] = STAGE[status] || [status, 'bg-slate-50 text-slate-600 border-slate-200'];
    return <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${cls}`}>{label}</span>;
};
// inches → "418.5 in · 10.63 m"
export const lenText = (inches) => (inches ? `${Number(inches).toLocaleString('en-IN', { maximumFractionDigits: 2 })} in · ${(inches * 0.0254).toLocaleString('en-IN', { maximumFractionDigits: 2 })} m` : '—');
