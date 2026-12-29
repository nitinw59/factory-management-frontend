// Attendance Excel (29 Dec 2026, owner: "excel file it generate is incomplete and it is just raw data" → "build phase 1 and 2").
//   · Day report: a Summary sheet (letterhead, the day, when its punches were imported, the filter, the headline counts, the
//     department table with its totals row, notes on what the data can't tell) and a People sheet (grouped by department,
//     subtotal per department, grand total; shift times, minutes late, missed-punch fix; real times and numbers).
//   · Month register: everyone × every day (P / MP / HD / A / WO / H), counts, days worked, hours, overtime, late, cost; per-day
//     counts under it; a legend.
// ExcelJS, loaded only when a file is made (components/xlsxSave).
import { loadLetterhead, addXlsxLetterhead } from '../components/letterhead';
import { newWorkbook, saveWorkbook, BOX, FONT, BOLD } from '../components/xlsxSave';

const STATUS = { PRESENT: 'Present', AT_WORK: 'At work', OUT_NOT_IMPORTED: 'Out not imported', HALF_DAY: 'Half day', MISSED_OUT_PUNCH: 'No punch-out', ABSENT: 'Absent', WEEK_OFF: 'Week off', WEEKOFF: 'Week off', HOLIDAY: 'Holiday' };
const STATUS_FILL = { PRESENT: 'FFD1FAE5', AT_WORK: 'FFECFDF5', OUT_NOT_IMPORTED: 'FFE0F2FE', HALF_DAY: 'FFFEF3C7', MISSED_OUT_PUNCH: 'FFFFEDD5', ABSENT: 'FFFFE4E6', WEEK_OFF: 'FFF1F5F9', WEEKOFF: 'FFF1F5F9', HOLIDAY: 'FFF1F5F9' };
export const CODES = [
    ['P', 'Present', 'FFD1FAE5'], ['MP', 'No punch-out (counted as present)', 'FFFFEDD5'], ['HD', 'Half day', 'FFFEF3C7'], ['A', 'Absent', 'FFFFE4E6'],
    ['WO', 'Week off', 'FFE2E8F0'], ['H', 'Holiday', 'FFE2E8F0'], ['–', 'No punches imported for anyone that day', 'FFF8FAFC'],
];
const CODE_FILL = Object.fromEntries(CODES.map(([c, , f]) => [c, f]));
const HEAD_FILL = 'FFE2E8F0';
const GROUP_FILL = 'FFEEF2FF';
const TOTAL_FILL = 'FFF1F5F9';
const RS = '"₹"#,##0';
const H2 = '#,##0.00';
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const asTime = (hhmm) => (hhmm ? (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))) / 1440 : null);
const longDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const stamp = (t) => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const monthName = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

// "Punches as imported 26 Dec 2026, 14:16 (file, by …)" and, when the day was imported before the evening, the warning.
export function importNote(imported, day) {
    if (!imported) return { text: 'No attendance import covers this period.', warn: true };
    const at = new Date(imported.created_at);
    const text = `Punches as imported ${stamp(imported.created_at)}${imported.file_name ? ` (${imported.file_name}${imported.by ? `, by ${imported.by}` : ''})` : ''}`;
    // the import ran on that same day before 19:00 → later punch-outs are not in yet
    const sameDay = day && `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}` === day;
    if (sameDay && at.getHours() < 19) return { text: `${text} — imported during the day: punch-outs after ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')} are not in yet. Import the day again after the shift.`, warn: true };
    return { text, warn: false };
}

// (29 Dec 2026, phase 3) people in whose punch-out isn't imported yet (the day was imported before their shift end)
export const pendingNote = (n) => `${n} ${n === 1 ? 'person' : 'people'} punched in but ${n === 1 ? 'their punch-out isn\'t' : 'their punch-outs aren\'t'} imported yet (the day was imported before the shift ended): counted present, not as missed punches; their hours and overtime are missing until the day is imported again (HR → Imports).`;
// Register days whose punch-outs aren't imported yet: "26 Dec (175 people)".
export const pendingDays = (days) => days.filter(d => d.out_pending > 0).map(d => `${new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} (${d.out_pending})`);

