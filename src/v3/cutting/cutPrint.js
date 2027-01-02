// Cutting documents (17 Oct 2026, asked: "find what's the problem with the current cut sheet … compare it with the
// 2.0 cut sheet; there is a lay sheet in 2.0, we must build it in 3.0").
//
// Lay sheet (A5 portrait, 2.0's "Lay Sheet (A5)"): printed for the cutting table before cutting — batch, layer
// length, size ratio, the rolls with the fabric assigned and the most lays each can give, and blank Lays / End bit /
// Short or extra / Cons boxes plus a summary to fill in by hand; printed after cutting the boxes come filled.
//
// Cut sheet (A4 landscape, 2.0's "Cutting Report" + 3.0's checks): per roll — taken, lays, garments by size, pieces,
// fabric used by the lays, end bit, unaccounted fabric, consumption per garment against the BOM — with totals; the
// planned vs cut grid per colour × size; piece numbers per roll (mode 1: rolls × sizes) or per size across rolls (mode 2: sizes × rolls);
// fabric reconciliation; signatures. Both carry the company letterhead.
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// n garments → bundle sizes under the ceiling: the fewest, as even as possible, bigger first (backend bundleSplit.evenSizes).
const evenSizes = (n, max) => {
    if (!(max > 0) || !(n > max)) return [n];
    const k = Math.ceil(n / max); const base = Math.floor(n / k); const extra = n % k;
    return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
};

const LEN_PER_IN = { m: 0.0254, yd: 1 / 36 };
const num = (v, d = 2) => (v == null || v === '' ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));
const fixed = (v, d = 2) => (v == null ? '' : Number(v).toFixed(d));
const dmy = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const unitOf = (b) => b.totals?.uom || b.rolls[0]?.uom || 'm';
const layerLine = (b) => {
    const inches = Number(b.layer_length_in || 0);
    return `${num(inches * LEN_PER_IN.m, 3)} m  (${num(inches)} in = ${num(inches * LEN_PER_IN.yd, 3)} yd)`;   // metres first (12 Dec 2026)
};
const ratioLine = (b, sep = ' / ') => b.ratios.map(r => `${r.size}-${r.ratio}`).join(sep);
// Cakes numbered separately (21 Dec 2026, migration 131): "34A / 34B" for each size cut more than once to a lay.
const cakeLine = (b) => (b.numbering_mode === 'MODE_2' && b.cake_numbering
    ? b.ratios.filter(r => r.ratio > 1).map(r => Array.from({ length: Math.min(r.ratio, 26) }, (_, i) => `${r.size}${String.fromCharCode(65 + i)}`).join(' / ')).join(', ') : '');
const ORDER_MODE = { COLOUR: 'Order numbers, restart for each colour', ORDER: 'Order numbers, run across colours' };   // 1 Jan 2027, migration 141
const dmyhm = (v) => `${dmy(v)} ${new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
const n4 = (n) => String(n).padStart(4, '0');
const modeText = (b, short = false) => {
    if (b.order_numbering) return `${ORDER_MODE[b.order_numbering.mode]}${b.order_numbering.given ? '' : short ? ' (at finalise)' : ' - given when the batch is finalised'}`;
    if (b.numbering_mode !== 'MODE_2') return 'Per roll (mode 1)';
    const c = cakeLine(b);
    return `${short ? 'Continuous (mode 2)' : 'Continuous across rolls (mode 2)'}${c ? ` · each cake separately: ${c}, each from 1 by layer` : ''}`;
};
// a cake (34A) sorts where its size (34) does
const sizeRank = (b, x) => { const i = b.ratios.findIndex(r => x === r.size || (x.startsWith(r.size) && /^[A-Z]$/.test(x.slice(r.size.length)))); return i < 0 ? 9999 : i; };
const companyName = (c) => (c?.trade_name || c?.legal_name || '').toUpperCase();
const sizeGarments = (b, r) => Object.fromEntries(b.ratios.map(x => [x.size, r.lays && r.garments ? r.lays * x.ratio : 0]));
// Fabric used by the lays (in the roll's unit) and what is not accounted for: taken − used − end bit.
const usedOf = (b, r) => (r.lays && LEN_PER_IN[r.uom] ? r.lays * Number(b.layer_length_in) * LEN_PER_IN[r.uom] : null);
const unaccountedOf = (b, r) => { const u = usedOf(b, r); return u == null ? null : Math.round((r.metres + (r.extra_m || 0) - u - (r.end_bit_m || 0) - (r.short_m || 0)) * 100) / 100; };   // + extra found on the roll (31 Oct 2026)

// Batch number on every lay / cut sheet (20 Oct 2026, asked: "show and highlight batch id mandatorily"): the number
// printed on the pieces (#floor_no; the batch code if it has none) in a black box — big on page 1 by the title, small
// at the top of every later page — and bold in the footer of every page.
const batchNo = (b) => (b.floor_no != null && b.floor_no !== '' ? `#${b.floor_no}` : b.batch_code);
function batchBadge(doc, b, xRight, y, big) {
    const no = batchNo(b);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(big ? 18 : 11);
    const w = Math.max(big ? 30 : 22, doc.getTextWidth(no) + 8); const h = big ? 13 : 8;
    doc.setFillColor(0, 0, 0); doc.roundedRect(xRight - w, y, w, h, 1.2, 1.2, 'F');
    doc.setTextColor(255);
    if (big) { doc.setFontSize(6); doc.text('BATCH', xRight - w / 2, y + 3.4, { align: 'center' }); doc.setFontSize(18); doc.text(no, xRight - w / 2, y + 10.6, { align: 'center' }); }
    else { doc.setFontSize(5.5); doc.text('BATCH', xRight - w + 2.5, y + 5.1); doc.setFontSize(11); doc.text(no, xRight - 2.5, y + 5.8, { align: 'right' }); }
    doc.setTextColor(0);
    return w;
}
// Small badge on pages 2+ and the footer (batch bold, then page / printed) on every page.
function stampBatch(doc, b, { W, H, M }) {
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p += 1) {
        doc.setPage(p);
        if (p > 1) batchBadge(doc, b, W - M, 3, false);
        const rest = ` ${b.batch_code} · page ${p} of ${pages} · printed ${dmy(new Date())}`;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(110);
        doc.text(rest, W - M, H - 4, { align: 'right' });
        const restW = doc.getTextWidth(rest);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(0);
        doc.text(`BATCH ${batchNo(b)}`, W - M - restW, H - 4, { align: 'right' });
        doc.setFont('helvetica', 'normal');
    }
}

