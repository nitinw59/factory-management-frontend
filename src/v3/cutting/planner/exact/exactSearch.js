// The cutting planner's exact search (engine rework phase 5a, owner 12 Dec 2026: "build 5a, most garments first").
// Runs in the planner's browser (a Web Worker — exact.worker.js), never on the server. For a colour whose reserved fabric
// is short of the band it finds the plan that is best by the owner's ranking, and says whether that is PROVEN:
//   1. the most garments the rolls can cut,
//   2. then the order's proportions — the size furthest behind its order as high as it can be,
//   3. then the least left on the rolls (waste in full, usable end bits half, old end bits used count in its favour).
// Within the planner's limits: CAD markers at most (one per ratio × the width it is made for), pieces a marker, of one size,
// plies a marker at least; at most 4 single-size end-bit lays, each only on old end bits or on what a roll's CAD lays leave
// (less than one of their plies). A marker made for a width may go on wider rolls within the planner's allowance; each roll
// width is cut with one marker width (its own or a narrower one), every such choice is searched.
//
// How (all exact): a "shape" is how many pieces each marker has on each width. For every width, a table over the rolls says
// the most garments its plies can give (end-bit lays included). Shapes and plies that can't reach the garments are dropped by
// that arithmetic, size ratios that can't reach the size share likewise; only the marker sets left are checked against the
// rolls one by one with the HiGHS solver (markers and plies fixed — a small problem).
//
// input: the suggest reply's exact_input (controllers/v3/cutPlannerController.js). highs: the loaded HiGHS module.

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function exactSearch(inp, highs, { budgetMs = 3600e3, onProgress = () => {}, onBest = () => {} } = {}) {
    const t0 = now();
    const over = () => now() - t0 > budgetMs;
    const lim = inp.limits;
    const maxEB = inp.max_eb_lays ?? 4;
    const n = inp.sizes.length;
    const off = new Set(inp.off || []);
    const cap = inp.aim.map((a, i) => (off.has(inp.sizes[i]) ? 0 : Math.max(0, Math.floor(a))));
    const ordered = inp.ordered; const have = inp.have;
    const consIn = inp.cons_in; const eloss = inp.end_loss_in; const minIn = inp.min_end_bit_in;
    const L = (k) => Math.round(consIn * k * 100) / 100 + eloss;
    const KS = []; for (let k = lim.min_pieces; k <= lim.max_pieces; k += 1) if (!inp.max_marker_in || L(k) - eloss <= inp.max_marker_in + 1e-6) KS.push(k);
    if (!KS.length) throw new Error('No marker fits the table with these limits.');
    const EK = [1, 2, 3].filter(k => k <= lim.max_per_size);
    const Lmax = L(KS[KS.length - 1]);
    const J = inp.rolls.map((r, j) => ({ j, in: r.in, g: r.group, old: r.kind === 'END_BIT', store: r.kind === 'STORE', fits: r.fits || [r.group], label: r.label }));
    const gids = [...new Set(J.map(r => r.g))].sort((a, b) => a - b);
    const ebMemo = new Map();
    const ebKs = EK.slice().reverse();   // most pieces an end-bit lay's plies can take from a length of fabric
    const eb = (len) => {
        const key = Math.floor(len * 100); if (ebMemo.has(key)) return ebMemo.get(key);
        let best = 0;
        const rec = (i, rem, acc) => {
            const k = ebKs[i]; const lk = L(k);
            if (i === ebKs.length - 1) { best = Math.max(best, acc + k * Math.floor((rem + 1e-6) / lk)); return; }
            for (let a = 0; a * lk <= rem + 1e-6; a += 1) rec(i + 1, rem - a * lk, acc + a * k);
        };
        if (ebKs.length) rec(0, len, 0);
        ebMemo.set(key, best); return best;
    };
    const pmaxOf = (inch) => { let q = 0; while ((q + 1) * consIn + Math.ceil((q + 1) / lim.max_pieces) * (eloss + 0.01) <= inch + 1e-6) q += 1; return q; };
    const capSum = J.reduce((a, r) => a + pmaxOf(r.in), 0);
    const capTot = cap.reduce((a, b) => a + b, 0);
    const fmt = (x) => (Math.round(x * 10000) / 10000).toString();
    const lin = (t) => t.filter(([k]) => k !== 0).map(([k, x], i) => `${k < 0 ? '-' : (i ? '+' : '')} ${fmt(Math.abs(k))} ${x}`).join(' ') || '0 zz';
    const stats = { shapes: 0, sets: 0, solved: 0, levels: 0 };
    // why a part of the answer is not proven: anything (all), a garment count above the answer (above), a size level above
    // the answer at its garment count (atG), the least-waste step (waste)
    const open = { all: [], above: [], atG: [], waste: [] };

    // ratios with k pieces (sizes switched off, or with nothing left to cut, never in a marker)
    const ratioMemo = new Map();
    const ratios = (k) => {
        if (ratioMemo.has(k)) return ratioMemo.get(k);
        const out = []; const r = new Array(n).fill(0);
        const walk = (i, q) => { if (i === n) { if (q === k) out.push(r.slice()); return; } for (let x = 0; x <= Math.min(lim.max_per_size, cap[i], k - q); x += 1) { r[i] = x; walk(i + 1, q + x); } r[i] = 0; };
        walk(0, 0); ratioMemo.set(k, out); return out;
    };

    // which marker width each roll width is cut with: its own, or a narrower one within the allowance (every roll of the
    // width must suit it); a width another width is cut with is cut with its own marker
    const opts = gids.map(G => gids.filter(g => J.filter(r => r.g === G).every(r => r.fits.includes(g))));
    const assigns = [];
    const pick = (i, cur) => {
        if (assigns.length > 64) return;
        if (i === gids.length) { const m = new Map(gids.map((G, q) => [G, cur[q]])); if ([...m.values()].every(g => m.get(g) === g)) assigns.push(m); return; }
        for (const g of opts[i]) pick(i + 1, [...cur, g]);
    };
    pick(0, []);
    if (assigns.length > 64) open.all.push('too many ways to put markers on the widths — the first 64 searched');

    // one world per assignment: its classes (marker widths) with their rolls, tables, shapes
    const worlds = assigns.map((m) => {
        const cls = [...new Set(m.values())].sort((a, b) => a - b).map(g => ({ g, rolls: J.filter(r => m.get(r.g) === g) }));
        return world(cls);
    });

    function world(cls) {
        const rollOpts = (r, ks) => {
            const out = []; const Ls = ks.map(L); const z = ks.map(() => 0);
            const rec = (i, used) => {
                if (i === ks.length) {
                    const plies = z.reduce((a, b) => a + b, 0);
                    let pc;
                    if (!plies) pc = r.old ? eb(r.in) : 0;
                    else { const rest = r.in - used; const Lm = Math.max(...Ls.filter((_, q) => z[q] > 0)); pc = z.reduce((a, x, q) => a + x * ks[q], 0) + (r.old || rest < Lm ? eb(rest) : 0); }
                    out.push({ z: z.slice(), pc, any: plies > 0 }); return;
                }
                for (let x = 0; used + x * Ls[i] <= r.in + 1e-6; x += 1) { z[i] = x; rec(i + 1, used + x * Ls[i]); }
                z[i] = 0;
            };
            rec(0, 0); return out;
        };
        const tables = new Map();
        const table = (ci, ks) => {
            const key = `${ci}|${ks.join(',')}`; if (tables.has(key)) return tables.get(key);
            const R = cls[ci].rolls; const fab = R.reduce((a, r) => a + r.in, 0);
            const dims = ks.map(k => Math.min(Math.floor(fab / L(k)), Math.floor(capTot / k)) + 1);
            const size = dims.reduce((a, b) => a * b, 1);
            const ro = R.map(r => rollOpts(r, ks)); const work = size * ro.reduce((a, o) => a + o.length, 0);
            if (ks.length > 2 || size > 2e6 || work > 4e8) { tables.set(key, null); return null; }
            let pc = new Float64Array(size).fill(-Infinity); pc[0] = 0;
            const idx = (v) => (v.length === 1 ? v[0] : v[0] * dims[1] + v[1]);
            for (const os of ro) {
                const np = new Float64Array(size).fill(-Infinity);
                for (let s = 0; s < size; s += 1) {
                    if (pc[s] === -Infinity) continue;
                    const a = ks.length === 1 ? [s] : [Math.floor(s / dims[1]), s % dims[1]];
                    for (const o of os) { const b = a.map((x, q) => x + o.z[q]); if (b.some((x, q) => x >= dims[q])) continue; const t = idx(b); if (pc[s] + o.pc > np[t]) np[t] = pc[s] + o.pc; }
                }
                pc = np;
            }
            let maxPc = -Infinity;
            for (let s = 0; s < size; s += 1) { const a = ks.length === 1 ? [s] : [Math.floor(s / dims[1]), s % dims[1]]; if (a.every(x => x >= lim.min_plies) && pc[s] > maxPc) maxPc = pc[s]; }
            // two markers on the width: the most the second can bring for each ply count of the first
            let rowMax = null;
            if (ks.length === 2) { rowMax = new Float64Array(dims[0]).fill(-Infinity); for (let a = 0; a < dims[0]; a += 1) for (let b = lim.min_plies; b < dims[1]; b += 1) { const v = pc[a * dims[1] + b]; if (v > rowMax[a]) rowMax[a] = v; } }
            const tb = { dims, pc, idx, maxPc, rowMax }; tables.set(key, tb); return tb;
        };
        const coarseMemo = new Map();
        const coarse = (ci, ks0) => {
            const ks = [...new Set(ks0)].sort((a, b) => a - b); const key = `${ci}|${ks.join(',')}`; if (coarseMemo.has(key)) return coarseMemo.get(key);
            let pc = 0;
            for (const r of cls[ci].rolls) { let mp = 0; for (const o of rollOpts(r, ks)) { if (!(o.any || r.old)) continue; if (o.pc > mp) mp = o.pc; } pc += mp; }
            coarseMemo.set(key, pc); return pc;
        };
        const none = cls.map((c, ci) => coarse(ci, []));
        const shapes = [];
        const rec = (ci, left, cur) => {
            if (ci === cls.length) { if (cur.some(x => x.length)) shapes.push(cur.map(x => x.slice())); return; }
            rec(ci + 1, left, [...cur, []]);
            const multi = (from, acc) => { if (acc.length) rec(ci + 1, left - acc.length, [...cur, acc]); if (acc.length === left) return; for (let i = from; i < KS.length; i += 1) multi(i, [...acc, KS[i]]); };
            if (left > 0) multi(0, []);
        };
        rec(0, lim.max_markers, []);
        const ubs = shapes.map(sh => sh.reduce((a, ks, ci) => a + (ks.length ? coarse(ci, ks) : none[ci]), 0));
        stats.shapes += shapes.length;
        return { cls, table, shapes, ubs, none, ub: Math.max(0, ...ubs) };
    }
    // each width cut with its own marker first (the plain plan), then the ones that put narrower markers on wider rolls —
    // those can have far more marker sets
    worlds.sort((a, b) => b.cls.length - a.cls.length);

    // marker sets of a world that can reach every size's need and N garments (arithmetic only). Each world and level has its
    // own work limit and keeps at most KEEP sets (a set past either is not checked — said so in why)
    const NODE_CAP = 1e8; const KEEP = 5000;
    function candidates(w, need, N) {
        const out = []; const why = []; let nodes = 0;
        w.shapes.forEach((sh, si) => {
            if (w.ubs[si] < N || nodes > NODE_CAP || out.length >= KEEP) return;
            const W = []; let exact = true;
            sh.forEach((ks, ci) => { if (!ks.length) return; const tb = w.table(ci, ks); if (!tb) exact = false; W.push({ ci, g: w.cls[ci].g, ks, tb }); });
            if (!exact) { why.push('a shape with three markers on one width is not searched one by one'); return; }
            const nonePc = sh.reduce((a, ks, ci) => a + (ks.length ? 0 : w.none[ci]), 0);
            if (W.reduce((a, x) => a + x.tb.maxPc, 0) + nonePc < N) return;
            const M = W.flatMap((x, wi) => x.ks.map((k, q) => ({ wi, q, k, last: q === x.ks.length - 1 })));
            const cad = new Array(n).fill(0); const picked = []; const pv = W.map(x => x.ks.map(() => 0));
            const restMax = W.map((_, wi) => W.slice(wi + 1).reduce((a, x) => a + x.tb.maxPc, 0));
            const walk = (mi, pcs, ebCap, prevR) => {
                if (nodes > NODE_CAP || out.length >= KEEP) return; nodes += 1;
                if (mi === M.length) {
                    let tot = 0, cnt = 0; for (let s = 0; s < n; s += 1) { const dd = need[s] - cad[s]; if (dd > 0) { tot += dd; cnt += 1; } }
                    const cap2 = ebCap + nonePc;
                    if (cnt > maxEB || tot > cap2) return;
                    const cadTot = cad.reduce((a, b) => a + b, 0);
                    const room = cap.reduce((a, c, s) => a + Math.max(c - cad[s], 0), 0);
                    if (cadTot + Math.min(cap2, room) < N) return;
                    out.push({ w, mk: picked.map(x => ({ ...x, r: x.r.slice() })), cad: cad.slice(), spare: cap2 - tot });
                    return;
                }
                const m = M[mi]; const x = W[m.wi]; const R = ratios(m.k);
                const same = mi > 0 && M[mi - 1].wi === m.wi && M[mi - 1].k === m.k;
                const r0 = same ? prevR + 1 : 0;
                // the most plies each ratio can take before a size goes over (once per step, not per ply)
                const maxP = new Int32Array(R.length);
                for (let ri = r0; ri < R.length; ri += 1) { let mp = Infinity; const r = R[ri]; for (let s = 0; s < n; s += 1) if (r[s]) mp = Math.min(mp, Math.floor((cap[s] - cad[s]) / r[s])); maxP[ri] = mp === Infinity ? 0 : mp; }
                for (let pl = lim.min_plies; pl < x.tb.dims[m.q]; pl += 1) {
                    pv[m.wi][m.q] = pl;
                    // the rolls first: can this width still give enough garments at these plies? (no ratio needed to know)
                    let pc = 0; let t = -1;
                    if (m.last) {
                        t = x.tb.idx(pv[m.wi]); pc = x.tb.pc[t];
                        if (!(pc > -Infinity) || pcs + pc + restMax[m.wi] + nonePc < N) continue;
                    } else if (x.tb.rowMax && pcs + x.tb.rowMax[pl] + restMax[m.wi] + nonePc < N) continue;
                    for (let ri = r0; ri < R.length; ri += 1) {
                        if (pl > maxP[ri]) continue;
                        const r = R[ri];
                        for (let s = 0; s < n; s += 1) cad[s] += r[s] * pl;
                        picked.push({ ci: x.ci, g: x.g, k: m.k, r, p: pl });
                        if (m.last) walk(mi + 1, pcs + pc, ebCap + pc - x.ks.reduce((a, k, q) => a + k * pv[m.wi][q], 0), ri);
                        else walk(mi + 1, pcs, ebCap, ri);
                        picked.pop();
                        for (let s = 0; s < n; s += 1) cad[s] -= r[s] * pl;
                    }
                }
            };
            walk(0, 0, 0, -1);
        });
        if (nodes > NODE_CAP || out.length >= KEEP) why.push('too many marker sets to list them all');
        return { list: out, why };
    }

    // HiGHS with the markers and plies fixed: the rolls, and up to 4 single-size end-bit lays for what the sizes still need
    function solveFixed(cd, need, G, objective) {
        const { w } = cd; const C = []; const bounds = []; const ints = []; const bins = [];
        const clsOf = new Map(); w.cls.forEach((c, ci) => c.rolls.forEach(r => clsOf.set(r.j, ci)));
        const Z = []; cd.mk.forEach((m, i) => { for (const r of w.cls[m.ci].rolls) { const ub = Math.floor((r.in + 1e-6) / L(m.k)); if (ub > 0) Z.push({ id: `z${i}r${r.j}`, i, k: m.k, r, ub }); } });
        const hostCls = new Set(cd.mk.map(m => m.ci));
        const F = [];
        for (let s = 0; s < n; s += 1) if (cap[s] > cd.cad[s]) for (const k of EK) for (const r of J) { if (!r.old && !hostCls.has(clsOf.get(r.j))) continue; const ub = Math.floor((r.in + 1e-6) / L(k)); if (ub > 0) F.push({ id: `f${s}k${k}r${r.j}`, s, k, r, ub, fg: `yf${s}k${k}g${r.g}` }); }
        const FG = [...new Set(F.map(f => f.fg))];
        cd.mk.forEach((m, i) => C.push(`pl${i}: ${lin(Z.filter(z => z.i === i).map(z => [1, z.id]))} = ${m.p}`));
        for (let s = 0; s < n; s += 1) {
            const t = F.filter(f => f.s === s).map(f => [f.k, f.id]); const dd = need[s] - cd.cad[s];
            if (t.length) C.push(`hi${s}: ${lin(t)} <= ${cap[s] - cd.cad[s]}`);
            if (dd > 0) { if (!t.length) return { ok: false }; C.push(`lo${s}: ${lin(t)} >= ${dd}`); }
        }
        const cadTot = cd.cad.reduce((a, b) => a + b, 0);
        // the garments: a hard floor only for the yes/no check — the least-waste step rewards each end-bit garment instead
        // (the solver proves that far quicker) and a plan below G is set aside after
        if (G > cadTot && !F.length) return { ok: false };
        if (G > cadTot && objective !== 'left') C.push(`tot: ${lin(F.map(f => [f.k, f.id]))} >= ${G - cadTot}`);
        const leftT = [];
        for (const r of J) {
            const zt = Z.filter(z => z.r === r); const ft = F.filter(f => f.r === r); if (!zt.length && !ft.length) continue;
            const usedL = [...zt.map(z => [L(z.k), z.id]), ...ft.map(f => [L(f.k), f.id])]; const j = r.j;
            C.push(`len${j}: ${lin(usedL)} <= ${fmt(r.in)}`);
            if (!r.old && ft.length) {
                C.push(`hc${j}: ${lin([...zt.map(z => [1, `h${z.id}`]), [-1, `c${j}`]])} >= 0`);
                for (const z of zt) { C.push(`ha${z.id}: ${z.id} - h${z.id} >= 0`); C.push(`hr${z.id}: ${lin([...zt.map(q => [-L(q.k), q.id]), [r.in, `h${z.id}`]])} <= ${fmt(L(z.k) - 1e-3)}`); bins.push(`h${z.id}`); }
                for (const f of ft) C.push(`fc${f.id}: ${f.id} - ${f.ub} c${j} <= 0`);
                bins.push(`c${j}`);
            }
            if (objective === 'left') {
                const big = [...zt, ...ft].reduce((a, x) => a + x.ub, 0);
                C.push(`use${j}: ${lin([...zt.map(z => [1, z.id]), ...ft.map(f => [1, f.id]), [-big, `u${j}`]])} <= 0`);
                C.push(`ecl${j}: ${lin([...usedL.map(([a, b]) => [-a, b]), [-minIn, `e${j}`], [-Lmax, `q${j}`]])} >= ${fmt(-r.in)}`);
                C.push(`eq${j}: e${j} + q${j} <= 1`);
                C.push(`wst${j}: ${lin([[1, `w${j}`], ...usedL, [-r.in, `u${j}`], [r.in, `e${j}`], [r.in, `q${j}`]])} >= 0`);
                C.push(`end${j}: ${lin([[1, `b${j}`], ...usedL.map(([a, b]) => [0.5 * a, b]), [-r.in, `u${j}`], [-r.in, `e${j}`], [r.in, `q${j}`]])} >= ${fmt(-1.5 * r.in)}`);
                bins.push(`u${j}`, `e${j}`, `q${j}`);
                leftT.push([1, `w${j}`], [1, `b${j}`]); if (r.old) leftT.push([-0.5 * r.in, `u${j}`]); if (r.store) leftT.push([40, `u${j}`]);
            }
        }
        for (const f of F) C.push(`fy${f.id}: ${f.id} - ${f.ub} ${f.fg} <= 0`);
        if (FG.length) C.push(`eb: ${lin(FG.map(x => [1, x]))} <= ${maxEB}`);
        bounds.push(...Z.map(z => `0 <= ${z.id} <= ${z.ub}`), ...F.map(f => `0 <= ${f.id} <= ${f.ub}`));
        ints.push(...Z.map(z => z.id), ...F.map(f => f.id)); bins.push(...FG);
        const obj = objective === 'left' ? lin([...leftT, ...F.map(f => [-1e5 * f.k, f.id])]) : '0 zz';
        const lp = `Minimize\n obj: ${obj}\nSubject To\n ${C.join('\n ')}\nBounds\n ${bounds.join('\n ')}\nGeneral\n ${ints.join(' ')}\nBinary\n ${bins.join(' ')}\nEnd\n`;
        const left = Math.max(1, (budgetMs - (now() - t0)) / 1000);
        const res = highs.solve(lp, { time_limit: Math.min(60, left), mip_rel_gap: 0, output_flag: false });
        stats.solved += 1;
        const garm = (cols) => cadTot + F.reduce((a, f) => a + f.k * Math.round((cols[f.id] || {}).Primal || 0), 0);
        // val: what is left on the rolls (the objective without its end-bit garment reward); plans compare garments first
        const out = (proven) => { const g = garm(res.Columns); return { ok: true, proven, garments: g, val: res.ObjectiveValue + (objective === 'left' ? 1e5 * (g - cadTot) : 0), cols: res.Columns, Z, F }; };
        if (res.Status === 'Optimal') return garm(res.Columns) >= G ? out(true) : { ok: false };
        if (res.Status === 'Infeasible') return { ok: false };
        if (res.Columns && Number.isFinite(res.ObjectiveValue) && res.ObjectiveValue < 1e29) return garm(res.Columns) >= G ? out(false) : { ok: false, undecided: true };
        return { ok: false, undecided: true };
    }

    // the plan as rows + what the rolls keep
    function planOf(cd, res, G, t, proof) {
        const val = (id) => Math.round((res.cols[id] || {}).Primal || 0);
        const planned = cd.cad.slice(); const ebl = new Map();
        for (const f of res.F) { const q = val(f.id); if (q > 0) { planned[f.s] += q * f.k; const key = `${f.s}|${f.k}|${f.r.g}`; ebl.set(key, (ebl.get(key) || 0) + q); } }
        let waste = 0, ends = 0, part = 0, idle = 0, used = 0;
        for (const r of J) {
            const u = res.Z.filter(z => z.r === r).reduce((a, z) => a + val(z.id) * L(z.k), 0) + res.F.filter(f => f.r === r).reduce((a, f) => a + val(f.id) * L(f.k), 0);
            if (u <= 0) { if (r.old && r.in >= minIn) idle += r.in; continue; }
            used += 1; const rest = r.in - u; if (rest < minIn) waste += rest; else if (rest < Lmax) ends += rest; else part += rest;
        }
        const got = planned.map((x, i) => x + have[i]);
        const worst = Math.min(...ordered.map((o, i) => (o > 0 ? got[i] / o : Infinity)));
        return {
            proven: proof.garments && proof.share && proof.waste, proof, garments: planned.reduce((a, b) => a + b, 0), share_pct: Math.round(worst * 1000) / 10, level_pct: Math.round(t * 1000) / 10,
            planned: Object.fromEntries(inp.sizes.map((s, i) => [s, planned[i]])),
            markers: cd.mk.map(m => ({ ratio: Object.fromEntries(inp.sizes.map((s, i) => [s, m.r[i]]).filter(([, v]) => v > 0)), plies: m.p, pieces: m.k, group: m.g })),
            end_bits: [...ebl].map(([key, q]) => { const [s, k, g] = key.split('|').map(Number); return { ratio: { [inp.sizes[s]]: k }, plies: q, pieces: k, group: g }; }),
            rolls: { total: J.length, used, waste_in: waste, ends_in: ends, part_in: part, idle_in: idle },
            ceiling: G,
        };
    }

    // ---- 1. the most garments: from what the rolls can give at most, down
    const sharesOf = () => [...new Set(ordered.flatMap((o) => (o > 0 ? Array.from({ length: o + 1 }, (_, a) => a / o) : [])))].filter(t => t > 0).sort((a, b) => b - a);
    const lv = sharesOf();
    const needOf = (t) => ordered.map((o, i) => Math.max(Math.ceil(t * o - 1e-9) - have[i], 0));
    const Gtop = Math.min(capSum, capTot, Math.max(0, ...worlds.map(w => w.ub)));
    const uniq = (a) => [...new Set(a)];
    onProgress({ stage: 'garments', text: `The rolls give at most ${Gtop} garments — looking for a plan that cuts them` });
    for (let G = Gtop; G > 0; G -= 1) {
        if (over()) break;
        open.above.push(...open.atG); open.atG = [];
        // ---- 2. at G garments: the size furthest behind as high as it can be (levels from the top down)
        for (const t of lv) {
            if (over()) break;
            const need = needOf(t);
            if (need.some((x, i) => x > cap[i])) continue;
            const N = Math.max(need.reduce((a, b) => a + b, 0), G);
            if (N > G) continue;
            stats.levels += 1;
            // world by world: list its marker sets, check them on the rolls until one cuts G garments at this level
            const live = worlds.filter(w => w.ub >= N);
            const lists = []; let any = null; const why = [];
            for (const w of live) {
                if (over()) { why.push('the time ran out'); break; }
                const c = candidates(w, need, N); why.push(...c.why);
                c.list.sort((a, b) => b.spare - a.spare); lists.push(c.list); stats.sets += c.list.length;
                if (!c.list.length) continue;
                onProgress({ stage: 'check', text: `${G} garments, every size at least ${(t * 100).toFixed(1)} % of its order: ${c.list.length} marker set(s) to check on the rolls` });
                for (const cd of c.list) {
                    if (over()) { why.push('the time ran out'); break; }
                    const r0 = solveFixed(cd, need, G, 'feasible');
                    if (r0.ok) { any = { cd, r0 }; break; }
                    if (r0.undecided) why.push('some marker sets were not decided in time');
                }
                if (any) break;
            }
            if (!any) { open.atG.push(...why); continue; }
            // most garments and sizes: proven unless something above was left open
            const proof = () => ({ garments: !open.all.length && !open.above.length, share: !open.all.length && !open.atG.length, waste: false });
            onBest(planOf(any.cd, any.r0, G, t, proof()));
            // ---- 3. the least left on the rolls, among every marker set at this level (the other worlds listed now)
            for (const w of live.slice(lists.length)) {
                if (over()) { open.waste.push('the time ran out'); break; }
                onProgress({ stage: 'list', text: `Found ${G} garments at ${(t * 100).toFixed(1)} % — listing the marker sets that put narrower markers on wider rolls, for the least waste` });
                const c = candidates(w, need, N); open.waste.push(...c.why);
                c.list.sort((a, b) => b.spare - a.spare); lists.push(c.list); stats.sets += c.list.length;
            }
            open.waste.push(...why.filter(x => x !== 'some marker sets were not decided in time'));
            // progress at most twice a second — a set refused at once would otherwise flood the page with messages
            const all = lists.flat(); let checked = 0; let shown = 0;
            let best = null;
            for (const cd of all) {
                if (over()) { open.waste.push('the time ran out'); break; }
                if (now() - shown > 500) { shown = now(); onProgress({ stage: 'waste', checked, sets: all.length, text: `Found ${G} garments at ${(t * 100).toFixed(1)} % — now the least waste: ${checked} of ${all.length} marker set(s) checked` }); }
                const r1 = solveFixed(cd, need, G, 'left'); checked += 1;
                if (r1.undecided) { open.waste.push('some marker sets were not decided in time'); continue; }
                if (r1.ok && !r1.proven) open.waste.push('some marker sets were not decided in time');
                if (r1.ok && (!best || r1.garments > best.garments || (r1.garments === best.garments && r1.val < best.val - 1e-9))) { best = { cd, ...r1 }; onBest({ ...planOf(cd, r1, G, t, proof()), waste_checked: checked, waste_sets: all.length }); }
            }
            const pf = { ...proof(), waste: !open.all.length && !open.waste.length && checked === all.length };
            const plan = planOf(best ? best.cd : any.cd, best || any.r0, G, t, pf);
            plan.why_not_proven = uniq([...open.all, ...open.above, ...open.atG, ...open.waste]);
            plan.waste_checked = checked; plan.waste_sets = all.length;
            plan.seconds = Math.round((now() - t0) / 100) / 10;
            plan.stats = stats;
            return plan;
        }
    }
    return { none: true, why_not_proven: uniq([...open.all, ...open.above, ...open.atG]), seconds: Math.round((now() - t0) / 100) / 10, stats, timed_out: over() };
}
