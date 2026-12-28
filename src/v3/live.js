// 3.0 live refresh (13 Oct 2026): one websocket per browser tab to the backend's /ws, shared by every
// 3.0 screen that wants fresh numbers (My work, the Approvals badge and inbox, requisition lists).
// The server sends { type: 'V3_CHANGED', areas } after any 3.0 change; subscribers re-read their own
// data ~2 s later (one refresh for a burst). Backup: re-check every 5 minutes and when the tab is shown
// again, and after the socket reconnects (a message may have been missed while it was down).
import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../utils/api';

const subs = new Set();          // (reason) => void
const msgSubs = new Set();       // (message) => void — typed messages (stage approvals, 18 Oct 2026)
const listeners = new Set();     // connection status listeners
let ws = null;
let retryTimer = null;
let debounce = null;
let connected = false;
let missed = false;              // a change arrived while the tab was hidden
let lastFire = Date.now();
const BACKUP_MS = 5 * 60 * 1000;

// Presence (28 Dec 2026, migration 136 — Admin → Users online): every 3.0 tab keeps the socket open and says which page it is on,
// whether it is in view, and — at most once a minute — that someone tapped or typed (a scanner types too). Content-free.
let keepOpen = 0;                // usePresence / usePresenceWatch holders
let here = { page: null, key: null };
let lastInput = 0;               // last tap / key in this tab
let sentInput = 0;               // the last tap / key the server was told about
let lastSentAt = 0;
let watching = 0;                // Admin → Users online open in this tab
const wanted = () => subs.size > 0 || msgSubs.size > 0 || keepOpen > 0;
function send(obj) { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; } } catch { /* sent with the next one */ } return false; }
function sendPresence() {
    if (!keepOpen) return;
    const visible = typeof document === 'undefined' ? true : document.visibilityState === 'visible';
    if (send({ type: 'PRESENCE', page: here.page, key: here.key, visible, input_ago_ms: lastInput ? Date.now() - lastInput : undefined })) { sentInput = lastInput; lastSentAt = Date.now(); }
}
const setConnected = (v) => { connected = v; listeners.forEach(f => f(v)); };

function fire(reason) {
    if (document.visibilityState !== 'visible') { missed = true; return; }
    missed = false;
    lastFire = Date.now();
    subs.forEach(f => { try { f(reason); } catch { /* one screen failing doesn't stop the others */ } });
}
function schedule(reason) {
    clearTimeout(debounce);
    debounce = setTimeout(() => fire(reason), 2000);
}

function connect() {
    if (ws || !wanted()) return;
    const token = localStorage.getItem('factory_token');
    if (!token) return;
    let wasDown = !connected;
    try {
        ws = new WebSocket(`${API_BASE_URL.replace(/^http/, 'ws')}/ws?token=${token}`);
    } catch { ws = null; retryTimer = setTimeout(connect, 10000); return; }
    ws.onopen = () => { setConnected(true); sendPresence(); if (watching) send({ type: 'PRESENCE_WATCH', on: true }); if (wasDown && lastFire < Date.now() - 3000) schedule('reconnect'); wasDown = false; };
    ws.onmessage = (e) => {
        try {
            const m = JSON.parse(e.data);
            if (m.type === 'V3_CHANGED') schedule('change');
            else msgSubs.forEach(f => { try { f(m); } catch { /* one listener failing doesn't stop the others */ } });
        } catch { /* not ours */ }
    };
    ws.onclose = (e) => {
        ws = null;
        setConnected(false);
        if (e.code === 4001) return;   // token refused: the app's own session handling logs out
        if (wanted()) retryTimer = setTimeout(connect, 5000);
    };
    ws.onerror = () => { try { ws?.close(); } catch { /* closing anyway */ } };
}
function disconnect() {
    clearTimeout(retryTimer);
    if (ws) { ws.onclose = null; try { ws.close(); } catch { /* already closed */ } ws = null; }
    setConnected(false);
}

