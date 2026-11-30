import api from '../../utils/api';

// Industrial engineering (28 Nov 2026, migration 96) — backend routes/v3/ieRoutes.js (/api/v3/ie):
// Operation Bulletins per style, machine types, the rate per SAM minute.
export const ieApi = {
    permissions: () => api.get('/v3/ie/permissions'),
    settings: () => api.get('/v3/ie/settings'),
    saveSettings: (data) => api.put('/v3/ie/settings', data),
    machineTypes: () => api.get('/v3/ie/machine-types'),
    createMachineType: (data) => api.post('/v3/ie/machine-types', data),
    updateMachineType: (id, data) => api.put(`/v3/ie/machine-types/${id}`, data),
    styles: () => api.get('/v3/ie/styles'),
    styleSetup: (id) => api.get(`/v3/ie/styles/${id}/setup`),   // the Excel template's lists
    bulletins: (params) => api.get('/v3/ie/bulletins', { params }),
    bulletin: (id) => api.get(`/v3/ie/bulletins/${id}`),
    create: (data) => api.post('/v3/ie/bulletins', data),
    save: (id, data) => api.put(`/v3/ie/bulletins/${id}`, data),
    remove: (id) => api.delete(`/v3/ie/bulletins/${id}`),
    importSheet: (id, data) => api.post(`/v3/ie/bulletins/${id}/import`, data),
    submit: (id) => api.post(`/v3/ie/bulletins/${id}/submit`),
    withdraw: (id) => api.post(`/v3/ie/bulletins/${id}/withdraw`),
    approve: (id) => api.post(`/v3/ie/bulletins/${id}/approve`),
    reject: (id, reason) => api.post(`/v3/ie/bulletins/${id}/reject`, { reason }),
    // operation QR labels on the label printer (1 Dec 2026, migration 103)
    opLabels: (id) => api.get(`/v3/ie/bulletins/${id}/operation-labels`),
    printOpLabels: (id, data) => api.post(`/v3/ie/bulletins/${id}/operation-labels/print`, data),   // { operation_ids, printer_id, reason? }
    cancelOpLabelJob: (id, jobId, reason) => api.post(`/v3/ie/bulletins/${id}/operation-labels/jobs/${jobId}/cancel`, { reason }),
    retryOpLabelJob: (id, jobId, printerId) => api.post(`/v3/ie/bulletins/${id}/operation-labels/jobs/${jobId}/retry`, { printer_id: printerId }),
    opLabelsCsv: (id) => api.get(`/v3/ie/bulletins/${id}/operation-labels/csv`, { responseType: 'blob' }),
};
