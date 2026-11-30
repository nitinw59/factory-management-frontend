// LOCAL TEST MODE (20 Oct 2026): log in as any user without Google, to test the portals one after another.
// Shown only in a development build (`npm start`) opened on this machine, and only when the backend answers
// /api/auth/dev/users — which it does only with DEV_LOGIN=true, a local database and a request from this machine
// (see factory-management-backend/routes/devLoginRoutes.js). A production build never contains it.
// 30 Nov 2026: also on a phone / tablet on the Wi-Fi (the page opened at the Mac's local network address) when the
// backend has DEV_LOGIN_LAN=true — the PIN (DEV_LOGIN_PIN) is asked once per browser session.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../utils/api';

const RECENT_KEY = 'devLogin.recent';
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } };
const saveRecent = (id) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter(x => x !== id)].slice(0, 6))); } catch { /* private window */ } };
const roleLabel = (r) => String(r || 'no role').replace(/_/g, ' ');
const PIN_KEY = 'devLogin.pin';
const readPin = () => { try { return sessionStorage.getItem(PIN_KEY) || ''; } catch { return ''; } };
const savePin = (p) => { try { if (p) sessionStorage.setItem(PIN_KEY, p); else sessionStorage.removeItem(PIN_KEY); } catch { /* private window */ } };
const LAN_HOST = /^(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
const onThisMachine = () => ['localhost', '127.0.0.1'].includes(window.location.hostname);

export const devLoginPossible = () => process.env.NODE_ENV === 'development'
    && (onThisMachine() || LAN_HOST.test(window.location.hostname));
const pinHeaders = (pin) => (pin ? { 'X-Dev-Pin': pin } : {});

export default function DevLoginPanel() {
    const navigate = useNavigate();
    const [users, setUsers] = useState(null);   // null = not available (panel hidden)
    const [q, setQ] = useState('');
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const [pinAsk, setPinAsk] = useState(null);   // { error } when the local network needs the PIN
    const [pin, setPin] = useState('');
    const recent = readRecent();

    const loadUsers = (p) => fetch(`${API_BASE_URL}/api/auth/dev/users`, { headers: pinHeaders(p) }).then(async r => {
        if (r.ok) { setUsers(await r.json()); setPinAsk(null); return; }
        const d = await r.json().catch(() => null);
        if (r.status === 401 || r.status === 429) { savePin(''); setPinAsk({ error: p ? (d?.error || 'Wrong PIN.') : '' }); return; }
        setUsers(null);
    }).catch(() => setUsers(null));
    useEffect(() => {
        if (!devLoginPossible()) return;
        loadUsers(readPin());
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps

    const groups = useMemo(() => {
        const s = q.trim().toLowerCase();
        const list = (users || []).filter(u => !s || `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(s));
        const m = new Map();
        for (const u of list) { const k = u.role || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(u); }
        return [...m.entries()];
    }, [users, q]);

    if (pinAsk) return (
        <form className="w-full mt-6 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/70 p-3" onSubmit={e => { e.preventDefault(); savePin(pin.trim()); loadUsers(pin.trim()); }}>
            <p className="text-[11px] font-black uppercase tracking-widest text-amber-800">Test mode — local network</p>
            <p className="text-[11px] text-amber-900/80 mb-2">Enter the test mode PIN (DEV_LOGIN_PIN in the backend's .env).</p>
            <div className="flex gap-2">
                <input value={pin} onChange={e => setPin(e.target.value)} type="password" inputMode="numeric" autoComplete="off" placeholder="PIN" autoFocus
                    className="flex-1 px-3 py-1.5 text-sm border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-amber-500" />
                <button type="submit" disabled={!pin.trim()} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-sm font-bold disabled:opacity-50">Unlock</button>
            </div>
            {pinAsk.error && <p className="text-xs font-semibold text-rose-700 mt-1.5">{pinAsk.error}</p>}
        </form>
    );
    if (!users) return null;

    const loginAs = async (u) => {
        setBusy(u.id); setError('');
        try {
            const r = await fetch(`${API_BASE_URL}/api/auth/dev/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...pinHeaders(readPin()) }, body: JSON.stringify({ userId: u.id }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.token) throw new Error(d.error || 'Test login refused.');
            saveRecent(u.id);
            navigate(`/auth/callback?token=${encodeURIComponent(d.token)}`, { replace: true });   // the normal login path from here
        } catch (err) { setError(err.message); setBusy(null); }
    };
    const recentUsers = recent.map(id => users.find(u => u.id === id)).filter(Boolean);
    const userBtn = (u) => (
        <button key={u.id} type="button" disabled={busy != null} onClick={() => loginAs(u)}
            className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-amber-100 disabled:opacity-50 flex items-baseline gap-2">
            <span className="font-semibold text-slate-800 text-sm">{u.name}</span>
            <span className="text-[11px] text-slate-500 truncate">{u.email}</span>
            {busy === u.id && <span className="ml-auto text-[11px] text-amber-700">logging in…</span>}
        </button>
    );

    return (
        <div className="w-full mt-6 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/70 p-3">
            <p className="text-[11px] font-black uppercase tracking-widest text-amber-800">Test mode — {onThisMachine() ? 'local only' : 'local network'}</p>
            <p className="text-[11px] text-amber-900/80 mb-2">Log in as any user without Google ({users.length} users).</p>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Name, email or role" autoFocus
                className="w-full px-3 py-1.5 text-sm border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-amber-500 mb-2" />
            {error && <p className="text-xs font-semibold text-rose-700 mb-1">{error}</p>}
            <div className="max-h-72 overflow-y-auto -mx-1 px-1">
                {!q && recentUsers.length > 0 && (
                    <div className="mb-1.5">
                        <p className="px-3 pt-1 text-[10px] font-black uppercase tracking-wider text-amber-700">Recent</p>
                        {recentUsers.map(u => <div key={`r${u.id}`}>{userBtn(u)}<p className="px-3 -mt-1 mb-0.5 text-[10px] text-slate-400">{roleLabel(u.role)}</p></div>)}
                    </div>
                )}
                {groups.map(([role, list]) => (
                    <div key={role} className="mb-1.5">
                        <p className="px-3 pt-1 text-[10px] font-black uppercase tracking-wider text-slate-500">{roleLabel(role)} · {list.length}</p>
                        {list.map(userBtn)}
                    </div>
                ))}
                {groups.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No user matches.</p>}
            </div>
        </div>
    );
}
