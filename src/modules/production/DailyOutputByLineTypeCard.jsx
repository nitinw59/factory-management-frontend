// Daily production, one row per date, one column per production line type.
// Pulls each line type's own by_day series (already zero-filled across the
// range by getRangeSummary) and pivots them into a single date × type grid —
// no new backend endpoint, just the same per-type call the rest of this page
// already makes, once per type instead of once for the selected type.
// No Total column (owner 22 Dec 2026: "remove total column it is useless") — the types count different things
// (pieces at one stage, garments at another), so a sum across them means nothing; each column keeps its Total row.

import { useState } from 'react';

// Hover a cell → each line's output that day (owner 22 Dec 2026: "on mouse hover on each cell show each line output");
// the Total row → each line's output for the period. Fixed position, so the table's scroll box doesn't clip it.
function LinesTip({ tip }) {
    if (!tip) return null;
    const below = tip.top < 180;
    const total = tip.lines.reduce((s, l) => s + l.output, 0);
    return (
        <div role="tooltip" className="fixed z-50 pointer-events-none bg-gray-950 border border-gray-700 rounded-lg shadow-xl px-3 py-2 min-w-[200px]"
             style={{ left: tip.right, top: below ? tip.bottom + 6 : tip.top - 6, transform: `translate(-100%, ${below ? '0' : '-100%'})` }}>
            <p className="text-[11px] font-bold text-gray-400 mb-1 whitespace-nowrap">{tip.title}</p>
            {tip.lines.length === 0 ? <p className="text-xs text-gray-600">No output</p> : (
                <table className="w-full text-xs tabular-nums">
                    <tbody>
                        {tip.lines.map(l => (
                            <tr key={l.line_name}><td className="pr-4 py-0.5 text-gray-300 whitespace-nowrap">{l.line_name}</td><td className="text-right text-white font-bold">{l.output.toLocaleString()}</td></tr>
                        ))}
                    </tbody>
                    {tip.lines.length > 1 && (
                        <tfoot><tr className="border-t border-gray-800"><td className="pr-4 pt-1 text-gray-500 font-bold">Total</td><td className="pt-1 text-right text-indigo-300 font-black">{total.toLocaleString()}</td></tr></tfoot>
                    )}
                </table>
            )}
        </div>
    );
}

const fmtDate = (iso) =>
    new Date(iso + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export default function DailyOutputByLineTypeCard({ lineTypes = [], seriesByType, unitByType = {}, loading }) {
    const [tip, setTip] = useState(null);
    if (loading && !seriesByType) {
        return (
            <div className="bg-gray-900 border border-gray-800 rounded-2xl p-8 text-center text-gray-600">
                Loading daily output…
            </div>
        );
    }
    if (!seriesByType || lineTypes.length === 0) {
        return (
            <div className="bg-gray-900 border border-gray-800 rounded-2xl p-8 text-center text-gray-600">
                No production line types configured.
            </div>
        );
    }

    // Union of dates across every type's by_day (all calls share the same
    // start/end, so in practice this is just the first non-empty series —
    // union guards against one type's call having failed and come back empty).
    const dateSet = new Set();
    lineTypes.forEach(t => (seriesByType[t.id] || []).forEach(d => dateSet.add(d.date)));
    const dates = [...dateSet].sort((a, b) => (a < b ? 1 : -1)); // newest first

    const valueAt = (typeId, date) => {
        const row = (seriesByType[typeId] || []).find(d => d.date === date);
        return row ? row.total_output : 0;
    };

    const columnTotal = (typeId) => (seriesByType[typeId] || []).reduce((s, d) => s + (d.total_output || 0), 0);
    const linesAt = (typeId, date) => (seriesByType[typeId] || []).find(d => d.date === date)?.lines || [];
    const linesTotal = (typeId) => {
        const m = new Map();
        (seriesByType[typeId] || []).forEach(d => (d.lines || []).forEach(l => m.set(l.line_name, (m.get(l.line_name) || 0) + l.output)));
        return [...m].map(([line_name, output]) => ({ line_name, output }));
    };
    const unitOf = (t) => (unitByType[t.id] ? ` · ${unitByType[t.id]}` : '');
    const show = (e, title, lines) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTip({ top: r.top, bottom: r.bottom, right: r.right, title, lines });
    };

    return (
        <div className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-gray-800">
                <p className="text-xs text-gray-500 uppercase tracking-widest font-bold mb-1">
                    Daily Output — By Production Line Type
                </p>
                <h2 className="text-xl font-black text-white">
                    {dates.length > 0 ? `${fmtDate(dates[dates.length - 1])} – ${fmtDate(dates[0])}` : '—'}
                </h2>
            </div>

            {dates.length === 0 ? (
                <p className="text-base text-gray-600 italic py-8 text-center">No output recorded for this period.</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[640px]">
                        <thead>
                            <tr className="text-[11px] text-gray-600 uppercase tracking-widest">
                                <th className="px-6 py-3 font-bold sticky left-0 bg-gray-900">Date</th>
                                {lineTypes.map(t => (
                                    <th key={t.id} className="px-4 py-3 font-bold text-right whitespace-nowrap">
                                        {t.type_name}
                                        {unitByType[t.id] && (
                                            <span className="block text-[10px] font-normal normal-case tracking-normal text-gray-700">{unitByType[t.id]}</span>
                                        )}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800/60">
                            {dates.map(date => (
                                <tr key={date} className="hover:bg-gray-800/30">
                                    <td className="px-6 py-2.5 text-sm font-bold text-white whitespace-nowrap sticky left-0 bg-gray-900">
                                        {fmtDate(date)}
                                    </td>
                                    {lineTypes.map(t => {
                                        const v = valueAt(t.id, date);
                                        return (
                                            <td key={t.id} className="px-4 py-2.5 text-sm text-right tabular-nums cursor-default hover:bg-gray-800/60"
                                                style={{ color: v > 0 ? '#d1d5db' : '#4b5563' }}
                                                onMouseEnter={e => show(e, `${t.type_name} — ${fmtDate(date)}${unitOf(t)}`, linesAt(t.id, date))}
                                                onMouseLeave={() => setTip(null)}>
                                                {v > 0 ? v.toLocaleString() : '—'}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="border-t-2 border-gray-800">
                                <td className="px-6 py-3 text-sm font-black text-gray-400 sticky left-0 bg-gray-900">Total</td>
                                {lineTypes.map(t => (
                                    <td key={t.id} className="px-4 py-3 text-sm font-black text-right tabular-nums text-gray-300 cursor-default hover:bg-gray-800/60"
                                        onMouseEnter={e => show(e, `${t.type_name} — whole period${unitOf(t)}`, linesTotal(t.id))}
                                        onMouseLeave={() => setTip(null)}>
                                        {columnTotal(t.id).toLocaleString()}
                                    </td>
                                ))}
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
            <LinesTip tip={tip} />
        </div>
    );
}
