// Rejecting a kit's item on the floor (3 Jan 2027; owner: the "How many do you take?" window "is very bad ux for floor — add partial
// button next to reject and on clicking partial slider appear and let user choose quantity"). Opens under the item, no window:
//   Partial — slide to what you take (− / + and the number itself for the exact figure); the rest goes back to the store
//   Reject  — all of it goes back: only the reason and a note
// A tap on the reason is the answer — no Done button (owner); the note comes first. Labels: the same, without "not needed" (they are counted).
// total: what the kit holds; whole: whole numbers only (pieces, cones); show(v): the amount as text; onSave({ got, reason, note }).
import { useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { REJECT_REASON } from './trimKitShared';

const r3 = (n) => Math.round(Number(n) * 1000) / 1000;

export default function KitLineReject({ mode, total, whole, unit, show, labels = false, initial, onSave, onUndo, onClose }) {
    const partial = mode === 'partial';
    const [got, setGot] = useState(String(partial ? (initial?.got > 0 ? initial.got : total) : 0));
    const [hint, setHint] = useState('');        // why the last tap did nothing
    const noteRef = useRef(null);
    const [note, setNote] = useState(initial?.note || '');
    const n = Number(got);
    const ok = got !== '' && Number.isFinite(n) && n >= 0 && n <= total;
    const v = ok ? r3(n) : 0;
    const step = whole || total >= 20 ? 1 : 0.1;
    const top = Math.ceil(r3(total / step)) * step;   // 808.86 m: the last position of the slider is all of it
    const set = (x) => { setGot(String(r3(Math.min(total, Math.max(0, x))))); setHint(''); };
    const jump = total >= 200 ? [10, 1] : total >= 30 ? [5, 1] : [step];
    const problem = !partial ? '' : !ok || (whole && !Number.isInteger(n)) ? `Between 1 and ${show(total)}` : v >= total ? 'First slide to what you take' : v <= 0 ? 'Taking none of it? Use Reject' : '';
    const pick = (code) => {
        if (problem) { setHint(problem); return; }
        if (code === 'OTHER' && !note.trim()) { setHint('Write what is wrong, then tap Other'); noteRef.current?.focus(); return; }
        onSave({ got: v, reason: code, note: note.trim() });
    };
    const pct = total ? (v / total) * 100 : 0;
    const big = 'min-w-[52px] h-[52px] px-3 rounded-xl border-2 border-slate-300 bg-white text-base font-black text-slate-700 inline-flex items-center justify-center gap-0.5 active:bg-slate-100 disabled:opacity-40';
    return (
        <div className="mt-1 rounded-xl border-2 border-slate-800 bg-white px-4 py-4 space-y-4" role="group" aria-label={partial ? 'Partial' : 'Reject'}>
            {partial && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <p className="text-xs font-black uppercase tracking-wider text-emerald-700">You take</p>
                            <span className="flex items-baseline gap-2"><input type="number" inputMode={whole ? 'numeric' : 'decimal'} min="0" max={total} step={whole ? 1 : 'any'} value={got} onChange={e => { setGot(e.target.value); setHint(''); }} onFocus={e => e.target.select()} aria-label="You take"
                                className={`w-36 px-2 py-1 text-3xl font-black tabular-nums border-2 rounded-lg ${ok ? 'border-slate-200 text-emerald-700' : 'border-rose-400 text-rose-700'}`} /><span className="text-lg font-bold text-slate-600">{unit}</span></span>
                        </div>
                        <div className="text-right">
                            <p className="text-xs font-black uppercase tracking-wider text-rose-700">Goes back to the store</p>
                            <p className="text-3xl font-black tabular-nums text-rose-700">{ok ? r3(total - v).toLocaleString('en-IN') : '—'} <span className="text-lg">{unit}</span></p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {jump.map(j => <button key={`-${j}`} type="button" className={big} disabled={v <= 0} onClick={() => set(v - j)} aria-label={`${j} less`}><Minus size={16} />{j}</button>)}
                        <input type="range" min="0" max={top} step={step} value={Math.min(top, v >= total ? top : v)} onChange={e => set(Number(e.target.value))} aria-label="Slide to what you take"
                            style={{ background: `linear-gradient(to right, #059669 ${pct}%, #fecdd3 ${pct}%)` }}
                            className="flex-1 min-w-0 h-4 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-11 [&::-webkit-slider-thumb]:h-11 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-slate-800 [&::-webkit-slider-thumb]:shadow-lg [&::-moz-range-thumb]:w-9 [&::-moz-range-thumb]:h-9 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-4 [&::-moz-range-thumb]:border-slate-800" />
                        {[...jump].reverse().map(j => <button key={`+${j}`} type="button" className={big} disabled={v >= total} onClick={() => set(v + j)} aria-label={`${j} more`}><Plus size={16} />{j}</button>)}
                    </div>
                </div>
            )}
            <input ref={noteRef} value={note} onChange={e => { setNote(e.target.value); setHint(''); }} maxLength={300} aria-label="Note" placeholder="Note (optional) — write it before you tap the reason"
                className="w-full px-3 py-3 text-base border-2 border-slate-300 rounded-xl focus:outline-none focus:border-indigo-500" />
            <div>
                <p className={`text-base font-bold mb-1.5 ${hint ? 'text-amber-800' : 'text-slate-700'}`} role={hint ? 'alert' : undefined}>{hint || (partial ? `Why does ${ok && v < total && v > 0 ? show(r3(total - v)) : 'the rest'} go back? Tap the reason:` : `Why does all of it go back? Tap the reason:`)}</p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {Object.entries(REJECT_REASON).filter(([code]) => !(labels && code === 'NOT_NEEDED')).map(([code, label]) => (
                        <button key={code} type="button" onClick={() => pick(code)}
                            className={`min-h-[56px] px-2 rounded-xl border-2 text-base font-bold leading-tight active:bg-rose-600 active:text-white ${problem ? 'border-slate-200 bg-slate-50 text-slate-400' : initial?.reason === code ? 'border-rose-600 bg-rose-50 text-rose-800' : 'border-rose-300 bg-white text-rose-800'}`}>{label}</button>
                    ))}
                </div>
            </div>
            <div className="flex items-center justify-end gap-2">
                {initial && <button type="button" onClick={onUndo} className="min-h-[44px] px-4 text-base font-bold text-slate-600">Undo</button>}
                <button type="button" onClick={onClose} className="min-h-[44px] px-4 rounded-xl border-2 border-slate-300 bg-white text-base font-bold text-slate-700">Cancel</button>
            </div>
        </div>
    );
}
