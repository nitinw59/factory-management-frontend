import api from '../../utils/api';

// Batch shortage requests (30 Dec 2026, migration 140): trims lost, damaged or short after a kit was signed —
// backend routes/v3/trimShortagesRoutes.js (/api/v3/trim-shortages).
export const trimShortagesApi = {
    permissions: () => api.get('/v3/trim-shortages/permissions'),                  // { ready, raise, approve, store }
    list: (params) => api.get('/v3/trim-shortages', { params }),                   // { status, mine, trim_order_id, bom }
    counts: () => api.get('/v3/trim-shortages/counts'),
    batches: (q) => api.get('/v3/trim-shortages/batches', { params: { q } }),      // open batches that were handed trims
    batch: (trimOrderId) => api.get(`/v3/trim-shortages/batches/${trimOrderId}`),  // what it was handed, its lines, its requests
    raise: (data) => api.post('/v3/trim-shortages', data),                         // { trim_order_id, trim_item_id, qty | units, reason, note, production_line_id }
    grant: (id, data) => api.post(`/v3/trim-shortages/${id}/grant`, data),         // { qty | units, note }
    refuse: (id, reason) => api.post(`/v3/trim-shortages/${id}/refuse`, { reason }),
    withdraw: (id, note) => api.post(`/v3/trim-shortages/${id}/withdraw`, { note }),
    bomSeen: (id) => api.post(`/v3/trim-shortages/${id}/bom-seen`),
};
