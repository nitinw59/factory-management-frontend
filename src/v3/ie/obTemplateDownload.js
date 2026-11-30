// Download the Operation Bulletin Excel template for a style (obTemplate.js) — filled with a bulletin's operations (what is on
// screen, saved or not) so the IE can work on it in Excel and upload it back with Import from Excel; with no operations yet,
// filled with the default rows (owner, 28 Nov 2026: "Keep default template data as uploaded pcs rate.xlsx"), matched to the style.
import { ieApi } from '../api/ieApi';
import { saveWorkbook } from '../components/xlsxSave';
import { buildObTemplate } from './obTemplate';

export async function downloadObTemplate(styleId, { ops = [], head = null, versionNo = null } = {}) {
    const { data } = await ieApi.styleSetup(styleId);
    const ExcelJS = (await import('exceljs')).default;
    const useDefaults = !ops.length && data.defaults?.ops?.length;
    const wb = buildObTemplate(ExcelJS, useDefaults
        ? { ...data, ops: data.defaults.ops, head: { ...(head || {}), ...data.defaults.head }, version_no: versionNo, defaults_from: data.defaults.source }
        : { ...data, ops, head, version_no: versionNo });
    const name = `OB template ${data.style.style_code}${versionNo ? ` v${versionNo}` : ''}.xlsx`.replace(/[\\/:*?"<>|]/g, '-');
    await saveWorkbook(wb, name);
}
