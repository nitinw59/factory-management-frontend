// Reads an Operation Bulletin sheet — the IE's own layout (pcs rate.xlsx, 19 Nov 2026: sections as heading rows) or the
// 3.0 template (obTemplate.js: Section, Stage, Part, Piece-rated and Notes columns, picked from lists) — into rows for
// POST /api/v3/ie/bulletins/:id/import. The server maps sections to stages, parts and machines and warns where the sheet's
// typed figures don't match its operations. Pure function (no imports) — the backend test runs this same code.
//   aoa: the sheet as an array of rows (XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }))
//   → { header: { style_no, total_sam, machine_sam, manual_sam, workstations, operators, helpers, ironers, avg_eff, peak_eff },
//       rows: [{ op_no, section, name, grade, machine, sam, workstations, rate, (template:) stage, part, piece_rated, notes }], error }
//   A column the sheet doesn't have is left out of the row (not null), so the server knows to work it out instead.
export function parseObSheet(aoa) {
    const rows = Array.isArray(aoa) ? aoa : [];
    const str = (v) => (v == null ? '' : String(v).trim());
    const isNum = (v) => v !== '' && v != null && Number.isFinite(Number(v));
    const h = rows.findIndex(r => (r || []).some(c => /operation\s*desc/i.test(str(c))));
    if (h < 0) return { header: {}, rows: [], error: 'No "Operation Description" column found — is this an operation bulletin?' };
    const head = rows[h].map(str);
    const col = (re, not) => head.findIndex(c => re.test(c) && !(not && not.test(c)));
    const C = {
        op: col(/^(opr|op)\b|^op\s*#|^sr\.?\s*no/i), name: col(/operation\s*desc/i), grade: col(/^grade/i), machine: col(/^machine|^m\/?c$/i),
        sam: col(/^(sam|smv)\b/i), ws: col(/no\.?\s*of\s*w\/?s|^w\/?s$|workstations?$/i, /balanced/i), rate: col(/^rate/i),
        section: col(/^section/i), stage: col(/^stage/i), part: col(/^part\b/i), paid: col(/piece[\s-]*rated|^paid/i), notes: col(/^(notes?|remarks?)$/i),
    };
    const template = C.stage >= 0;
    if (C.sam < 0) return { header: {}, rows: [], error: 'No SAM column found.' };
    const out = []; let section = null;
    for (const r of rows.slice(h + 1)) {
        const name = str(r?.[C.name]);
        if (!name) continue;
        if (/^total\b/i.test(name)) break;
        const opNo = C.op >= 0 ? str(r[C.op]) : '';
        const grade = C.grade >= 0 ? str(r[C.grade]) : '';
        const machine = C.machine >= 0 ? str(r[C.machine]) : '';
        const stage = C.stage >= 0 ? str(r[C.stage]) : '';
        const part = C.part >= 0 ? str(r[C.part]) : '';
        // a section heading (its SAM is the section's sum); on the template a row with only a name and no SAM
        if (!opNo && !grade && !machine && !stage && !part && (!template || !isNum(r[C.sam]))) { section = name; continue; }
        const extra = {};
        if (C.stage >= 0) extra.stage = stage || null;
        if (C.part >= 0) extra.part = part || null;
        if (C.paid >= 0) extra.piece_rated = !/^(n|no|false|0)$/i.test(str(r[C.paid]));
        if (C.notes >= 0) extra.notes = str(r[C.notes]) || null;
        out.push({
            ...extra,
            op_no: opNo || null, section: (C.section >= 0 && str(r[C.section])) || section, name, grade: grade || null, machine: machine || null,
            sam: isNum(r[C.sam]) ? Number(r[C.sam]) : null,
            workstations: C.ws >= 0 && isNum(r[C.ws]) ? Number(r[C.ws]) : null,
            rate: C.rate >= 0 && isNum(r[C.rate]) ? Number(r[C.rate]) : null,
        });
    }
    // the typed header above the table: a label, then the first number to its right (before the next label)
    const header = {};
    const LABELS = [
        ['workstations', /no\.?\s*of\s*work\s*stations/i], ['operators', /no\.?\s*of\s*operators/i], ['helpers', /no\.?\s*of\s*helpers/i], ['ironers', /no\.?\s*of\s*ironers/i],
        ['total_sam', /^total\s*(sam|smv)/i], ['machine_sam', /^machine\s*(sam|smv)/i], ['manual_sam', /^manual\s*(sam|smv)/i],
        ['avg_eff', /average\s*efficiency/i, /output/i], ['peak_eff', /peak\s*efficiency/i, /output/i],
        ['shift_minutes', /^shift\s*min/i], ['allowance', /^allowance/i],
    ];
    for (const r of rows.slice(0, h)) {
        (r || []).forEach((c, i) => {
            const label = str(c);
            if (!label || isNum(label)) return;
            if (/style\s*no/i.test(label) && header.style_no == null) {
                const v = r.slice(i + 1).map(str).find(Boolean); if (v) header.style_no = v;
                return;
            }
            const hit = LABELS.find(([, re, not]) => re.test(label) && !(not && not.test(label)));
            if (!hit || header[hit[0]] != null) return;
            for (const v of r.slice(i + 1)) {
                if (isNum(v)) { header[hit[0]] = Number(v); break; }
                if (str(v)) break;   // the next label: no number for this one
            }
        });
    }
    return { header, rows: out, error: out.length ? null : 'No operations found under the header row.' };
}
