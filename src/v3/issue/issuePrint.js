// Fabric slips on paper (4 Nov 2026, "Phase C: records"): the slip, the pick list in rack order with a barcode per roll, roll
// labels, and the slip list as Excel or PDF. A roll's barcode is R<id>: unique across fabrics, unlike the roll number.
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawPdfLetterhead } from '../components/letterhead';
import { newWorkbook, saveWorkbook, BOX, FONT, BOLD } from '../components/xlsxSave';
import { todayLocal } from '../salesOrders/SalesOrderStatusBadge';

export const fmtN = (v) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
export const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const STATUS = {
    DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
    SUBMITTED: { label: 'Waiting for cutting', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
    RECEIVED: { label: 'Received', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    REJECTED: { label: 'Refused', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
    CANCELLED: { label: 'Cancelled', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
};
// A slip's status in words: a slip cutting has started taking from reads "Partly taken (3 of 10)" (17 Dec 2026, migration 130).
export const statusOf = (s) => {
    if (s.status === 'SUBMITTED' && s.taken_rolls > 0) {
        const all = (s.planned || []).filter(p => p.status === 'PENDING' || p.status === 'RECEIVED').length;
        return { label: `Partly taken (${s.taken_rolls} of ${all})`, cls: 'bg-sky-50 text-sky-800 border-sky-300' };
    }
    return STATUS[s.status] || { label: s.status, cls: '' };
};
// Quantities per unit, as yards and metres can't be added together: [{ uom, qty }] → "1,200 m + 340 yd".
export const unitsText = (list) => {
    const sums = new Map();
    for (const u of list || []) sums.set(u.uom, (sums.get(u.uom) || 0) + (Number(u.qty) || 0));
    return [...sums.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([uom, n]) => `${fmtN(n)} ${uom}`).join(' + ') || '—';
};
// How long cutting took: "45 min", "3.2 h", "2.1 days".
export const tookText = (from, to) => {
    if (!from || !to) return '';
    const h = (new Date(to) - new Date(from)) / 3600000;
    if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
    return h < 48 ? `${Math.round(h * 10) / 10} h` : `${Math.round(h / 2.4) / 10} days`;
};

// A slip's rolls: what is planned until cutting decides, then what it decided; older and trim slips from their lines.
export const slipRows = (s) => {
    if (s.planned?.length) return s.planned.map(p => ({ item_id: p.item_id, roll_id: p.roll_id, label: p.label, roll_no: p.roll_no, code: p.code, dye_lot: p.dye_lot, width: p.width, width_unit: p.width_unit, location: p.location, qty: p.qty, uom: p.uom, status: p.status, reason: p.reason, shade_group: p.shade_group, shade_needed: p.shade_needed, pickup_no: p.pickup_no || null, issue_no: p.issue_no }));
    return (s.lines || []).flatMap(l => (l.rolls?.length
        ? l.rolls.map(r => ({ item_id: l.item_id, label: l.label, roll_no: r.roll_no, code: `R${r.roll_id}`, dye_lot: r.dye_lot, qty: r.qty, uom: l.uom, returned_qty: r.returned_qty, status: 'RECEIVED' }))
        : [{ item_id: l.item_id, label: l.label, type_name: l.type_name, line_no: l.line_no, qty: l.qty, uom: l.uom, returned_qty: l.returned_qty, status: 'RECEIVED' }]));
};
// A fabric slip's rows by fabric, named by the garment colours it cuts on the order (8 Nov 2026, owner: "group rolls by
// color and summary"): one colour's shell first by colour name; a fabric that serves several colours (pocketing) last.
export const groupByColour = (s, rows) => {
    const m = new Map();
    for (const r of rows) {
        const k = r.item_id || r.label;
        if (!m.has(k)) m.set(k, { key: k, label: r.label, colours: s.item_colours?.[r.item_id] || [], rows: [] });
        m.get(k).rows.push(r);
    }
    const name = (g) => (g.colours.length === 1 ? g.colours[0] : g.label);
    return [...m.values()].sort((a, b) => (a.colours.length > 1) - (b.colours.length > 1) || name(a).localeCompare(name(b), undefined, { numeric: true }));
};
// By fabric type (23 Nov 2026, owner on /v3/material-issue/issues/55: "instead of summary by colors group by fabric type" → shell or
// pocketing): the fabric's use on the order's BOM (s.item_roles), then each fabric inside it by name, its garment colours as detail.
export const TYPE_LABEL = { SHELL: 'Shell fabric', CONTRAST: 'Contrast fabric', POCKETING: 'Pocketing fabric', LINING: 'Lining fabric', OTHER: 'Other fabric' };
const TYPE_RANK = ['SHELL', 'CONTRAST', 'POCKETING', 'LINING', 'OTHER'];
export const groupByType = (s, rows) => {
    const m = new Map();
    for (const g of groupByColour(s, rows)) {
        const t = s.item_roles?.[String(g.key)] || 'OTHER';
        if (!m.has(t)) m.set(t, { key: t, label: TYPE_LABEL[t] || t, fabrics: [], rows: [] });
        const x = m.get(t); x.fabrics.push(g); x.rows.push(...g.rows);
    }
    return [...m.values()].sort((a, b) => TYPE_RANK.indexOf(a.key) - TYPE_RANK.indexOf(b.key))
        .map(t => ({ ...t, fabrics: t.fabrics.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })) }));
};
export const coloursText = (g) => (!g.colours.length ? '—' : g.colours.length <= 3 ? g.colours.join(', ') : `${g.colours.length} colours`);
const STATE = { PENDING: 'Waiting', RECEIVED: 'Received', REJECTED: 'Refused', LEFT: 'Left in the store' };
const fileNo = (s) => s.issue_no.replace(/[^\w-]+/g, '-');

function heading(doc, lh, title, note) {
    const W = doc.internal.pageSize.getWidth();
    let y = drawPdfLetterhead(doc, lh, { title, note });
    if (y < 10) { doc.setFont(undefined, 'bold'); doc.setFontSize(16); doc.text(title, W / 2, 14, { align: 'center' }); y = 20; }
    doc.setDrawColor(180); doc.line(8, y, W - 8, y);
    return y + 5;
}
function pageNumbers(doc) {
    const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight();
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Page ${i} of ${pages}`, W - 8, H - 6, { align: 'right' }); doc.setTextColor(0); }
}
const TABLE = { theme: 'grid', styles: { fontSize: 8, cellPadding: 1.3, lineColor: [200, 200, 200], lineWidth: 0.1, textColor: 20 }, headStyles: { fillColor: [226, 232, 240], textColor: 20, fontStyle: 'bold' }, footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' }, margin: { left: 8, right: 8, bottom: 12 }, showFoot: 'lastPage' };

// Width range of some rolls: "142cm", "141–144cm"; '' when none has a width.
export const widthText = (list) => {
    const ws = list.filter(p => p.width).map(p => Number(p.width));
    if (!ws.length) return '';
    const lo = Math.min(...ws), hi = Math.max(...ws), u = list.find(p => p.width)?.width_unit || '';
    return lo === hi ? `${fmtN(lo)}${u}` : `${fmtN(lo)}–${fmtN(hi)}${u}`;
};
const lotOf = (r) => (r.dye_lot || '').trim();
const lotText = (lot, band) => (lot ? `Lot ${lot}${band ? ` · band ${band}` : ''}` : band ? `Band ${band}` : 'No dye lot');
const byRollNo = (a, b) => String(a.roll_no || '').localeCompare(String(b.roll_no || ''), undefined, { numeric: true });
// A fabric's rows by dye lot × shade band, lots in order.
const lotsOf = (rows) => {
    const m = new Map();
    for (const r of rows) { const k = `${lotOf(r)}|${r.shade_group || ''}`; if (!m.has(k)) m.set(k, { lot: lotOf(r), band: r.shade_group || '', rows: [] }); m.get(k).rows.push(r); }
    return [...m.values()].sort((a, b) => (!a.lot) - (!b.lot) || a.lot.localeCompare(b.lot, undefined, { numeric: true }) || a.band.localeCompare(b.band));
};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The rolls under each fabric and lot, four (with widths) or five to a row; the fabric repeats as "continued" on a new page. Used by
// the slip and the pickup note. Returns where the next thing starts.
function drawRollGrid(doc, y0, types) {
    const H = doc.internal.pageSize.getHeight();
    const right = { halign: 'right' };
    let y = y0;
    const room = (need) => { if (y + need > H - 14) { doc.addPage(); y = 12; } };
    for (const t of types) {
        if (!t.rows.length) continue;
        if (t !== types[0]) y += 3;
        room(30);
        doc.setFont(undefined, 'bold'); doc.setFontSize(10);
        doc.text(`${t.label.toUpperCase()} · ${plural(t.rows.length, 'roll')} · ${unitsText(t.rows)}`, 8, y); doc.setFont(undefined, 'normal');
        y += 2;
        for (const g of t.fabrics) {
            const gl = g.rows;
            if (!gl.length) continue;
            const uom = gl[0].uom || '';
            const wu = gl.find(r => r.width)?.width_unit || '';
            const hasW = gl.some(r => r.width);
            const C = hasW ? 3 : 2; const PER = hasW ? 4 : 5;
            const colW = hasW ? [21.5, 11, 16] : [22, 16.8];
            const lots = lotsOf(gl);
            const title = `${g.label}   ·   ${coloursText(g)}`;
            const body = [];
            for (const L of lots) {
                // The lot row only when it says something: a lot or band known, or more than one on this fabric.
                if (lots.length > 1 || L.lot || L.band) body.push([{ content: `${lotText(L.lot, L.band)} · ${plural(L.rows.length, 'roll')}${widthText(L.rows) ? ` · ${widthText(L.rows)}` : ''} · ${unitsText(L.rows)}`, colSpan: PER * C, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }]);
                const rs = [...L.rows].sort(byRollNo);
                for (let i = 0; i < rs.length; i += PER) {
                    const row = [];
                    for (let j = 0; j < PER; j++) {
                        const r = rs[i + j];
                        row.push(r ? (r.roll_no || '—') : '', ...(hasW ? [r?.width ? fmtN(r.width) : ''] : []), { content: r ? `${fmtN(r.qty)}${r.returned_qty ? ` (${fmtN(r.returned_qty)} ret.)` : ''}` : '', styles: right });
                    }
                    body.push(row);
                }
            }
            room(22);
            autoTable(doc, {
                ...TABLE, startY: y, showHead: 'everyPage', rowPageBreak: 'avoid',
                styles: { ...TABLE.styles, cellPadding: { top: 0.9, bottom: 0.9, left: 1.3, right: 1.3 } },
                head: [
                    [{ content: title, colSpan: PER * C, styles: { fillColor: [224, 231, 255], fontSize: 8.5 } }],
                    Array.from({ length: PER }, () => ['Roll', ...(hasW ? [`W ${wu}`] : []), { content: `Qty ${uom}`, styles: right }]).flat(),
                ],
                body,
                foot: [[{ content: `Total · ${plural(gl.length, 'roll')} · ${unitsText(gl)}`, colSpan: PER * C, styles: right }]],
                columnStyles: Object.fromEntries(Array.from({ length: PER * C }, (_, i) => [i, { cellWidth: colW[i % C] }])),
                didParseCell: (c) => {
                    if (c.section === 'head' && c.row.index === 0 && c.pageNumber > 1) c.cell.text = [`${title}   (continued)`];
                    if (c.cell.colSpan !== 1) return;
                    if (c.section === 'body' && Math.floor(c.column.index / C) % 2) c.cell.styles.fillColor = [248, 250, 252];
                    if (c.column.index % C === 0 && c.column.index > 0) c.cell.styles.lineWidth = { top: 0.1, right: 0.1, bottom: 0.1, left: 0.5 };
                },
            });
            y = doc.lastAutoTable.finalY + 4;
        }
    }
    return y;
}
// Two signature lines with who the system recorded under each: [[title, who], [title, who]].
function signatures(doc, y, pair) {
    const W = doc.internal.pageSize.getWidth();
    const by = y + 11;
    doc.setFontSize(9); doc.setDrawColor(120);
    pair.forEach(([t, who], i) => {
        const x = i ? W / 2 + 4 : 8;
        doc.line(x, by, x + W / 2 - 16, by);
        doc.setFont(undefined, 'bold'); doc.text(t, x, by + 4.5); doc.setFont(undefined, 'normal');
        if (who) { doc.setTextColor(100, 116, 139); doc.text(who, x, by + 9); doc.setTextColor(0); }
    });
}

// The slip on paper (17 Dec 2026, owner: "the issue slip pdf is very bad ui"): a header box (who issued, who received, when) with the
// slip's barcode; fabric slips: a summary by fabric × dye lot × band with widths, then the rolls four to a row under each fabric and
// lot (the fabric repeats as "continued" on a new page), refused rolls on their own with the reason, signatures with names and times.
export async function exportIssueSlip(s, lh) {
    const trim = s.series === 'TI' || s.lines?.some(l => l.kind === 'TRIM');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight();
    let y = heading(doc, lh, trim ? 'TRIM ISSUE SLIP' : 'FABRIC ISSUE SLIP', trim ? 'Trim store to line' : 'Fabric store to cutting');
    const right = { halign: 'right' };
    const grey = [100, 116, 139];

    // Slip number, status, barcode
    const code = await barcode(s.issue_no).catch(() => null);
    doc.setFont(undefined, 'bold'); doc.setFontSize(14); doc.text(s.issue_no, 8, y + 5);
    doc.setFontSize(9); doc.setTextColor(...grey); doc.text(`Status: ${statusOf(s).label}`, 8, y + 10); doc.setTextColor(0); doc.setFont(undefined, 'normal');
    if (code) { const h = 13; const w = Math.min(h * code.ratio, 70); doc.addImage(code.data, 'PNG', W - 8 - w, y, w, h); }
    y += 15;

    // Who and when
    const date = s.issue_date ? s.issue_date.split('-').reverse().join('/') : '—';
    const issuer = s.submitted_by_name || s.issued_by_name || '—';
    const issuedAt = s.submitted_at ? when(s.submitted_at) : 'not sent yet';
    const done = s.status === 'RECEIVED' || s.status === 'REJECTED';
    const receiver = done ? `${s.received_by_name || s.received_by || '—'}${s.received_at ? ` · ${when(s.received_at)}` : ''}` : '—';
    const lab = { textColor: grey, fontSize: 7.5, fillColor: [248, 250, 252] };
    const prepared = s.issued_by_name && s.issued_by_name !== issuer ? ` (prepared by ${s.issued_by_name})` : '';
    autoTable(doc, {
        ...TABLE, startY: y, theme: 'grid',
        styles: { ...TABLE.styles, fontSize: 9, cellPadding: 1.5 },
        body: [
            [{ content: 'Order', styles: lab }, { content: `${s.order_no} · ${s.customer_name || ''}`, styles: { fontStyle: 'bold' } }, { content: 'Goes to', styles: lab }, `${s.stage}${s.cut_batch_code ? ` · batch ${s.cut_batch_code}` : ''} · slip date ${date}`],
            [{ content: 'Issued by', styles: lab }, `${issuer} · ${issuedAt}${prepared}`, { content: s.status === 'REJECTED' ? 'Refused by' : 'Received by', styles: lab }, receiver],
        ],
        columnStyles: { 0: { cellWidth: 19 }, 1: { cellWidth: 92 }, 2: { cellWidth: 21 } },
    });
    y = doc.lastAutoTable.finalY + 4;

    // Exceptions only
    const notes = [
        s.close_reason ? `Closed by ${s.closed_by_name || '—'} on ${when(s.closed_at)}: ${s.close_reason}` : null,
        s.status === 'CANCELLED' && !s.close_reason ? `Cancelled by ${s.cancelled_by_name || '—'} on ${when(s.cancelled_at)}: ${s.cancel_reason}` : null,
        s.gate_override ? `Cutting gate released${s.gate_released_by ? ` by ${s.gate_released_by}` : ''}${s.gate_release_reason ? `: ${s.gate_release_reason}` : ''}` : null,
        s.mixed_lots ? `Mixed dye lots: ${s.lot_reason || '—'}${s.lots_accepted_by_name ? ` · accepted by ${s.lots_accepted_by_name}` : ''}` : null,
        s.backdate_reason ? `Dated in the past: ${s.backdate_reason}` : null,
        s.notes ? `Note: ${s.notes}` : null,
    ].filter(Boolean);
    doc.setFontSize(8.5);
    for (const l of notes) for (const part of doc.splitTextToSize(l, W - 16)) { doc.text(part, 8, y); y += 4; }
    if (notes.length) y += 1;

    const rows = slipRows(s);
    const live = (list) => list.filter(r => r.status !== 'REJECTED' && r.status !== 'LEFT');
    const room = (need) => { if (y + need > H - 14) { doc.addPage(); y = 12; } };
    if (trim) {
        const stateOf = (r) => `${STATE[r.status] || r.status}${r.reason ? `: ${r.reason}` : ''}${r.returned_qty ? ` · ${fmtN(r.returned_qty)} returned` : ''}`;
        autoTable(doc, {
            ...TABLE, startY: y,
            head: [['#', 'Item', 'Roll', 'Lot', { content: 'Qty', styles: right }, 'Status']],
            body: rows.map((r, i) => [i + 1, r.label, r.roll_no || '—', r.dye_lot || '—', `${fmtN(r.qty)} ${r.uom}`, stateOf(r)]),
            foot: [[{ content: `Total · ${rows.length} line${rows.length === 1 ? '' : 's'}`, colSpan: 4 }, { content: unitsText(live(rows)), styles: right }, '']],
            columnStyles: { 0: { cellWidth: 8 }, 4: right },
        });
        y = doc.lastAutoTable.finalY;
    } else {
        const types = groupByType(s, rows);
        const nFabrics = types.reduce((a, t) => a + t.fabrics.length, 0);
        const refused = rows.filter(r => r.status === 'REJECTED');
        const out = rows.filter(r => r.status === 'REJECTED' || r.status === 'LEFT');
        const anyRefused = out.length > 0;   // a column for the rolls not taken: refused, or left in the store on closing
        const outHead = refused.length && refused.length < out.length ? 'Not taken' : refused.length ? 'Refused' : 'Left';
        const typeFill = { fontStyle: 'bold', fillColor: [226, 232, 240] };

        // 1. Summary: fabric × lot × band
        doc.setFont(undefined, 'bold'); doc.setFontSize(10); doc.text('Summary', 8, y + 2); doc.setFont(undefined, 'normal');
        const sum = [];
        let nLots = 0;
        for (const t of types) {
            const tl = live(t.rows);
            sum.push([{ content: `${t.label} · ${plural(t.fabrics.length, 'fabric')}`, colSpan: 3, styles: typeFill }, { content: tl.length, styles: { ...right, ...typeFill } }, { content: '', styles: typeFill }, { content: unitsText(tl), styles: { ...right, ...typeFill } }, ...(anyRefused ? [{ content: t.rows.length - tl.length || '', styles: { ...right, ...typeFill } }] : [])]);
            for (const g of t.fabrics) {
                const lots = lotsOf(g.rows);
                nLots += lots.filter(L => L.lot).length;
                const gl = live(g.rows);
                const fab = `${g.label}${lots.length > 1 ? `\n${plural(gl.length, 'roll')} · ${unitsText(gl)}` : ''}`;
                lots.forEach((L, i) => {
                    const ll = live(L.rows);
                    sum.push([
                        ...(i === 0 ? [{ content: fab, rowSpan: lots.length }, { content: coloursText(g), rowSpan: lots.length }] : []),
                        lotText(L.lot, L.band), { content: ll.length, styles: right }, widthText(L.rows) || '—', { content: unitsText(ll), styles: right },
                        ...(anyRefused ? [{ content: L.rows.length - ll.length || '', styles: right }] : []),
                    ]);
                });
            }
        }
        autoTable(doc, {
            ...TABLE, startY: y + 4,
            styles: { ...TABLE.styles, cellPadding: { top: 1, bottom: 1, left: 1.3, right: 1.3 } },
            head: [['Fabric', 'Garment colours', 'Lot · band', { content: 'Rolls', styles: right }, 'Width', { content: 'Qty', styles: right }, ...(anyRefused ? [{ content: outHead, styles: right }] : [])]],
            body: sum,
            foot: [[{ content: `Total · ${plural(nFabrics, 'fabric')}`, colSpan: 2 }, nLots ? plural(nLots, 'dye lot') : 'no dye lots', { content: live(rows).length, styles: right }, '',
                { content: unitsText(live(rows)), styles: right }, ...(anyRefused ? [{ content: out.length, styles: right }] : [])]],
            columnStyles: { 0: { cellWidth: 62 }, 1: { cellWidth: 40 }, 3: { cellWidth: 13 }, 5: { cellWidth: 24 } },
        });
        y = doc.lastAutoTable.finalY + 7;

        // 2. Rolls: four to a row under each fabric and lot. A slip cutting has started taking from (17 Dec 2026, migration 130):
        // the rolls taken here, the ones still waiting at the store listed after.
        const partly = s.status === 'SUBMITTED' && s.taken_rolls > 0;
        const gridRows = partly ? rows.filter(r => r.status === 'RECEIVED') : live(rows);
        y = drawRollGrid(doc, y, groupByType(s, gridRows));
        if (types.length > 1 || nFabrics > 1 || partly) {
            room(10);
            doc.setFont(undefined, 'bold'); doc.setFontSize(10);
            doc.text(`${s.status === 'RECEIVED' || partly ? 'Taken by cutting' : 'On this slip'}: ${plural(gridRows.length, 'roll')} · ${unitsText(gridRows)}${out.length ? ` · ${out.length} not taken (below)` : ''}`, 8, y + 1);
            doc.setFont(undefined, 'normal'); y += 6;
        }

        // 3. Pickups: cutting took the rolls in visits
        if (s.pickups?.length) {
            room(20);
            doc.setFont(undefined, 'bold'); doc.setFontSize(10); doc.text(`Picked up by cutting · ${plural(s.pickups.length, 'visit')}`, 8, y + 2); doc.setFont(undefined, 'normal');
            autoTable(doc, {
                ...TABLE, startY: y + 4,
                head: [['Pickup', 'When', 'Taken by', { content: 'Rolls', styles: right }, { content: 'Qty', styles: right }, 'Note']],
                body: s.pickups.map(k => [k.pickup_no, when(k.picked_at), k.picked_by_name || '—', { content: k.rolls, styles: right }, { content: unitsText(k.units), styles: right }, k.note || '']),
                foot: [[{ content: `Total · ${plural(s.pickups.length, 'pickup')}`, colSpan: 3 }, { content: s.pickups.reduce((t, k) => t + k.rolls, 0), styles: right }, { content: unitsText(s.pickups.flatMap(k => k.units)), styles: right }, '']],
                columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 36 }, 3: { cellWidth: 13 }, 4: { cellWidth: 26 } },
            });
            y = doc.lastAutoTable.finalY + 5;
        }

        // 4. Rolls not taken: still waiting at the store, left in the store when the slip was closed, refused — with the reason
        const listOut = (list, title, colour, fill, reasonHead) => {
            if (!list.length) return;
            const m = new Map();
            for (const r of list) {
                const k = `${r.item_id}|${lotOf(r)}|${r.shade_group || ''}|${r.reason || ''}`;
                if (!m.has(k)) m.set(k, { label: r.label, lot: lotOf(r), band: r.shade_group || '', reason: r.reason || '—', rows: [] });
                m.get(k).rows.push(r);
            }
            room(24);
            doc.setFont(undefined, 'bold'); doc.setFontSize(10); doc.setTextColor(...colour);
            doc.text(`${title} · ${plural(list.length, 'roll')}`, 8, y + 2); doc.setTextColor(0); doc.setFont(undefined, 'normal');
            autoTable(doc, {
                ...TABLE, startY: y + 4,
                head: [['Fabric', 'Lot · band', 'Rolls', { content: 'Qty', styles: right }, ...(reasonHead ? [reasonHead] : [])]],
                body: [...m.values()].map(x => [x.label, lotText(x.lot, x.band), x.rows.sort(byRollNo).map(r => r.roll_no).join(', '), { content: unitsText(x.rows), styles: right }, ...(reasonHead ? [x.reason] : [])]),
                foot: [[{ content: `Total · ${plural(list.length, 'roll')}`, colSpan: 3 }, { content: unitsText(list), styles: right }, ...(reasonHead ? [''] : [])]],
                columnStyles: { 0: { cellWidth: 52 }, 1: { cellWidth: 26 }, 3: { cellWidth: 24 } },
                headStyles: { ...TABLE.headStyles, fillColor: fill },
            });
            y = doc.lastAutoTable.finalY + 5;
        };
        if (partly) listOut(rows.filter(r => r.status === 'PENDING'), 'Still at the store, waiting for pickup', [146, 64, 14], [254, 243, 199], null);
        listOut(rows.filter(r => r.status === 'LEFT'), `Left in the store when the slip was closed${s.closed_by_name ? ` by ${s.closed_by_name}` : ''}`, [71, 85, 105], [226, 232, 240], 'Why');
        listOut(refused, 'Refused by cutting: stayed in the store', [159, 18, 57], [255, 228, 230], 'Reason');
        y -= 3;
    }

    // Signatures, with who the system recorded
    y += 2; room(20);
    signatures(doc, y, [['Issued by', s.submitted_at ? `${issuer} · ${issuedAt}` : ''], [s.status === 'REJECTED' ? 'Refused by' : 'Received by', done ? receiver : '']]);
    pageNumbers(doc);
    doc.save(`${trim ? 'TrimIssue' : 'FabricIssue'}-${fileNo(s)}.pdf`);
}

async function barcode(code) {
    const JsBarcode = (await import('jsbarcode')).default;
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, code, { format: 'CODE128', displayValue: true, fontSize: 18, height: 50, margin: 4 });
    return { data: canvas.toDataURL('image/png'), ratio: canvas.width / canvas.height };
}

// The store's walk: rolls in rack order, each with its barcode and a box to tick.
export async function exportPickList(s, lh) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let y = heading(doc, lh, 'PICK LIST', 'Fabric store');
    doc.setFontSize(9);
    doc.text(`${s.issue_no} · order ${s.order_no} · ${s.customer_name}${s.notes ? ` · ${s.notes}` : ''}`, 8, y); y += 3;
    // only the rolls still to hand over (17 Dec 2026, migration 130): taken, left and refused rolls are not picked again
    const rows = slipRows(s).filter(r => (s.planned?.length ? r.status === 'PENDING' : r.status !== 'REJECTED')).sort((a, b) => (a.location ? 0 : 1) - (b.location ? 0 : 1) || String(a.location || '').localeCompare(String(b.location || ''), undefined, { numeric: true }) || String(a.roll_no).localeCompare(String(b.roll_no), undefined, { numeric: true }));
    // 23 Nov 2026 (owner: "pick list button doesnt work"): a row that met a page break was split by autotable, and the split
    // piece comes with row index −1 — the barcode lookup by index found nothing and the export threw. Rows now never split
    // (a barcode must not be cut in half) and each row carries its own barcode, found by the row, not its position.
    const codes = await Promise.all(rows.map(r => (r.code ? barcode(r.code) : null)));
    const body = rows.map(r => ['', r.location || '—', r.label, r.roll_no, r.dye_lot || '—', `${fmtN(r.qty)} ${r.uom}`, '']);
    const codeOf = new Map(body.map((raw, i) => [raw, codes[i]]));
    const right = { halign: 'right' };
    autoTable(doc, {
        ...TABLE, startY: y + 1, rowPageBreak: 'avoid', showHead: 'everyPage',
        head: [['', 'Location', 'Fabric', 'Roll', 'Lot', { content: 'Qty', styles: right }, 'Barcode']],
        body,
        foot: [[{ content: `Total · ${rows.length} roll${rows.length === 1 ? '' : 's'}`, colSpan: 5 }, { content: unitsText(rows), styles: right }, '']],
        bodyStyles: { minCellHeight: 14, valign: 'middle' }, columnStyles: { 0: { cellWidth: 7 }, 5: right, 6: { cellWidth: 44 } },
        didDrawCell: (c) => {
            if (c.section !== 'body' || c.column.index !== 6) return;
            const b = codeOf.get(c.row.raw) || codes[c.row.index];
            if (!b) return;
            const h = 12; doc.addImage(b.data, 'PNG', c.cell.x + 1, c.cell.y + 1, Math.min(h * b.ratio, 42), h);
        },
    });
    pageNumbers(doc);
    doc.save(`PickList-${fileNo(s)}.pdf`);
}

// The pickup note (17 Dec 2026, migration 130): one visit of the cutting manager to the store — the rolls taken, from which slips,
// by fabric and lot, signed by the store handing over and cutting taking. pk: GET /material-issue/pickups/:id.
export async function exportPickupNote(pk, lh) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    let y = heading(doc, lh, 'PICKUP NOTE', 'Fabric store to cutting');
    const grey = [100, 116, 139];
    const code = await barcode(pk.pickup_no).catch(() => null);
    doc.setFont(undefined, 'bold'); doc.setFontSize(14); doc.text(pk.pickup_no, 8, y + 5);
    doc.setFontSize(9); doc.setTextColor(...grey); doc.text(`${plural(pk.rolls.length, 'roll')} · ${unitsText(pk.rolls)}`, 8, y + 10); doc.setTextColor(0); doc.setFont(undefined, 'normal');
    if (code) { const h = 13; const w = Math.min(h * code.ratio, 70); doc.addImage(code.data, 'PNG', W - 8 - w, y, w, h); }
    y += 15;
    const lab = { textColor: grey, fontSize: 7.5, fillColor: [248, 250, 252] };
    autoTable(doc, {
        ...TABLE, startY: y,
        styles: { ...TABLE.styles, fontSize: 9, cellPadding: 1.5 },
        body: [
            [{ content: 'Order', styles: lab }, { content: `${pk.order_no} · ${pk.customer_name || ''}`, styles: { fontStyle: 'bold' } }, { content: 'From slips', styles: lab }, pk.slips.join(', ')],
            [{ content: 'Taken by', styles: lab }, `${pk.picked_by_name || '—'} · ${when(pk.picked_at)}`, { content: 'Note', styles: lab }, pk.note || '—'],
        ],
        columnStyles: { 0: { cellWidth: 19 }, 1: { cellWidth: 92 }, 2: { cellWidth: 21 } },
    });
    y = doc.lastAutoTable.finalY + 6;
    y = drawRollGrid(doc, y, groupByType(pk, pk.rolls));
    const H = doc.internal.pageSize.getHeight();
    if (y + 22 > H - 14) { doc.addPage(); y = 12; }
    signatures(doc, y, [['Handed over by (fabric store)', ''], ['Taken by (cutting)', `${pk.picked_by_name || ''} · ${when(pk.picked_at)}`]]);
    pageNumbers(doc);
    doc.save(`Pickup-${pk.pickup_no.replace(/[^\w-]+/g, '-')}.pdf`);
}

// One label per roll: stick it on the roll once, then every scan finds it. rows: { label, roll_no, code, dye_lot, width, width_unit, location }.
// From a slip, from Fabric stock and from a GRN (4 Nov 2026).
export const rollCode = (id) => `R${id}`;
export const exportRollLabels = (s) => exportLabels(slipRows(s).filter(r => r.code), `RollLabels-${fileNo(s)}.pdf`);
export async function exportLabels(rows, fileName) {
    const codes = await Promise.all(rows.map(r => barcode(r.code)));
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const LW = 95; const LH = 52; const M = 8; const G = 4;
    rows.forEach((r, i) => {
        const n = i % 10;
        if (i > 0 && n === 0) doc.addPage();
        const x = M + (n % 2) * (LW + G); const y = M + Math.floor(n / 2) * (LH + G);
        doc.setDrawColor(150); doc.rect(x, y, LW, LH);
        doc.setFont(undefined, 'bold'); doc.setFontSize(14); doc.text(`Roll ${r.roll_no}`, x + 3, y + 7);
        doc.setFont(undefined, 'normal'); doc.setFontSize(8);
        doc.text(doc.splitTextToSize(r.label, LW - 6).slice(0, 2), x + 3, y + 12);
        doc.setFontSize(9);
        doc.text(`Lot ${r.dye_lot || '—'}${r.width ? ` · ${r.width} ${r.width_unit}` : ''}${r.location ? ` · ${r.location}` : ''}`, x + 3, y + 21);
        const b = codes[i]; const h = 25;
        doc.addImage(b.data, 'PNG', x + 3, y + 24, Math.min(h * b.ratio, LW - 6), h);
    });
    doc.save(fileName);
}

const describe = ({ status, search, from, to, total }) => [status ? `Status: ${status}` : 'All statuses', search ? `Search: "${search}"` : null, from ? `from ${from}` : null, to ? `to ${to}` : null, `${total} slip${total === 1 ? '' : 's'}`, `Exported ${when(new Date())}`].filter(Boolean).join(' · ');
const flags = (r) => [r.slip_mixed_lots || r.mixed_lots ? 'mixed dye lots' : null, r.gate_override ? `gate released${r.gate_released_by ? ` by ${r.gate_released_by}` : ''}` : null, r.backdate_reason ? 'dated in the past' : null, r.rolls_refused ? `${r.rolls_refused} refused` : null, r.has_returns ? 'with returns' : null].filter(Boolean).join(', ');

export async function exportSlipsExcel(rows, filter) {
    const wb = await newWorkbook();
    const ws = wb.addWorksheet('Fabric slips');
    const cols = [['Slip', 18], ['Status', 18], ['Date', 11], ['Order', 18], ['Customer', 26], ['Batch', 18], ['Fabric', 40], ['Lots', 12], ['Rolls', 7], ['Qty', 10], ['Unit', 6], ['Sent by', 16], ['Sent at', 18], ['Received by', 16], ['Received at', 18], ['Took', 9], ['Flags', 30], ['Notes', 30]];
    ws.columns = cols.map(([, width]) => ({ width }));
    ws.getCell(1, 1).value = 'Fabric slips'; ws.getCell(1, 1).font = { ...BOLD, size: 13 };
    ws.getCell(2, 1).value = describe({ ...filter, total: rows.length }); ws.getCell(2, 1).font = FONT;
    const write = (n, vals, font) => vals.forEach((v, i) => { const c = ws.getCell(n, i + 1); c.value = v ?? ''; c.font = font; c.border = BOX; });
    write(4, cols.map(([l]) => l), BOLD);
    let n = 5;
    const sums = new Map();
    for (const r of rows) {
        // one row per unit, so the quantity stays a number
        for (const u of (r.totals?.length ? r.totals : [{ uom: '', qty: null }])) {
            write(n, [r.issue_no, STATUS[r.status]?.label || r.status, r.issue_date, r.order_no, r.customer_name, r.batch_code, r.fabrics, (r.lots || []).join(', '), r.rolls, u.qty, u.uom, r.submitted_by_name || r.issued_by_name, r.submitted_at ? when(r.submitted_at) : '', r.status === 'RECEIVED' || r.status === 'REJECTED' ? r.received_by : '', r.received_at ? when(r.received_at) : '', tookText(r.submitted_at, r.received_at), flags(r), r.notes], FONT);
            ws.getCell(n, 10).numFmt = '#,##0.###';
            if (u.uom && r.status !== 'CANCELLED') { const x = sums.get(u.uom) || { qty: 0, rolls: 0 }; x.qty += u.qty; sums.set(u.uom, x); }
            n++;
        }
    }
    for (const [uom, x] of [...sums.entries()].sort()) { write(n, [`Total ${uom} (not cancelled)`, '', '', '', '', '', '', '', '', x.qty, uom, '', '', '', '', '', '', ''], BOLD); ws.getCell(n, 10).numFmt = '#,##0.###'; n++; }
    ws.views = [{ state: 'frozen', ySplit: 4 }];
    if (rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: cols.length } };
    await saveWorkbook(wb, `Fabric-slips-${todayLocal()}.xlsx`);
}

export function exportSlipsPdf(rows, filter, lh) {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    let y = heading(doc, lh, 'FABRIC SLIPS');
    doc.setFontSize(9); doc.text(describe({ ...filter, total: rows.length }), 8, y); y += 2;
    const right = { halign: 'right' };
    const live = rows.filter(r => r.status !== 'CANCELLED');
    autoTable(doc, {
        ...TABLE, startY: y + 1,
        head: [['Slip', 'Status', 'Date', 'Order', 'Fabric', 'Lots', { content: 'Rolls', styles: right }, { content: 'Qty', styles: right }, 'Sent by', 'Received', 'Flags']],
        body: rows.map(r => [r.issue_no, STATUS[r.status]?.label || r.status, r.issue_date.split('-').reverse().join('/'), `${r.order_no}\n${r.customer_name}${r.batch_code ? `\n${r.batch_code}` : ''}`, r.fabrics || '—', (r.lots || []).join(', ') || '—', r.rolls, unitsText(r.totals), r.submitted_by_name || r.issued_by_name || '—',
            r.status === 'RECEIVED' || r.status === 'REJECTED' ? `${r.received_by}${r.received_at ? `\n${when(r.received_at)}` : ''}` : '—', flags(r) || '—']),
        foot: [[{ content: `Total · ${rows.length} slip${rows.length === 1 ? '' : 's'} (cancelled not counted)`, colSpan: 6 }, { content: String(live.reduce((a, r) => a + r.rolls, 0)), styles: right }, { content: unitsText(live.flatMap(r => r.totals || [])), styles: right }, { content: '', colSpan: 3 }]],
        columnStyles: { 6: right, 7: right },
    });
    pageNumbers(doc);
    doc.save(`Fabric-slips-${todayLocal()}.pdf`);
}
