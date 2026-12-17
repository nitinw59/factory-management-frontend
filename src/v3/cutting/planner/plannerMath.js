// MIRROR of factory-management-backend/controllers/v3/cutPlannerMath.js — keep the two in step (the server checks the same).
// controllers/v3/cutPlannerMath.js
//
// Version 3.0 — the cutting planner's arithmetic (11 Dec 2026, migrations 118 + 119). Pure, no database. The same file is
// copied to the frontend (src/v3/cutting/planner/plannerMath.js) so the sandbox shows what the server will check — keep the
// two in step.
//
// Band per colour × size: low = ⌈ordered × (1 − under %)⌉, high = ⌊ordered × (1 + over %)⌋. The version's under / over %
// apply to every colour unless the colour has its own (colour_bands).
// Total per colour × size = garments already covered outside this version (cut, or on live batches not made from its lays)
// + the version's lays (plies × ratio).
//
// Marker length (owner, 11 Dec 2026: "while planning marker length is not known", then "planner enter average piece
// consumption you calculate marker length"): CAD's length once entered on the lay; until then pieces × the version's
// average consumption a piece for the colour (in the fabric's unit, the marker's own — end loss per ply comes on top),
// shown as "≈". No consumption and no CAD length → the lay's fabric is unknown.
//
// Roll check (owner: "huge issue is with endbits wastage", "rolls are not joined", "usable endbit is 1.5 meter planner can
// edit", "different shades can go in 1 lay as we number each piece", "in real world roll is layed only in 1 marker or max 1
// roll is divided in more than 1 marker"): the order's reserved fabric for the colour — rolls reserved in the store, rolls
// issued to cutting and not used, the order's end bits — is spread lay by lay, whole plies only, each roll on one lay (the
// roll finishing a lay carries its rest into the next). What a roll leaves is waste below the usable end bit, else a usable
// end bit (to end-bit stock); the roll that finishes the plan keeps its rest. See rollFit.

const LEN_PER_IN = { m: 0.0254, yd: 1 / 36 };
const r2 = (n) => Math.round(Number(n) * 100) / 100;

function bandOf(ordered, under, over) {
    const o = Number(ordered) || 0;
    return { lo: Math.ceil(r2(o * (1 - (Number(under) || 0) / 100)) - 1e-9), hi: Math.floor(r2(o * (1 + (Number(over) || 0) / 100)) + 1e-9) };
}

function pctFor(version, colourId) {
    const own = (version.colour_bands || {})[colourId];
    return {
        under: own && own.under_pct != null && own.under_pct !== '' ? Number(own.under_pct) : Number(version.under_pct) || 0,
        over: own && own.over_pct != null && own.over_pct !== '' ? Number(own.over_pct) : Number(version.over_pct) || 0,
        own: Boolean(own && ((own.under_pct != null && own.under_pct !== '') || (own.over_pct != null && own.over_pct !== ''))),
    };
}

// '30:1 34:3 36:3' — the same ratio is the same marker on every colour.
const ratioKey = (ratio) => Object.keys(ratio || {}).filter(k => Number(ratio[k]) > 0).sort().map(k => `${k}:${Number(ratio[k])}`).join(' ');
const piecesOf = (ratio) => Object.values(ratio || {}).reduce((a, b) => a + (Number(b) || 0), 0);
const endLossIn = (settings) => (Number(settings.end_loss_cm) || 0) / 2.54;
// The version's average consumption a piece for a colour, in inches (null when not entered or the unit is not a length).
function consInOf(version, colour) {
    const v = Number(((version && version.consumption) || {})[colour.id]);
    const per = LEN_PER_IN[colour.uom];
    return v > 0 && per ? v / per : null;
}
// The usable end bit, in inches (owner, 11 Dec 2026: "derive it from consumption automatically"; "we can cut single piece or
// single size from endbit"): an end that still gives one garment — the consumption a piece + the end loss a ply. Without a
// consumption: the factory's figure (metres).
function minEndBitIn(version, settings, consIn = null) {
    if (consIn > 0) return consIn + endLossIn(settings);
    const v = Number(settings.min_end_bit_m ?? 1.5);
    return (Number.isFinite(v) ? v : 1.5) / LEN_PER_IN.m;
}
// The rolls as planned: a whole roll's ticket length less the planner's % (owner, 11 Dec 2026: "planner enter minus percentage
// usually it is 0%"); an end bit was measured when it was cut — as it is. ticket_in keeps the ticket's.
function plannedRolls(rolls, minusPct) {
    const k = 1 - Math.min(Math.max(Number(minusPct) || 0, 0), 20) / 100;
    return (rolls || []).map(r => (r.kind === 'END_BIT' || k === 1 ? r : { ...r, ticket_in: r.in, in: r2(r.in * k) }));
}
// The planner's "marker on a wider roll" allowance (inches, the version's) in cm.
const extraCmOf = (version) => Math.min(Math.max(Number((version || {}).extra_width_in) || 0, 0), 20) * 2.54;
// A single-size marker (one piece, or pieces of one size) — what the floor cuts from end bits without a new CAD marker.
const singleSize = (ratio) => Object.values(ratio || {}).filter(n => Number(n) > 0).length <= 1;

// The length a lay is worked out on: CAD's marker when entered, else pieces × the consumption a piece (or none). The factory's
// end loss a ply comes on top of either. (Owner, 11 Dec 2026: "by buffer i meant end loss … remove buffer from plan as each
// marker has endloss by default" — the buffer of migration 120 is no longer added; the column stays, unread.)
function lengthFor(lay, consIn) {
    const given = Number(lay.marker_length_in) || 0;
    if (given > 0) return { in: r2(given), source: 'CAD', estimated: false, cad: given };
    return consIn ? { in: r2(consIn * piecesOf(lay.ratio)), source: 'CONSUMPTION', estimated: true } : null;
}
// a lay the engine planned from the roll ends (its notes say so; the sandbox may carry the flag)
const isEndBitLay = (lay) => Boolean(lay.end_bit) || /^End-bit lay/.test(lay.notes || '');
const layFabricIn = (lay, settings, consIn) => {
    const len = lengthFor(lay, consIn);
    return len ? (Number(lay.plies) || 0) * (len.in + endLossIn(settings)) : 0;
};

