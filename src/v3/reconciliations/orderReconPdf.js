// Sales order material reconciliation — the A4 print (23 Dec 2026; page redesign phase 4, owner: "build phase 4").
// The paper accounts file with the order: portrait A4, like the GRN / PO prints (letterhead, details grid, ruled tables, signature
// boxes, footer with printed by / at and page x of N, a faint stamp when the paper is not the approved figures).
//
//   Page 1    letterhead | MATERIAL COST RECONCILIATION · APPROVED COPY vN / LIVE FIGURES
//             details: order · customer · style · ordered / cut / dispatched · figures as at · approval · what the figures rest on
//             In short (the sentences from the API) · cost sheet · where the fabric difference came from
//   then      by colour · cut → dispatched (stages per colour, where the fabric ₹ is now, notes) · actions by department ·
//             the trail per fabric (need → PO → GRN → invoice → slips → cut, with the documents) · fabric detail · trims
//   last      approval record · signature boxes (prepared by · merchandiser · accounts)
// The stores' figures come without ₹ (the API leaves them out): the paper then has quantities only, and no In short / cost sheet.
// jsPDF's built-in font has no ₹, minus sign or arrows: money prints as "Rs", text is mapped to what the font has.
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawPdfLetterhead, loadLetterhead } from '../components/letterhead';

const M = 10;
const INK = [15, 23, 42];
const MUTED = [100, 116, 139];
const SHADE = [241, 245, 249];
const HEAD = [30, 41, 59];
const RED = [190, 18, 60];
const ORANGE = [194, 65, 12];
const BLUE = [3, 105, 161];

