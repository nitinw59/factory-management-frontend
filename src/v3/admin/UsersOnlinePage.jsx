// Admin → Users online (28 Dec 2026, migration 136; owner: "all user of application are connected by websocket can we build heartbeat
// and display live users or active user in last 1 hour on admin page" → "build it and also build admin page to visualise live user of
// application"). Factory admin only.
// Who is on now (in use / idle / tab in the background), who left in the last hour, who came today; the day through quarter hours
// against the day before; where the live users are; per role; each user with their page, device, tabs and their day as a strip.
// Live: the server tells this page when someone comes, goes or changes page; it also re-reads every 30 s (idle comes with time).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, RefreshCw, Monitor, Tablet, Smartphone, Search, CircleDot, Moon, EyeOff, LogOut } from 'lucide-react';
import { presenceApi } from '../api/presenceApi';
import { apiError } from '../api/mastersApi';
import { todayIst } from '../api/qualityApi';
import { NAV } from '../v3Nav';
import { usePresenceWatch } from '../live';
import { PageHeader, inputCls, SecondaryButton, ErrorBox, Loading } from '../components/ui';

const th = 'px-3 py-2';
const td = 'px-3 py-1.5';
const NAV_BY_KEY = new Map(NAV.filter(n => n.key).map(n => [n.key, n]));
const NAV_BY_PATH = NAV.filter(n => n.to).sort((a, b) => b.to.length - a.to.length);
const pageLabel = (key, page) => NAV_BY_KEY.get(key)?.label
    || (page && NAV_BY_PATH.find(n => page === n.to || page.startsWith(`${n.to}/`))?.label)
    || (page ? (page === '/v3' || page === '/v3/' ? 'Home' : page.replace(/^\/v3\/?/, '/').replace(/\/\d+(?=\/|$)/g, '/…')) : '—');
const ago = (iso, now) => {
    if (!iso) return '—';
    const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h} h ${m % 60 ? `${m % 60} min ` : ''}ago` : new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const hm = (min) => (min == null ? '—' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
const qh = (i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`;
const nowQuarter = () => { const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }).split(':').map(Number); return h * 4 + Math.floor(m / 15); };

