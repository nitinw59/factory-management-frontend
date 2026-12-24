import api from '../../utils/api';

// Version 3.0 reconciliations (20 Oct 2026, phase 6) — backend routes/v3/reconciliationRoutes.js (/api/v3/reconciliations).
export const reconciliationsApi = {
    permissions: () => api.get('/v3/reconciliations/permissions'),
    list: (params) => api.get('/v3/reconciliations', { params }),
    candidates: (kind) => api.get('/v3/reconciliations/candidates', { params: { kind } }),
    get: (id) => api.get(`/v3/reconciliations/${id}`),
    detail: (id) => api.get(`/v3/reconciliations/${id}/detail`),   // the rows behind each figure (31 Oct 2026)
    generate: (data) => api.post('/v3/reconciliations/generate', data),   // { kind, order_id | batch_id + stage_type_id | kit_id }
    approve: (id, note) => api.post(`/v3/reconciliations/${id}/approve`, { note }),
    sendBack: (id, reason) => api.post(`/v3/reconciliations/${id}/send-back`, { reason }),
    acknowledge: (id, data) => api.post(`/v3/reconciliations/${id}/acknowledge`, data),   // { note?, approve? }
    trimOrders: () => api.get('/v3/reconciliations/trim-orders'),                       // trims by sales order (1 Dec 2026)
    orderTrims: (orderId, assume) => api.get(`/v3/reconciliations/orders/${orderId}/trims`, { params: { assume: assume ? 1 : undefined } }),   // assume: kits not handed in 3.0 counted as handed in full
    materialOrders: () => api.get('/v3/reconciliations/material-orders'),   // sales order reconciliation: fabric + trims (2 Dec 2026)
    orderMaterial: (orderId, assume) => api.get(`/v3/reconciliations/orders/${orderId}/material`, { params: { assume: assume ? 1 : undefined } }),
    orderMaterialDetail: (orderId, assume) => api.get(`/v3/reconciliations/orders/${orderId}/material/detail`, { params: { assume: assume ? 1 : undefined } }),   // rows behind every figure + investigation
    // the order's material cost approved as at a moment (23 Dec 2026, migration 132)
    orderApprovals: (orderId) => api.get(`/v3/reconciliations/orders/${orderId}/approvals`),
    orderApproval: (orderId, id) => api.get(`/v3/reconciliations/orders/${orderId}/approvals/${id}`),   // { approval, material, detail }
    approveOrder: (orderId, data) => api.post(`/v3/reconciliations/orders/${orderId}/approve`, data),   // { fingerprint, assume, note }
    withdrawOrderApproval: (orderId, id, reason) => api.post(`/v3/reconciliations/orders/${orderId}/approvals/${id}/withdraw`, { reason }),
};