function letterhead(doc, { company, assets, title, x0, width, y = 10, batch = null }) {
    let x = x0;
    const logo = assets?.logo;
    if (logo?.dataUrl) {
        try {
            const h = 11; const w = Math.min(32, (h * (logo.w || 1)) / (logo.h || 1));
            doc.addImage(logo.dataUrl, logo.format || 'PNG', x0, y - 2, w, h); x = x0 + w + 3;
        } catch { /* unreadable logo: name only */ }
    }
    doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
    doc.text(companyName(company) || ' ', x, y + 3);
    const badgeW = batch ? batchBadge(doc, batch, x0 + width, y - 3, true) + 3 : 0;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(title, x0 + width - badgeW, y + 3, { align: 'right' });
    doc.setLineWidth(0.3); doc.line(x0, y + 11, x0 + width, y + 11);
    return y + 15;
}

const GRID = { theme: 'grid', styles: { textColor: 0, lineColor: 0, lineWidth: 0.1 }, headStyles: { fillColor: [235, 238, 243], textColor: 0, fontStyle: 'bold', lineColor: 0, lineWidth: 0.1, halign: 'center' } };

// ── Lay sheet ────────────────────────────────────────────────────────
// Short or extra of a cut roll in words (16 Dec 2026): the roll had less (short) or more (extra) than its label.
const shortExtra = (r) => (!r.lays ? '' : r.extra_m > 0 ? `${num(r.extra_m)} extra` : r.short_m ? `${num(r.short_m)} short` : '0');

export function exportLaySheet(b, company = null, assets = {}) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
    const W = doc.internal.pageSize.width; const H = doc.internal.pageSize.height; const M = 8; const CW = W - 2 * M;
    const u = unitOf(b);
    const cut = b.rolls.some(r => r.lays);
    let y = letterhead(doc, { company, assets, title: 'LAY SHEET', x0: M, width: CW, batch: b });
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M, right: M },
        body: [
            ['Batch no.', { content: `${batchNo(b)}   ${b.batch_code}`, styles: { fontStyle: 'bold', fontSize: 9, fillColor: [255, 236, 153] } }, 'Date', dmy(b.finalized_at || b.created_at)],
            ['Order', `${b.line.order_no} · line ${b.line.line_no}`, 'Ship', dmy(b.line.ship_date)],
            ['Customer', b.line.customer_name, 'Style', `${b.line.style_code} ${b.line.style_name || ''}`],
            ['Layer length', layerLine(b), 'Numbering', modeText(b, true)],
            ['Size ratio', `${ratioLine(b)}   = ${b.ratio_sum} garments per lay`, '', ''],
        ],
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.2 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 20 }, 1: { cellWidth: 58 }, 2: { fontStyle: 'bold', cellWidth: 16 } },
        didParseCell: (d) => { if (d.row.index === 4 && d.column.index === 1) d.cell.colSpan = 3; },
    });
    if (b.gate_override) { doc.setFontSize(7); doc.setTextColor(170, 30, 30); doc.text('Released for cutting before all material was allocated.', M, doc.lastAutoTable.finalY + 4); doc.setTextColor(0); }
    y = doc.lastAutoTable.finalY + (b.gate_override ? 8 : 6);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('CUTTING LAY DETAILS', M, y);
    // Lays, then end bit, then short / extra (16 Dec 2026: the cut form works short or extra out from lays + end bit).
    const body = b.rolls.map(r => [
        r.floor_roll_no ?? r.roll_sequence, r.roll_no, r.dye_lot || '', `${r.colour}`, `${num(r.metres)}`, r.max_lays ?? '',
        r.lays ?? '', r.lays ? num(r.end_bit_m) : '', shortExtra(r),
        r.lays && r.garments ? fixed((r.metres + (r.extra_m || 0) - (r.end_bit_m || 0)) / r.garments, 3) : '',
    ]);
    const tot = b.rolls.reduce((s, r) => ({ m: s.m + Number(r.metres || 0), lays: s.lays + (r.lays || 0), eb: s.eb + Number(r.end_bit_m || 0), sh: s.sh + Number(r.short_m || 0), ex: s.ex + Number(r.extra_m || 0), g: s.g + (r.garments || 0) }), { m: 0, lays: 0, eb: 0, sh: 0, ex: 0, g: 0 });
    const totSE = [tot.sh ? `${num(tot.sh)} short` : '', tot.ex ? `${num(tot.ex)} extra` : ''].filter(Boolean).join(' / ');
    body.push(['', 'TOTAL', '', '', num(tot.m), '', cut ? tot.lays : '', cut ? num(tot.eb) : '', cut ? totSE : '', '']);
    autoTable(doc, {
        ...GRID, startY: y + 2, margin: { left: M, right: M },
        head: [['Roll no.', 'Store tag', 'Lot', 'Colour', `Assigned (${u})`, 'Max lays', 'Lays', `End bit (${u})`, `Short / extra (${u})`, `Cons (${u}/pc)`]],
        body,
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.4, halign: 'center', valign: 'middle', minCellHeight: 7 },
        headStyles: { ...GRID.headStyles, fontSize: 6.5 },
        columnStyles: { 0: { cellWidth: 9 }, 1: { cellWidth: 14, halign: 'left', fontStyle: 'bold' }, 2: { cellWidth: 11 }, 3: { halign: 'left' }, 4: { halign: 'right', fontStyle: 'bold' } },
        didParseCell: (d) => { if (d.section === 'body' && d.row.index === body.length - 1) d.cell.styles.fontStyle = 'bold'; },
    });
    // Fabric names under the table (the roll table stays narrow enough for A5).
    y = doc.lastAutoTable.finalY + 3;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
    const fabrics = [...new Map(b.rolls.map(r => [r.fabric_label, r.parts.map(p => p.part_name).join(', ')])).entries()];
    fabrics.forEach(([f, parts]) => { doc.text(`${f}  —  ${parts}`, M, y); y += 3; });
    if (y > H - 62) { doc.addPage(); y = 12; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('SUMMARY', M, y + 3);
    const used = b.totals?.expected_m;
    autoTable(doc, {
        ...GRID, startY: y + 5, margin: { left: M, right: M }, tableWidth: 78,
        body: [
            ['Total fabric assigned', `${num(tot.m)} ${u}`],
            ['Total fabric consumed (lays)', cut ? `${num(used)} ${u}` : ''],
            ['Total end bits', cut ? `${num(tot.eb)} ${u}` : ''],
            ['Total shortage (less than label)', cut ? `${num(tot.sh)} ${u}` : ''],
            ['Total extra (more than label)', cut ? `${num(tot.ex)} ${u}` : ''],
            ['Total no. of lays', cut ? String(tot.lays) : ''],
            ['Total cut qty (garments)', cut ? String(tot.g) : ''],
        ],
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.4, minCellHeight: 6.5 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 46 }, 1: { halign: 'right' } },
    });
    y = Math.max(doc.lastAutoTable.finalY + 16, H - 20);
    if (y > H - 8) { doc.addPage(); y = 30; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    [['Prepared by', M], ['Cutter', M + CW / 3], ['Authorised by', M + (2 * CW) / 3]].forEach(([t, x]) => { doc.line(x, y, x + CW / 3 - 6, y); doc.text(t, x, y + 4); });
    stampBatch(doc, b, { W, H, M });
    doc.save(`LaySheet-${b.batch_code.replace(/[^\w-]+/g, '-')}.pdf`);
}