// What the data can't tell — the same notes on the page and in the file.
export function dataNotes(list) {
    const notes = [];
    const pending = list.filter(x => x.status === 'OUT_NOT_IMPORTED').length;
    if (pending) notes.push(pendingNote(pending));
    const noShift = list.filter(x => !x.shift).length;
    if (noShift) notes.push(`${noShift} of ${list.length} people have no shift for this day: their week off shows as Absent and late can't be worked out (HR → Shifts).`);
    const noTimes = [...new Set(list.filter(x => x.shift && !/WEEK\s*OFF/i.test(x.shift) && !x.shift_start).map(x => x.shift))];
    if (noTimes.length) notes.push(`Shift${noTimes.length > 1 ? 's' : ''} ${noTimes.join(', ')} ha${noTimes.length > 1 ? 've' : 's'} no start time: nobody on ${noTimes.length > 1 ? 'them' : 'it'} can show as late (HR → Shifts).`);
    return notes;
}

function cell(ws, r, c, value, { font = FONT, numFmt, bg, align, border = true } = {}) {
    const x = ws.getCell(r, c);
    x.value = value ?? '';
    x.font = font;
    if (numFmt) x.numFmt = numFmt;
    if (bg) x.fill = fill(bg);
    if (align) x.alignment = { horizontal: align, vertical: 'middle' };
    if (border) x.border = BOX;
    return x;
}
const textRow = (ws, r, lastCol, text, font = FONT, color) => {
    ws.mergeCells(r, 1, r, lastCol);
    const x = ws.getCell(r, 1);
    x.value = text; x.font = color ? { ...font, color: { argb: color } } : font; x.alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(r).height = Math.max(15, Math.ceil(String(text).length / (lastCol * 11)) * 13);
};