// Width groups (owner, 11 Dec 2026: "build phase 2 width groups"): rolls of different widths never share a lay — the marker
// is made for one width. Each roll's width: the roll check's measured width, else the width the store recorded on the roll,
// else the fabric's own (nominal — flagged: the roll has no width of its own). A width the store recorded (at the GRN — required
// since 11 Dec 2026 — opening stock, or Fabric stock) is the roll's real width, as is the roll check's. Rolls are grouped narrowest first, a group spanning at most the
// factory's width tolerance (cut_plan_settings.width_tol_cm); mix_width puts every roll in one group. A roll with no width
// at all joins the only group, or its own "width unknown" group beside measured ones.
// rolls: [{ ..., width_cm, width_src: 'MEASURED' | 'GRN' | 'STORE' | 'NOMINAL' | null, width_unit? }] → the same rolls with group + group_label.
const WIDTH_CM = { in: 2.54, cm: 1 };
const widthCm = (w, unit) => (Number(w) > 0 && WIDTH_CM[unit] ? Math.round(Number(w) * WIDTH_CM[unit] * 100) / 100 : null);
function widthGroups(rolls, tolCm, mix) {
    const tol = Math.max(Number(tolCm) || 0, 0) + 1e-6;
    const fmt = (n) => String(Math.round(n * 10) / 10);
    const known = rolls.filter(r => r.width_cm > 0).sort((a, b) => a.width_cm - b.width_cm);
    const groups = [];
    for (const r of known) {
        const g = groups[groups.length - 1];
        if (g && (mix || r.width_cm - g.lo <= tol)) { g.hi = r.width_cm; g.rolls.push(r); } else groups.push({ lo: r.width_cm, hi: r.width_cm, rolls: [r] });
    }
    const none = rolls.filter(r => !(r.width_cm > 0));
    if (none.length) { if (groups.length && (groups.length === 1 || mix)) groups[0].rolls.push(...none); else groups.push({ lo: null, hi: null, rolls: none }); }
    const label = (g) => {
        if (g.lo == null) return 'width unknown';
        const inch = g.rolls.every(r => !(r.width_cm > 0) || r.width_unit === 'in');
        const k = inch ? 2.54 : 1;
        const lo = fmt(g.lo / k); const hi = fmt(g.hi / k);
        return `${lo === hi ? lo : `${lo}–${hi}`} ${inch ? 'in' : 'cm'}`;
    };
    const at = new Map();
    groups.forEach((g, i) => { const l = label(g); for (const r of g.rolls) at.set(r, { group: i, group_label: l }); });
    return rolls.map(r => ({ ...r, ...(at.get(r) || { group: 0, group_label: null }) }));
}

// The width groups of grouped rolls: label, the narrowest and widest width (cm), and the width a marker for the group is
// made for — the narrowest roll's, in that roll's unit (a marker must fit the narrowest roll it is spread on).
function widthGroupList(rolls) {
    const out = new Map();
    for (const r of rolls || []) {
        const g = out.get(r.group) || { group: r.group, label: r.group_label, rolls: 0, lo_cm: null, hi_cm: null, width: null, width_unit: null };
        g.rolls += 1;
        if (r.width_cm > 0) {
            if (g.lo_cm == null || r.width_cm < g.lo_cm) { g.lo_cm = r.width_cm; g.width = Number(r.width); g.width_unit = r.width_unit; }
            if (g.hi_cm == null || r.width_cm > g.hi_cm) g.hi_cm = r.width_cm;
        }
        out.set(r.group, g);
    }
    return [...out.values()].sort((a, b) => (a.lo_cm ?? Infinity) - (b.lo_cm ?? Infinity));
}

// Phase 3 (owner, 11 Dec 2026: "build phase 3"): a marker is made for a width. The width group a lay with a marker width is
// spread on: the group whose rolls span that width, within the tolerance (the nearest when two do); -1 when no reserved
// roll is that wide (the lay gets no roll); null when no roll has a width at all (nothing to hold the lay to).
function groupOfWidth(rolls, widthCmIn, tolCm) {
    if (!(widthCmIn > 0)) return null;
    const list = widthGroupList(rolls).filter(g => g.lo_cm != null);
    if (!list.length) return null;
    const tol = Math.max(Number(tolCm) || 0, 0) + 1e-6;
    let best = null; let bestD = Infinity;
    for (const g of list) {
        const d = Math.max(g.lo_cm - widthCmIn, widthCmIn - g.hi_cm, 0);
        if (d < bestD) { bestD = d; best = g.group; }
    }
    return bestD <= tol ? best : -1;
}
const layWidthCm = (lay) => widthCm(lay.marker_width, lay.marker_width_unit || 'in');