// ── Cut sheet ────────────────────────────────────────────────────────
// One end bit piece in words (24 Oct 2026, "EB-41-L 0" read as missing fabric): its length when cut and what became of it —
// "EB-41-L 2.9, used on #507", "EB-41-R 1.1", "EB-41-R 1.1 (0.6 left)", "… w/o", "…, returned to store". Plain ASCII: the
// PDF's built-in font has no arrow.
export function endBitText(e) {
    const orig = e.original_m ?? e.metres;
    if (e.status === 'WRITTEN_OFF') return `${e.tag} ${num(orig)} w/o`;
    if (e.status === 'RETURNED') return `${e.tag} ${num(orig)}, returned to store`;
    if (e.status === 'ON_BATCH') return `${e.tag} ${num(orig)}, on #${e.used_on_floor_no ?? '?'}`;
    if (e.status === 'USED') return `${e.tag} ${num(orig)}, ${e.used_on_floor_no ? `used on #${e.used_on_floor_no}` : 'used'}`;
    return Number(e.metres) < Number(orig) - 1e-9 ? `${e.tag} ${num(orig)} (${num(e.metres)} left)` : `${e.tag} ${num(e.metres)}`;
}

export function exportCutSheet(b, company = null, assets = {}) {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.width; const H = doc.internal.pageSize.height; const M = 10; const CW = W - 2 * M;
    const u = unitOf(b);
    const sizes = b.ratios.map(r => r.size);
    let y = letterhead(doc, { company, assets, title: `CUT SHEET  ${b.batch_code}`, x0: M, width: CW, batch: b });
    // Batch facts as a label / value grid (17 Oct 2026: the three run-on "·" lines were hard to read).
    const who = (when, name) => [dmy(when), name ? `by ${name}` : ''].filter(Boolean).join(' ');
    const L = (t) => ({ content: t, styles: { fontStyle: 'bold', textColor: [90, 90, 90], fillColor: [245, 246, 248] } });
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M, right: M },
        body: [
            [L('Order'), `${b.line.order_no} · line ${b.line.line_no}`, L('Customer'), b.line.customer_name, L('Style'), `${b.line.style_code} ${b.line.style_name || ''}`, L('Ship'), dmy(b.line.ship_date)],
            [L('Layer length'), layerLine(b), L('Size ratio'), { content: ratioLine(b, '   '), colSpan: 3 }, L('Per lay'), `${b.ratio_sum} garments`],
            [L('Numbering'), modeText(b), L('Status'), b.status === 'CUT' ? 'Cut' : b.status.charAt(0) + b.status.slice(1).toLowerCase(),
                L('Finalised'), who(b.finalized_at, b.finalized_by_name) || '—', L('Created'), who(b.created_at, b.created_by_name)],
            ...(b.gate_override ? [[L('Note'), { content: 'Released for cutting before all material was allocated.', colSpan: 7, styles: { textColor: [180, 20, 20], fontStyle: 'bold' } }]] : []),
        ],
        styles: { ...GRID.styles, fontSize: 7.8, cellPadding: 1, valign: 'middle' },
        columnStyles: { 0: { cellWidth: 24 }, 2: { cellWidth: 20 }, 4: { cellWidth: 18 }, 6: { cellWidth: 18 } },
    });
    y = doc.lastAutoTable.finalY + 3;

    // Rolls: garments by size, fabric reconciliation, consumption vs BOM.
    const rows = b.rolls.map(r => {
        const g = sizeGarments(b, r);
        const used = usedOf(b, r); const un = unaccountedOf(b, r);
        const cons = r.lays && r.garments ? (r.metres + (r.extra_m || 0) - (r.end_bit_m || 0)) / r.garments : null;
        return { r, g, used, un, cons };
    });
    const T = rows.reduce((s, x) => ({ taken: s.taken + Number(x.r.metres || 0), lays: s.lays + (x.r.lays || 0), garments: s.garments + (x.r.garments || 0), pieces: s.pieces + (x.r.pieces || 0),
        used: s.used + (x.used || 0), eb: s.eb + Number(x.r.end_bit_m || 0), sh: s.sh + Number(x.r.short_m || 0), ex: s.ex + Number(x.r.extra_m || 0), un: s.un + (x.un || 0) }), { taken: 0, lays: 0, garments: 0, pieces: 0, used: 0, eb: 0, sh: 0, ex: 0, un: 0 });
    // Pocketing / lining per garment colour (24 Oct 2026: "add column for pocketing color, example BLACK, and on header cell
    // the pocketing name highlighted") — one column per pocketing / lining fabric, right after Colour.
    const sup = b.support_columns || [];
    const nS = sup.length;
    const body = rows.map(({ r, g, used, un, cons }) => [
        r.floor_roll_no ?? r.roll_sequence, r.roll_no, r.dye_lot || '', r.fabric_label, r.colour, ...sup.map(c => c.cells[r.garment_colour_id] || '—'), num(r.metres), r.lays ?? '',
        ...sizes.map(s => (g[s] || '')), r.garments || '', r.pieces || '',
        used != null ? num(used) : '', [num(r.end_bit_m), ...(r.end_bits || []).map(endBitText)].filter(Boolean).join('\n'),   // end-bit tags under the roll (19 Oct 2026)
        r.short_m || r.extra_m > 0 ? shortExtra(r) : '', un != null ? num(un) : '',
        cons != null ? fixed(cons, 3) : '', r.bom_per_garment != null ? fixed(r.bom_per_garment, 3) : '',
    ]);
    const totGarmentsBySize = Object.fromEntries(sizes.map(s => [s, rows.reduce((t, x) => t + (x.g[s] || 0), 0)]));
    body.push(['', 'TOTAL', '', '', '', ...sup.map(() => ''), num(T.taken), T.lays, ...sizes.map(s => totGarmentsBySize[s] || ''), T.garments, T.pieces, num(T.used), num(T.eb), [T.sh ? `${num(T.sh)} short` : '', T.ex ? `${num(T.ex)} extra` : ''].filter(Boolean).join('\n') || '0', num(T.un),
        T.garments ? fixed((T.taken + T.ex - T.eb) / T.garments, 3) : '', '']);
    const head = [['Roll no.', 'Store tag', 'Lot', 'Fabric', 'Colour', ...sup.map(c => c.title), `Taken ${u}`, 'Lays', ...sizes, 'Garm.', 'Pieces', `Used ${u}`, `End bit`, `Short / extra`, `Unacc.`, `Cons/pc`, `BOM/pc`]];
    const unIdx = 7 + nS + sizes.length + 5; const consIdx = unIdx + 1;
    const isSup = (i) => i >= 5 && i < 5 + nS;
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M, right: M }, head, body,
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.2, halign: 'center', valign: 'middle' },
        headStyles: { ...GRID.headStyles, fontSize: 6.8 },
        columnStyles: { 1: { fontStyle: 'bold' }, 3: { halign: 'left', cellWidth: 46 }, 4: { halign: 'left' } },
        didParseCell: (d) => {
            // the pocketing / lining header highlighted, its cells bold
            if (d.section === 'head' && isSup(d.column.index)) { d.cell.styles.fillColor = [253, 224, 71]; d.cell.styles.textColor = [20, 20, 20]; d.cell.styles.fontStyle = 'bold'; }
            if (d.section !== 'body') return;
            if (isSup(d.column.index)) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [254, 249, 195]; }
            if (d.row.index === body.length - 1) d.cell.styles.fontStyle = 'bold';
            const x = rows[d.row.index];
            if (x && d.column.index === unIdx && x.un != null && x.un > Math.max(0.5, x.r.metres * 0.03)) { d.cell.styles.textColor = [180, 20, 20]; d.cell.styles.fontStyle = 'bold'; }
            if (x && d.column.index === consIdx && x.cons != null && x.r.bom_per_garment && x.cons > x.r.bom_per_garment * 1.05) { d.cell.styles.textColor = [180, 20, 20]; d.cell.styles.fontStyle = 'bold'; }
        },
    });
    y = doc.lastAutoTable.finalY + 3;
    doc.setFontSize(6.8); doc.setFont('helvetica', 'normal');
    doc.text(`Used = lays x layer length.  Unaccounted = taken - used - end bit - short (red above 3 % of the roll: waste or fabric not returned).  Cons/pc = (taken - end bit) / garments;  BOM/pc = Order BOM fabric per planned garment.  Parts: ${[...new Set(b.rolls.flatMap(r => r.parts.map(p => p.part_name)))].join(', ')}.`, M, y, { maxWidth: CW });
    y += 5;

    // Fabric reconciliation box (left) and planned vs cut (right).
    const leftW = 92;
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M }, tableWidth: leftW,
        head: [['Fabric', `${u}`]],
        body: [['Taken (issued rolls + lay pieces)', num(T.taken)], ['Used by the lays', num(T.used)], ['End bits kept at cutting (reserve + lay)', num(T.eb)], ['Short (roll had less than its label)', num(T.sh)], ['Extra (roll had more than its label)', num(T.ex)],
            ['Not accounted for', num(T.un)], ['Garments cut', String(T.garments)], [`Consumption per garment`, T.garments ? fixed((T.taken + T.ex - T.eb) / T.garments, 3) : '']],
        styles: { ...GRID.styles, fontSize: 7.5, cellPadding: 1.3 }, columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'right' } },
        didParseCell: (d) => { if (d.section === 'body' && d.row.index === 5 && T.un > Math.max(0.5, T.taken * 0.03)) { d.cell.styles.textColor = [180, 20, 20]; d.cell.styles.fontStyle = 'bold'; } },
    });
    const afterLeft = doc.lastAutoTable.finalY;
    const g = b.grid || { sizes: [], colours: [], cells: [] };
    const cell = (c, s) => g.cells.find(x => x.colour_id === c.id && x.size_id === s.id);
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M + leftW + 6, right: M },
        head: [['Cut / planned (all batches of the line)', ...g.sizes.map(s => s.name), 'Total']],
        body: g.colours.map(c => {
            const cs = g.sizes.map(s => cell(c, s));
            const cutT = cs.reduce((t, x) => t + (x?.cut || 0), 0); const plT = cs.reduce((t, x) => t + (x?.planned || 0), 0);
            return [c.name, ...cs.map(x => (x ? `${x.cut}/${x.planned}` : '')), `${cutT}/${plT}`];
        }),
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.2, halign: 'center' }, columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
        didParseCell: (d) => {
            if (d.section !== 'body' || d.column.index === 0) return;
            const c = g.colours[d.row.index]; const s = g.sizes[d.column.index - 1]; const x = c && s ? cell(c, s) : null;
            if (x?.over > 0) { d.cell.styles.textColor = [180, 20, 20]; d.cell.styles.fontStyle = 'bold'; }
        },
    });
    y = Math.max(afterLeft, doc.lastAutoTable.finalY) + 4;

    // Piece numbers: per roll (mode 1) — rows roll × part, columns sizes, "first–last".
    // Mode 2 (24 Oct 2026, owner: "we must show rows sequentialy for mode 2 as per size accross rolls"): rows are sizes,
    // columns the rolls in cutting order, so a row reads on 1–18, 19–36, 37–54 …; parts numbered alike share a row.
    const nums = b.order_numbering && !b.order_numbering.given ? [] : b.roll_numbers || [];   // working numbers are never printed
    const rollOf = (seq) => b.rolls.find(r => r.roll_sequence === seq);
    // Bundles (9 Dec 2026, owner: "build bundle split on cut sheet"): a roll × size stack is printed as its bundles, one per
    // line — the batch's own bundles once finalised, else the split the ceiling (b.bundle_max, Settings) will make at finalise:
    // the fewest bundles, as even as possible, bigger first (backend bundleSplit.evenSizes): 26 → 1–13 / 14–26.
    const bundleText = (x, seq) => {
        if (!x) return '';
        const made = (b.bundle_ranges || []).filter(z => z.roll_sequence === seq && z.part_name === x.part_name && z.size === x.size);
        if (made.length) return made.map(z => `${z.first_no}–${z.last_no}`).join('\n');
        if (x.pieces !== x.last_no - x.first_no + 1) return `${x.first_no}–${x.last_no}`;   // not one unbroken run: as it is
        let at = x.first_no;
        return evenSizes(x.pieces, b.bundle_max).map(n => { const t = `${at}–${at + n - 1}`; at += n; return t; }).join('\n');
    };
    const bundleNote = (b.bundle_ranges || []).length ? ' · one line per bundle' : b.bundle_max ? ` · one line per bundle (max ${b.bundle_max})` : '';
    if (nums.length && b.numbering_mode === 'MODE_2') {
        const seqs = [...new Set(nums.map(n => n.roll_sequence))].sort((a, c) => a - c);
        const sizeList = [...new Set(nums.map(n => n.size))].sort((a, c) => sizeRank(b, a) - sizeRank(b, c) || a.localeCompare(c));
        const range = (part, size, seq) => bundleText(nums.find(z => z.part_name === part && z.size === size && z.roll_sequence === seq), seq);
        const rows = [];   // { size, parts, cells (per roll sequence) }
        for (const size of sizeList) {
            const groups = new Map();
            for (const part of [...new Set(nums.filter(n => n.size === size).map(n => n.part_name))]) {
                const cells = seqs.map(q => range(part, size, q));
                const key = cells.join('|');
                if (!groups.has(key)) groups.set(key, { size, parts: [], cells });
                groups.get(key).parts.push(part);
            }
            rows.push(...[...groups.values()].sort((a, c) => c.parts.length - a.parts.length));
        }
        // Up to 12 rolls per table (landscape); more are split evenly (14 → 7 + 7, never 12 + 2). Fixed roll column
        // width, so a short table doesn't stretch one roll across the page.
        const PER = Math.ceil(seqs.length / Math.ceil(seqs.length / 12));
        const rollW = (CW - 55) / Math.min(12, seqs.length);
        for (let i = 0; i < seqs.length; i += PER) {
            const chunk = seqs.slice(i, i + PER);
            if (y > H - 40) { doc.addPage(); y = 14; }
            autoTable(doc, {
                ...GRID, startY: y, margin: { left: M, right: M },
                head: [[`Piece numbers — ${b.order_numbering ? 'of the whole order, by size across rolls' : 'per size across rolls (mode 2)'}${bundleNote}${seqs.length > PER ? ` · rolls ${i + 1}–${i + chunk.length} of ${seqs.length}` : ''}`,
                    ...chunk.map(q => { const rl = rollOf(q); return `#${rl?.floor_roll_no ?? q}\n${rl?.roll_no || ''}`; })]],
                body: rows.filter(r => chunk.some(q => r.cells[seqs.indexOf(q)])).map(r => [`${r.size} · ${r.parts.join(', ')}`, ...chunk.map(q => r.cells[seqs.indexOf(q)])]),
                styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.1, halign: 'center' }, tableWidth: 55 + rollW * chunk.length,
                columnStyles: { 0: { halign: 'left', cellWidth: 55 }, ...Object.fromEntries(chunk.map((q, k) => [k + 1, { cellWidth: rollW }])) },
            });
            y = doc.lastAutoTable.finalY + 4;
        }
    } else if (nums.length) {
        if (y > H - 40) { doc.addPage(); y = 14; }
        const keyRows = [...new Map(nums.map(n => [`${n.roll_sequence}|${n.part_name}`, n])).values()];
        // Mode 1: every part of a roll has the same numbers — one row per roll.
        const list = [...new Map(keyRows.map(n => [n.roll_sequence, n])).values()];
        autoTable(doc, {
            ...GRID, startY: y, margin: { left: M, right: M },
            head: [[`Piece numbers per roll (all parts)${bundleNote}`, ...sizes]],
            body: list.map(n => {
                const rl = rollOf(n.roll_sequence);
                return [`Roll ${rl?.floor_roll_no ?? n.roll_sequence} (tag ${rl?.roll_no || ''}) · ${rl?.colour || ''}`,
                    ...sizes.map(s => bundleText(nums.find(z => z.roll_sequence === n.roll_sequence && z.size === s && z.part_name === n.part_name), n.roll_sequence))];
            }),
            styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.1, halign: 'center' }, columnStyles: { 0: { halign: 'left', cellWidth: 70 } },
        });
        y = doc.lastAutoTable.finalY + 4;
    }

    // Signatures (kept on the last page when there is room: line at least 8 mm below the tables).
    y = Math.max(y + 8, H - 14);
    if (y > H - 10) { doc.addPage(); y = 30; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const sig = ['Cutting manager', 'Cutter', 'Fabric store', 'Checked by'];
    sig.forEach((t, i) => { const x = M + (i * CW) / sig.length; doc.line(x, y, x + CW / sig.length - 10, y); doc.text(t, x, y + 4); });
    stampBatch(doc, b, { W, H, M });
    doc.save(`CutSheet-${b.batch_code.replace(/[^\w-]+/g, '-')}.pdf`);
}

