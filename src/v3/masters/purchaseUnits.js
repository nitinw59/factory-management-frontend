// The units a trim is bought in (8 Dec 2026) — same list as backend controllers/v3/purchaseUnits.js. The purchase unit was free
// text (METER / METERS / MTR / mtr / "METER₹" …; "MTR" meaning a 5,000 m cone gave "68 MTR" on a requisition). New and changed
// values come from this list; an old spelling on an item stays until someone picks a unit.
export const PURCHASE_UNITS = ['pcs', 'm', 'cone', 'reel', 'roll', 'box', 'packet', 'dozen', 'gross', 'kg'];
// Units whose size is fixed: picking one sets (and locks) the conversion.
export const FIXED_UNITS = { m: { usage: 'm', factor: 1 }, pcs: { usage: 'pcs', factor: 1 }, dozen: { usage: 'pcs', factor: 12 }, gross: { usage: 'pcs', factor: 144 } };
export const isListedUnit = (u) => PURCHASE_UNITS.includes(u);

const n = (v) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
// "bought in m" · "cone of 5,000 m"
export const unitsText = (it) => (it.purchase_uom === it.usage_uom && Number(it.usage_per_purchase_uom) === 1
    ? `bought in ${it.usage_uom}` : `${it.purchase_uom} of ${n(it.usage_per_purchase_uom)} ${it.usage_uom}`);

// What the unit means on a purchase order, and anything that looks wrong. → { text, problem }
export function unitPreview(purchase, factor, usage) {
    const f = Number(factor);
    if (!purchase || !(f > 0)) return { text: '', problem: '' };
    if (!isListedUnit(purchase)) return { text: `1 ${purchase} = ${n(f)} ${usage}.`, problem: `"${purchase}" is an old spelling — pick from the list: ${usage === 'm' ? 'm if it is bought by the metre, or cone / reel with the metres in one' : 'pcs, or the pack it comes in (box, gross, dozen …)'}.` };
    const fx = FIXED_UNITS[purchase];
    if (fx && fx.usage !== usage) return { text: '', problem: purchase === 'm' || purchase === 'pcs' ? `An item counted in ${usage} can't be bought in ${purchase} — pick the pack it comes in.` : `A ${purchase} is ${fx.factor} ${fx.usage} — set the usage unit to ${fx.usage}.` };
    if (purchase === usage && f === 1) return { text: `Bought in ${usage}: a need of 1,000 ${usage} is ordered as 1,000 ${usage}.`, problem: '' };
    const text = `1 ${purchase} = ${n(f)} ${usage}. A need of ${n(f * 20)} ${usage} is ordered as 20 ${purchase}.`;
    const problem = !fx && f === 1 ? `A ${purchase} of 1 ${usage} — is that right? A pack usually holds more (a thread cone 2,500–5,000 m).` : '';
    return { text, problem };
}
