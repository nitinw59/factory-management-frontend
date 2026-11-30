// Operator ID cards (28 Nov 2026, migration 97): an A4 sheet of credit-card-size cards (85.6 × 54 mm, 2 × 5), each with the
// person's name, number, line, grade and the card code as a Code 128 barcode — scanned at the section tablet (phase 3).
// Opened in a new tab and printed from the browser (no label printer needed); cut along the light border.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function printCards(people, company = 'MATRIX OVERSEAS') {
    const JsBarcode = (await import('jsbarcode')).default;
    const svgOf = (code) => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        JsBarcode(svg, code, { format: 'CODE128', displayValue: false, height: 46, margin: 0, width: 1.6 });
        return new XMLSerializer().serializeToString(svg);
    };
    const cards = people.filter(p => p.card_code).map(p => `
        <div class="card">
          <div class="co">${esc(company)}</div>
          <div class="name">${esc(p.name)}</div>
          <div class="meta">No. ${esc(p.id)}${p.line_name ? ` · ${esc(p.line_name)}` : ''}${p.grade ? ` · Grade ${esc(p.grade)}` : ''}</div>
          <div class="bc">${svgOf(p.card_code)}</div>
          <div class="code">${esc(p.card_code)}</div>
        </div>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Operator cards</title><style>
        @page { size: A4; margin: 10mm; }
        body { margin: 0; font-family: Arial, sans-serif; }
        .sheet { display: grid; grid-template-columns: repeat(2, 85.6mm); grid-auto-rows: 54mm; gap: 4mm 6mm; justify-content: center; }
        .card { box-sizing: border-box; border: 0.3mm solid #bbb; border-radius: 3mm; padding: 3mm 4mm; display: flex; flex-direction: column; page-break-inside: avoid; }
        .co { font-size: 7pt; font-weight: bold; letter-spacing: 1.5pt; color: #555; }
        .name { font-size: 13pt; font-weight: bold; margin-top: 1.5mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .meta { font-size: 8pt; color: #333; margin-top: 0.5mm; }
        .bc { margin-top: auto; text-align: center; } .bc svg { max-width: 100%; height: 13mm; }
        .code { text-align: center; font-family: monospace; font-size: 10pt; letter-spacing: 1pt; }
        @media screen { body { background: #eee; padding: 10mm; } .sheet { background: #fff; padding: 10mm; } }
    </style></head><body><div class="sheet">${cards}</div><script>window.onload = () => setTimeout(() => window.print(), 300);</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) throw new Error('Allow pop-ups for this site to print the cards.');
    w.document.open(); w.document.write(html); w.document.close();
}

// Operation cards (29 Nov 2026; owner: one person scans the operation, the ID and the bundle at each workstation): one card per
// operation of a line's layout, stuck at the workstation — #, name, style and bulletin version, part / garments, machine,
// grade and the code OPN-<operation> as a Code 128 barcode. A card of an older bulletin version still finds the same
// operation (by name and part) in a newer layout; reprint when operations are added or renamed.
export async function printOperationCards(ops, { lineName, styleCode, versionNo }) {
    const JsBarcode = (await import('jsbarcode')).default;
    const svgOf = (code) => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        JsBarcode(svg, code, { format: 'CODE128', displayValue: false, height: 46, margin: 0, width: 1.8 });
        return new XMLSerializer().serializeToString(svg);
    };
    const cards = ops.map(o => `
        <div class="card">
          <div class="co">${esc(lineName)} · ${esc(styleCode)} OB v${esc(versionNo)}</div>
          <div class="name"><span class="no">#${esc(o.seq_no)}</span> ${esc(o.name)}</div>
          <div class="meta">${o.part_name ? esc(o.part_name) : 'Garments'} · ${esc(o.machine_code || '—')} · grade ${esc(o.grade || '—')}</div>
          <div class="bc">${svgOf(`OPN-${o.id}`)}</div>
          <div class="code">OPN-${esc(o.id)}</div>
        </div>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Operation cards</title><style>
        @page { size: A4; margin: 10mm; }
        body { margin: 0; font-family: Arial, sans-serif; }
        .sheet { display: grid; grid-template-columns: repeat(2, 85.6mm); grid-auto-rows: 54mm; gap: 4mm 6mm; justify-content: center; }
        .card { box-sizing: border-box; border: 0.6mm solid #333; border-radius: 3mm; padding: 3mm 4mm; display: flex; flex-direction: column; page-break-inside: avoid; }
        .co { font-size: 7pt; font-weight: bold; letter-spacing: 0.5pt; color: #555; }
        .name { font-size: 12pt; font-weight: bold; margin-top: 1mm; line-height: 1.15; max-height: 2.4em; overflow: hidden; } .no { font-size: 15pt; }
        .meta { font-size: 8pt; color: #333; margin-top: 0.5mm; }
        .bc { margin-top: auto; text-align: center; } .bc svg { max-width: 100%; height: 13mm; }
        .code { text-align: center; font-family: monospace; font-size: 10pt; letter-spacing: 1pt; }
        @media screen { body { background: #eee; padding: 10mm; } .sheet { background: #fff; padding: 10mm; } }
    </style></head><body><div class="sheet">${cards}</div><script>window.onload = () => setTimeout(() => window.print(), 300);</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) throw new Error('Allow pop-ups for this site to print the cards.');
    w.document.open(); w.document.write(html); w.document.close();
}