if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && subs.size && (missed || Date.now() - lastFire > BACKUP_MS)) schedule('visible');
    });
    setInterval(() => { if (subs.size && Date.now() - lastFire > BACKUP_MS) fire('backup'); }, 60 * 1000);
    document.addEventListener('visibilitychange', () => sendPresence());
    const tapped = () => {
        const first = lastInput < Date.now() - 4 * 60 * 1000;   // back after a pause: tell the server at once (idle → live)
        lastInput = Date.now();
        if (first || Date.now() - lastSentAt > 60 * 1000) sendPresence();
    };
    ['pointerdown', 'keydown'].forEach(e => window.addEventListener(e, tapped, { capture: true, passive: true }));
    setInterval(() => { if (lastInput > sentInput) sendPresence(); }, 60 * 1000);
}

// Call `onChange` whenever 3.0 work may have changed. Returns whether the live connection is up.
// minGapMs (31 Oct 2026, production slowdown): at most one refresh per gap — a burst of changes while checkers scan
// gives one refresh at the end of the gap, not one every 2 s (the Floor page and the Line loading board read every batch).
export function useV3Live(onChange, enabled = true, { minGapMs = 0 } = {}) {
    const cb = useRef(onChange);
    cb.current = onChange;
    const gap = useRef(minGapMs);
    gap.current = minGapMs;
    const [up, setUp] = useState(connected);
    useEffect(() => {
        if (!enabled) return undefined;
        let last = 0;
        let later = null;
        const run = (reason) => { last = Date.now(); cb.current?.(reason); };
        const f = (reason) => {
            const wait = last + gap.current - Date.now();
            if (!gap.current || wait <= 0) run(reason);
            else if (!later) later = setTimeout(() => { later = null; run(reason); }, wait);
        };
        subs.add(f);
        listeners.add(setUp);
        setUp(connected);   // 24 Dec 2026: switched on after the socket was already open (e.g. by the Tagged bubble) — show Live, not Offline
        connect();
        return () => {
            clearTimeout(later);
            subs.delete(f);
            listeners.delete(setUp);
            if (!wanted()) disconnect();
        };
    }, [enabled]);
    return up;
}

// Receive typed websocket messages — shares the one socket with useV3Live.
export function useV3Message(onMessage, enabled = true) {
    const cb = useRef(onMessage);
    cb.current = onMessage;
    useEffect(() => {
        if (!enabled) return undefined;
        const f = (m) => cb.current?.(m);
        msgSubs.add(f);
        connect();
        return () => {
            msgSubs.delete(f);
            if (!wanted()) disconnect();
        };
    }, [enabled]);
}

// Every 3.0 page (V3Layout, office and floor): keep the socket open and tell the server where this tab is.
export function usePresence(page, key, enabled = true) {
    useEffect(() => {
        if (!enabled) return undefined;
        keepOpen++;
        connect();
        return () => { keepOpen--; if (!wanted()) disconnect(); };
    }, [enabled]);
    useEffect(() => {
        if (!enabled) return;
        here = { page: page || null, key: key || null };
        sendPresence();
    }, [page, key, enabled]);
}

// Admin → Users online: told (content-free, at most every 3 s) when someone comes, goes or changes page.
export function usePresenceWatch(onChange, enabled = true) {
    const cb = useRef(onChange);
    cb.current = onChange;
    useEffect(() => {
        if (!enabled) return undefined;
        const f = (m) => { if (m?.type === 'PRESENCE_CHANGED') cb.current?.(); };
        msgSubs.add(f);
        watching++;
        connect();
        send({ type: 'PRESENCE_WATCH', on: true });
        return () => {
            msgSubs.delete(f);
            watching--;
            if (!watching) send({ type: 'PRESENCE_WATCH', on: false });
            if (!wanted()) disconnect();
        };
    }, [enabled]);
}
