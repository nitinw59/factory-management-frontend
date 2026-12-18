import api from '../../utils/api';

// Version 3.0 fabric issue to cutting — backend routes/v3/materialIssueRoutes.js (/api/v3/material-issue).
export const materialIssueApi = {
    permissions: () => api.get('/v3/material-issue/permissions'),
    orders: () => api.get('/v3/material-issue/orders'),
    order: (orderId) => api.get(`/v3/material-issue/orders/${orderId}`),
    issues: (params) => api.get('/v3/material-issue/issues', { params }),
    issuesByOrder: (params) => api.get('/v3/material-issue/issues/by-order', { params }),
    issue: (id) => api.get(`/v3/material-issue/issues/${id}`),
    report: () => api.get('/v3/material-issue/report'),
    create: (data) => api.post('/v3/material-issue/issues', data),
    update: (id, data) => api.put(`/v3/material-issue/issues/${id}`, data),
    submit: (id, data) => api.post(`/v3/material-issue/issues/${id}/submit`, data),
    removeRolls: (id, rollIds, reason) => api.post(`/v3/material-issue/issues/${id}/remove-rolls`, { roll_ids: rollIds, reason }),   // off a draft (18 Dec 2026)
    recall: (id) => api.post(`/v3/material-issue/issues/${id}/recall`, {}),
    cancel: (id, reason) => api.post(`/v3/material-issue/issues/${id}/cancel`, { reason }),
    receive: (id, data) => api.post(`/v3/material-issue/issues/${id}/receive`, data),
    saveReceiveDraft: (id, rolls) => api.put(`/v3/material-issue/issues/${id}/receive-draft`, { rolls }),   // the checking so far (17 Dec 2026)
    refusedRolls: (params) => api.get('/v3/material-issue/refused-rolls', { params }),
    // Cutting picks from the slips in visits (17 Dec 2026, migration 130): orders to receive, one order, the picking saved as it goes,
    // a pickup (the hand-over), a ping to the fabric store on the order chat, closing a slip with rolls left in the store.
    receiveOrders: () => api.get('/v3/material-issue/receive-orders'),
    receiveOrder: (orderId) => api.get(`/v3/material-issue/receive-orders/${orderId}`),
    savePicks: (orderId, rollIds, issueId) => api.put(`/v3/material-issue/receive-orders/${orderId}/picks`, { roll_ids: rollIds, issue_id: issueId || undefined }),
    pingStore: (orderId) => api.post(`/v3/material-issue/receive-orders/${orderId}/ping`, {}),
    pickup: (data) => api.post('/v3/material-issue/pickups', data),
    getPickup: (id) => api.get(`/v3/material-issue/pickups/${id}`),
    closeSlip: (id, reason) => api.post(`/v3/material-issue/issues/${id}/close`, { reason }),
    returnMaterial: (id, data) => api.post(`/v3/material-issue/issues/${id}/returns`, data),
};
