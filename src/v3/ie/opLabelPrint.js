// Operation labels (1 Dec 2026): an A4 sheet of machine labels, 2 × 6 (95 × 44 mm), one per operation of the bulletin — the
// QR of the operation code OPN-<id> (camera / 2D scanners), the same code as a Code 128 barcode (1D scanners) and in text,
// the operation number and name large enough to read from the next machine, the part or "Garment", stage, machine, grade,
// SAM and the style + bulletin version. Printed from the Operation Bulletin page (and from the line layout): opened in a new
// tab and printed from the browser; cut along the light border and stuck on the machine. The section tablet scans the code
// to claim pieces; the line layout scans it to pick the operation.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 }));

// ops: [{ id, seq_no, name, part_name, stage_name, machine_code, machine_name, grade, sam }]
export async function printOperationLabels(ops, { styleCode, versionNo, lineName } = {}) {
    if (!ops.length) throw new Error('Choose the operations to print.');
    const win = window.open('', '_blank');   // opened before the async work, so the browser does not block it
    if (!win) throw new Error('The browser blocked the new tab — allow pop-ups for this site and print again.');
    const QRCode = (await import('qrcode')).default;
    const JsBarcode = (await import('jsbarcode')).default;
    const barSvg = (code) => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        JsBarcode(svg, code, { format: 'CODE128', displayValue: false, height: 40, margin: 0, width: 1.4 });
        return new XMLSerializer().serializeToString(svg);
    };
    const head = [lineName, styleCode && `${styleCode}${versionNo ? ` OB v${versionNo}` : ''}`].filter(Boolean).join(' · ');
    const labels = [];
    for (const o of ops) {
        const code = `OPN-${o.id}`;
        const qr = await QRCode.toString(code, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
        labels.push(`
        <div class="lab">
          <div class="left"><div class="qr">${qr}</div><div class="code">${esc(code)}</div></div>
          <div class="right">
            <div class="head">${esc(head)}</div>
            <div class="name"><span class="no">#${esc(o.seq_no)}</span> ${esc(o.name)}</div>
            <div class="meta">${esc(o.part_name || 'Garment')}${o.stage_name ? ` · ${esc(o.stage_name)}` : ''}</div>
            <div class="meta">${esc(o.machine_code || o.machine_name || '—')} · grade ${esc(o.grade || '—')}${o.sam != null ? ` · SAM ${esc(num(o.sam))}` : ''}</div>
            <div class="bar">${barSvg(code)}</div>
          </div>
        </div>`);
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Operation labels${head ? ` — ${esc(head)}` : ''}</title><style>
        @page { size: A4; margin: 8mm; }
        body { margin: 0; font-family: Arial, sans-serif; color: #000; }
        .sheet { display: grid; grid-template-columns: repeat(2, 95mm); grid-auto-rows: 44mm; gap: 3mm 4mm; justify-content: center; }
        .lab { box-sizing: border-box; border: 0.3mm solid #bbb; border-radius: 2mm; padding: 2.5mm; display: flex; gap: 3mm; page-break-inside: avoid; overflow: hidden; }
        .left { width: 31mm; display: flex; flex-direction: column; align-items: center; }
        .qr svg { width: 30mm; height: 30mm; display: block; }
        .code { font-family: monospace; font-size: 8.5pt; font-weight: bold; margin-top: 1mm; letter-spacing: 0.3pt; }
        .right { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .head { font-size: 7pt; font-weight: bold; letter-spacing: 0.8pt; color: #444; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .name { font-size: 13pt; font-weight: bold; line-height: 1.15; margin-top: 1mm; max-height: 3.5em; overflow: hidden; }
        .no { font-size: 15pt; }
        .meta { font-size: 8pt; color: #222; margin-top: 0.6mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bar { margin-top: auto; } .bar svg { width: 100%; height: 8mm; display: block; }
        .hint { font-size: 9pt; color: #555; text-align: center; margin: 0 0 3mm; }
        @media print { .hint { display: none; } }
    </style></head><body><p class="hint">${ops.length} label(s) — print at 100% (no "fit to page"), cut along the grey border, stick on the machine.</p><div class="sheet">${labels.join('')}</div>
    <script>window.onload = () => setTimeout(() => window.print(), 300);</script></body></html>`;
    win.document.open(); win.document.write(html); win.document.close();
}
