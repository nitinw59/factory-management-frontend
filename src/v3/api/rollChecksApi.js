import api from '../../utils/api';

// Version 3.0 roll checks — shade band and measured width per roll, and the cutting planner's requests for them
// (backend routes/v3/rollCheckRoutes.js, /api/v3/roll-checks; 11 Dec 2026, migration 122).
export const rollChecksApi = {
    permissions: () => api.get('/v3/roll-checks/permissions'),
    list: (params) => api.get('/v3/roll-checks', { params }),   // { side: STORE | CUTTING, status: OPEN | DONE | CANCELLED | ALL }
    get: (id) => api.get(`/v3/roll-checks/${id}`),
    create: (data) => api.post('/v3/roll-checks', data),         // { order_line_id, rolls: [roll id], note }
    cancel: (id, reason) => api.post(`/v3/roll-checks/${id}/cancel`, { reason }),
    // [{ fabric_roll_id, shade_group?, measured_width?, width_unit?, notes? }] — a field left out keeps the roll's value
    saveRolls: (rolls, orderId) => api.put('/v3/roll-checks/rolls', { rolls, order_id: orderId || undefined }),
};
