import api from '../../utils/api';

// Version 3.0 masters — backend routes/v3/mastersRoutes.js (/api/v3/masters).
const base = '/v3/masters';

export const mastersApi = {
    permissions: () => api.get(`${base}/permissions`),

    toneGroups: () => api.get(`${base}/tone-groups`),
    createToneGroup: (data) => api.post(`${base}/tone-groups`, data),
    updateToneGroup: (id, data) => api.put(`${base}/tone-groups/${id}`, data),

    garmentColours: (params) => api.get(`${base}/garment-colours`, { params }),
    createGarmentColour: (data) => api.post(`${base}/garment-colours`, data),
    updateGarmentColour: (id, data) => api.put(`${base}/garment-colours/${id}`, data),
    setGarmentColourTone: (id, toneGroupId) => api.put(`${base}/garment-colours/${id}/tone`, { tone_group_id: toneGroupId }),

    trimTypes: () => api.get(`${base}/trim-types`),
    createTrimType: (data) => api.post(`${base}/trim-types`, data),
    updateTrimType: (id, data) => api.put(`${base}/trim-types/${id}`, data),

    trimItems: (params) => api.get(`${base}/trim-items`, { params }),
    // standard rates of trim items (1 Dec 2026, migration 105) — the price roles only
    trimRates: (params) => api.get(`${base}/trim-rates`, { params }),
    // Setup → GST (8 Dec 2026, migration 116): the rates every GST dropdown offers, the suggestion per item, the fill-in list
    gstPermissions: () => api.get(`${base}/gst/permissions`),
    gstRates: () => api.get(`${base}/gst-rates`),
    saveGstRates: (rates) => api.put(`${base}/gst-rates`, { rates }),          // [{ rate, label, is_active, sort_no }] — never drop one
    gstSuggestions: (keys) => api.get(`${base}/gst-suggestions`, { params: { items: keys.join(',') } }),   // ['TRIM:12', 'FABRIC:3']
    gstMissing: () => api.get(`${base}/gst-missing`),
    gstFill: (items) => api.post(`${base}/gst-fill`, { items }),               // [{ key, gst_pct }]
    // Setup → Department lines (2 Dec 2026, migration 107): HR department → production line + section
    departmentLines: () => api.get(`${base}/department-lines`),
    saveDepartmentLines: (data) => api.put(`${base}/department-lines`, data),   // { rows: [{ department_id, line_id | null, section, note }] }
    saveTrimRate: (id, data) => api.put(`${base}/trim-rates/${id}`, data),           // { standard_rate (null clears), note? }
    importTrimRates: (data) => api.post(`${base}/trim-rates/import`, data),           // { rows: [{ item_id, standard_rate, row }], note?, apply }
    trimRateLog: (id) => api.get(`${base}/trim-rates/${id}/log`),
    createTrimItem: (data) => api.post(`${base}/trim-items`, data),
    updateTrimItem: (id, data) => api.put(`${base}/trim-items/${id}`, data),
    syncTrimStandIns: (id) => api.post(`${base}/trim-items/${id}/sync-stand-ins`),   // DTM placeholders take the quality's unit, GST, HSN (8 Dec 2026)
    trimItemLedger: (id) => api.get(`${base}/trim-items/${id}/ledger`),
    // Size families (5 Dec 2026, migration 110): one item on the BOM, its item per size on the order.
    sizeFamily: (id) => api.get(`${base}/trim-items/${id}/size-family`),
    saveSizeFamily: (id, data) => api.put(`${base}/trim-items/${id}/size-family`, data),   // { is_size_family, links: [{ size_id, trim_item_id }], create: [{ size_id, code, description }], reason }
    // Trim item requests (27 Oct 2026): store / purchase manager ask, merchandiser / factory admin approve.
    trimItemRequests: () => api.get(`${base}/trim-item-requests`),
    requestTrimItem: (data) => api.post(`${base}/trim-item-requests`, data),
    trimItemRequestAction: (id, action, reason) => api.post(`${base}/trim-item-requests/${id}/${action}`, reason ? { reason } : undefined),

    postOpeningStock: (lines, note) => api.post(`${base}/trim-stock/opening`, { lines, note }),
    postAdjustment: (data) => api.post(`${base}/trim-stock/adjustment`, data),

    fabricItems: (params) => api.get(`${base}/fabric-items`, { params }),
    createFabricItem: (data) => api.post(`${base}/fabric-items`, data),
    updateFabricItem: (id, data) => api.put(`${base}/fabric-items/${id}`, data),
    fabricStock: (params) => api.get(`${base}/fabric-stock`, { params }),
    fabricRolls: (params) => api.get(`${base}/fabric-rolls`, { params }),
    postOpeningRolls: (rolls, note) => api.post(`${base}/fabric-rolls/opening`, { rolls, note }),
    adjustRoll: (id, data) => api.post(`${base}/fabric-rolls/${id}/adjustment`, data),
    correctRoll: (id, data) => api.patch(`${base}/fabric-rolls/${id}/details`, data),
    rollLedger: (id) => api.get(`${base}/fabric-rolls/${id}/ledger`),
};

export const apiError = (err, fallback = 'Something went wrong.') =>
    err?.response?.data?.error || err?.response?.data?.message || fallback;
