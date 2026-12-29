import api from '../../utils/api';

// Where trims are kept in the store (27 Dec 2026, migration 134) — backend routes/v3/trimLocationRoutes.js (/api/v3/trim-locations).
const base = '/v3/trim-locations';

export const trimLocationsApi = {
    permissions: () => api.get(`${base}/permissions`),
    locations: () => api.get(`${base}/locations`),
    addLocation: (data) => api.post(`${base}/locations`, data),                       // { code, name? } — a trim location
    search: (params) => api.get(`${base}/search`, { params }),                         // { location_id } or { q }
    item: (id) => api.get(`${base}/items/${id}`),
    typeHomePreview: (typeId, data) => api.post(`${base}/types/${typeId}/home/preview`, data),   // { location_id, include_own }
    setTypeHome: (typeId, data) => api.post(`${base}/types/${typeId}/home`, data),               // + unrecorded: MOVE | THERE
    setItemLocation: (id, data) => api.put(`${base}/items/${id}/location`, data),     // { location_id, unrecorded } | { follow_type: true }
    split: (id, data) => api.post(`${base}/items/${id}/split`, data),                 // { from_location_id, to_location_id, qty, note, already_there }
    countPlace: (id, locationId, data) => api.put(`${base}/items/${id}/places/${locationId}`, data),   // { qty, note }
    moves: (params) => api.get(`${base}/moves`, { params }),                           // { status, location_id, q }
    movesDone: (ids) => api.post(`${base}/moves/done`, { ids }),
    cancelMove: (id, reason) => api.post(`${base}/moves/${id}/cancel`, { reason }),
};

export const itemLabel = (r) => `${r.brand} · ${r.code}`;
export const placeText = (code) => code || 'not recorded';

// A code without its spaces and dashes: "K 5", "K-5" and "k5" are the same place.
export const codeKey = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// The rack a place belongs to — its code without the last number: K-12 → K, TB-3 → TB, T-R03-B2 → T-R03-B.
export const rackOf = (code) => String(code).trim().toUpperCase().replace(/[^A-Z0-9]*\d+$/, '') || String(code).trim().toUpperCase();
export const locationMatches = (l, q) => {
    const t = String(q || '').trim().toLowerCase(); if (!t) return true;
    const k = codeKey(t);
    return (!!k && codeKey(l.code).includes(k)) || `${l.code} ${l.name || ''} ${l.home_of || ''}`.toLowerCase().includes(t);
};
