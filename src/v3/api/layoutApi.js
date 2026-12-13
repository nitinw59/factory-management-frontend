import api from '../../utils/api';

// Operators, ID cards, grade (/api/v3/operators) and the day's line layout (/api/v3/line-layouts) — 28 Nov 2026, migration 97.
export const operatorsApi = {
    permissions: () => api.get('/v3/operators/permissions'),
    list: (params) => api.get('/v3/operators', { params }),
    get: (id) => api.get(`/v3/operators/${id}`),
    byCard: (code) => api.get(`/v3/operators/by-card/${encodeURIComponent(code)}`),
    issue: (employeeIds) => api.post('/v3/operators/cards', { employee_ids: employeeIds }),
    reissue: (id, reason) => api.post(`/v3/operators/${id}/card`, { reason }),
    revoke: (id, reason) => api.post(`/v3/operators/${id}/card/revoke`, { reason }),
    setGrade: (id, grade, notes) => api.put(`/v3/operators/${id}/grade`, { grade, notes }),
};

export const layoutApi = {
    permissions: () => api.get('/v3/line-layouts/permissions'),
    lines: () => api.get('/v3/line-layouts/lines'),
    board: (lineId, date) => api.get('/v3/line-layouts/board', { params: { line_id: lineId, date } }),
    start: (data) => api.post('/v3/line-layouts', data),
    assign: (layoutId, data) => api.post(`/v3/line-layouts/${layoutId}/assign`, data),
    move: (slotId, opId) => api.post(`/v3/line-layouts/slots/${slotId}/move`, { ob_operation_id: opId }),
    end: (slotId) => api.post(`/v3/line-layouts/slots/${slotId}/end`),
};

// Operation claims at the section tablet (/api/v3/claims) — 28 Nov 2026, migration 98.
export const claimsApi = {
    permissions: () => api.get('/v3/claims/permissions'),
    station: (lineId) => api.get('/v3/claims/station', { params: { line_id: lineId } }),
    operation: (data) => api.post('/v3/claims/operation', data),   // an operation card scanned at a workstation (29 Nov 2026)
    worker: (data) => api.post('/v3/claims/worker', data),
    bundles: (params) => api.get('/v3/claims/bundles', { params }),
    preview: (data) => api.post('/v3/claims/preview', data),
    claim: (data) => api.post('/v3/claims', data),
    list: (lineId, date) => api.get('/v3/claims', { params: { line_id: lineId, date } }),
    confirm: (id) => api.post(`/v3/claims/${id}/confirm`),
    void: (id, reason) => api.post(`/v3/claims/${id}/void`, { reason }),
    // the redesigned scan station (2 Dec 2026): operations → operators → bundles done
    lines: () => api.get('/v3/claims/lines'),   // the line picker (2 Dec 2026)
    board: (lineId) => api.get('/v3/claims/board', { params: { line_id: lineId } }),
    work: (lineId, obOperationId) => api.get('/v3/claims/work', { params: { line_id: lineId, ob_operation_id: obOperationId } }),
    done: (lineId, obOperationId, employeeId) => api.get('/v3/claims/done', { params: { line_id: lineId, ob_operation_id: obOperationId, employee_id: employeeId } }),
    undo: (id) => api.post(`/v3/claims/${id}/undo`),
    operators: (lineId) => api.get('/v3/claims/operators', { params: { line_id: lineId } }),   // the operator list to pick from
};

// Lost time on a line (/api/v3/lost-time) and operator / line efficiency, the hourly board (/api/v3/efficiency) — 30 Nov 2026, migration 99.
export const lostTimeApi = {
    permissions: () => api.get('/v3/lost-time/permissions'),
    list: (lineId, date) => api.get('/v3/lost-time', { params: { line_id: lineId, date } }),
    create: (data) => api.post('/v3/lost-time', data),
    stop: (id, at) => api.post(`/v3/lost-time/${id}/stop`, at ? { at } : {}),
    void: (id, reason) => api.post(`/v3/lost-time/${id}/void`, { reason }),
};
export const efficiencyApi = {
    lines: () => api.get('/v3/efficiency/lines'),
    day: (lineId, date) => api.get('/v3/efficiency/day', { params: { line_id: lineId, date } }),
    month: (month, lineId) => api.get('/v3/efficiency/month', { params: { month, line_id: lineId || undefined } }),
};
// Production dashboard over the scan claims (13 Dec 2026, no migration): any date range, drill-down by dimension, the claims.
export const productionDashboardApi = {
    permissions: () => api.get('/v3/production-dashboard/permissions'),
    summary: (params) => api.get('/v3/production-dashboard/summary', { params }),
    claims: (params) => api.get('/v3/production-dashboard/claims', { params }),
};
