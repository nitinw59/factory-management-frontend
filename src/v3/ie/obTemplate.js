// The Operation Bulletin Excel template (28 Nov 2026; owner: "We need to build template operations bulletins template excel
// which user upload and ob is generated"). Made per style: the IE fills it (or edits a bulletin downloaded into it) and
// uploads it with Import from Excel — parseObSheet reads it, the server makes the bulletin's operations.
//   · inputs on top (shift, allowance, efficiencies, people) — the same labels the reader looks for;
//   · one row per operation: Section (free text) · Operation description · Stage · Part · Grade · Machine · SAM ·
//     No Of W/s · Piece-rated · Rate (formula) · Notes — Stage, Part, Grade, Machine and Piece-rated are lists (a hidden
//     "Lists" sheet: this style's route stages, its parts, the active machine types), so the upload maps exactly;
//   · totals as formulas (with their values, so a file read before Excel recalculates still has them);
//   · a "Read me" sheet: how to fill, which stages work on part bundles and which on whole garments.
// Pure function (no imports) — the backend test runs this same code with ExcelJS.
//   info: { style: { style_code, name, buyer }, parts: [{ part_name }], route: [{ name, unit }], stages: [{ name, unit }],
//           machines: [{ code, name, kind }], settings: { rate_per_sam_min, shift_minutes, allowance_pct, avg_eff_pct, peak_eff_pct },
//           head?: { shift_minutes, allowance_pct, avg_eff_pct, peak_eff_pct, planned_operators, planned_helpers, planned_ironers },
//           ops?: [{ section_label, name, stage_name, part_name, grade, machine_code, sam, workstations, piece_rated, notes }],
//           version_no?, defaults_from?: { file, buyer, style, prepared_on } — the rows are the default ones (pcs rate.xlsx) }
export const OB_TEMPLATE_ROWS = 400;
export function buildObTemplate(ExcelJS, info) {
    const FIRST = 13; const LAST = FIRST + OB_TEMPLATE_ROWS - 1;
    const st = info.style || {};
    const set = info.settings || {};
    const head = info.head || {};
    const ops = info.ops || [];
    const stages = (info.route && info.route.length ? info.route : info.stages || []).filter(s => !/^cutting$/i.test(s.name));
    const parts = info.parts || [];
    const machines = info.machines || [];
    const rate = Number(set.rate_per_sam_min) || 0;
    const unitOf = new Map([...(info.stages || []), ...(info.route || [])].map(s => [String(s.name).toLowerCase(), s.unit]));
    const NEEDS = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFECACA' } };
    const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    const r4 = (n) => Math.round(n * 10000) / 10000;

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Factory management 3.0';
    wb.created = new Date();
    const ws = wb.addWorksheet('Operation bulletin', { views: [{ state: 'frozen', ySplit: FIRST - 1 }], properties: { defaultRowHeight: 16 } });
    const lists = wb.addWorksheet('Lists', { state: 'hidden' });
    const help = wb.addWorksheet('Read me');

    const FONT = { name: 'Arial', size: 9 };
    const BOLD = { ...FONT, bold: true };
    const THIN = { style: 'thin', color: { argb: 'FFBFBFBF' } };
    const BOX = { top: THIN, left: THIN, bottom: THIN, right: THIN };
    const INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7D6' } };
    const GREY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7E9EE' } };
    const CALC = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };

    ws.columns = [
        { key: 'op', width: 6 }, { key: 'section', width: 16 }, { key: 'name', width: 40 }, { key: 'stage', width: 16 }, { key: 'part', width: 14 },
        { key: 'grade', width: 7 }, { key: 'machine', width: 14 }, { key: 'sam', width: 8 }, { key: 'ws', width: 9 }, { key: 'paid', width: 11 },
        { key: 'rate', width: 10 }, { key: 'notes', width: 30 },
    ];
    ws.getCell('A1').value = 'MATRIX OVERSEAS — Operation Bulletin';
    ws.getCell('A1').font = { name: 'Arial', size: 14, bold: true };
    ws.getCell('A2').value = 'Style No:'; ws.getCell('B2').value = st.style_code || '';
    ws.getCell('D2').value = 'Style:'; ws.getCell('E2').value = st.name || '';
    ws.getCell('H2').value = 'Buyer:'; ws.getCell('I2').value = st.buyer || '';
    if (info.version_no) { ws.getCell('K2').value = 'Version:'; ws.getCell('L2').value = `v${info.version_no}`; }
    ['A2', 'D2', 'H2', 'K2'].forEach(a => { ws.getCell(a).font = BOLD; });
    ['B2', 'E2', 'I2', 'L2'].forEach(a => { ws.getCell(a).font = { ...BOLD, color: { argb: 'FF3730A3' } }; });
    ws.mergeCells('A3:L3');
    const from = info.defaults_from;
    ws.getCell('A3').value = (from ? `Filled with the default operations from ${from.file} (${[from.buyer, from.style].filter(Boolean).join(' · ')}, ${from.prepared_on}) — change, add or delete rows for this style; red Part cells need a part. ` : '')
        + 'Fill the yellow cells — one row per operation, in sequence. Stage, Part, Grade, Machine and Piece-rated: pick from the list. '
        + 'Part only on stages that work on part bundles (Preparatory, BF sewing …); leave it empty on garment stages. Upload it on the bulletin with "Import from Excel". See "Read me".';
    ws.getCell('A3').font = { ...FONT, italic: true, color: { argb: 'FF475569' } };
    ws.getCell('A3').alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(3).height = from ? 42 : 30;

    // inputs (A–C) and figures (E–G); the labels are the ones the reader looks for
    const sumOps = (f) => ops.reduce((t, o) => t + (num(f(o)) || 0), 0);
    const opRate = (o) => (o.piece_rated === false ? 0 : r4((num(o.sam) || 0) * rate));
    const inputs = [
        ['Shift minutes', head.shift_minutes ?? set.shift_minutes ?? 480],
        ['Allowance %', head.allowance_pct ?? set.allowance_pct ?? 20],
        ['Expected Average Efficiency %', head.avg_eff_pct ?? set.avg_eff_pct ?? 60],
        ['Expected Peak Efficiency %', head.peak_eff_pct ?? set.peak_eff_pct ?? 80],
        ['No Of Operators', head.planned_operators ?? null],
        ['No Of Helpers', head.planned_helpers ?? null],
        ['No Of Ironers', head.planned_ironers ?? null],
    ];
    const figures = [
        ['Total SAM', { formula: `SUM(H${FIRST}:H${LAST})`, result: r4(sumOps(o => o.sam)) }],
        ['No Of Workstations', { formula: `SUM(I${FIRST}:I${LAST})`, result: r4(sumOps(o => o.workstations)) }],
        ['Rate per SAM minute (₹)', rate],
        ['Labour per garment (₹)', { formula: `SUM(K${FIRST}:K${LAST})`, result: r4(ops.reduce((t, o) => t + opRate(o), 0)) }],
    ];
    inputs.forEach(([label, v], i) => {
        const r = 5 + i;
        ws.getCell(`A${r}`).value = label; ws.getCell(`A${r}`).font = BOLD;
        const c = ws.getCell(`C${r}`); c.value = v; c.fill = INPUT; c.border = BOX; c.font = FONT;
    });
    figures.forEach(([label, v], i) => {
        const r = 5 + i;
        ws.getCell(`E${r}`).value = label; ws.getCell(`E${r}`).font = BOLD;
        const c = ws.getCell(`G${r}`); c.value = v; c.fill = CALC; c.border = BOX; c.font = BOLD;
    });
    ws.getCell('H7').value = 'set by the factory admin — frozen when the bulletin is approved';
    ws.getCell('H7').font = { ...FONT, italic: true, color: { argb: 'FF94A3B8' } };

    // the table
    const HEAD = ['Op #', 'Section', 'Operation description', 'Stage', 'Part', 'Grade', 'Machine', 'SAM', 'No Of W/s', 'Piece-rated', 'Rate (₹)', 'Notes'];
    const hr = ws.getRow(FIRST - 1);
    hr.values = HEAD;
    hr.eachCell(c => { c.font = BOLD; c.fill = GREY; c.border = BOX; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
    hr.height = 22;

    // lists (hidden sheet) for the drop-downs
    const col = (letter, title, values) => {
        lists.getCell(`${letter}1`).value = title;
        values.forEach((v, i) => { lists.getCell(`${letter}${i + 2}`).value = v; });
        return `Lists!$${letter}$2:$${letter}$${Math.max(2, values.length + 1)}`;
    };
    const L = {
        stage: col('A', 'Stages', stages.map(s => s.name)),
        part: col('B', 'Parts', parts.map(p => p.part_name)),
        grade: col('C', 'Grades', ['A', 'B', 'C']),
        machine: col('D', 'Machines', machines.map(m => m.code)),
        paid: col('E', 'Piece-rated', ['Y', 'N']),
    };
    const list = (f, title, msg) => ({ type: 'list', allowBlank: true, formulae: [f], showErrorMessage: true, errorStyle: 'error', errorTitle: title, error: msg });
    const V = {
        D: list(L.stage, 'Stage', 'Pick a stage of this style\'s route from the list.'),
        E: list(L.part, 'Part', 'Pick one of this style\'s parts — or leave it empty on a garment stage.'),
        F: list(L.grade, 'Grade', 'A (highest skill), B or C.'),
        G: list(L.machine, 'Machine', 'Pick a machine type. A new one is added under Machine types in 3.0 first.'),
        J: list(L.paid, 'Piece-rated', 'Y — paid per piece; N — not piece-rated (e.g. done by a checker).'),
    };
    for (let r = FIRST; r <= LAST; r++) {
        const o = ops[r - FIRST];
        const row = ws.getRow(r);
        row.getCell(1).value = r - FIRST + 1;
        if (o) {
            row.getCell(2).value = o.section_label || null;
            row.getCell(3).value = o.name || null;
            row.getCell(4).value = o.stage_name || null;
            row.getCell(5).value = o.part_name || null;
            row.getCell(6).value = o.grade || null;
            row.getCell(7).value = o.machine_code || null;
            row.getCell(8).value = num(o.sam);
            row.getCell(9).value = num(o.workstations);
            row.getCell(10).value = o.piece_rated === false ? 'N' : 'Y';
            row.getCell(12).value = o.notes || null;
        }
        row.getCell(11).value = { formula: `IF(OR(H${r}="",J${r}="N"),"",ROUND(H${r}*$G$7,4))`, result: o && num(o.sam) != null && o.piece_rated !== false ? opRate(o) : '' };
        for (let c = 1; c <= 12; c++) {
            const cell = row.getCell(c);
            cell.font = FONT; cell.border = BOX;
            if ((c >= 2 && c <= 10) || c === 12) cell.fill = INPUT;
            if (c === 1 || c === 11) cell.fill = CALC;
        }
        // a part-bundle stage with no part yet: the Part cell in red
        if (o && o.stage_name && unitOf.get(String(o.stage_name).toLowerCase()) && unitOf.get(String(o.stage_name).toLowerCase()) !== 'GARMENT' && !o.part_name) row.getCell(5).fill = NEEDS;
        for (const [letter, v] of Object.entries(V)) ws.getCell(`${letter}${r}`).dataValidation = v;
        ws.getCell(`H${r}`).dataValidation = { type: 'decimal', operator: 'between', allowBlank: true, formulae: [0, 999], showErrorMessage: true, errorTitle: 'SAM', error: 'Standard minutes, e.g. 0.64' };
        ws.getCell(`I${r}`).dataValidation = { type: 'decimal', operator: 'between', allowBlank: true, formulae: [0, 99], showErrorMessage: true, errorTitle: 'Workstations', error: 'People on this operation, e.g. 1, 2 or 0.5' };
        ws.getCell(`H${r}`).numFmt = '0.00#';
        ws.getCell(`K${r}`).numFmt = '0.00##';
    }

    // Read me
    help.columns = [{ width: 28 }, { width: 22 }, { width: 70 }];
    const lines = [
        [`Operation Bulletin template — ${st.style_code || ''} ${st.name ? `· ${st.name}` : ''}`],
        [from ? `Default rows: ${from.file} — ${[from.buyer, from.style, from.description].filter(Boolean).join(' · ')}, prepared ${from.prepared_on}${from.prepared_by ? ` by ${from.prepared_by}` : ''}. Stage, part and machine matched to this style; check every row.` : ''],
        ['How to fill'],
        ['1', 'Inputs', 'Shift minutes, allowance % (the sheet\'s × 1.2 = 20 %), expected average and peak efficiency %, people planned.'],
        ['2', 'One row per operation', 'In the order the garment is made. Op # is filled in; leave unused rows empty.'],
        ['3', 'Section', 'Free text to group the rows (Preparation, Back, Front, Assembly …) — each section gets totals in 3.0.'],
        ['4', 'Stage', 'From the list — the stages on this style\'s route.'],
        ['5', 'Part', 'From the list — only on stages that work on part bundles (below); empty on garment stages.'],
        ['6', 'Grade', 'A (highest skill), B or C.'],
        ['7', 'Machine', 'From the list. A machine that isn\'t there: add it under Machine types in 3.0 first (or type its code — it is added on import and listed).'],
        ['8', 'SAM, No Of W/s', 'Standard minutes per piece; people on the operation (0.5 when one person shares two).'],
        ['9', 'Piece-rated', 'Y — paid per piece (rate = SAM × the factory rate); N — not piece-rated.'],
        ['10', 'Upload', 'In 3.0: Industrial engineering → Operation bulletins → the bulletin (a draft) → Import from Excel. Or New bulletin → choose the style → attach this file.'],
        [],
        ['Stages of this style', 'Works on', ''],
        ...stages.map(s => [s.name, s.unit === 'GARMENT' ? 'Whole garments — no part' : 'Part bundles — choose the part', '']),
        [],
        ['Parts of this style', '', ''],
        ...parts.map(p => [p.part_name, p.part_type || '', '']),
    ];
    lines.forEach((l, i) => {
        const row = help.getRow(i + 1);
        row.values = l;
        row.font = FONT;
        row.getCell(3).alignment = { wrapText: true, vertical: 'top' };
    });
    help.getRow(1).font = { name: 'Arial', size: 12, bold: true };
    [3, 15, 17 + stages.length].forEach(r => { help.getRow(r).font = BOLD; });
    return wb;
}