// ── the day ───────────────────────────────────────────────────────────
// data: the page's response; list: the people shown (filters applied); filter: words for the filter or ''.
export async function exportDayExcel({ data, list, filter, by }) {
    const lh = await loadLetterhead().catch(() => null);
    const wb = await newWorkbook();
    const money = data.money;
    const t = data.totals;
    const imp = importNote(data.imported, data.date);
    const notes = dataNotes(data.list || []);
    const exported = `Exported ${stamp(Date.now())}${by ? ` by ${by}` : ''}`;

    // Summary
    const S = wb.addWorksheet('Summary');
    const sCols = 10 + (money ? 1 : 0);
    S.columns = [{ width: 26 }, { width: 10 }, ...Array(sCols - 2).fill({ width: 11 })];
    let r = addXlsxLetterhead(wb, S, lh, { lastCol: sCols, title: 'ATTENDANCE' });
    textRow(S, r++, sCols, `Attendance — ${longDay(data.date)}`, { ...BOLD, size: 13 });
    textRow(S, r++, sCols, imp.text, FONT, imp.warn ? 'FFB45309' : 'FF475569');
    textRow(S, r++, sCols, `${exported}. This sheet covers the whole day${filter ? `; the People sheet is filtered: ${filter}` : ''}.`, FONT, 'FF475569');
    r += 1;
    const kpis = [['Headcount', t.headcount], ['Present', t.present], ['Half day', t.half], ['No punch-out', t.missing], ['Absent', t.absent], ['Week off', t.week_off], ['Late', t.late],
        ['Attendance %', t.attendance_pct == null ? '—' : t.attendance_pct / 100], ['Overtime (h)', t.ot_hours], ...(money ? [['Cost (₹)', t.cost]] : [])];
    kpis.forEach(([k], i) => cell(S, r, i + 1, k, { font: BOLD, bg: HEAD_FILL, align: 'center' }));
    r += 1;
    kpis.forEach(([k, v], i) => cell(S, r, i + 1, v, { font: { ...BOLD, size: 12 }, align: 'center', numFmt: k === 'Attendance %' && typeof v === 'number' ? '0.0%' : k === 'Cost (₹)' ? RS : k === 'Overtime (h)' ? '0.0' : undefined }));
    r += 2;
    const dHead = ['Department / line', 'Labour', 'Headcount', 'Present', 'Half day', 'No punch-out', 'Absent', 'Week off', 'Late', 'Overtime (h)', ...(money ? ['Cost (₹)'] : [])];
    dHead.forEach((h, i) => cell(S, r, i + 1, h, { font: BOLD, bg: HEAD_FILL, align: i < 2 ? 'left' : 'right' }));
    const dTop = r;
    r += 1;
    for (const g of data.departments) {
        const row = r;
        [g.dept, g.labour, g.headcount, g.present, g.half, g.missing, g.absent, g.week_off, g.late, g.ot_hours, ...(money ? [g.cost] : [])]
            .forEach((v, i) => cell(S, row, i + 1, v, { numFmt: i === 9 ? '0.0' : i === 10 ? RS : undefined, bg: i === 6 && v ? 'FFFFE4E6' : i === 5 && v ? 'FFFFEDD5' : undefined }));
        r += 1;
    }
    [`Total · ${data.departments.length} departments`, '', t.headcount, t.present, t.half, t.missing, t.absent, t.week_off, t.late, t.ot_hours, ...(money ? [t.cost] : [])]
        .forEach((v, i) => cell(S, r, i + 1, v, { font: BOLD, bg: TOTAL_FILL, numFmt: i === 9 ? '0.0' : i === 10 ? RS : undefined }));
    S.views = [{ state: 'frozen', ySplit: dTop }];
    r += 2;
    if (notes.length || money) {
        cell(S, r++, 1, 'Notes', { font: BOLD, border: false });
        for (const n of notes) textRow(S, r++, sCols, `• ${n}`, FONT, 'FFB45309');
        if (money) textRow(S, r++, sCols, '• Cost = monthly salary ÷ working days in the month (the month\'s days minus the person\'s week-off days), per present day, half for a half day — an estimate, not payroll.', FONT, 'FF475569');
        textRow(S, r++, sCols, '• No punch-out counts as present (and in the cost) until the punch is put right on Absentees → Missed punches.', FONT, 'FF475569');
    }
    S.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

    // People
    const P = wb.addWorksheet('People');
    const cols = [
        { h: 'Emp no.', w: 8, get: x => Number(x.id) || x.id, align: 'right' },
        { h: 'Name', w: 28, get: x => x.name },
        { h: 'Designation', w: 18, get: x => x.designation || '' },
        { h: 'Labour', w: 9, get: x => x.labour },
        { h: 'Shift', w: 12, get: x => x.shift || 'no shift' },
        { h: 'Shift start', w: 9, get: x => asTime(x.shift_start), fmt: 'hh:mm', align: 'center' },
        { h: 'Shift end', w: 9, get: x => asTime(x.shift_end), fmt: 'hh:mm', align: 'center' },
        { h: 'In', w: 8, get: x => asTime(x.punch_in), fmt: 'hh:mm', align: 'center' },
        { h: 'Out', w: 8, get: x => asTime(x.punch_out), fmt: 'hh:mm', align: 'center' },
        { h: 'Hours', w: 8, get: x => (x.punch_in ? x.hours || 0 : null), fmt: H2, sum: true },
        { h: 'Overtime (h)', w: 10, get: x => (x.punch_in ? x.ot || 0 : null), fmt: H2, sum: true },
        { h: 'Status', w: 13, get: x => STATUS[x.status] || x.status, bg: x => STATUS_FILL[x.status] },
        { h: 'Late (min)', w: 9, get: x => x.late_min || null, align: 'right', bg: x => (x.late_min ? 'FFFEF3C7' : undefined) },
        { h: 'Missed punch fix', w: 14, get: x => (x.fix_status ? x.fix_status.toLowerCase().replace(/_/g, ' ') : '') },
        ...(money ? [{ h: 'Cost (₹)', w: 10, get: x => x.cost || 0, fmt: RS, sum: true }] : []),
    ];
    const last = cols.length;
    P.columns = cols.map(c => ({ width: c.w }));
    r = addXlsxLetterhead(wb, P, lh, { lastCol: last, title: 'ATTENDANCE' });
    textRow(P, r++, last, `Attendance — ${longDay(data.date)} · people${filter ? ` (filtered: ${filter})` : ''} · ${list.length} of ${(data.list || []).length}`, { ...BOLD, size: 12 });
    textRow(P, r++, last, imp.text, FONT, imp.warn ? 'FFB45309' : 'FF475569');
    const head = r;
    cols.forEach((c, i) => cell(P, head, i + 1, c.h, { font: BOLD, bg: HEAD_FILL, align: c.fmt || c.align === 'right' ? 'right' : 'left' }));
    r = head + 1;
    const order = data.departments.map(g => g.dept);
    const groups = order.map(d => [d, list.filter(x => x.dept === d)]).filter(([, ps]) => ps.length);
    const writePerson = (x) => {
        cols.forEach((c, i) => cell(P, r, i + 1, c.get(x), { numFmt: c.fmt, align: c.align, bg: c.bg?.(x) }));
        r += 1;
    };
    const subtotal = (label, ps, font = BOLD) => {
        const present = ps.filter(x => ['PRESENT', 'AT_WORK', 'OUT_NOT_IMPORTED', 'MISSED_OUT_PUNCH'].includes(x.status)).length;
        const half = ps.filter(x => x.status === 'HALF_DAY').length;
        cols.forEach((c, i) => {
            const v = i === 0 ? null : i === 1 ? label : c.h === 'Status' ? `${present} in${half ? ` · ${half} half` : ''}` : c.h === 'Late (min)' ? (ps.some(x => x.late_min) ? `${ps.filter(x => x.late_min).length} late` : null)
                : c.sum ? Math.round(ps.reduce((s, x) => s + (Number(c.get(x)) || 0), 0) * 100) / 100 : null;
            cell(P, r, i + 1, v, { font, bg: TOTAL_FILL, numFmt: c.fmt && c.sum ? c.fmt : undefined, align: c.h === 'Late (min)' ? 'right' : undefined });
        });
        r += 1;
    };
    for (const [d, ps] of groups) {
        P.mergeCells(r, 1, r, last);
        cell(P, r, 1, `${d} · ${ps[0].labour} · ${ps.length} ${ps.length === 1 ? 'person' : 'people'}`, { font: BOLD, bg: GROUP_FILL });
        r += 1;
        [...ps].sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach(writePerson);
        subtotal(`${d} — subtotal`, ps, { ...FONT, bold: true, italic: true });
    }
    subtotal(`Total · ${list.length} people`, list);
    P.views = [{ state: 'frozen', ySplit: head, xSplit: 2 }];
    P.autoFilter = { from: { row: head, column: 1 }, to: { row: Math.max(head, r - 1), column: last } };
    P.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${head}:${head}` };
    await saveWorkbook(wb, `Attendance-${data.date}${filter ? '-filtered' : ''}.xlsx`);
}

// ── the month register ─────────────────────────────────────────────────
// data: the register response; list: the people shown (department filter / search applied); filter: words or ''.
export async function exportRegisterExcel({ data, list, filter, by }) {
    const lh = await loadLetterhead().catch(() => null);
    const wb = await newWorkbook();
    const money = data.money;
    const days = data.days;
    const ws = wb.addWorksheet('Register');
    const fixed = [{ h: 'Emp no.', w: 8 }, { h: 'Name', w: 26 }, { h: 'Department / line', w: 18 }, { h: 'Designation', w: 14 }];
    const totals = [['P', 'P'], ['MP', 'MP'], ['HD', 'HD'], ['A', 'A'], ['WO', 'WO'], ['H', 'H'], ['Days worked', 'worked'], ['Hours', 'hours'], ['Overtime (h)', 'ot'], ['Late days', 'late'], ...(money ? [['Cost (₹)', 'cost']] : [])];
    const dayCol0 = fixed.length + 1;
    const totCol0 = dayCol0 + days.length;
    const last = totCol0 + totals.length - 1;
    ws.columns = [...fixed.map(c => ({ width: c.w })), ...days.map(() => ({ width: 4.2 })), ...totals.map(([h]) => ({ width: h.length > 4 ? 10 : 5.5 }))];
    let r = addXlsxLetterhead(wb, ws, lh, { lastCol: Math.min(last, 24), logoCols: 2, title: 'ATTENDANCE REGISTER' });
    const imp = importNote(data.imported, null);
    textRow(ws, r++, Math.min(last, 30), `Attendance register — ${monthName(data.month)}${filter ? ` (filtered: ${filter})` : ''} · ${list.length} people`, { ...BOLD, size: 13 });
    textRow(ws, r++, Math.min(last, 30), `${imp.text}. Exported ${stamp(Date.now())}${by ? ` by ${by}` : ''}.`, FONT, 'FF475569');
    const warn = [];
    if (data.no_shift) warn.push(`${data.no_shift} people have no shift: their week off shows as A, and late can't be worked out.`);
    if (data.shifts_without_times?.length) warn.push(`${data.shifts_without_times.join(', ')}: no start time, so nobody shows as late.`);
    const noData = days.filter(d => d.no_data).map(d => Number(d.date.slice(8)));
    if (noData.length) warn.push(`No punches imported for anyone on day${noData.length > 1 ? 's' : ''} ${noData.join(', ')} (–, not counted as absent).`);
    const pend = pendingDays(days);
    if (pend.length) warn.push(`Punch-outs not imported yet on ${pend.join(', ')} — the day was imported before the shift ended: those people are P, but their hours and overtime are missing. Import the day again (HR → Imports).`);
    if (warn.length) textRow(ws, r++, Math.min(last, 30), warn.join(' '), FONT, 'FFB45309');
    // legend
    let c = 1;
    for (const [code, label, f] of CODES) {
        cell(ws, r, c, code, { font: BOLD, bg: f, align: 'center' });
        ws.mergeCells(r, c + 1, r, c + 3); cell(ws, r, c + 1, label, { border: false });
        c += 4;
        if (c > Math.min(last, 28)) { r += 1; c = 1; }
    }
    r += 2;
    // two header rows: day number, weekday
    const h1 = r, h2 = r + 1;
    fixed.forEach((f, i) => { ws.mergeCells(h1, i + 1, h2, i + 1); cell(ws, h1, i + 1, f.h, { font: BOLD, bg: HEAD_FILL }); });
    days.forEach((d, i) => {
        const bg = d.no_data ? 'FFF8FAFC' : d.out_pending ? 'FFFEF3C7' : d.dow === 'Sun' ? 'FFE0E7FF' : HEAD_FILL;
        cell(ws, h1, dayCol0 + i, Number(d.date.slice(8)), { font: BOLD, bg, align: 'center' });
        cell(ws, h2, dayCol0 + i, d.dow.slice(0, 2), { font: { ...FONT, size: 8 }, bg, align: 'center' });
    });
    totals.forEach(([h], i) => { ws.mergeCells(h1, totCol0 + i, h2, totCol0 + i); cell(ws, h1, totCol0 + i, h, { font: BOLD, bg: HEAD_FILL, align: 'center' }).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    ws.getRow(h1).height = 28;
    r = h2 + 1;
    const rows = [...list].sort((a, b) => String(a.dept).localeCompare(String(b.dept)) || String(a.name).localeCompare(String(b.name)));
    for (const x of rows) {
        const row = r;
        const note = !x.active ? ` (left${x.left_on ? ` ${x.left_on.slice(8)}/${x.left_on.slice(5, 7)}` : ''})` : '';
        [Number(x.id) || x.id, `${x.name}${note}`, x.dept, x.designation || ''].forEach((v, i) => cell(ws, row, i + 1, v, { font: { ...FONT, size: 8.5 } }));
        x.cells.forEach((code, i) => cell(ws, row, dayCol0 + i, code, { font: { ...FONT, size: 8, bold: code === 'A' }, bg: CODE_FILL[code], align: 'center' }));
        totals.forEach(([, k], i) => {
            const v = k in x.counts ? x.counts[k] : x[k];
            cell(ws, row, totCol0 + i, v || (k === 'cost' || k === 'worked' ? 0 : null), { font: k === 'worked' ? BOLD : FONT, align: 'right', numFmt: k === 'cost' ? RS : k === 'hours' || k === 'ot' ? H2 : k === 'worked' ? '0.0' : undefined });
        });
        r += 1;
    }
    // per day: how many in each code, then the grand total row
    const perDay = days.map((_, i) => { const t = { P: 0, MP: 0, HD: 0, A: 0, WO: 0, H: 0 }; for (const x of list) if (t[x.cells[i]] !== undefined) t[x.cells[i]] += 1; return t; });
    const sumK = (k) => list.reduce((s, x) => s + (k in x.counts ? x.counts[k] : x[k] || 0), 0);
    for (const [code, label] of [['P', 'Present'], ['MP', 'No punch-out'], ['HD', 'Half day'], ['A', 'Absent'], ['WO', 'Week off']]) {
        const row = r;
        ws.mergeCells(row, 1, row, fixed.length);
        cell(ws, row, 1, `${label} (${code}) per day`, { font: BOLD, bg: TOTAL_FILL });
        perDay.forEach((t, i) => cell(ws, row, dayCol0 + i, t[code] || null, { font: { ...FONT, size: 8 }, bg: TOTAL_FILL, align: 'center' }));
        totals.forEach(([, k], i) => cell(ws, row, totCol0 + i, k === code ? sumK(k) : null, { font: BOLD, bg: TOTAL_FILL, align: 'right' }));
        r += 1;
    }
    ws.mergeCells(r, 1, r, fixed.length);
    cell(ws, r, 1, `Total · ${list.length} people`, { font: BOLD, bg: TOTAL_FILL });
    days.forEach((_, i) => cell(ws, r, dayCol0 + i, null, { bg: TOTAL_FILL }));
    totals.forEach(([, k], i) => cell(ws, r, totCol0 + i, Math.round(sumK(k) * 100) / 100, { font: BOLD, bg: TOTAL_FILL, align: 'right', numFmt: k === 'cost' ? RS : k === 'hours' || k === 'ot' ? H2 : k === 'worked' ? '0.0' : undefined }));
    r += 2;
    textRow(ws, r++, Math.min(last, 30), 'Days worked = P + MP + ½ HD. MP (no punch-out) counts as present until the punch is put right on Absentees → Missed punches. Week off and late use each person\'s shift for that weekday as set today (shift history is not kept).', FONT, 'FF475569');
    if (money) textRow(ws, r++, Math.min(last, 30), 'Cost = days worked × monthly salary ÷ working days (the month\'s days minus the person\'s week-off days) — an estimate, not payroll. The HR software stays the source for pay.', FONT, 'FF475569');
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: h2 }];
    ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${h1}:${h2}` };
    await saveWorkbook(wb, `Attendance-register-${data.month}${filter ? '-filtered' : ''}.xlsx`);
}