// rolls: [{ in, label?, kind?, group?, width?, width_unit? }] (inches); lays: [{ key, ply_in, plies, optional?, commit?, label?, group?, mk? }];
// minUsableIn. A lay with a group (its marker made for that width, phase 3) is held to it; -1 = no roll of its width. Whole
// plies only, no joins. trace: also return, per roll in spreading order, what each lay took and what was left (the roll map).
// budget: how many roll arrangements to try (the engine checks many plans with a smaller one). extraCm: the planner's "marker
// on a wider roll" allowance — a lay made for a width group may also take a roll up to that much wider than the group's
// narrowest roll (the width its marker is made for); 0 = its own width group only. mk: the lay's marker (ratio) — lays of one
// marker are kept on one width where it costs nothing (each width is another CAD marker).
//
// The floor spreads lay by lay (owner, 11 Dec 2026: "in real world roll is layed only in 1 marker or max 1 roll is divided
// in more than 1 marker"): every roll goes to one lay; the roll that finishes a lay carries its rest into the next lay (the
// only roll shared by two lays); a roll that runs out mid-ply leaves its end — waste below the usable end bit, else a usable
// end bit. Lays are spread longest ply first. Which rolls go to which lay is searched: a best-fit start, then moving and
// swapping rolls between lays (and the rolls not needed) while that cuts, in order: plies short; then waste + ½ × every end
// bit left — new ones, the finishing roll's rest when no lay's ply fits it, and the end bits already at cutting left unused
// (owner, engine rework 11 Dec 2026: old end bits are used before a fresh roll) — + a roll opened from the store.
// Rolls carry a width group (widthGroups): each lay takes rolls of its group (or, with extraCm, up to that much wider) —
// which group each lay takes is searched too (a capacity-led start, then moving one lay to another group) — the finishing
// roll carries on only into a lay it suits. End-bit lays (optional) are spread afterwards, each from the ends of one group
// (pinned, or the one giving it the most plies): the ends cut off the rolls and the end bits already at cutting no lay took
// — never a fresh roll, nor the rest of the roll that finishes the plan unless that rest would be waste. commit: the plan
// counts on its plies (an end-bit lay in the plan) — what the ends can't give is short; without it the plies are "up to".
const STORE_OPEN_IN = 40;   // opening a roll from the store when the rolls at cutting would do: ≈ 1 m of cost
const SPLIT_MARKER_IN = 20; // one marker spread on a second width (another CAD marker): ½ m of cost — a tie-break only
function rollFit(rolls, lays, minUsableIn, trace = false, budget = 6000, extraCm = 0) {
    const EPS = 1e-6;
    const main = lays.map((l, i) => ({ l, i })).filter(({ l }) => !l.optional && l.ply_in > 0 && l.plies > 0)
        .map(({ l, i }) => ({ key: l.key, ply_in: l.ply_in, plies: l.plies, label: l.label ?? l.key, i, pin: l.group ?? null, mk: l.mk ?? null }))
        .sort((a, b) => b.ply_in - a.ply_in || a.i - b.i);
    // ends: an end-bit lay the planner gave its ends (migration 128) — spread only from those (keys: pool pick), and before the
    // end-bit lays that take any end
    const opts = lays.filter(x => x.optional && x.ply_in > 0 && x.plies > 0).map(l => ({ key: l.key, ply_in: l.ply_in, cap: l.plies, commit: Boolean(l.commit), label: l.label ?? l.key, pin: l.group ?? null,
        ends: Array.isArray(l.ends) && l.ends.length ? new Set(l.ends.map(String)) : null })).sort((a, b) => (b.ends ? 1 : 0) - (a.ends ? 1 : 0) || b.ply_in - a.ply_in);
    const pool = rolls.map(r => ({ in: Number(r.in) || 0, label: r.label, kind: r.kind, group: r.group ?? 0, group_label: r.group_label ?? null, ticket_in: r.ticket_in ?? null,
        width: r.width ?? null, width_unit: r.width_unit ?? null, width_src: r.width_src ?? null, roll_id: r.roll_id ?? null, pick: r.pick ?? null, shade: r.shade_group ?? null,
        wcm: widthCm(r.width, r.width_unit || 'in') })).filter(x => x.in > 0).sort((a, b) => b.in - a.in);
    const n = pool.length;
    const K = main.length;
    const fits = (len, ply) => Math.floor((len + EPS) / ply);
    const remOf = (len, ply) => len - fits(len, ply) * ply;
    const gids = [...new Set(pool.map(p => p.group))];
    // a roll suits a width group: its own, or (extraCm) at least the group's narrowest width and at most extraCm wider
    const gLo = new Map(gids.map(g => [g, Math.min(Infinity, ...pool.filter(p => p.group === g && p.wcm > 0).map(p => p.wcm))]));
    const xcm = Math.max(Number(extraCm) || 0, 0);
    const suits = pool.map(p => new Map(gids.map(g => [g, p.group === g || (xcm > 0 && p.wcm > 0 && Number.isFinite(gLo.get(g)) && p.wcm + EPS >= gLo.get(g) && p.wcm - gLo.get(g) <= xcm + EPS)])));
    const suit = (j, g) => Boolean(suits[j].get(g));
    // per lay, the rolls that give it at least one ply, best fit first (least left after whole plies), longer first on a tie —
    // so the roll that finishes the lay is the one with the most left over, which carries on into the next lay
    const orderOf = main.map(L => pool.map((r, j) => j).filter(j => fits(pool[j].in, L.ply_in) > 0)
        .sort((a, b) => remOf(pool[a].in, L.ply_in) - remOf(pool[b].in, L.ply_in) || pool[b].in - pool[a].in || a - b));
    const minPly = Math.min(Infinity, ...main.map(L => L.ply_in), ...opts.map(o => o.ply_in));
    const maxMainPly = Math.max(0, ...main.map(L => L.ply_in));
    const G = main.map(L => (L.pin != null ? L.pin : gids.length ? gids[0] : 0));   // the width group each lay takes its rolls from
    const optG = opts.map(() => null);
    const oldEnd = pool.map(p => p.kind === 'END_BIT');

    // spread the lays with this assignment (roll j → lay assign[j], −1 = not given to a lay)
    const spread = (assign, detail) => {
        const pieces = [];       // ends cut off the rolls: { j, in }
        const parts = detail ? pool.map(() => []) : null;
        const used = new Uint8Array(n);
        const short = new Array(K).fill(0);
        let shortIn = 0;
        let carry = null;        // the roll that finished the last lay, still on the table
        for (let k = 0; k < K; k += 1) {
            const L = main[k].ply_in;
            let need = main[k].plies;
            if (carry && !suit(carry.j, G[k])) { pieces.push(carry); carry = null; }
            if (carry) {
                const q = Math.min(need, fits(carry.in, L));
                if (q > 0) { need -= q; carry.in -= q * L; if (parts) parts[carry.j].push({ k, plies: q }); }
                if (need > 0 || q === 0) { pieces.push(carry); carry = null; }
            }
            for (const j of orderOf[k]) {
                if (assign[j] !== k || need === 0) continue;
                const q = Math.min(need, fits(pool[j].in, L));
                need -= q;
                used[j] = 1;
                if (parts) parts[j].push({ k, plies: q });
                const rest = pool[j].in - q * L;
                if (need === 0) carry = { j, in: rest }; else pieces.push({ j, in: rest });
            }
            if (need > 0) { short[k] = need; shortIn += need * L; }
        }
        let restPiece = null;
        if (carry) { if (carry.in >= minUsableIn) restPiece = carry; else pieces.push({ ...carry, finishing: true }); }
        // end-bit lays from the ends cut off the rolls and the end bits at cutting no lay took
        const placed = opts.map(() => 0);
        const stock = [];
        if (opts.length) {
            for (let j = 0; j < n; j += 1) if (oldEnd[j] && !used[j]) stock.push({ j, in: pool[j].in, stock: true });
            const avail = [...pieces, ...stock];
            opts.forEach((o, x) => {
                if (o.ends) {
                    // the planner's ends, in their order of fit; the lay's width group is theirs
                    const mine = avail.filter(p => o.ends.has(String(pool[p.j].pick)) && fits(p.in, o.ply_in) > 0).sort((a, b) => remOf(a.in, o.ply_in) - remOf(b.in, o.ply_in) || b.in - a.in || a.j - b.j);
                    const firstPick = pool.findIndex(r => o.ends.has(String(r.pick)));
                    optG[x] = o.pin != null ? o.pin : firstPick >= 0 ? pool[firstPick].group : null;
                    for (const p of mine) {
                        const q = Math.min(o.cap - placed[x], fits(p.in, o.ply_in));
                        if (q <= 0) break;
                        placed[x] += q; p.in -= q * o.ply_in;
                        if (p.stock) { used[p.j] = 1; p.cut = true; }
                        if (parts) parts[p.j].push({ o: x, plies: q });
                    }
                    if (o.commit && placed[x] < o.cap) shortIn += (o.cap - placed[x]) * o.ply_in;
                    return;
                }
                let g = o.pin != null ? o.pin : gids[0];
                if (o.pin == null && gids.length > 1) {
                    let most = -1;
                    for (const id of gids) {
                        const t = Math.min(o.cap - 0, avail.reduce((a, p) => a + (suit(p.j, id) ? fits(p.in, o.ply_in) : 0), 0));
                        if (t > most) { most = t; g = id; }
                    }
                }
                optG[x] = g;
                const cand = avail.filter(p => suit(p.j, g) && fits(p.in, o.ply_in) > 0).sort((a, b) => remOf(a.in, o.ply_in) - remOf(b.in, o.ply_in) || b.in - a.in || a.j - b.j);
                for (const p of cand) {
                    const q = Math.min(o.cap - placed[x], fits(p.in, o.ply_in));
                    if (q <= 0) break;
                    placed[x] += q; p.in -= q * o.ply_in;
                    if (p.stock) { used[p.j] = 1; p.cut = true; }
                    if (parts) parts[p.j].push({ o: x, plies: q });
                }
                if (o.commit && placed[x] < o.cap) shortIn += (o.cap - placed[x]) * o.ply_in;
            });
            for (const p of stock) if (p.cut) pieces.push({ j: p.j, in: p.in });
        }
        let waste = 0; let wasteN = 0; let ends = 0; let endsN = 0;
        for (const p of pieces) {
            if (p.in < minUsableIn) { if (p.in > 0.5) { waste += p.in; wasteN += 1; } } else { ends += p.in; endsN += 1; }
        }
        // the end bits at cutting left as they were, and the store rolls opened
        let idle = 0; let idleN = 0; let opened = 0;
        for (let j = 0; j < n; j += 1) {
            if (oldEnd[j] && !used[j] && pool[j].in >= minUsableIn) { idle += pool[j].in; idleN += 1; }
            if (used[j] && pool[j].kind === 'STORE') opened += 1;
        }
        // the finishing roll's rest: a part roll while a lay's ply still fits it, else one more end bit
        const restEnd = restPiece && restPiece.in + EPS < maxMainPly ? restPiece.in : 0;
        const cost = shortIn * 1000 + waste + 0.5 * (ends + restEnd + idle) + STORE_OPEN_IN * opened;
        return { cost, shortIn, short, waste, wasteN, ends, endsN, idle, idleN, opened, restPiece, pieces, used, parts, placed };
    };
    // one marker on a second width: another CAD marker (a tie-break among equal roll plans)
    const splitCost = () => {
        if (!K) return 0;
        const pairs = new Set(); const mks = new Set();
        for (let k = 0; k < K; k += 1) if (main[k].mk != null) { pairs.add(`${main[k].mk}@${G[k]}`); mks.add(main[k].mk); }
        return SPLIT_MARKER_IN * (pairs.size - mks.size);
    };

    // a best-fit start: each lay in turn takes the rolls that suit it and fit it best until it has its plies
    const ok = (j, k) => suit(j, G[k]) && fits(pool[j].in, main[k].ply_in) > 0;
    let evals = 0;
    const solve = (cap) => {
        const assign = new Array(n).fill(-1);
        for (let k = 0; k < K; k += 1) {
            let need = main[k].plies;
            for (const j of orderOf[k]) {
                if (need <= 0) break;
                if (assign[j] !== -1 || !suit(j, G[k])) continue;
                assign[j] = k; need -= fits(pool[j].in, main[k].ply_in);
            }
        }
        let cur = spread(assign, false).cost;
        evals += 1;
        const stop = evals + cap;
        // then move / swap rolls while it helps
        if (K && n) {
            let improved = true;
            for (let pass = 0; improved && pass < 12 && evals < stop; pass += 1) {
                improved = false;
                for (let j = 0; j < n && evals < stop; j += 1) {
                    if (pool[j].in + EPS < minPly) continue;
                    const was = assign[j];
                    for (let t = -1; t < K; t += 1) {
                        if (t === was || (t >= 0 && !ok(j, t))) continue;
                        assign[j] = t;
                        const c = spread(assign, false).cost; evals += 1;
                        if (c < cur - 1e-6) { cur = c; improved = true; break; }
                        assign[j] = was;
                    }
                }
                for (let j = 0; j < n && evals < stop; j += 1) {
                    for (let i = j + 1; i < n && evals < stop; i += 1) {
                        const a = assign[j]; const b = assign[i];
                        if (a === b) continue;
                        if ((b >= 0 && !ok(j, b)) || (a >= 0 && !ok(i, a))) continue;
                        assign[j] = b; assign[i] = a;
                        const c = spread(assign, false).cost; evals += 1;
                        if (c < cur - 1e-6) { cur = c; improved = true; } else { assign[j] = a; assign[i] = b; }
                    }
                }
            }
        }
        return { assign, cost: cur + splitCost() };
    };

    let sol;
    const free = main.map((L, k) => k).filter(k => main[k].pin == null);   // lays whose width group is searched
    if (gids.length > 1 && free.length) {
        // which width group each lay takes: the biggest lays first, each to the group whose rolls (still free) hold it with
        // the least to spare, else the group holding the most; then one lay to another group, or two lays trading groups, while that helps
        const left = new Map(gids.map(g => [g, pool.reduce((t, p) => t + (p.group === g ? p.in : 0), 0)]));
        for (let k = 0; k < K; k += 1) if (main[k].pin != null && left.has(main[k].pin)) left.set(main[k].pin, left.get(main[k].pin) - main[k].plies * main[k].ply_in);
        const bySize = free.slice().sort((a, b) => main[b].plies * main[b].ply_in - main[a].plies * main[a].ply_in || a - b);
        for (const k of bySize) {
            const need = main[k].plies * main[k].ply_in;
            const can = gids.filter(g => pool.some((p, j) => suit(j, g) && fits(p.in, main[k].ply_in) > 0));
            const list = can.length ? can : gids;
            const holds = list.filter(g => left.get(g) + EPS >= need).sort((a, b) => left.get(a) - left.get(b));
            const g = holds.length ? holds[0] : [...list].sort((a, b) => left.get(b) - left.get(a))[0];
            G[k] = g; left.set(g, left.get(g) - need);
        }
        const small = Math.max(40, Math.floor(budget / (4 * K * (gids.length - 1) + 2 * K * (K - 1) + 2)));
        sol = solve(small);
        for (let pass = 0; pass < 2; pass += 1) {
            let moved = false;
            for (const k of free) {
                if (evals >= budget) break;
                for (const g of gids) {
                    if (g === G[k]) continue;
                    const was = G[k];
                    G[k] = g;
                    const t = solve(small);
                    if (t.cost < sol.cost - 1e-6) { sol = t; moved = true; } else G[k] = was;
                }
            }
            // two lays trading their width groups
            for (const k of free) {
                for (const l of free) {
                    if (l <= k || evals >= budget || G[k] === G[l]) continue;
                    [G[k], G[l]] = [G[l], G[k]];
                    const t = solve(small);
                    if (t.cost < sol.cost - 1e-6) { sol = t; moved = true; } else [G[k], G[l]] = [G[l], G[k]];
                }
            }
            if (!moved) break;
        }
        const t = solve(Math.max(budget - evals, small));
        if (t.cost <= sol.cost + 1e-6) sol = t;
    } else {
        sol = solve(budget);
    }
    const assign = sol.assign;

    const best = spread(assign, trace);
    const out = { rolls: n, used: 0, spare: 0, spare_in: 0, waste_in: best.waste, waste_n: best.wasteN, ends_in: best.ends, ends_n: best.endsN,
        idle_ends_in: best.idle, idle_ends_n: best.idleN, old_ends_used: 0, store_opened: best.opened,
        rest_in: best.restPiece ? best.restPiece.in : 0, plies_in: 0, short_plies: 0, short_by_key: {}, optional_by_key: {}, group_of: {} };
    for (let j = 0; j < n; j += 1) {
        if (best.used[j]) { out.used += 1; if (oldEnd[j]) out.old_ends_used += 1; } else { out.spare += 1; out.spare_in += pool[j].in; }
    }
    main.forEach((L, k) => {
        out.group_of[L.key] = G[k];
        out.plies_in += (L.plies - best.short[k]) * L.ply_in;
        if (best.short[k]) { out.short_plies += best.short[k]; out.short_by_key[L.key] = (out.short_by_key[L.key] || 0) + best.short[k]; }
    });
    opts.forEach((o, x) => {
        out.group_of[o.key] = optG[x];
        out.optional_by_key[o.key] = best.placed[x]; out.plies_in += best.placed[x] * o.ply_in;
        if (o.commit && best.placed[x] < o.cap) { const q = o.cap - best.placed[x]; out.short_plies += q; out.short_by_key[o.key] = (out.short_by_key[o.key] || 0) + q; }
    });
    if (trace) {
        // per roll in spreading order: lay by lay, then the end bits an end-bit lay took, then the rolls not needed
        const left = new Map();
        for (const p of best.pieces) left.set(p.j, p.in < minUsableIn ? (p.in > 0.5 ? 'WASTE' : 'NONE') : 'END_BIT');
        if (best.restPiece) left.set(best.restPiece.j, 'REST');
        const leftIn = new Map([...best.pieces, ...(best.restPiece ? [best.restPiece] : [])].map(p => [p.j, p.in]));
        const seen = new Set();
        const map = [];
        const widthOf = (j) => ({ width: pool[j].width, width_unit: pool[j].width_unit, width_src: pool[j].width_src, group: pool[j].group, group_label: pool[j].group_label,
            roll_id: pool[j].roll_id, pick: pool[j].pick, shade_group: pool[j].shade, ticket_in: pool[j].ticket_in != null ? r2(pool[j].ticket_in) : null });
        const glabel = (g) => (pool.find(p => p.group === g) || {}).group_label ?? null;
        const entry = (j) => {
            const parts = best.parts[j].map(p => (p.o != null
                ? { label: opts[p.o].label, key: opts[p.o].key, lay: null, plies: p.plies, ply_in: opts[p.o].ply_in, end_bit: true }
                : { label: main[p.k].label, key: main[p.k].key, lay: p.k + 1, plies: p.plies, ply_in: main[p.k].ply_in, end_bit: false }))
                .map(x => ({ ...x, in: r2(x.plies * x.ply_in) }));
            return { label: pool[j].label ?? null, kind: pool[j].kind ?? null, in: r2(pool[j].in), parts, ...widthOf(j),
                left_in: r2(Math.max(leftIn.get(j) || 0, 0)), left: left.get(j) || 'NONE', lay: parts[0] && parts[0].lay, carried: parts.filter(x => !x.end_bit).length > 1,
                wider: parts.some(x => (x.end_bit ? optG[opts.findIndex(o => o.key === x.key)] : G[x.lay - 1]) !== pool[j].group) };
        };
        for (let k = 0; k < K; k += 1) {
            // the roll carried in from the lay before is already listed there
            const order = orderOf[k].filter(j => best.used[j] && best.parts[j].some(p => p.k === k) && !seen.has(j));
            for (const j of order) { seen.add(j); map.push(entry(j)); }
        }
        for (let j = 0; j < n; j += 1) if (!seen.has(j) && best.used[j]) { seen.add(j); map.push(entry(j)); }   // end bits at cutting an end-bit lay took
        for (let j = 0; j < n; j += 1) {
            if (seen.has(j)) continue;
            map.push({ label: pool[j].label ?? null, kind: pool[j].kind ?? null, in: r2(pool[j].in), parts: [], ...widthOf(j), left_in: r2(pool[j].in), left: 'SPARE', spare: true,
                too_short: pool[j].in + EPS < minPly, lay: null, carried: false, wider: false });
        }
        out.map = map;
        out.lays = main.map((L, k) => ({ key: L.key, label: L.label, lay: k + 1, ply_in: L.ply_in, plies: L.plies, short: best.short[k], group: G[k], group_label: glabel(G[k]), pinned: L.pin != null,
            rolls: map.filter(r => r.parts.some(p => p.lay === k + 1)).length }));
        out.end_bit_lays = opts.map((o, x) => ({ key: o.key, label: o.label, ply_in: o.ply_in, plies: o.cap, placed: best.placed[x], commit: o.commit, group: optG[x], group_label: glabel(optG[x]), picked: o.ends ? [...o.ends] : null,
            pieces: map.filter(r => r.parts.some(p => p.end_bit && p.key === o.key)).length }));
    }
    // the width groups: rolls, length, the rolls with no width of their own (assumed: the fabric's width, or none), the lays each takes
    out.groups = gids.map(g => {
        const rs = pool.filter(p => p.group === g);
        return { group: g, label: rs[0].group_label, rolls: rs.length, in: r2(rs.reduce((t, p) => t + p.in, 0)),
            assumed: rs.filter(p => p.width_src === 'NOMINAL' || !p.width_src).length,
            lays: main.map((L, k) => k).filter(k => G[k] === g).map(k => k + 1) };
    });
    for (const k of ['spare_in', 'waste_in', 'ends_in', 'idle_ends_in', 'rest_in', 'plies_in']) out[k] = r2(out[k]);
    return out;
}