// status: reserved colours, always with an icon and a word
const STATUS = {
    LIVE: { label: 'In use', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', Icon: CircleDot, hint: 'a tab in view and a tap or key in the last 5 min' },
    IDLE: { label: 'Idle', cls: 'bg-amber-50 text-amber-800 border-amber-300', Icon: Moon, hint: 'a tab in view, nothing for 5 min' },
    BACKGROUND: { label: 'Background', cls: 'bg-slate-100 text-slate-700 border-slate-300', Icon: EyeOff, hint: 'the app is open, not in view' },
    AWAY: { label: 'Left', cls: 'bg-white text-slate-500 border-slate-300 border-dashed', Icon: LogOut, hint: 'was on in the last hour, no tab open now' },
    OFFLINE: { label: 'Earlier', cls: 'bg-white text-slate-400 border-slate-200', Icon: LogOut, hint: 'on earlier this day' },
};
const Chip = ({ s }) => { const x = STATUS[s] || STATUS.OFFLINE; return <span title={x.hint} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-bold whitespace-nowrap ${x.cls}`}><x.Icon size={12} /> {x.label}</span>; };
const DeviceIcon = ({ d }) => (d === 'TABLET' ? <Tablet size={15} /> : d === 'PHONE' ? <Smartphone size={15} /> : d === 'PC' ? <Monitor size={15} /> : null);
const DEVICE = { TABLET: 'Tablet', PHONE: 'Phone', PC: 'PC' };

const FILTERS = [
    ['now', 'Online now', u => ['LIVE', 'IDLE', 'BACKGROUND'].includes(u.status)],
    ['LIVE', 'In use', u => u.status === 'LIVE'],
    ['IDLE', 'Idle', u => u.status === 'IDLE'],
    ['BACKGROUND', 'Background', u => u.status === 'BACKGROUND'],
    ['hour', 'Last hour', u => u.status !== 'OFFLINE'],
    ['day', 'The whole day', () => true],
];

export default function UsersOnlinePage() {
    const [date, setDate] = useState(todayIst());
    const [d, setD] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [filter, setFilter] = useState('hour');
    const [q, setQ] = useState('');
    const [role, setRole] = useState('');
    const [now, setNow] = useState(Date.now());
    const loading = useRef(false);
    const load = useCallback((quiet = false) => {
        if (loading.current) return;
        loading.current = true; if (!quiet) setBusy(true);
        presenceApi.home(date).then(r => { setD(r.data); setError(''); setNow(Date.now()); })
            .catch(e => setError(apiError(e, 'Failed to load who is online.')))
            .finally(() => { loading.current = false; setBusy(false); });
    }, [date]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 30000);
        return () => clearInterval(t);
    }, [load]);
    usePresenceWatch(() => load(true));

    const range = useMemo(() => {   // the quarter hours worth drawing: 07:00–21:00 at least, wider if anyone was on
        if (!d) return [28, 84];
        let a = 28; let b = 84;
        d.timeline.forEach(t => { if (t.online || t.prev_online) { a = Math.min(a, t.i); b = Math.max(b, t.i + 1); } });
        if (d.today) { const n = nowQuarter(); a = Math.min(a, n); b = Math.max(b, n + 1); }
        return [Math.max(0, a - (a % 4)), Math.min(96, b + ((4 - (b % 4)) % 4))];
    }, [d]);

    if (!d && !error) return <Loading />;
    const roles = d ? [...new Set(d.users.map(u => u.role))].sort() : [];
    const f = FILTERS.find(x => x[0] === filter) || FILTERS[4];
    const qq = q.trim().toLowerCase();
    const rows = d ? d.users.filter(u => f[2](u) && (!role || u.role === role) && (!qq || `${u.name} ${u.role_label} ${pageLabel(u.page_key, u.page)} ${u.ip || ''}`.toLowerCase().includes(qq))) : [];
    return (
        <div>
            <PageHeader title="Users online" subtitle="Who is using 3.0 now, who left in the last hour, and the day through quarter hours."
                actions={<>
                    {d && <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 mr-1 whitespace-nowrap"><span className="relative flex h-2 w-2"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" /></span>{busy ? 'updating…' : `live · updated ${new Date(d.generated_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}</span>}
                    <input type="date" className={inputCls} style={{ width: '10rem' }} value={date} max={todayIst()} onChange={e => setDate(e.target.value || todayIst())} aria-label="Date" />
                    <SecondaryButton onClick={() => load()} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> Refresh</SecondaryButton>
                </>} />
            <ErrorBox text={error} />
            {d && <>
                {!d.tracking && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Live only: the last hour, the day and the history start once migration 136 has run.</p>}
                <Tiles d={d} />
                <DayChart d={d} range={range} />
                <div className="grid lg:grid-cols-2 gap-4 mb-5">
                    <WhereNow d={d} />
                    <ByRole d={d} onPick={(r) => { setRole(r === role ? '' : r); }} role={role} />
                </div>
                <section className="mb-5">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                        <h2 className="font-black text-slate-800 mr-1">Users</h2>
                        <div className="flex flex-wrap gap-1">
                            {FILTERS.map(([k, label, fn]) => (
                                <button type="button" key={k} onClick={() => setFilter(k)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filter === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'}`}>
                                    {label} <span className={filter === k ? 'text-indigo-100' : 'text-slate-400'}>{d.users.filter(fn).length}</span>
                                </button>
                            ))}
                        </div>
                        <select className={inputCls} style={{ width: '12rem' }} value={role} onChange={e => setRole(e.target.value)} aria-label="Role">
                            <option value="">All roles</option>
                            {roles.map(r => <option key={r} value={r}>{d.users.find(u => u.role === r)?.role_label || r}</option>)}
                        </select>
                        <label className="relative ml-auto"><Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" /><input className={`${inputCls} pl-8`} style={{ width: '16rem' }} placeholder="Name, page, IP…" value={q} onChange={e => setQ(e.target.value)} /></label>
                    </div>
                    <UsersTable rows={rows} d={d} range={range} now={now} />
                </section>
            </>}
        </div>
    );
}

