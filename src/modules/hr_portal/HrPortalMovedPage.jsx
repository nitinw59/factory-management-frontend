// 1 Dec 2026: the 2.0 HR portal is taken down (owner: "on 2.0 hr portal disable everything and show banner to divert 3.0").
// Every /hr-portal/* address — and the dispatch portal's attendance page, the same 2.0 HR page — lands here: a banner
// and the matching 3.0 page. HR data is a shared master written only from 3.0 (People), since 30 Nov 2026.
// The main button goes to 3.0 → People → Absentees (owner, 1 Dec 2026); the tiles show where each 2.0 page went.
// Frontend only — the 2.0 HR API stays (its employee list feeds trim loss, the scorecard and store general items).
// Trim Loss Recovery is not HR portal (its own 2.0 portal, not in 3.0 yet) — it stays reachable from here.
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, UploadCloud, Users, CalendarClock, PhoneCall, UserPlus, UserX, PackageX, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// 2.0 page → its 3.0 page
const MOVED = [
    { from: ['dashboard', 'attendance'], name: 'Daily Attendance', to: '/v3/hr/attendance', icon: Clock, what: 'Who is in today, late, overtime, department summary, Excel' },
    { from: ['data-import'], name: 'Data Imports', to: '/v3/hr/imports', icon: UploadCloud, what: 'Employee, attendance and shift-assignment files from the HR software — with a preview first' },
    { from: ['shifts'], name: 'Shift Management', to: '/v3/hr/shifts', icon: CalendarClock, what: 'Shift times, paste from the HR software, put people on a shift' },
    { from: ['employees'], name: 'Employee Directory', to: '/v3/hr/employees', icon: Users, what: 'Everyone with line, shift, ID card, joining date, last punch' },
];
const NEW_IN_3 = [
    { name: 'Absentees', to: '/v3/hr/absentees', icon: PhoneCall, what: 'Call the absent, missed-punch fixes, the absentee report' },
    { name: 'New joiners', to: '/v3/hr/joiners', icon: UserPlus, what: 'Check-ins on day 3, 7, 15, 30, 60, 90' },
    { name: 'Exits', to: '/v3/hr/exits', icon: UserX, what: 'Exit register with reasons' },
];

export default function HrPortalMovedPage({ embedded = false }) {
    const { pathname } = useLocation();
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const last = pathname.replace(/\/+$/, '').split('/').pop();
    const here = MOVED.find(m => m.from.includes(last)) || MOVED[0];
    const hrRole = ['hr_manager', 'factory_admin'].includes(user?.role);
    const out = async () => { await logout(); navigate('/'); };
    const Tile = ({ m, sub }) => (
        <Link to={m.to} className={`flex items-start gap-3 rounded-xl border bg-white px-4 py-3 hover:border-indigo-400 hover:shadow-sm ${m === here ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-slate-200'}`}>
            <m.icon size={20} className="mt-0.5 shrink-0 text-indigo-600" />
            <span className="flex-1">
                <span className="block font-bold text-slate-900">{sub ? <>{m.name} <span className="font-normal text-slate-400">→</span> 3.0 People</> : m.name}</span>
                <span className="block text-sm text-slate-500">{m.what}</span>
            </span>
            <ArrowRight size={16} className="mt-1 shrink-0 text-slate-400" />
        </Link>
    );
    return (
        <div className={embedded ? 'px-4 py-8' : 'min-h-screen bg-slate-50 px-4 py-10'}>
            <div className="mx-auto max-w-3xl">
                {!embedded && <div className="mb-6 flex items-center justify-between">
                    <span className="text-sm font-black tracking-widest text-slate-400">MATRIX · VERSION 2.0</span>
                    <button type="button" onClick={out} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800"><LogOut size={15} /> Log out</button>
                </div>}
                <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50 px-6 py-6">
                    <p className="text-2xl font-black text-indigo-950">The HR portal has moved to Version 3.0</p>
                    <p className="mt-2 text-indigo-900">The 2.0 HR portal is switched off. Attendance, imports, shifts and the employee list are all in <b>3.0 → People</b> — use them there.</p>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                        <Link to="/v3/hr/absentees" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white hover:bg-indigo-700">Go to 3.0 HR <ArrowRight size={18} /></Link>
                        {last !== 'hr-portal' && last !== 'dashboard' && <Link to={here.to} className="text-sm font-bold text-indigo-700 hover:underline">or open {here.name} in 3.0</Link>}
                    </div>
                </div>
                <h2 className="mt-8 mb-2 text-xs font-black uppercase tracking-widest text-slate-400">Where each 2.0 page went</h2>
                <div className="grid gap-2 sm:grid-cols-2">{(hrRole ? MOVED : MOVED.slice(0, 1)).map(m => <Tile key={m.name} m={m} sub />)}{!hrRole && <Tile m={NEW_IN_3[0]} />}</div>
                {hrRole && <>
                    <h2 className="mt-8 mb-2 text-xs font-black uppercase tracking-widest text-slate-400">New in 3.0</h2>
                    <div className="grid gap-2 sm:grid-cols-3">{NEW_IN_3.map(m => <Tile key={m.name} m={m} />)}</div>
                    <h2 className="mt-8 mb-2 text-xs font-black uppercase tracking-widest text-slate-400">Still in 2.0</h2>
                    <Tile m={{ name: 'Trim Loss Recovery', to: '/trim-loss/recovery', icon: PackageX, what: 'Recovering trim losses — not part of the HR portal; stays in 2.0 for now' }} />
                </>}
            </div>
        </div>
    );
}