// ── Numbering sheet (1 Jan 2027, piece numbers through the whole order) ──────────────────────────────
// A4 portrait, for the cutter who numbers the pieces after finalise: stack by stack (size, cake), roll by roll, from–to, and where
// the numbering machine has to be set: a run that carries on from the row above needs no setting.
// Before finalise (2 Jan 2027, owner) the same sheet is TENTATIVE — the numbers finalising now would give, said on every page; once
// the batch is finalised it is the FINAL one.
export function exportNumberingSheet(batch, company = null, assets = {}) {
    const tent = batch.order_numbering?.given ? null : batch.order_numbering?.tentative;
    if (!batch.order_numbering?.given && !tent?.ready) return;
    const b = tent ? { ...batch, roll_numbers: tent.roll_numbers, bundle_ranges: [] } : batch;
    const blocks = tent ? tent.blocks : b.order_numbering.blocks;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.width; const H = doc.internal.pageSize.height; const M = 10; const CW = W - 2 * M;
    let y = letterhead(doc, { company, assets, title: tent ? 'NUMBERING SHEET - TENTATIVE' : 'NUMBERING SHEET - FINAL', x0: M, width: CW, batch: b });
    // Parts numbered alike share a table: FRONT, BACK, BELT cut from the shell rolls; POCKET from its own roll apart.
    const byPart = new Map();
    for (const n of b.roll_numbers || []) { if (!byPart.has(n.part_name)) byPart.set(n.part_name, []); byPart.get(n.part_name).push(n); }
    const tables = new Map();
    for (const [part, list] of byPart) {
        const k = list.map(n => `${n.roll_sequence}|${n.size}|${n.first_no}|${n.last_no}`).sort().join(',');
        if (!tables.has(k)) tables.set(k, { parts: [], list });
        tables.get(k).parts.push(part);
    }
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M, right: M },
        body: [['Order', b.line.order_no, 'Style', `${b.line.style_code} ${b.line.style_name || ''}`], ['Batch', b.batch_code, 'Numbering', tent ? ORDER_MODE[b.order_numbering.mode] : modeText(b)],
            [tent ? 'Worked out' : 'Finalised', tent ? `${dmyhm(tent.at)} - not finalised` : dmy(b.finalized_at), 'Numbers', blocks.map(x => `${x.colour ? `${x.colour} ` : ''}${n4(x.from)}-${n4(x.to)}`).join(', ')]],
        styles: { ...GRID.styles, fontSize: 8, cellPadding: 1.3 }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 20 }, 1: { cellWidth: 62 }, 2: { fontStyle: 'bold', cellWidth: 22 } },
    });
    y = doc.lastAutoTable.finalY + 5;
    for (const t of tables.values()) {
        const rows = [...t.list].sort((a, c) => sizeRank(b, a.size) - sizeRank(b, c.size) || a.size.localeCompare(c.size) || a.roll_sequence - c.roll_sequence);
        let prev = null; let sets = 0; let bundles = 0;
        // Where the stack is tied off (2 Jan 2027, owner): the batch's own bundles, else the split the ceiling makes. Machine runs stay whole.
        const bundlesOf = (n) => {
            const made = (b.bundle_ranges || []).filter(z => z.roll_sequence === n.roll_sequence && z.part_name === t.parts[0] && z.size === n.size);
            let at = n.first_no;
            const list = made.length ? made.map(z => [z.first_no, z.last_no]) : evenSizes(n.last_no - n.first_no + 1, b.bundle_max).map(k => { const x = [at, at + k - 1]; at += k; return x; });
            bundles += list.length;
            return list.map(([p, q]) => `${n4(p)}-${n4(q)} (${q - p + 1})`).join('\n');
        };
        const body = rows.map(n => {
            const rl = b.rolls.find(r => r.roll_sequence === n.roll_sequence);
            const on = prev != null && n.first_no === prev + 1;
            prev = n.last_no; if (!on) sets += 1;
            return [n.size, rl?.floor_roll_no ?? n.roll_sequence, rl?.roll_no || '', rl?.colour || '', n4(n.first_no), n4(n.last_no), n.last_no - n.first_no + 1, bundlesOf(n), on ? 'carry on' : `SET ${n4(n.first_no)}`];
        });
        body.push(['TOTAL', '', '', '', '', '', body.reduce((a, r) => a + r[6], 0), `${bundles}${t.parts.length > 1 ? ' per part' : ''}`, `${sets} setting(s)`]);
        if (y > H - 50) { doc.addPage(); y = 14; }
        autoTable(doc, {
            ...GRID, startY: y, margin: { left: M, right: M, top: 14, bottom: 15 }, rowPageBreak: 'avoid',
            head: [[{ content: `${t.parts.join(', ')}${t.parts.length > 1 ? ' - the same number on every part' : ''}`, colSpan: 9, styles: { halign: 'left', fontSize: 9 } }], ['Size', 'Roll no.', 'Store tag', 'Colour', 'From', 'To', 'Garments', 'Bundles', 'Machine']],
            body, styles: { ...GRID.styles, fontSize: 9, cellPadding: 1.4, halign: 'center', valign: 'middle' },
            columnStyles: { 0: { fontStyle: 'bold', cellWidth: 16 }, 3: { halign: 'left', cellWidth: 30 }, 4: { fontStyle: 'bold', fontSize: 12 }, 5: { fontStyle: 'bold', fontSize: 12 }, 7: { cellWidth: 34 } },
            didParseCell: (d) => {
                if (d.section !== 'body') return;
                if (d.row.index === body.length - 1) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [235, 238, 243]; return; }
                if (String(body[d.row.index][8]).startsWith('SET') && d.column.index === 8) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [255, 236, 153]; }
                if (d.row.index && body[d.row.index][0] !== body[d.row.index - 1][0]) d.cell.styles.lineWidth = { top: 0.6, right: 0.1, bottom: 0.1, left: 0.1 };
            },
        });
        y = doc.lastAutoTable.finalY + 6;
    }
    if (tent) {
        for (let p = 1; p <= doc.getNumberOfPages(); p += 1) {
            doc.setPage(p); doc.setFont('helvetica', 'bold');
            doc.setFontSize(9); doc.setTextColor(190, 18, 60);
            doc.text('TENTATIVE - DO NOT MARK FABRIC. Numbers can change until the batch is finalised.', M, H - 9);
            doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.1 }));
            doc.setFontSize(84); doc.text('TENTATIVE', W / 2 + 12, H / 2 + 50, { align: 'center', angle: 50 });
            doc.restoreGraphicsState(); doc.setTextColor(0);
        }
    }
    stampBatch(doc, b, { W, H, M });
    doc.save(`NumberingSheet-${tent ? 'TENTATIVE-' : ''}${b.batch_code.replace(/[^\w-]+/g, '-')}.pdf`);
}