// The rolls a traced fit spreads that have no width of their own (NOMINAL / none) or no shade band — one per roll (an end bit
// is its parent roll's).
function uncheckedOf(map) {
    const out = new Map();
    for (const r of map || []) {
        if (!r.parts.length || !r.roll_id) continue;
        const noWidth = r.width_src === 'NOMINAL' || !r.width_src;
        const noShade = !r.shade_group;
        if (!noWidth && !noShade) continue;
        const x = out.get(r.roll_id) || { roll_id: r.roll_id, label: r.label, kind: r.kind, no_width: noWidth, no_shade: noShade, end_bits: 0 };
        if (r.kind === 'END_BIT') { x.end_bits += 1; if (out.has(r.roll_id)) continue; }
        else { x.label = r.label; x.kind = r.kind; }
        out.set(r.roll_id, x);
    }
    return [...out.values()];
}

// ctx: { sizes: [{ id, name }], colours: [{ id, name, uom, at_cutting, in_store, rolls: [{ in }], fabric_label, shared_with }],
//        ordered: { colour: { size: n } }, outside: { colour: { size: n } } };
// version: { under_pct, over_pct, colour_bands, consumption, extra_width_in, ticket_minus_pct, lays: [...] }; settings: cut_plan_settings.
function evaluate(ctx, version, settings) {
    const sizeName = Object.fromEntries(ctx.sizes.map(s => [s.id, s.name]));
    const lays = version.lays || [];
    const errors = [];   // hard limits — the version can't be saved
    const flags = [];    // { level: 'red' | 'warn', text } — red needs a note to send
    const consOf = Object.fromEntries(ctx.colours.map(c => [c.id, consInOf(version, c)]));
    const eloss = endLossIn(settings);
    const extraCm = extraCmOf(version);
    const cadMarkers = new Set();   // CAD markers: one per ratio and roll width (a single-size end-bit lay needs none)
    lays.forEach((l, i) => {
        const where = `${(ctx.colours.find(c => c.id === String(l.garment_colour_id)) || {}).name || 'Colour'} lay ${l.seq || i + 1}`;
        const n = piecesOf(l.ratio);
        if (!n) errors.push(`${where}: enter the size ratio.`);
        if (n > settings.max_garments) errors.push(`${where}: ${n} pieces — the factory maximum is ${settings.max_garments} a marker.`);
        if (!(Number(l.plies) > 0)) errors.push(`${where}: enter the plies.`);
        else if (Number(l.plies) > settings.max_plies) errors.push(`${where}: ${l.plies} plies — the factory maximum is ${settings.max_plies} a lay. Split it into two lays.`);
        else if (Number(l.plies) < settings.min_plies && !isEndBitLay(l)) flags.push({ level: 'warn', text: `${where}: ${l.plies} plies, below the usual minimum of ${settings.min_plies}.` });
        const len = lengthFor(l, consOf[String(l.garment_colour_id)]);
        if (len && settings.max_marker_in && len.in > Number(settings.max_marker_in)) {
            if (len.estimated) flags.push({ level: 'warn', text: `${where}: a ${n}-piece marker is about ${len.in} in — longer than the table (${settings.max_marker_in} in).` });
            else errors.push(`${where}: marker ${len.in} in is longer than the table (${settings.max_marker_in} in).`);
        }
    });
    const colours = ctx.colours.map(c => {
        const p = pctFor(version, c.id);
        const own = lays.filter(l => String(l.garment_colour_id) === c.id);
        const cells = {};
        const tot = { ordered: 0, lo: 0, hi: 0, outside: 0, planned: 0, total: 0, short: 0, over: 0 };
        for (const s of ctx.sizes) {
            const ordered = ((ctx.ordered || {})[c.id] || {})[s.id] || 0;
            const outside = ((ctx.outside || {})[c.id] || {})[s.id] || 0;
            const planned = own.reduce((t, l) => t + (Number(l.plies) || 0) * (Number((l.ratio || {})[s.id]) || 0), 0);
            if (!ordered && !outside && !planned) continue;
            const { lo, hi } = bandOf(ordered, p.under, p.over);
            const total = outside + planned;
            const state = total < lo ? 'SHORT' : total > hi ? 'OVER' : 'OK';
            cells[s.id] = { ordered, lo, hi, outside, planned, total, state, short: Math.max(lo - total, 0), over: Math.max(total - hi, 0), vs_order: total - ordered };
            tot.ordered += ordered; tot.lo += lo; tot.hi += hi; tot.outside += outside; tot.planned += planned; tot.total += total;
            tot.short += cells[s.id].short; tot.over += cells[s.id].over;
        }
        const per = LEN_PER_IN[c.uom];
        const consIn = consOf[c.id];
        const open = own.filter(l => !l.batch);
        const lens = open.map(l => lengthFor(l, consIn));
        const needIn = open.reduce((t, l) => t + layFabricIn(l, settings, consIn), 0);
        const need = per ? r2(needIn * per) : null;
        const reserved = (Number(c.at_cutting) || 0) + (Number(c.in_store) || 0);
        const rolls = plannedRolls(c.rolls || [], version.ticket_minus_pct);
        const minIn = minEndBitIn(version, settings, consIn);
        // the roll check: every open lay needs a length (CAD's, or pieces × consumption)
        let fit = null;
        if (open.length && per && rolls.length && lens.every(Boolean)) {
            // an end-bit lay (from a suggestion) is spread from the roll ends, never a fresh roll — its plies count on them
            const f = rollFit(rolls, open.map((l, i) => ({ key: String(i), ply_in: lens[i].in + eloss, plies: Number(l.plies) || 0, group: groupOfWidth(rolls, layWidthCm(l), settings.width_tol_cm),
                mk: ratioKey(l.ratio), ...(isEndBitLay(l) ? { optional: true, commit: true, ends: l.end_roll_ids || null } : {}) })), minIn, true, 6000, extraCm);
            const u = (x) => r2(x * per);
            const shortIn = Object.entries(f.short_by_key).reduce((t, [k, n]) => t + n * (lens[Number(k)].in + eloss), 0);
            const glabel = Object.fromEntries((f.groups || []).map(g => [g.group, g.label]));
            open.forEach((l, i) => {
                if (isEndBitLay(l) && singleSize(l.ratio)) return;
                const w = layWidthCm(l) ? `${Number(l.marker_width)} ${l.marker_width_unit || 'in'}` : glabel[f.group_of[String(i)]] || '';
                cadMarkers.add(`${ratioKey(l.ratio)}@${w}`);
            });
            fit = {
                rolls: f.rolls, used: f.used, spare: f.spare, spare_qty: u(f.spare_in), waste: u(f.waste_in), waste_n: f.waste_n, ends: u(f.ends_in), ends_n: f.ends_n, rest: u(f.rest_in),
                idle_ends: u(f.idle_ends_in), idle_ends_n: f.idle_ends_n, old_ends_used: f.old_ends_used, store_opened: f.store_opened,
                waste_pct: f.plies_in ? r2(f.waste_in / (f.plies_in + f.waste_in + f.ends_in) * 100) : 0,
                short_plies: f.short_plies, short_qty: u(shortIn),
                // fabric a garment, all in: the open lays (marker + end loss a ply) and the waste, over their garments
                consumption: (() => { const g = open.reduce((t, l) => t + (Number(l.plies) || 0) * piecesOf(l.ratio), 0); return g ? Math.round((needIn + f.waste_in) * per / g * 1000) / 1000 : null; })(),
                short_by_lay: Object.fromEntries(Object.entries(f.short_by_key).map(([k, n]) => [open[Number(k)].seq || Number(k) + 1, n])),
                // the width groups (each lay from one) and the rolls with no width of their own (the fabric's assumed)
                width_groups: f.groups.map(g => ({ label: g.label, rolls: g.rolls, qty: u(g.in), assumed: g.assumed })),
                assumed: f.groups.reduce((t, g) => t + g.assumed, 0),
                // the rolls the plan spreads that are not checked (11 Dec 2026, migration 122): no width of their own (the fabric's
                // width assumed) or no shade band — the planner asks for a roll check; the plan is sent only when there are none
                unchecked: uncheckedOf(f.map),
                ticket_minus_pct: Number(version.ticket_minus_pct) || 0, extra_width_in: Number(version.extra_width_in) || 0,
            };
            if (fit.unchecked.length) flags.push({ level: 'warn', text: `${c.name}: ${fit.unchecked.length} roll${fit.unchecked.length === 1 ? '' : 's'} the plan uses ${fit.unchecked.length === 1 ? 'is' : 'are'} not checked (${[fit.unchecked.some(x => x.no_width) && 'no width of its own', fit.unchecked.some(x => x.no_shade) && 'no shade band'].filter(Boolean).join(', ')})${settings.require_roll_check === false ? '' : ' — request a roll check; the plan goes to the cutting manager only when they are'}.` });
        } else {
            for (const l of open) if (!(isEndBitLay(l) && singleSize(l.ratio))) cadMarkers.add(`${ratioKey(l.ratio)}@${layWidthCm(l) ? `${Number(l.marker_width)} ${l.marker_width_unit || 'in'}` : ''}`);
        }
        const fabric = {
            uom: c.uom || null, need, at_cutting: c.at_cutting ?? null, in_store: c.in_store ?? null, reserved: r2(reserved),
            consumption: ((version.consumption || {})[c.id]) ?? null, min_end_bit_m: r2(minIn * LEN_PER_IN.m),
            estimated: lens.some(x => x && x.estimated), unknown: lens.filter(x => !x).length,   // lays on consumption × pieces / with no length at all
            over_cutting: need != null && c.at_cutting != null && need > c.at_cutting + 1e-9,
            over_all: need != null && need > reserved + 1e-9,
            not_reserved: Boolean(per && open.length && !rolls.length && !reserved), fit,
        };
        if (tot.short) flags.push({ level: 'red', text: `${c.name}: ${tot.short} short of the band (${ctx.sizes.filter(s => cells[s.id]?.short).map(s => `${sizeName[s.id]} −${cells[s.id].short}`).join(', ')}).` });
        if (tot.over) {
            const overSizes = ctx.sizes.filter(s => cells[s.id]?.over);
            const already = overSizes.every(s => cells[s.id].outside > cells[s.id].hi || !cells[s.id].planned);   // over before this plan adds anything
            flags.push({ level: 'warn', text: `${c.name}: ${tot.over} above the band (${overSizes.map(s => `${sizeName[s.id]} +${cells[s.id].over}`).join(', ')})${already ? ' — already cut or on batches, not this plan' : ''}.` });
        }
        const about = fabric.estimated ? '≈ ' : '';
        if (fabric.not_reserved) flags.push({ level: 'red', text: `${c.name}: fabric not reserved for this order${c.fabric_label ? ` (${c.fabric_label})` : ''}.` });
        else if (fit && fit.short_plies) flags.push({ level: 'red', text: `${c.name}: the reserved rolls give ${fit.short_plies} ply(ies) too few (lay ${Object.keys(fit.short_by_lay).join(', ')}) — reserve ${about}${fit.short_qty} ${c.uom} more.` });
        else if (!fit && fabric.over_all) flags.push({ level: 'red', text: `${c.name}: needs ${about}${need} ${c.uom} — only ${r2(reserved)} reserved (at cutting and in the store).` });
        else if (fabric.over_cutting) flags.push({ level: 'warn', text: `${c.name}: needs ${about}${need} ${c.uom} — ${c.at_cutting} at cutting, the rest still reserved in the store.` });
        if (open.length && (c.shared_with || []).length) flags.push({ level: 'warn', text: `${c.name}: the reserved fabric is shared with ${c.shared_with.map(s => `line ${s.line_no} (BOM ${s.qty} ${c.uom})`).join(', ')} of this order.` });
        return { colour_id: c.id, name: c.name, under_pct: p.under, over_pct: p.over, own_band: p.own, cells, totals: tot, fabric, lays: own.length, plies: own.reduce((t, l) => t + (Number(l.plies) || 0), 0) };
    });
    const totals = colours.reduce((t, c) => {
        for (const k of Object.keys(c.totals)) t[k] = (t[k] || 0) + c.totals[k];
        return t;
    }, {});
    totals.lays = lays.length;
    // CAD markers: one per ratio and roll width, whatever the colour (a single-size end-bit lay is cut without one; a lay
    // already a batch is CAD's already made marker, counted by its ratio and the width it was made for)
    for (const l of lays) if (l.batch && !(isEndBitLay(l) && singleSize(l.ratio))) cadMarkers.add(`${ratioKey(l.ratio)}@${layWidthCm(l) ? `${Number(l.marker_width)} ${l.marker_width_unit || 'in'}` : ''}`);
    totals.markers = cadMarkers.size;
    return { colours, totals, errors, flags, red: flags.some(f => f.level === 'red') };
}

export { LEN_PER_IN, bandOf, pctFor, piecesOf, ratioKey, endLossIn, consInOf, minEndBitIn, plannedRolls, extraCmOf, singleSize, lengthFor, isEndBitLay, layFabricIn, widthCm, widthGroups, widthGroupList, groupOfWidth, layWidthCm, rollFit, evaluate };