// What the built-in font can draw (WinAnsi): the rest mapped, or dropped.
const pdfText = (s) => String(s ?? '')
    .replace(/₹\s?/g, 'Rs ').replace(/\u2212/g, '-').replace(/→/g, '->').replace(/←/g, '<-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/✓/g, 'ok')
    .replace(/[\u2009\u202f\u00a0]/g, ' ')
    .replace(/[^\n\u0020-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g, '');
const num = (v, d = 1) => (v == null || v === '' ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const rs = (v) => (v == null ? '—' : `${v < -0.5 ? '-' : ''}${Math.round(Math.abs(Number(v))).toLocaleString('en-IN')}`);
const rsS = (v) => (v == null ? '—' : `${v > 0.5 ? '+' : v < -0.5 ? '-' : ''}${Math.round(Math.abs(Number(v))).toLocaleString('en-IN')}`);
const rs2 = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
const pctS = (v) => (v == null ? '—' : `${v > 0.05 ? '+' : v < -0.05 ? '-' : ''}${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 1 })} %`);
const signed = (v, d = 1) => (v == null ? '—' : `${v > 0.0005 ? '+' : v < -0.0005 ? '-' : ''}${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: d })}`);
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const dmy = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const tone = (v) => (v > 0.5 ? ORANGE : v < -0.5 ? BLUE : INK);

// autoTable with the house style; strings pass through pdfText.
function table(doc, y, { head, body, foot, columnStyles = {}, fontSize = 7.5, didParseCell, keep = false }) {
    const clean = (rows) => rows && rows.map(r => r.map(c => (c && typeof c === 'object' ? { ...c, content: pdfText(c.content) } : pdfText(c))));
    autoTable(doc, {
        startY: y, theme: 'grid', margin: { left: M, right: M, top: 14, bottom: 16 },
        head: head ? clean(head) : undefined, body: clean(body), foot: foot ? clean(foot) : undefined, showHead: 'everyPage', showFoot: 'lastPage',
        rowPageBreak: keep ? 'avoid' : 'auto',
        styles: { font: 'helvetica', fontSize, textColor: INK, lineColor: [148, 163, 184], lineWidth: 0.15, cellPadding: 1.2, valign: 'top', overflow: 'linebreak' },
        headStyles: { fillColor: HEAD, textColor: 255, fontStyle: 'bold', fontSize: fontSize - 0.5, halign: 'center', valign: 'middle' },
        footStyles: { fillColor: SHADE, textColor: INK, fontStyle: 'bold' },
        columnStyles, didParseCell,
    });
    return doc.lastAutoTable.finalY;
}

function makeHeading(doc) {
    const H = doc.internal.pageSize.getHeight();
    return (y, title, sub, room = 30) => {
        if (y > H - 16 - room) { doc.addPage(); y = 14; }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(pdfText(title), M, y + 4);
        doc.setFont('helvetica', 'normal');
        let ny = y + 6;
        if (sub) {
            doc.setFontSize(7); doc.setTextColor(...MUTED);
            const t = doc.splitTextToSize(pdfText(sub), doc.internal.pageSize.getWidth() - 2 * M);
            doc.text(t, M, ny + 2.2); ny += 1 + t.length * 3; doc.setTextColor(...INK);
        }
        return ny + 1;
    };
}

// data: the page's answer (live or an approved copy's); detail: the rows + investigation (or null); copy: the approval shown, if
// the paper is an approved copy; approval: the order's current approval (live paper); prices: the user sees ₹.
function draw(doc, lh, { data, detail, prices, copy, approval, assume, printedBy }) {
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), CW = W - 2 * M;
    const heading = makeHeading(doc);
    const o = data.order, f = data.fabric, fm = f.money || {}, fl = data.flow, inv = detail && !detail.failed ? detail.investigation : null;
    const label = copy ? `APPROVED COPY v${copy.version_no}${copy.status !== 'APPROVED' ? ` (${copy.status.toLowerCase()})` : ''}` : 'LIVE FIGURES';
    const asAt = copy ? copy.approved_at : (detail?.live_at || new Date().toISOString());

    // ── Letterhead + details ───────────────────────────────────────────────
    let y = drawPdfLetterhead(doc, lh, { x: M, title: 'MATERIAL COST RECONCILIATION', note: label });
    if (y < 10) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('MATERIAL COST RECONCILIATION', W / 2, 13, { align: 'center' });
        doc.setFontSize(8); doc.text(label, W - M, 18, { align: 'right' }); doc.setFont('helvetica', 'normal'); y = 21;
    }
    doc.setDrawColor(180); doc.line(M, y, W - M, y); y += 2;
    const kits = data.trims.batches || [];
    const counted = (data.trims.items || []).length > 0;
    const trimsBasis = !counted ? (kits.length ? 'not in it — no kit handed in 3.0' : 'no trim kits') : kits.some(b => b.source === 'ASSUMED') ? 'an estimate — kits counted as handed in full' : 'kits handed, less returns';
    const apprText = copy
        ? `v${copy.version_no} by ${copy.approved_by || '—'}${copy.role_label ? ` (${copy.role_label})` : ''} on ${when(copy.approved_at)}${copy.status === 'SUPERSEDED' ? ` — superseded ${when(copy.superseded_at)}` : copy.status === 'WITHDRAWN' ? ` — WITHDRAWN ${when(copy.withdrawn_at)} by ${copy.withdrawn_by || '—'}: ${copy.withdrawn_reason}` : ''}`
        : approval ? `v${approval.version_no} by ${approval.approved_by || '—'} on ${when(approval.approved_at)} — ${approval.same ? 'these live figures still match it' : 'the live figures on this paper have moved since; they are NOT the approved figures'}`
            : 'Not approved — these are the live figures';
    const cell = (l, v, extra = {}) => ({ content: `${l}\n${v || '—'}`, ...extra });
    const dispatched = fl?.total?.dispatched ?? 0;
    autoTable(doc, {
        startY: y, theme: 'grid', margin: { left: M, right: M },
        body: [
            [cell('Sales order', o.order_no), cell('Customer', o.customer), cell('Style', o.style), cell('Order date · buyer PO', `${dmy(o.order_date) || '—'}${o.buyer_po_no ? ` · ${o.buyer_po_no}` : ''}`)],
            [cell('Garments', `${num(o.ordered, 0)} ordered · ${num(o.cut, 0)} cut · ${num(dispatched, 0)} dispatched`), cell('Colours', `${(o.colours || []).length}`), cell('Order status', String(o.status || '').toLowerCase()), cell('Figures as at', when(asAt))],
            [cell('Approval', apprText, { colSpan: 4, styles: copy?.status === 'WITHDRAWN' || (!copy && (!approval || !approval.same)) ? { textColor: RED, fontStyle: 'bold' } : {} })],
            [cell('What the figures rest on', `Fabric = metres on the issue slips cutting received, less returns, at the landed invoice rate (the GRN rate where not billed). Plan = BOM + wastage × garments cut, at the PO rate. Trims: ${trimsBasis}.${(f.provisional || []).length ? ` Still to change: ${f.provisional.join('; ')}.` : ''}`, { colSpan: 4 })],
        ].map(r => r.map(c => ({ ...c, content: pdfText(c.content) }))),
        styles: { font: 'helvetica', fontSize: 8, textColor: INK, lineColor: [148, 163, 184], lineWidth: 0.2, cellPadding: 1.6, valign: 'top' },
        columnStyles: { 0: { cellWidth: CW / 4 }, 1: { cellWidth: CW / 4 }, 2: { cellWidth: CW / 4 }, 3: { cellWidth: CW / 4 } },
        willDrawCell: (d) => { if (d.section === 'body') { d.cell.label = d.cell.text[0]; d.cell.text = ['', ...d.cell.text.slice(1)]; } },
        didDrawCell: (d) => {
            if (d.section !== 'body' || !d.cell.label) return;
            doc.setFontSize(6); doc.setTextColor(...MUTED); doc.setFont('helvetica', 'normal');
            doc.text(String(d.cell.label).toUpperCase(), d.cell.x + 1.6, d.cell.y + 3.6); doc.setTextColor(...INK);
        },
    });
    y = doc.lastAutoTable.finalY + 3;
    if (copy?.note || (!copy && approval?.note)) {
        doc.setFontSize(7.5); doc.setTextColor(...MUTED);
        const t = doc.splitTextToSize(pdfText(`Approver's note: ${(copy || approval).note}`), CW); doc.text(t, M, y + 2); y += 1 + t.length * 3.2; doc.setTextColor(...INK);
    }

    // ── In short ───────────────────────────────────────────────────────────
    if (prices && data.story?.length) {
        y = heading(y + 1, 'In short');
        doc.setFontSize(8);
        data.story.forEach((x, i) => {
            doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); doc.setTextColor(...(x.tone === 'info' ? MUTED : INK));
            const t = doc.splitTextToSize(pdfText(x.text), CW - 4);
            if (y + t.length * 3.4 > H - 18) { doc.addPage(); y = 14; }
            doc.setFillColor(...(x.tone === 'over' ? ORANGE : x.tone === 'under' ? BLUE : x.tone === 'warn' ? [217, 119, 6] : [203, 213, 225]));
            doc.rect(M, y + 0.4, 0.9, t.length * 3.4 - 0.4, 'F');
            doc.text(t, M + 3, y + 2.8); y += t.length * 3.4 + 1.2;
        });
        doc.setFont('helvetica', 'normal'); doc.setTextColor(...INK);
        if (inv) { doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text(pdfText(`Open actions — money that can still come back: ${inv.findings.filter(x => x.counts && x.value > 0).length}, Rs ${rs(inv.at_risk)}`), M + 3, y + 2.6); doc.setFont('helvetica', 'normal'); y += 5; }
    }

    // ── Cost sheet ─────────────────────────────────────────────────────────
    if (prices && data.cost_sheet) {
        const cs = data.cost_sheet;
        y = heading(y + 1, 'Cost sheet — planned against actual', `Planned = BOM + wastage a garment × garments cut × PO rate. Actual = issued − returned × invoice rate.${cs.trims_counted ? ' Trims: the kit against net handed.' : ' Trims are not in it.'}`);
        const q = (v, u) => (v == null ? '—' : `${num(v, 1)} ${u || ''}`);
        const row = (r) => [r.label, r.key === 'trims' ? `${kits.length} kit(s)` : q(r.planned_qty, r.uom), r.key === 'trims' ? (kits.some(b => b.source === 'ASSUMED') ? 'not measured' : 'net handed') : q(r.actual_qty, r.uom),
            rs(r.planned_value), rs(r.actual_value), rsS(r.diff_value), pctS(r.diff_pct), rs2(r.per_garment_actual), rs2(r.per_garment_planned)];
        y = table(doc, y, {
            head: [['Material', 'Planned qty', 'Actual qty', 'Planned (Rs)', 'Actual (Rs)', 'Difference (Rs)', '%', 'Rs a garment', 'Planned a garment']],
            body: cs.rows.map(row),
            foot: [[`${cs.trims_counted ? 'Material' : 'Fabric'} · ${num(cs.garments_cut, 0)} garments cut`, '', '', rs(cs.total.planned_value), rs(cs.total.actual_value), rsS(cs.total.diff_value), pctS(cs.total.diff_pct), rs2(cs.total.per_garment_actual), rs2(cs.total.per_garment_planned)]],
            columnStyles: { 0: { cellWidth: 38 }, ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(i => [i, { halign: 'right' }])) },
            didParseCell: (d) => { if ((d.section === 'body' || d.section === 'foot') && (d.column.index === 5 || d.column.index === 6)) { const v = d.section === 'foot' ? cs.total.diff_value : cs.rows[d.row.index]?.diff_value; d.cell.styles.textColor = tone(v); } },
        }) + 3;
    }

    // ── Where the fabric difference came from ──────────────────────────────
    if (prices && f.fabrics.length && fm.bom_value != null) {
        const name = (x) => (x.colours ? x.colours.split(', ').map(c => c.split(' · ')[0]).join(', ') : x.label);
        const priced = f.fabrics.filter(x => x.rate != null);
        const rows = priced.filter(x => !x.support).map(x => [`${name(x)} · metres`, `${signed(x.over_under)} ${x.uom} × Rs ${rs2(x.plan_rate)}`, x.usage_value || 0]);
        const sup = priced.filter(x => x.support);
        if (sup.length) rows.push(['Pocketing · metres', `${sup.length} fabric(s), ${signed(sup.reduce((s, x) => s + (x.over_under || 0), 0))} ${sup[0].uom}`, sup.reduce((s, x) => s + (x.usage_value || 0), 0)]);
        if (Math.abs(fm.rate_value || 0) >= 0.5) rows.push(['Invoice rate against PO rate', 'charges on the bills, rate changes', fm.rate_value]);
        const list = rows.filter(r => Math.abs(r[2]) >= 0.5).sort((a, b) => b[2] - a[2]);
        y = heading(y + 1, `Where the Rs ${rsS(fm.cost_value - fm.bom_value)} of fabric came from`, 'Fabric only. Metres: (issued − BOM quantity) × PO rate. Rate: (invoice rate − PO rate) × metres issued. The rows add up to actual − planned.', 24);
        y = table(doc, y, {
            head: [['', 'How', 'Rs']],
            body: [['Planned fabric', 'BOM + wastage × garments cut × PO rate', rs(fm.bom_value)], ...list.map(r => [r[0], r[1], rsS(r[2])])],
            foot: [['Actual fabric', 'issued − returned × invoice rate', rs(fm.cost_value)]],
            columnStyles: { 0: { cellWidth: 70 }, 2: { cellWidth: 30, halign: 'right' } },
            didParseCell: (d) => { if (d.section === 'body' && d.column.index === 2 && d.row.index > 0) d.cell.styles.textColor = tone(list[d.row.index - 1][2]); },
        }) + 3;
    }

    // ── By colour ──────────────────────────────────────────────────────────
    if (data.by_colour?.rows?.length) {
        const { rows, total } = data.by_colour;
        y = heading(y + 1, 'By colour', `Shell and pocketing a garment against the BOM + wastage${prices ? '; fabric Rs a garment against plan' : ''}.`);
        const nc = (d) => (d === 0 ? '—' : d < 0 ? `${num(-d, 0)} not cut` : `${num(d, 0)} extra`);
        const pg = (a, b) => (a == null ? '—' : `${num(a, 3)}\nBOM ${num(b, 3)}`);
        const sum = (l, k) => l.reduce((s, x) => s + (x[k] || 0), 0);
        y = table(doc, y, {
            head: [['Colour · shell fabric', 'Ordered', 'Cut', 'Not cut / extra', 'Shell a garment', 'Pocketing a garment', ...(prices ? ['Fabric Rs a garment', 'Planned Rs'] : []), 'Why']],
            body: rows.map(r => [`${r.colour}\n${r.shells.map(s => s.label).join('\n')}`, num(r.ordered, 0), num(r.cut, 0), nc(r.diff),
                r.shells.length ? pg(r.shells[0].per_garment, r.shells[0].bom_per_garment) : '—', r.supports.length ? pg(sum(r.supports, 'per_garment'), sum(r.supports, 'bom_per_garment')) : '—',
                ...(prices ? [r.value_per_garment != null ? `${rs2(r.value_per_garment)}${r.value_diff_pct != null ? `\n${pctS(r.value_diff_pct)}` : ''}` : '—', r.planned_per_garment_value != null ? rs2(r.planned_per_garment_value) : '—'] : []),
                r.why.length ? r.why.join('; ') : '—']),
            foot: [[`Order · ${rows.length} colour(s)`, num(total.ordered, 0), num(total.cut, 0), nc(total.diff), total.shell ? pg(total.shell.per_garment, total.shell.bom_per_garment) : '—', total.support ? pg(total.support.per_garment, total.support.bom_per_garment) : '—',
                ...(prices ? [total.value_per_garment != null ? rs2(total.value_per_garment) : '—', total.planned_per_garment_value != null ? rs2(total.planned_per_garment_value) : '—'] : []), '']],
            fontSize: 7,
            columnStyles: { 0: { cellWidth: 40 }, 1: { halign: 'right', cellWidth: 13 }, 2: { halign: 'right', cellWidth: 13 }, 3: { halign: 'right', cellWidth: 15 }, 4: { halign: 'right', cellWidth: 16 }, 5: { halign: 'right', cellWidth: 17 },
                ...(prices ? { 6: { halign: 'right', cellWidth: 16 }, 7: { halign: 'right', cellWidth: 14 } } : {}) },
            keep: true,
        }) + 3;
    }

    // ── Cut → dispatched ───────────────────────────────────────────────────
    if (fl?.stages?.length) {
        const st = fl.stages, T = fl.total;
        y = heading(y + 1, 'The trail, onward — cut → sewn → dispatched', 'Garments through each stage (approved + repaired; a garment counts at a piece stage once all its parts are through). "rw" = now in rework.');
        const anyPacked = T.packed > 0;
        const c = (s, x) => (!s.recorded_anywhere ? 'not recorded' : `${num(x?.done || 0, 0)}${x?.rework > 0 ? `\n${num(x.rework, 0)} rw` : ''}`);
        const head = ['Colour', 'Ordered', 'Cut', ...st.map((s, i) => (i === 0 ? `${s.name} check` : s.name)), ...(anyPacked ? ['Packed'] : []), 'Dispatched', ...(prices ? ['Fabric Rs in WIP'] : [])];
        const nCols = head.length;
        const rest = (CW - 34) / (nCols - 1);
        y = table(doc, y, {
            head: [head],
            body: fl.colours.map(x => [x.colour, num(x.ordered, 0), num(x.cut, 0), ...st.map(s => c(s, x.stages[s.id])), ...(anyPacked ? [num(x.packed, 0)] : []), num(x.dispatched, 0), ...(prices ? [x.wip_value != null ? rs(x.wip_value) : '—'] : [])]),
            foot: [['Order', num(T.ordered, 0), num(T.cut, 0), ...st.map(s => c(s, T.stages[s.id])), ...(anyPacked ? [num(T.packed, 0)] : []), num(T.dispatched, 0), ...(prices ? [T.wip_value != null ? rs(T.wip_value) : '—'] : [])]],
            fontSize: 7,
            columnStyles: { 0: { cellWidth: 34 }, ...Object.fromEntries(Array.from({ length: nCols - 1 }, (_, i) => [i + 1, { halign: 'right', cellWidth: rest }])) },
            didParseCell: (d) => { if (d.cell.text?.[0] === 'not recorded') { d.cell.styles.textColor = MUTED; d.cell.styles.fontStyle = 'italic'; } },
        }) + 2;
        const places = fl.places.filter(p => p.garments > 0 || p.key === 'dispatched' || (p.key === 'unplaced' && p.value > 0));
        y = heading(y + 1, prices && T.value != null ? `Where the Rs ${rs(T.value)} of fabric is now` : 'Where the garments are now', `Each cut garment at the furthest stage it has cleared${prices ? ' × its colour\'s fabric Rs a garment (shell + pocketing, issue-slip basis)' : ''}.`, 20);
        y = table(doc, y, {
            head: [['Place', 'Garments', ...(prices ? ['Fabric (Rs)'] : [])]],
            body: places.map(p => [p.label, num(p.garments, 0), ...(prices ? [rs(p.value)] : [])]),
            foot: [['Total', num(places.reduce((a, p) => a + p.garments, 0), 0), ...(prices ? [rs(places.reduce((a, p) => a + (p.value || 0), 0))] : [])]],
            columnStyles: { 0: { cellWidth: 110 }, 1: { halign: 'right' }, 2: { halign: 'right' } },
            didParseCell: (d) => { if (d.section === 'body' && places[d.row.index]?.not_recorded) { d.cell.styles.textColor = MUTED; d.cell.styles.fontStyle = 'italic'; } },
        }) + 2;
        if (fl.dispatches.length) {
            y = table(doc, y, {
                head: [['Dispatch note', 'Date', 'Vehicle · LR', 'Garments']],
                body: fl.dispatches.map(d => [`${d.dispatch_no}${d.status !== 'DISPATCHED' ? ` (${String(d.status).toLowerCase()})` : ''}`, dmy(d.dispatch_date), [d.vehicle_no, d.lr_no ? `LR ${d.lr_no}` : null].filter(Boolean).join(' · ') || '—', num(d.qty, 0)]),
                foot: [[`${fl.dispatches.length} note(s)`, '', '', num(fl.dispatches.reduce((a, d) => a + d.qty, 0), 0)]],
                columnStyles: { 3: { halign: 'right' } },
            }) + 2;
        }
        if (fl.notes?.length) {
            doc.setFontSize(7.5);
            for (const n of fl.notes) { const t = doc.splitTextToSize(pdfText(`• ${n.text}`), CW); if (y + t.length * 3.2 > H - 18) { doc.addPage(); y = 14; } doc.setTextColor(...(n.tone === 'warn' ? ORANGE : MUTED)); doc.text(t, M, y + 2.6); y += t.length * 3.2 + 0.6; }
            doc.setTextColor(...INK); y += 2;
        }
    }

    // ── Actions by department ──────────────────────────────────────────────
    if (inv) {
        y = heading(y + 1, 'Actions by department', `Who has to do what for this order's figures to be final.${prices ? ' Open = money that can still come back; over the BOM is already in the difference against plan, so it is not added again.' : ''}`);
        if (!inv.findings.length) { doc.setFontSize(8); doc.text('Nothing to act on — every figure is within the BOM and accounted for.', M, y + 3); y += 6; }
        else {
            const LV = { high: 'High', medium: 'Medium', low: 'Low' };
            const order = (inv.by_dept || []).map(d => d.dept);
            const list = [...inv.findings].sort((a, b) => order.indexOf(a.dept) - order.indexOf(b.dept));
            y = table(doc, y, {
                head: [['Department', 'Level', 'Action', 'Quantity', ...(prices ? ['Rs', 'Open'] : [])]],
                body: list.map(x => [x.dept || '', LV[x.severity] || x.severity, `${x.title}\n${x.text}${x.action ? `\n-> ${x.action}` : ''}`, x.qty != null ? `${num(x.qty, 2)} ${x.uom || ''}` : '', ...(prices ? [x.value != null ? rs(x.value) : '', x.counts && x.value > 0 ? 'yes' : ''] : [])]),
                foot: prices ? [['', '', `${list.length} action(s) · open`, '', rs(inv.at_risk), '']] : undefined,
                fontSize: 7,
                columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 13 }, 3: { cellWidth: 20, halign: 'right' }, ...(prices ? { 4: { cellWidth: 18, halign: 'right' }, 5: { cellWidth: 11, halign: 'center' } } : {}) },
                didParseCell: (d) => { if (d.section === 'body' && d.column.index === 1) { const s = list[d.row.index]?.severity; d.cell.styles.textColor = s === 'high' ? RED : s === 'medium' ? [180, 83, 9] : MUTED; d.cell.styles.fontStyle = 'bold'; } },
                keep: true,
            }) + 3;
        }
    }

    // ── The trail per fabric ───────────────────────────────────────────────
    const T = data.trail || {};
    const trail = f.fabrics.map(x => T[x.item_id]).filter(Boolean);
    if (trail.length) {
        y = heading(y + 1, 'The trail — need → bought → received → billed → issued → cut', 'Every number is a document. Quantities in the fabric\'s unit; fabric from stock shows its GRN (which may hold more than this order took).');
        const q = (v) => (v == null ? '—' : num(v, 1));
        // PO3/2026-27/0032 → PO3/…/0032 (as on the page); a long invoice number may break at its slashes
        const sn = (no) => String(no || '').replace(/\/\d{4}-\d{2}\//, '/…/');
        const docs = (l, k) => l.map(x => (k === 'invoice_no' ? String(x[k] || '').replace(/\//g, '/ ') : sn(x[k]))).filter(Boolean).join('\n');
        y = table(doc, y, {
            head: [['Fabric · for colours', 'Needed', 'Requisitioned', 'On PO', 'Received', 'Billed', 'Issued − returned', 'Cut', 'A garment']],
            body: trail.map(t => { const x = t.totals, stock = t.basis === 'STOCK';
                return [`${t.label}${t.colours ? `\nfor ${t.colours}` : ''}\n(${t.uom})`, q(x.need),
                    stock ? 'from stock' : `${q(x.requisitioned)}${t.prs.length ? `\n${docs(t.prs, 'pr_no')}` : ''}`,
                    stock ? '—' : `${q(x.bought)}${t.pos.length ? `\n${docs(t.pos, 'po_no')}` : ''}`,
                    `${q(stock ? x.received : x.received_for_order)}${t.grns.length ? `\n${t.grns.map(g => `${sn(g.grn_no)}${g.for_order ? '' : ' (stock)'}`).join('\n')}` : ''}`,
                    `${q(x.billed)}${t.invoices.length ? `\n${docs(t.invoices, 'invoice_no')}` : '\nno invoice'}${x.unbilled > 0.0005 ? `\n${q(x.unbilled)} NOT BILLED` : ''}`,
                    `${q(x.net)}${t.slips.length ? `\n${docs(t.slips, 'issue_no')}` : ''}${x.returned > 0.0005 ? `\n${q(x.returned)} returned` : ''}`,
                    `${num(x.garments_cut, 0)}`, `${num(x.per_garment, 3)}\nBOM ${num(x.bom_per_garment, 3)}`]; }),
            fontSize: 6.5,
            columnStyles: { 0: { cellWidth: 36 }, 1: { halign: 'right', cellWidth: 13 }, 2: { halign: 'right', cellWidth: 20 }, 3: { halign: 'right', cellWidth: 20 }, 4: { halign: 'right', cellWidth: 23 },
                5: { halign: 'right', cellWidth: 29 }, 6: { halign: 'right', cellWidth: 22 }, 7: { halign: 'right', cellWidth: 11 }, 8: { halign: 'right', cellWidth: 16 } },
            didParseCell: (d) => { if (d.section === 'body' && d.column.index === 5 && /NOT BILLED|no invoice/.test(d.cell.raw || '')) d.cell.styles.textColor = RED; },
            keep: true,
        }) + 3;
    }

    // ── Fabric detail ──────────────────────────────────────────────────────
    if (f.fabrics.length) {
        y = heading(y + 1, 'Fabric — issued to cutting, against the BOM', 'BOM a garment = consumption × (1 + wastage); the cut allowance is a cutting ceiling, not in the BOM.');
        const groups = [['Shell', f.fabrics.filter(x => !x.support)], ['Pocketing / lining', f.fabrics.filter(x => x.support)]].filter(([, l]) => l.length);
        const body = [];
        const cols = prices ? 12 : 9;
        for (const [name, list] of groups) {
            body.push([{ content: name.toUpperCase(), colSpan: cols, styles: { fillColor: SHADE, fontStyle: 'bold', textColor: MUTED, fontSize: 6.5 } }]);
            for (const x of list) body.push([`${x.label}${x.colours ? `\nfor ${x.colours}` : ''}`, (x.slips || []).map(s => s.issue_no).join('\n') || 'none', num(x.slip_issued, 2), num(x.slip_returned, 2), `${num(x.cost_qty, 2)} ${x.uom}`, num(x.garments_cut, 0), num(x.per_garment, 4), num(x.bom_per_garment, 4), signed(x.over_under, 2),
                ...(prices ? [x.rate != null ? rs2(x.rate) : 'no rate', rs(x.cost_value), rsS(x.over_under_value)] : [])]);
        }
        const one = new Set(f.fabrics.map(x => x.uom)).size === 1;
        const s = (k) => (one ? num(f.fabrics.reduce((a, x) => a + (x[k] || 0), 0), 2) : 'mixed');
        y = table(doc, y, {
            head: [['Fabric · for colours', 'Issue slip(s)', 'Issued', 'Returned', 'Net issued', 'Cut', 'A garment', 'BOM + w', 'Over / under', ...(prices ? ['Rate', 'Cost (Rs)', 'Against plan'] : [])]],
            body,
            foot: [[`Total · ${f.fabrics.length} fabric(s)`, '', s('slip_issued'), s('slip_returned'), s('cost_qty'), num(fm.garments_cut ?? o.cut, 0), '', '', one ? signed(f.fabrics.reduce((a, x) => a + (x.over_under || 0), 0), 2) : 'mixed',
                ...(prices ? ['', rs(fm.cost_value), rsS(fm.over_under_value)] : [])]],
            fontSize: 6.5,
            columnStyles: { 0: { cellWidth: 40 }, 1: { cellWidth: 24 }, ...Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => [i, { halign: 'right' }])) },
            keep: true,
        }) + 3;
        if (f.samples?.length) {
            y = table(doc, y, { head: [['Sample fabric (not in the cost)', 'Requests', 'Net', ...(prices ? ['Rs'] : [])]], body: f.samples.map(x => [x.label, x.requests || '', `${num(x.net, 2)} ${x.uom}`, ...(prices ? [rs(x.net_value)] : [])]), fontSize: 6.5, columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } } }) + 3;
        }
    }

    // ── Trims ──────────────────────────────────────────────────────────────
    const items = data.trims.items || [];
    y = heading(y + 1, `Trims — ${items.length} item(s), ${kits.length} kit(s)`, counted ? `Kit = what the batches' kits hold; net = handed − returned; used = good garments × the kit's rate. Over (+) = handed and not used or returned.${kits.some(b => b.source === 'ASSUMED') ? ' Some kits are counted as handed in full (an estimate).' : ''}` : 'No kit handed in 3.0 — the trims are not in the cost.', 14);
    if (items.length) {
        const tm = data.trims.money || {};
        y = table(doc, y, {
            head: [['Item', 'Unit', 'Kit', 'Handed', 'Returned', 'Net', 'Used', 'Over / under', ...(prices ? ['Rate', 'Net (Rs)', 'Over / under (Rs)'] : [])]],
            body: items.map(x => [x.label, x.uom || '', num(x.kit_qty, 2), num(x.handed, 2), num(x.returned, 2), num(x.net, 2), num(x.used, 2), signed(x.variance, 2), ...(prices ? [x.rate != null ? rs2(x.rate) : 'no rate', rs(x.net_value), rsS(x.variance_value)] : [])]),
            foot: prices ? [[`${items.length} item(s)`, '', '', '', '', '', '', '', '', rs(tm.net_value), rsS(items.reduce((a, x) => a + (x.variance_value || 0), 0))]] : undefined,
            fontSize: 6.5,
            columnStyles: { 0: { cellWidth: 52 }, ...Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => [i, { halign: 'right' }])) },
        }) + 3;
    }

    // ── Approval record + signatures ───────────────────────────────────────
    if (y > H - 52) { doc.addPage(); y = 14; }
    y += 3;
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text('Sign-off', M, y + 3); doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    const rec = doc.splitTextToSize(pdfText(`In the app: ${apprText}.${copy ? ' This paper shows the figures exactly as approved; later slips, returns, invoices and checks are not on it.' : ' Live figures change with every slip, return, invoice and check: approve them in the app to keep a copy that stays put.'}`), CW);
    doc.text(rec, M, y + 7); y += 7 + rec.length * 3.2; doc.setTextColor(...INK);
    const boxW = (CW - 8) / 3;
    [['Prepared by', printedBy], ['Checked by (merchandiser)', copy?.approved_role === 'merchandiser' ? copy.approved_by : ''], ['Approved by (accounts)', copy?.approved_role === 'accountant' ? copy.approved_by : '']].forEach(([l, n], i) => {
        const x = M + i * (boxW + 4);
        doc.setDrawColor(148, 163, 184); doc.setLineWidth(0.3); doc.rect(x, y, boxW, 22);
        doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.text(pdfText(l), x + 2, y + 4.5); doc.setFont('helvetica', 'normal');
        doc.setFontSize(7); doc.setTextColor(...MUTED); doc.text('Signature & date', x + 2, y + 20); doc.setTextColor(...INK);
        if (n) { doc.setFontSize(8); doc.text(pdfText(n), x + boxW - 2, y + 20, { align: 'right' }); }
    });

    // ── Footer + stamp on every page ───────────────────────────────────────
    const n = doc.getNumberOfPages();
    const mark = copy ? (copy.status === 'APPROVED' ? null : copy.status) : approval?.same ? null : approval ? 'NOT AS APPROVED' : 'NOT APPROVED';
    for (let p = 1; p <= n; p += 1) {
        doc.setPage(p);
        doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.3); doc.line(M, H - 11, W - M, H - 11);
        doc.setFontSize(6.5); doc.setTextColor(...MUTED);
        doc.text(pdfText(`Computer-generated · printed${printedBy ? ` by ${printedBy}` : ''} on ${when(new Date())} · figures as at ${when(asAt)}`), M, H - 7);
        doc.text(pdfText(`${o.order_no} · ${label}${assume || copy?.assume_kits ? ' · trims estimated' : ''} · page ${p} of ${n}`), W - M, H - 7, { align: 'right' });
        if (mark) {
            try {
                doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.1 }));
                doc.setFont('helvetica', 'bold'); doc.setFontSize(mark.length > 12 ? 52 : 70); doc.setTextColor(...RED);
                doc.text(mark, W / 2, H / 2 + 30, { align: 'center', angle: 35 });
                doc.restoreGraphicsState(); doc.setFont('helvetica', 'normal');
            } catch { /* no transparency: the Approval cell says it */ }
        }
        doc.setTextColor(...INK);
    }
}

// Saves the PDF. opts: { data, detail, prices, copy, approval, assume, printedBy }.
export async function downloadOrderReconPdf(opts) {
    const lh = await loadLetterhead().catch(() => null);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    draw(doc, lh, opts);
    const no = String(opts.data.order.order_no).replace(/[^\w-]+/g, '-');
    doc.save(`Material-cost-${no}${opts.copy ? `-approved-v${opts.copy.version_no}` : '-live'}.pdf`);
    return doc;
}
export { draw as drawOrderRecon, pdfText };