// ── Pocketing lay slip (14 Dec 2026) ─────────────────────────────────
// Owner: "build the pocketing lay slip" — A5, like the shell lay sheet, for every pocketing / lining lay. Planned: the marker,
// the planned plies and pieces, with blank boxes for the table (plies cut, laid, waste, remarks). Cut: the same slip filled in
// (planned vs cut plies, metres laid and waste per fabric, pieces per fabric × part × size, who planned and cut it, when).
// Cancelled: marked UNDONE (it was cut, then undone) or PLAN DROPPED, with the reason. A lay may stack several fabrics (same
// lay no., same marker): one slip, one row per fabric.
//   input: { order: { order_no, customer_name }, fabrics: [{ label, uom, parts: [{ part_id, part_name, per_garment }], lays }],
//            sizes: [{ id, name }], layNo, status } — the Pocketing page's data
export function exportPocketLaySlip({ order, fabrics, sizes, layNo, status }, company = null, assets = {}) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
    const W = doc.internal.pageSize.width; const H = doc.internal.pageSize.height; const M = 8; const CW = W - 2 * M;
    // The lay's row on each fabric stacked in it (same lay no.; the clicked row's status — a dropped plan keeps its number).
    const rows = fabrics.flatMap(f => f.lays.filter(l => l.lay_no === layNo && (!status || l.status === status)).map(l => ({ f, l })));
    if (!rows.length) return;
    const first = rows[0].l;
    const cut = first.status === 'CUT';
    const undone = first.status === 'CANCELLED' && !!first.cut_at;
    const dropped = first.status === 'CANCELLED' && !first.cut_at;
    const filled = cut || undone;
    const blank = !filled && !dropped;   // a planned lay: boxes for the table; a dropped plan shows — (never cut)
    const none = dropped ? '—' : '';
    const u = rows[0].f.uom || 'm';
    const inches = Number(first.layer_length_in || 0);
    const short = (f) => (f.label || '').split(' · ').slice(1).join(' ') || f.label;
    // Marker: garments per ply per size, from any fabric's cells (pieces per ply ÷ the part's pieces per garment).
    const partsOf = new Map(fabrics.flatMap(f => f.parts).map(p => [p.part_id, p]));
    const garments = {};
    for (const { l } of rows) for (const c of l.cells) { const p = partsOf.get(c.part_id); if (p && garments[c.size_id] == null) garments[c.size_id] = Math.round(Number(c.per_ply) / (p.per_garment || 1)); }
    const used = sizes.filter(s => garments[s.id] > 0 || rows.some(({ l }) => l.cells.some(c => c.size_id === s.id)));
    const parts = [...partsOf.values()].filter(p => rows.some(({ l }) => l.cells.some(c => c.part_id === p.part_id)));

    let y = letterhead(doc, { company, assets, title: 'POCKETING LAY SLIP', x0: M, width: CW });
    const when = (v) => (v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    const stateText = cut ? 'CUT' : undone ? 'UNDONE' : dropped ? 'PLAN DROPPED' : 'PLANNED — TO CUT';
    autoTable(doc, {
        ...GRID, startY: y, margin: { left: M, right: M },
        body: [
            ['Order', { content: order.order_no, styles: { fontStyle: 'bold', fontSize: 9, fillColor: [255, 236, 153] } }, 'Lay no.', { content: String(layNo), styles: { fontStyle: 'bold', fontSize: 11 } }],
            ['Customer', order.customer_name || '', 'Status', { content: stateText, styles: { fontStyle: 'bold', textColor: cut ? [20, 110, 50] : (undone || dropped) ? [170, 30, 30] : [150, 90, 0] } }],
            ['Layer length', `${num(inches * (LEN_PER_IN[u] || 0.0254), 3)} ${u}  (${num(inches, 2)} in)`, 'Planned', when(first.planned_at || first.created_at)],
            ['Notes', first.notes || '', 'Cut', filled ? when(first.cut_at) : ''],
        ],
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.2 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 20 }, 1: { cellWidth: 58 }, 2: { fontStyle: 'bold', cellWidth: 16 } },
    });
    y = doc.lastAutoTable.finalY;
    if (undone || dropped) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(170, 30, 30);
        const t = doc.splitTextToSize(`${undone ? 'This lay was cut and then undone — its pieces are not in stock.' : 'This plan was dropped — nothing was cut.'}${first.cancel_reason ? ` Reason: ${first.cancel_reason}` : ''}`, CW);
        doc.text(t, M, y + 4); y += 2 + t.length * 3.6; doc.setTextColor(0);
    }

    // Marker
    y += 6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('MARKER — PER PLY', M, y);
    const gTot = used.reduce((a, s) => a + (garments[s.id] || 0), 0);
    autoTable(doc, {
        ...GRID, startY: y + 2, margin: { left: M, right: M },
        head: [['', ...used.map(s => s.name), 'Total']],
        body: [
            ['Garments', ...used.map(s => garments[s.id] || ''), gTot],
            ...parts.map(p => [`${p.part_name} (${p.per_garment}/garment)`, ...used.map(s => (garments[s.id] ? garments[s.id] * (p.per_garment || 1) : '')), gTot * (p.per_garment || 1)]),
        ],
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.3, halign: 'center' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 38 } },
    });

    // Fabric: plies and metres
    y = doc.lastAutoTable.finalY + 6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('FABRIC', M, y);
    const pcs = (l) => l.cells.reduce((a, c) => a + Number(c.pieces || 0), 0);
    const planPlies = (l) => (l.planned_plies ?? (l.status === 'PLANNED' ? l.plies : null));
    const fabBody = rows.map(({ f, l }) => [short(f), planPlies(l) ?? '', filled ? l.plies : none, filled ? num(l.laid) : none, filled ? num(l.waste) : none, filled ? pcs(l) : none]);
    const tot = rows.reduce((a, { l }) => ({ pp: a.pp + Number(planPlies(l) || 0), p: a.p + Number(l.plies || 0), laid: a.laid + Number(l.laid || 0), w: a.w + Number(l.waste || 0), pcs: a.pcs + pcs(l) }), { pp: 0, p: 0, laid: 0, w: 0, pcs: 0 });
    if (rows.length > 1) fabBody.push(['TOTAL', tot.pp || '', filled ? tot.p : none, filled ? num(tot.laid) : none, filled ? num(tot.w) : none, filled ? tot.pcs : none]);
    autoTable(doc, {
        ...GRID, startY: y + 2, margin: { left: M, right: M },
        head: [['Fabric', 'Plies planned', 'Plies cut', `Laid (${u})`, `Waste (${u})`, 'Pieces cut']],
        body: fabBody,
        styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.4, halign: 'center', valign: 'middle', minCellHeight: blank ? 8 : 6 },
        headStyles: { ...GRID.headStyles, fontSize: 6.5 },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 42 }, 2: { fontStyle: 'bold' } },
        didParseCell: (d) => { if (d.section === 'body' && rows.length > 1 && d.row.index === fabBody.length - 1) d.cell.styles.fontStyle = 'bold'; },
    });
    y = doc.lastAutoTable.finalY + 6;
    if (!filled) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(90);
        const t = doc.splitTextToSize(`Planned: ${rows.map(({ f, l }) => `${short(f)} ${l.plies} plies, ${num(l.laid)} ${u} + ${num(l.waste)} ${u} waste`).join('; ')}.${blank ? ' Fill the boxes at the table.' : ''}`, CW);
        doc.text(t, M, doc.lastAutoTable.finalY + 3.5);
        doc.setTextColor(0);
        y = doc.lastAutoTable.finalY + 3.5 + t.length * 2.8 + 4;
    }

    // Pieces: one table per fabric (14 Dec 2026, owner: "seperate PIECES CUT table fabric wise") — parts × sizes, totals row.
    const title = filled ? 'PIECES CUT' : dropped ? 'PIECES PLANNED (not cut)' : 'PIECES TO CUT (planned plies)';
    rows.forEach(({ f, l }, i) => {
        y = i === 0 ? y : doc.lastAutoTable.finalY + 5;
        if (y > H - 45) { doc.addPage(); y = 12; }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
        doc.text(rows.length > 1 ? `${title} — ${short(f)}` : title, M, y, { maxWidth: CW });
        const pieceRows = parts.filter(p => l.cells.some(c => c.part_id === p.part_id)).map(p => {
            const per = used.map(s2 => l.cells.filter(c => c.part_id === p.part_id && c.size_id === s2.id).reduce((a, c) => a + Number(c.pieces || 0), 0));
            return [p.part_name, ...per.map(v => v || ''), per.reduce((a, v) => a + v, 0)];
        });
        const colTot = used.map((_, k) => pieceRows.reduce((a, r) => a + (Number(r[k + 1]) || 0), 0));
        autoTable(doc, {
            ...GRID, startY: y + 2, margin: { left: M, right: M },
            head: [['Part', ...used.map(s2 => s2.name), 'Total']],
            body: [...pieceRows, ['TOTAL', ...colTot, colTot.reduce((a, v) => a + v, 0)]],
            styles: { ...GRID.styles, fontSize: 7, cellPadding: 1.3, halign: 'center' },
            columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 38 } },
            didParseCell: (d) => { if (d.section === 'body' && (d.row.index === pieceRows.length || d.column.index === used.length + 1)) d.cell.styles.fontStyle = 'bold'; },
        });
    });

    // Remarks (blank at the table) and signatures
    y = doc.lastAutoTable.finalY + 6;
    if (blank) {
        if (y > H - 45) { doc.addPage(); y = 12; }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('Remarks at the table', M, y);
        doc.setDrawColor(150); doc.setLineWidth(0.2); [8, 15].forEach(dy => doc.line(M, y + dy, M + CW, y + dy)); doc.setDrawColor(0);
        y += 18;
    }
    y = Math.max(y + 10, H - 20);
    if (y > H - 8) { doc.addPage(); y = 30; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setLineWidth(0.2);
    [['Planned by', first.planned_by_name || first.created_by_name, M], ['Cut by', filled ? first.cut_by_name : '', M + CW / 3], ['Checked by', '', M + (2 * CW) / 3]].forEach(([t, name, x]) => {
        if (name) { doc.setFont('helvetica', 'bold'); doc.text(String(name), x, y - 1.5); doc.setFont('helvetica', 'normal'); }
        doc.line(x, y, x + CW / 3 - 6, y); doc.text(t, x, y + 4);
    });
    doc.setFontSize(6); doc.setTextColor(120);
    doc.text(`Printed ${when(new Date())}`, W - M, H - 4, { align: 'right' }); doc.setTextColor(0);
    doc.save(`PocketLaySlip-${order.order_no.replace(/[^\w-]+/g, '-')}-lay${layNo}${undone ? '-undone' : dropped ? '-dropped' : ''}.pdf`);
}
