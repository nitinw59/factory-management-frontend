import api from '../../utils/api';

// Version 3.0 cutting — backend routes/v3/cuttingRoutes.js (/api/v3/cutting).
export const cuttingApi = {
    permissions: () => api.get('/v3/cutting/permissions'),
    orders: () => api.get('/v3/cutting/orders'),
    // piece numbers through the whole order (1 Jan 2027): { mode: COLOUR | ORDER, reason }
    orderNumbering: (orderId) => api.get(`/v3/cutting/orders/${orderId}/numbering`),
    changeOrderNumbering: (orderId, data) => api.put(`/v3/cutting/orders/${orderId}/numbering`, data),
    orderLine: (lineId) => api.get(`/v3/cutting/order-lines/${lineId}`),
    lineSummary: (lineId) => api.get(`/v3/cutting/order-lines/${lineId}/summary`),
    batches: (params) => api.get('/v3/cutting/batches', { params }),
    batch: (id) => api.get(`/v3/cutting/batches/${id}`),
    create: (data) => api.post('/v3/cutting/batches', data),
    update: (id, data) => api.put(`/v3/cutting/batches/${id}`, data),
    addRolls: (id, rolls) => api.post(`/v3/cutting/batches/${id}/rolls`, { rolls }),
    removeRoll: (id, rollRowId) => api.delete(`/v3/cutting/batches/${id}/rolls/${rollRowId}`),
    // Every roll of the batch in the new order; reason when a cut roll's number / place changes (24 Oct 2026).
    reorderRolls: (id, rollIds, reason) => api.put(`/v3/cutting/batches/${id}/roll-order`, { roll_ids: rollIds, reason }),
    cutRoll: (id, rollRowId, data) => api.post(`/v3/cutting/batches/${id}/rolls/${rollRowId}/cut`, data),
    undoCut: (id, rollRowId, reason) => api.post(`/v3/cutting/batches/${id}/rolls/${rollRowId}/undo-cut`, { reason }),   // a cut entered by mistake
    finalize: (id, data) => api.post(`/v3/cutting/batches/${id}/finalize`, data || {}),
    unfinalizePreview: (id) => api.get(`/v3/cutting/batches/${id}/unfinalize`),
    unfinalize: (id, reason) => api.post(`/v3/cutting/batches/${id}/unfinalize`, { reason }),
    // 24 Oct 2026: bundle barcode labels (BarTender print agent) — cutting manager / store manager print
    bundleLabels: (id) => api.get(`/v3/cutting/batches/${id}/bundle-labels`),
    printBundleLabels: (id, data) => api.post(`/v3/cutting/batches/${id}/bundle-labels/print`, data),   // { bundle_ids | part_ids, printer_id, reprint?, reason? }
    cancelBundleLabelJob: (id, jobId, reason) => api.post(`/v3/cutting/batches/${id}/bundle-labels/jobs/${jobId}/cancel`, { reason }),
    retryBundleLabelJob: (id, jobId, data) => api.post(`/v3/cutting/batches/${id}/bundle-labels/jobs/${jobId}/retry`, data || {}),
    bundleLabelsCsv: (id, partIds, bundleIds) => api.get(`/v3/cutting/batches/${id}/bundle-labels/csv`, { params: { parts: (partIds || []).join(',') || undefined, bundles: (bundleIds || []).join(',') || undefined }, responseType: 'blob' }),
    // End bit labels (28 Oct 2026)
    endBitLabels: (id) => api.get(`/v3/cutting/batches/${id}/end-bit-labels`),
    printEndBitLabels: (id, data) => api.post(`/v3/cutting/batches/${id}/end-bit-labels/print`, data),   // { end_bit_ids, printer_id, reason? }
    cancelEndBitLabelJob: (id, jobId, reason) => api.post(`/v3/cutting/batches/${id}/end-bit-labels/jobs/${jobId}/cancel`, { reason }),
    retryEndBitLabelJob: (id, jobId, data) => api.post(`/v3/cutting/batches/${id}/end-bit-labels/jobs/${jobId}/retry`, data || {}),
    endBitLabelsCsv: (id, ids) => api.get(`/v3/cutting/batches/${id}/end-bit-labels/csv`, { params: { ids: (ids || []).join(',') }, responseType: 'blob' }),
    setPriority: (id, priority, note) => api.put(`/v3/cutting/batches/${id}/priority`, { priority, note }),
    cancel: (id, reason) => api.post(`/v3/cutting/batches/${id}/cancel`, { reason }),
    // fabric end bits (19 Oct 2026, phase 3)
    endBits: (params) => api.get('/v3/cutting/end-bits', { params }),
    endBitsSummary: (status) => api.get('/v3/cutting/end-bits/summary', { params: { status } }),   // by order → fabric × colour (21 Oct 2026)
    endBit: (id) => api.get(`/v3/cutting/end-bits/${id}`),
    replacementRate: () => api.get('/v3/cutting/replacement-rate'),
    writeOffEndBit: (id, reason) => api.post(`/v3/cutting/end-bits/${id}/write-off`, { reason }),
    remeasureEndBit: (id, data) => api.post(`/v3/cutting/end-bits/${id}/remeasure`, data),   // { metres, reason, supervisor_pin? } (31 Oct 2026)
    writeOffSurplus: (orderId, fabricItemId) => api.post(`/v3/cutting/orders/${orderId}/end-bits/write-off-surplus`, { fabric_item_id: fabricItemId }),
    // pocketing / lining (20 Oct 2026)
    pocketing: () => api.get('/v3/cutting/pocketing'),
    pocketingOrder: (orderId) => api.get(`/v3/cutting/pocketing/${orderId}`),
    createLay: (orderId, data) => api.post(`/v3/cutting/pocketing/${orderId}/lays`, data),
    cancelLay: (layId, reason) => api.post(`/v3/cutting/pocketing/lays/${layId}/cancel`, { reason }),
    changePlan: (layId, data) => api.put(`/v3/cutting/pocketing/lays/${layId}/plan`, data),
    recordCut: (layId, data) => api.post(`/v3/cutting/pocketing/lays/${layId}/record`, data),
    dropPlan: (layId, reason) => api.post(`/v3/cutting/pocketing/lays/${layId}/drop`, { reason }),
    writeOffPocketing: (orderId, data) => api.post(`/v3/cutting/pocketing/${orderId}/write-off`, data),
    // pieces of other sizes cover a size's still to cut (14 Dec 2026)
    pocketSizeMove: (orderId, data) => api.post(`/v3/cutting/pocketing/${orderId}/size-moves`, data),
    undoPocketSizeMove: (id, reason) => api.post(`/v3/cutting/pocketing/size-moves/${id}/undo`, { reason }),
    batchPockets: (batchId) => api.get(`/v3/cutting/batches/${batchId}/pockets`),
    handPockets: (batchId) => api.post(`/v3/cutting/batches/${batchId}/pockets`),
    replacePocket: (batchId, data) => api.post(`/v3/cutting/batches/${batchId}/pockets/replace`, data),
    // the cutting planner's portal (11 Dec 2026, migration 118): versions per order line, band, suggest, send → approve
    plannerPermissions: () => api.get('/v3/cutting/planner/permissions'),
    plannerBoard: () => api.get('/v3/cutting/planner/board'),
    plannerSettings: () => api.get('/v3/cutting/planner/settings'),
    savePlannerSettings: (data) => api.put('/v3/cutting/planner/settings', data),   // { end_loss_cm, max_plies, min_plies, max_garments, max_marker_in }
    plannerLine: (lineId) => api.get(`/v3/cutting/planner/lines/${lineId}`),
    approvedLays: (lineId) => api.get(`/v3/cutting/planner/lines/${lineId}/approved-lays`),
    newVersion: (lineId, data) => api.post(`/v3/cutting/planner/lines/${lineId}/versions`, data),   // { copy_from?, name? }
    saveVersion: (id, data) => api.put(`/v3/cutting/planner/versions/${id}`, data),   // { name, under_pct, over_pct, colour_bands, notes, lays, base_updated_at }
    suggestLays: (id, data) => api.post(`/v3/cutting/planner/versions/${id}/suggest`, data),
    fitLays: (id, data) => api.post(`/v3/cutting/planner/versions/${id}/fit`, data),
    versionAction: (id, action, data) => api.post(`/v3/cutting/planner/versions/${id}/${action}`, data || {}),   // submit / withdraw / discard / approve / return / acknowledge
    planSettings: () => api.get('/v3/cutting/plan-settings'),   // { rules: { width_tol_cm } } for Group rolls
    rollGroups: (orderId) => api.get(`/v3/cutting/roll-groups/${orderId}`),
    saveRollGroups: (orderId, rolls) => api.put(`/v3/cutting/roll-groups/${orderId}`, { rolls }),
    // over-cut above the free limit (20 Oct 2026)
    overCuts: (params) => api.get('/v3/cutting/over-cuts', { params }),
    approveOverCut: (batchId, note) => api.post(`/v3/cutting/over-cuts/${batchId}/approve`, { note }),
    refuseOverCut: (batchId, reason) => api.post(`/v3/cutting/over-cuts/${batchId}/refuse`, { reason }),
};