function Tiles({ d }) {
    const n = d.now;
    const tile = 'rounded-xl border bg-white border-slate-200 px-3 py-2.5';
    const T = ({ label, value, sub, cls = '', Icon }) => (
        <div className={`${tile} ${cls}`}>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">{Icon && <Icon size={12} />}{label}</p>
            <p className="text-3xl font-black tabular-nums text-slate-900 leading-tight">{value}</p>
            <p className="text-xs text-slate-500">{sub}</p>
        </div>
    );
    return (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 mb-5">
            <T label="In use now" value={n.live} sub="tapped or typed in 5 min" cls="border-emerald-300 bg-emerald-50" Icon={CircleDot} />
            <T label="Idle" value={n.idle} sub="in view, nothing for 5 min" Icon={Moon} />
            <T label="Background" value={n.background} sub="open, not in view" Icon={EyeOff} />
            <T label="Online now" value={n.online} sub={`${n.tabs} tab(s) open`} cls="border-indigo-200" Icon={Activity} />
            <T label="Last hour" value={n.last_hour} sub="online now or left since" />
            <T label={d.today ? 'Today' : new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} value={n.today} sub={`of ${n.accounts} accounts`} />
            <T label="Peak" value={n.peak ? n.peak.users : '—'} sub={n.peak ? `users in ${n.peak.at}–${qh(Number(n.peak.at.slice(0, 2)) * 4 + Number(n.peak.at.slice(3)) / 15 + 1)}` : 'nobody yet'} />
        </div>
    );
}

