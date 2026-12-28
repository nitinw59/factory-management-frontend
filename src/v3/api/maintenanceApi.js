import api from '../../utils/api';

// Version 3.0 maintenance and needle policy (6 Dec 2026) — backend routes/v3/maintenanceRoutes.js (/api/v3/maintenance).
export const maintenanceApi = {
    permissions: () => api.get('/v3/maintenance/permissions'),
    lookups: () => api.get('/v3/maintenance/lookups'),
    spareItems: (q) => api.get('/v3/maintenance/spare-items', { params: { q } }),
    operators: (q) => api.get('/v3/maintenance/operators', { params: { q } }),

    machines: (params) => api.get('/v3/maintenance/machines', { params }),
    machine: (id) => api.get(`/v3/maintenance/machines/${id}`),
    machineByCode: (code) => api.get(`/v3/maintenance/machines/scan/${encodeURIComponent(code)}`),
    createMachine: (data) => api.post('/v3/maintenance/machines', data),
    updateMachine: (id, data) => api.put(`/v3/maintenance/machines/${id}`, data),

    // The machine floor map (28 Dec 2026, migration 137)
    floorMap: () => api.get('/v3/maintenance/floor-map'),
    floorAreas: () => api.get('/v3/maintenance/floor/areas'),
    saveFloor: (id, data) => (id ? api.put(`/v3/maintenance/floor/floors/${id}`, data) : api.post('/v3/maintenance/floor/floors', data)),
    saveArea: (id, data) => (id ? api.put(`/v3/maintenance/floor/areas/${id}`, data) : api.post('/v3/maintenance/floor/areas', data)),
    seat: (machineId, data) => api.post(`/v3/maintenance/machines/${machineId}/seat`, data),

    board: () => api.get('/v3/maintenance/board'),
    jobs: (params) => api.get('/v3/maintenance/jobs', { params }),
    floorJobs: () => api.get('/v3/maintenance/floor-jobs'),
    job: (id) => api.get(`/v3/maintenance/jobs/${id}`),
    reportJob: (data) => api.post('/v3/maintenance/jobs', data),
    assign: (id, userId) => api.post(`/v3/maintenance/jobs/${id}/assign`, { user_id: userId }),
    start: (id) => api.post(`/v3/maintenance/jobs/${id}/start`),
    repaired: (id, notes) => api.post(`/v3/maintenance/jobs/${id}/repaired`, { notes }),
    confirm: (id, ok, note) => api.post(`/v3/maintenance/jobs/${id}/confirm`, { ok, note }),
    cancel: (id, reason) => api.post(`/v3/maintenance/jobs/${id}/cancel`, { reason }),
    requestSpare: (id, data) => api.post(`/v3/maintenance/jobs/${id}/spares`, data),
    issueSpare: (id) => api.post(`/v3/maintenance/spares/${id}/issue`),
    acceptSpare: (id) => api.post(`/v3/maintenance/spares/${id}/accept`),
    cancelSpare: (id, reason) => api.post(`/v3/maintenance/spares/${id}/cancel`, { reason }),

    needles: () => api.get('/v3/maintenance/needles'),
    markNeedle: (storeItemId, isNeedle) => api.post('/v3/maintenance/needles/items', { store_item_id: storeItemId, is_needle: isNeedle }),
    exchange: (data) => api.post('/v3/maintenance/needles/exchange', data),
    exchanges: (params) => api.get('/v3/maintenance/needles/exchanges', { params }),
    scrap: (data) => api.post('/v3/maintenance/needles/scrap', data),
    scraps: () => api.get('/v3/maintenance/needles/scraps'),
    postCount: (data) => api.post('/v3/maintenance/needles/counts', data),
    counts: (params) => api.get('/v3/maintenance/needles/counts', { params }),

    brokenNeedles: (params) => api.get('/v3/maintenance/broken-needles', { params }),
    brokenNeedle: (id) => api.get(`/v3/maintenance/broken-needles/${id}`),
    recordBroken: (data) => api.post('/v3/maintenance/broken-needles', data),
    addBundles: (id, codes) => api.post(`/v3/maintenance/broken-needles/${id}/bundles`, { bundle_codes: codes }),
    retry: (id, found, note) => api.post(`/v3/maintenance/broken-needles/${id}/retry`, { found, note }),
    decide: (id, decision, reason) => api.post(`/v3/maintenance/broken-needles/${id}/decide`, { decision, reason }),

    reports: (params) => api.get('/v3/maintenance/reports', { params }),

    // Preventive maintenance (6 Dec 2026, migration 113)
    pmSchedules: () => api.get('/v3/maintenance/pm/schedules'),
    createPmSchedule: (data) => api.post('/v3/maintenance/pm/schedules', data),
    updatePmSchedule: (id, data) => api.put(`/v3/maintenance/pm/schedules/${id}`, data),
    startPmSchedule: (id, startDate) => api.post(`/v3/maintenance/pm/schedules/${id}/start`, { start_date: startDate }),
    pmDue: (params) => api.get('/v3/maintenance/pm/due', { params }),
    pmPlan: (params) => api.get('/v3/maintenance/pm/plan', { params }),
    planPm: (data) => api.post('/v3/maintenance/pm/tasks', data),
    updatePmTask: (id, data) => api.put(`/v3/maintenance/pm/tasks/${id}`, data),
    cancelPmTask: (id, reason) => api.post(`/v3/maintenance/pm/tasks/${id}/cancel`, { reason }),
    pmMine: () => api.get('/v3/maintenance/pm/mine'),
    pmServices: (params) => api.get('/v3/maintenance/pm/services', { params }),
    pmService: (id) => api.get(`/v3/maintenance/pm/services/${id}`),
    startPmService: (data) => api.post('/v3/maintenance/pm/services', data),
    donePmService: (id, data) => api.post(`/v3/maintenance/pm/services/${id}/done`, data),
    cancelPmService: (id, reason) => api.post(`/v3/maintenance/pm/services/${id}/cancel`, { reason }),
};
