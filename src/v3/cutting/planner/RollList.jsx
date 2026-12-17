// Rolls of a colour (17 Dec 2026; owner on /v3/cutting/planner/lines/74: "this plan doesnt show me any rolls" → "build").
// The order's reserved fabric for the colour — rolls held in the store, rolls issued to cutting and not used, the order's end
// bits — listed at any time, lays or not (the Roll map shows them only once the colour has lays). Grouped by width group the
// way lays are (rolls of different widths never share a lay), each with a totals row; within a group: where the roll is,
// then its shade band, then roll no. The shade bands are counted at the foot.
import { useEffect } from 'react';
import { X } from 'lucide-react';
import { fmt } from '../cutShared';
import { LEN_PER_IN } from './plannerMath';

const WHERE = { STORE: 'Store', CUTTING: 'At cutting', END_BIT: 'End bit' };
const ORDER = { CUTTING: 0, STORE: 1, END_BIT: 2 };

export default function RollList({ colour, orderNo, onClose }) {
    useEffect(() => {
        const esc = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [onClose]);
    const per = LEN_PER_IN[colour.uom] || 0;
    const qty = (r) => (Number(r.in) || 0) * per;
    const rolls = colour.rolls || [];
    const groups = [];
    for (const r of rolls) {
        const key = String(r.group ?? 'x');
        let g = groups.find(x => x.key === key);
        if (!g) { g = { key, label: r.group_label || 'width unknown', rolls: [] }; groups.push(g); }
        g.rolls.push(r);
    }
    for (const g of groups) g.rolls.sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9) || String(a.shade_group || '~').localeCompare(String(b.shade_group || '~')) || String(a.label).localeCompare(String(b.label), 'en', { numeric: true }));
    const total = rolls.reduce((t, r) => t + qty(r), 0);
    const bands = {};
    for (const r of rolls) { const b = r.shade_group || '—'; bands[b] = bands[b] || { n: 0, q: 0 }; bands[b].n += 1; bands[b].q += qty(r); }
    const noBand = rolls.filter(r => !r.shade_group).length;
    const own = (r) => r.width && r.width_src && r.width_src !== 'NOMINAL';
    return (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
            <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Rolls · ${colour.name}`}>
                <div className="flex items-start gap-3 px-5 py-4 border-b border-slate-200">
                    <div className="flex-1">
                        <div className="text-lg font-black text-slate-800">Rolls · {colour.name}</div>
                        <div className="text-sm text-slate-600">{colour.fabric_label} · reserved for {orderNo}: <b>{rolls.length}</b> roll{rolls.length === 1 ? '' : 's'} / end bit{rolls.length === 1 ? '' : 's'}, <b>{fmt(total, 2)} {colour.uom}</b>
                            {groups.length > 1 && <> · {groups.length} widths — a lay is spread from one width group</>}</div>
                    </div>
                    <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:text-slate-800" aria-label="Close"><X size={18} /></button>
                </div>
                <div className="p-5 space-y-4">
                    {!rolls.length && <p className="text-sm rounded bg-rose-50 border border-rose-200 text-rose-900 px-3 py-2">Fabric not reserved for this order — ask the store to reserve rolls.</p>}
                    {groups.map(g => {
                        const gq = g.rolls.reduce((t, r) => t + qty(r), 0);
                        return (
                            <div key={g.key}>
                                {groups.length > 1 && <div className="text-sm font-black text-slate-800 mb-1">{g.label} <span className="font-normal text-slate-500">· {g.rolls.length} roll{g.rolls.length === 1 ? '' : 's'}</span></div>}
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                                        <tr><th className="px-3 py-2 w-10">#</th><th className="px-3 py-2">Roll / end bit</th><th className="px-3 py-2">Where</th><th className="px-3 py-2">Shade band</th><th className="px-3 py-2 text-right">Width</th><th className="px-3 py-2 text-right">Length ({colour.uom})</th></tr>
                                    </thead>
                                    <tbody>
                                        {g.rolls.map((r, i) => (
                                            <tr key={`${r.kind}-${r.label}-${i}`} className="border-t border-slate-100">
                                                <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                                                <td className="px-3 py-1.5 font-semibold">{r.label}</td>
                                                <td className="px-3 py-1.5">{WHERE[r.kind] || r.kind}</td>
                                                <td className={`px-3 py-1.5 font-semibold ${r.shade_group ? '' : 'text-amber-700'}`}>{r.shade_group || '— none'}</td>
                                                <td className={`px-3 py-1.5 text-right tabular-nums ${own(r) ? '' : 'text-amber-700'}`} title={own(r) ? `From the ${{ GRN: 'GRN', MEASURED: 'roll check', STORE: 'store record' }[r.width_src] || 'roll'}` : 'No width of its own — the fabric\'s width is assumed'}>{r.width ? `${fmt(r.width, 2)} ${r.width_unit || ''}` : '—'}{own(r) ? '' : ' *'}</td>
                                                <td className="px-3 py-1.5 text-right tabular-nums">{fmt(qty(r), 2)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                                        <tr><td className="px-3 py-1.5" colSpan={5}>Total{groups.length > 1 ? ` · ${g.label}` : ''} · {g.rolls.length} roll{g.rolls.length === 1 ? '' : 's'}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(gq, 2)}</td></tr>
                                    </tfoot>
                                </table>
                            </div>
                        );
                    })}
                    {rolls.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm border-t border-slate-200 pt-3">
                            {groups.length > 1 && <span className="font-black">All widths: {rolls.length} rolls · {fmt(total, 2)} {colour.uom}</span>}
                            <span className="text-slate-600">By shade band:</span>
                            {Object.entries(bands).sort(([a], [b]) => a.localeCompare(b)).map(([b, x]) => (
                                <span key={b} className={b === '—' ? 'text-amber-700 font-semibold' : ''}><b>{b === '—' ? 'no band' : b}</b> {x.n} roll{x.n === 1 ? '' : 's'} · {fmt(x.q, 2)} {colour.uom}</span>
                            ))}
                            {noBand > 0 && <span className="text-amber-700">— request a roll check for the {noBand} without a band</span>}
                        </div>
                    )}
                    {rolls.some(r => !own(r)) && <p className="text-xs text-amber-700">* no width of its own — the fabric's width is assumed until the store or the cutting room measures it.</p>}
                </div>
            </div>
        </div>
    );
}
