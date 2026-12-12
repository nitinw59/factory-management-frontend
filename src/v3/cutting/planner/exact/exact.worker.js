/* eslint-disable no-restricted-globals */
// The exact search's Web Worker (cutting planner, phase 5a, 12 Dec 2026): runs exactSearch.js on the planner's PC so the
// server carries no load and the page stays responsive. HiGHS is loaded as a plain script from /solver/ (copied there by
// scripts/copy-solver.js). Messages out: progress { text, checked, sets — the least-waste step's count }, best { plan } (each better plan as it is found — kept if the
// planner stops), done { result }, error { message }.
import { exactSearch } from './exactSearch';

self.onmessage = async (e) => {
    const { input, budgetMs, base } = e.data || {};
    try {
        const root = `${self.location.origin}${base || ''}/solver/`;
        if (typeof self.Module !== 'function') self.importScripts(`${root}highs.js`);
        const highs = await self.Module({ locateFile: (f) => `${root}${f}` });
        self.postMessage({ type: 'progress', text: 'Solver loaded — searching' });
        const result = exactSearch(input, highs, {
            budgetMs,
            onProgress: (p) => self.postMessage({ type: 'progress', text: p.text, checked: p.checked, sets: p.sets }),
            onBest: (plan) => self.postMessage({ type: 'best', plan }),
        });
        self.postMessage({ type: 'done', result });
    } catch (err) {
        self.postMessage({ type: 'error', message: String((err && err.message) || err) });
    }
};
