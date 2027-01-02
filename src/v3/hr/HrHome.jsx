// HR home (owner, 3 Jan 2027): nothing but the attendance on a black screen — people present, huge, over everyone on the
// roll, smaller. Same rule as the Absentees page. No punches in for today yet (the weekly off, or the import is still to come) →
// the last day that has them, and only then a small line says which day it is.
import { useCallback, useEffect, useState } from 'react';
import { useV3Live } from '../live';
import { hrApi } from '../api/hrApi';
import { apiError } from '../api/mastersApi';

const dayText = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export default function HrHome() {
    const [now, setNow] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(() => { hrApi.attendanceNow().then(r => { setNow(r.data); setError(''); }).catch(err => setError(apiError(err, 'Attendance could not be loaded.'))); }, []);
    useEffect(() => { load(); }, [load]);
    useV3Live(load);   // again whenever 3.0 data changes, and every few minutes
    return (
        <div className="-m-4 md:-m-6 min-h-[calc(100vh-3.5rem)] bg-black flex flex-col items-center justify-center overflow-hidden select-none">
            {now?.date && (
                <p className="flex items-baseline whitespace-nowrap font-black tabular-nums leading-none" aria-label={`${now.present} present of ${now.on_roll} on the roll`}>
                    <span className="text-white" style={{ fontSize: 'min(28vw, 70vh)' }}>{now.present}</span>
                    <span className="text-neutral-500" style={{ fontSize: 'min(8vw, 20vh)' }}>/{now.on_roll}</span>
                </p>
            )}
            {now && !now.date && <p className="text-neutral-400 text-xl font-semibold">No attendance has come in yet.</p>}
            {now?.date && now.date !== now.today && <p className="text-neutral-400 text-lg md:text-2xl font-semibold text-center px-4">{dayText(now.date)} — no punches for today yet</p>}
            {error && <p className="mt-4 text-rose-400 text-base font-semibold text-center px-4">{error}</p>}
        </div>
    );
}