// the day through quarter hours: online (light) with in use (dark) inside it, the day before as a grey step line
function DayChart({ d, range }) {
    const [hover, setHover] = useState(null);
    const [a, b] = range;
    const pts = d.timeline.slice(a, b);
    const max = Math.max(4, ...pts.map(t => Math.max(t.online, t.prev_online)));
    const top = Math.ceil(max / 4) * 4;
    const W = 1000; const H = 220; const L = 34; const R = 8; const T = 10; const B = 26;
    const cw = (W - L - R) / pts.length;
    const y = (v) => T + (H - T - B) * (1 - v / top);
    const nq = d.today ? nowQuarter() : null;
    const prevPath = pts.map((t, k) => `${k ? 'L' : 'M'}${L + k * cw},${y(t.prev_online)} L${L + (k + 1) * cw},${y(t.prev_online)}`).join(' ');
    const ticks = [0, top / 4, top / 2, (3 * top) / 4, top];
    const h = hover != null ? pts[hover] : null;
    const any = pts.some(t => t.online || t.prev_online);
    return (
        <section className="mb-5 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex flex-wrap items-baseline gap-3 mb-2">
                <h2 className="font-black text-slate-800">Through the day</h2>
                <span className="text-xs text-slate-500">users on in each quarter hour · {new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="ml-auto flex items-center gap-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: '#c7d2fe' }} /> Online</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: '#4f46e5' }} /> In use</span>
                    <span className="flex items-center gap-1.5"><svg width="18" height="6"><line x1="0" y1="3" x2="18" y2="3" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 3" /></svg> The day before, online</span>
                </span>
            </div>
            <div className="relative">
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56" onMouseLeave={() => setHover(null)} role="img" aria-label="Users on through the day">
                    {ticks.map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth="1" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#64748b">{v}</text></g>)}
                    {pts.map((t, k) => {
                        const x = L + k * cw;
                        return (
                            <g key={t.i}>
                                {t.i === nq && <rect x={x} y={T} width={cw} height={H - T - B} fill="#eef2ff" />}
                                {t.online > 0 && <rect x={x + 1} y={y(t.online)} width={Math.max(1, cw - 2)} height={y(0) - y(t.online)} rx="2" fill="#c7d2fe" />}
                                {t.active > 0 && <rect x={x + 1} y={y(t.active)} width={Math.max(1, cw - 2)} height={y(0) - y(t.active)} rx="2" fill="#4f46e5" />}
                                {t.i % 4 === 0 && <text x={x} y={H - 8} fontSize="11" fill="#64748b" textAnchor="middle">{t.at}</text>}
                                <rect x={x} y={T} width={cw} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(k)} />
                            </g>
                        );
                    })}
                    <path d={prevPath} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 3" pointerEvents="none" />
                    {hover != null && <line x1={L + (hover + 0.5) * cw} x2={L + (hover + 0.5) * cw} y1={T} y2={y(0)} stroke="#334155" strokeWidth="1" pointerEvents="none" />}
                    <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeWidth="1" />
                </svg>
                {h && (
                    <div className="absolute top-1 pointer-events-none rounded-lg border border-slate-200 bg-white shadow-md px-3 py-2 text-xs text-slate-700" style={{ left: `calc(${((L + (hover + 0.5) * cw) / W) * 100}% ${hover > pts.length * 0.7 ? '- 11rem' : '+ 0.75rem'})`, width: '10.5rem' }}>
                        <p className="font-black text-slate-900">{h.at}–{qh(h.i + 1)}{h.i === nq ? ' · now' : ''}</p>
                        <p className="flex justify-between"><span>Online</span><b className="tabular-nums">{h.online}</b></p>
                        <p className="flex justify-between"><span>In use</span><b className="tabular-nums">{h.active}</b></p>
                        <p className="flex justify-between text-slate-500"><span>The day before</span><b className="tabular-nums">{h.prev_online}</b></p>
                    </div>
                )}
                {!any && <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">Nobody on this day yet.</p>}
            </div>
        </section>
    );
}

// where the users online now are: one bar per page
function WhereNow({ d }) {
    const on = d.users.filter(u => ['LIVE', 'IDLE', 'BACKGROUND'].includes(u.status));
    const m = new Map();
    for (const u of on) {
        const k = pageLabel(u.page_key, u.page);
        const x = m.get(k) || { label: k, live: 0, other: 0, names: [] };
        if (u.status === 'LIVE') x.live++; else x.other++;
        x.names.push(u.name);
        m.set(k, x);
    }
    const list = [...m.values()].sort((a, b) => (b.live + b.other) - (a.live + a.other) || b.live - a.live);
    const max = Math.max(1, ...list.map(x => x.live + x.other));
    return (
        <section className="bg-white border border-slate-200 rounded-xl p-4">
            <h2 className="font-black text-slate-800 mb-1">Where they are now</h2>
            <p className="text-xs text-slate-500 mb-3">the page each user online is on (their tab in view first) · dark = in use</p>
            {!list.length && <p className="text-sm text-slate-400">Nobody online.</p>}
            <div className="space-y-1.5">
                {list.slice(0, 12).map(x => (
                    <div key={x.label} className="grid grid-cols-[11rem_1fr_2rem] items-center gap-2 text-sm" title={x.names.join(', ')}>
                        <span className="truncate text-slate-700">{x.label}</span>
                        <span className="flex h-3.5 rounded overflow-hidden bg-slate-100">
                            {x.live > 0 && <span className="h-full bg-indigo-600" style={{ width: `${(x.live / max) * 100}%` }} />}
                            {x.other > 0 && <span className="h-full bg-indigo-200 border-l-2 border-white" style={{ width: `${(x.other / max) * 100}%` }} />}
                        </span>
                        <b className="text-right tabular-nums">{x.live + x.other}</b>
                    </div>
                ))}
                {list.length > 12 && <p className="text-xs text-slate-500">+{list.length - 12} more page(s)</p>}
            </div>
        </section>
    );
}

function ByRole({ d, onPick, role }) {
    const r = d.by_role;
    const T = r.reduce((a, x) => ({ live: a.live + x.live, idle: a.idle + x.idle, background: a.background + x.background, last_hour: a.last_hour + x.last_hour, today: a.today + x.today }), { live: 0, idle: 0, background: 0, last_hour: 0, today: 0 });
    const n = (v, cls = '') => <td className={`${td} text-right tabular-nums ${v ? cls : 'text-slate-300'}`}>{v}</td>;
    return (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <h2 className="font-black text-slate-800 px-4 pt-4">By role <span className="text-xs font-normal text-slate-500">— click a role to see its users</span></h2>
            <div className="overflow-x-auto max-h-80 overflow-y-auto mt-2">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-right sticky top-0">
                        <tr><th className={`${th} text-left`}>Role</th><th className={th}>In use</th><th className={th}>Idle</th><th className={th}>Background</th><th className={th}>Last hour</th><th className={th}>{d.today ? 'Today' : 'The day'}</th></tr>
                    </thead>
                    <tbody>
                        {!r.length && <tr><td colSpan={6} className="px-3 py-4 text-slate-400">Nobody yet.</td></tr>}
                        {r.map(x => (
                            <tr key={x.role} onClick={() => onPick(x.role)} className={`border-t border-slate-100 cursor-pointer ${role === x.role ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
                                <td className={`${td} font-semibold text-slate-800`}>{x.label}</td>
                                {n(x.live, 'font-black text-emerald-700')}{n(x.idle)}{n(x.background)}{n(x.last_hour, 'font-semibold')}{n(x.today)}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="sticky bottom-0"><tr className="border-t-2 border-slate-200 bg-slate-50 font-black text-right tabular-nums">
                        <td className={`${th} text-left`}>Total · {r.length} role(s)</td><td className={th}>{T.live}</td><td className={th}>{T.idle}</td><td className={th}>{T.background}</td><td className={th}>{T.last_hour}</td><td className={th}>{T.today}</td>
                    </tr></tfoot>
                </table>
            </div>
        </section>
    );
}

function Strip({ buckets, range }) {
    const [a, b] = range;
    const cells = [];
    for (let i = a; i < b; i++) {
        const v = buckets ? buckets[i] : 0;
        cells.push(<span key={i} title={`${qh(i)}–${qh(i + 1)}: ${v === 2 ? 'in use' : v === 1 ? 'online' : 'off'}`} className={`flex-1 h-3.5 ${i % 4 === 0 && i !== a ? 'border-l border-white' : ''}`} style={{ background: v === 2 ? '#4f46e5' : v === 1 ? '#c7d2fe' : '#f1f5f9' }} />);
    }
    return <span className="flex w-full min-w-[12rem] rounded-sm overflow-hidden">{cells}</span>;
}

function UsersTable({ rows, d, range, now }) {
    const T = rows.reduce((a, u) => ({ tabs: a.tabs + u.tabs, on: a.on + (u.day?.online_min || 0), use: a.use + (u.day?.active_min || 0) }), { tabs: 0, on: 0, use: 0 });
    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[1100px]">
                <thead className="bg-slate-50 text-xs font-bold text-slate-500 uppercase tracking-wider text-left">
                    <tr>
                        <th className={th}>Status</th><th className={th}>User</th><th className={th}>Page</th>
                        <th className={th}>Device · IP</th><th className={th}>Last tap / key</th><th className={th}>Online since / left</th>
                        <th className={`${th} text-right`}>Online · in use</th>
                        <th className={`${th} w-[22%]`}>The day <span className="normal-case font-normal">{qh(range[0])}–{qh(range[1] % 96)}</span></th>
                    </tr>
                </thead>
                <tbody>
                    {!rows.length && <tr><td colSpan={8} className="px-3 py-4 text-slate-400">Nobody for this filter.</td></tr>}
                    {rows.map(u => {
                        const on = ['LIVE', 'IDLE', 'BACKGROUND'].includes(u.status);
                        const others = u.pages.filter(p => (p.key || p.page) && pageLabel(p.key, p.page) !== pageLabel(u.page_key, u.page));
                        return (
                            <tr key={u.user_id} className={`border-t border-slate-100 ${on ? '' : 'text-slate-500'}`}>
                                <td className={td}><Chip s={u.status} /></td>
                                <td className={td}><span className="font-semibold text-slate-800 whitespace-nowrap">{u.name}</span>{u.floor && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-[11px] font-semibold text-slate-500">floor</span>}<span className="block text-xs text-slate-500 whitespace-nowrap">{u.role_label}</span></td>
                                <td className={td}>
                                    <span className="font-medium text-slate-800" title={u.page || ''}>{pageLabel(u.page_key, u.page)}</span>
                                    {others.length > 0 && <span className="ml-1 text-xs text-slate-500 whitespace-nowrap" title={others.map(p => pageLabel(p.key, p.page)).join(', ')}>+{others.length} more</span>}
                                    {u.tabs > 0 && <span className="block text-xs text-slate-500">{u.tabs} tab(s){u.devices > 1 ? ` · ${u.devices} devices` : ''}</span>}
                                </td>
                                <td className={`${td} whitespace-nowrap`}><span className="inline-flex items-center gap-1.5 text-slate-700"><DeviceIcon d={u.device} />{DEVICE[u.device] || '—'}</span><span className="block text-xs text-slate-500 font-mono">{u.ip || ''}</span></td>
                                <td className={`${td} whitespace-nowrap`}>{ago(u.last_active_at, now)}</td>
                                <td className={`${td} whitespace-nowrap`}>{on ? new Date(u.since).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : `left ${ago(u.last_seen_at, now)}`}</td>
                                <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{hm(u.day?.online_min)} · <b>{hm(u.day?.active_min)}</b></td>
                                <td className={td}><Strip buckets={u.day?.buckets} range={range} /></td>
                            </tr>
                        );
                    })}
                </tbody>
                <tfoot><tr className="border-t-2 border-slate-200 bg-slate-50 font-black tabular-nums">
                    <td className={th} colSpan={2}>Total · {rows.length} user(s)</td><td className={th}>{T.tabs} tab(s)</td><td colSpan={3} />
                    <td className={`${th} text-right whitespace-nowrap`}>{hm(T.on)} · {hm(T.use)}</td><td className={`${th} text-xs font-normal text-slate-500`}>{d.idle_minutes} min without a tap or key = idle</td>
                </tr></tfoot>
            </table>
        </div>
    );
}
