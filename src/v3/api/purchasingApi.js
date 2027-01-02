import api from '../../utils/api';

// Version 3.0 purchasing — backend routes/v3/purchasingRoutes.js (/api/v3/purchasing).
export const purchasingApi = {
    permissions: () => api.get('/v3/purchasing/permissions'),
    states: () => api.get('/v3/purchasing/states'),

    suppliers: (params) => api.get('/v3/purchasing/suppliers', { params }),
    createSupplier: (data) => api.post('/v3/purchasing/suppliers', data),
    updateSupplier: (id, data) => api.put(`/v3/purchasing/suppliers/${id}`, data),

    openRequisitionLines: () => api.get('/v3/purchasing/requisition-lines'),
    requisitionNotices: (params) => api.get('/v3/purchasing/requisition-notices', { params }),
    bomDrops: (params) => api.get('/v3/purchasing/bom-drops', { params }),   // PO lines an order's BOM no longer needs (16 Dec 2026)   // DTM changes to requisitions with purchasing (15 Dec 2026)
    noteRequisitionNotices: (ids) => api.post('/v3/purchasing/requisition-notices/note', { ids }),
    orders: (params) => api.get('/v3/purchasing/purchase-orders', { params }),
    order: (id) => api.get(`/v3/purchasing/purchase-orders/${id}`),
    dtmCandidates: (params) => api.get('/v3/purchasing/dtm-candidates', { params }),   // existing items a typed DTM code may mean
    trimDetails: (params) => api.get('/v3/purchasing/trim-details', { params }),
    poPricing: (params) => api.get('/v3/purchasing/po-pricing', { params }),   // New PO: rates, last rates, suggested suppliers, approval limit (8 Dec 2026)   // last supplier code, DTM garment colours (3 Nov 2026)
    createOrder: (data) => api.post('/v3/purchasing/purchase-orders', data),
    updateOrder: (id, data) => api.put(`/v3/purchasing/purchase-orders/${id}`, data),
    addLines: (id, lines, reason, direct) => api.post(`/v3/purchasing/purchase-orders/${id}/lines`, { lines, reason, direct }),
    items: (params) => api.get('/v3/purchasing/items', { params }),   // fabric / trim / store items for a line with no requisition
    changeLineItem: (id, lineId) => api.post(`/v3/purchasing/purchase-orders/${id}/lines/${lineId}/change-item`),   // a matched DTM line goes back to waiting
    updateLine: (id, lineId, data) => api.put(`/v3/purchasing/purchase-orders/${id}/lines/${lineId}`, data),
    lineRates: (id, lines, reason) => api.put(`/v3/purchasing/purchase-orders/${id}/line-rates`, { lines, reason }),   // several lines' rate / GST
    removeLine: (id, lineId, reason) => api.delete(`/v3/purchasing/purchase-orders/${id}/lines/${lineId}`, { data: reason ? { reason } : undefined }),
    // new_delivery_date: replaces every delivery date on the PO that has already passed (1 Jan 2027)
    issue: (id, body) => api.post(`/v3/purchasing/purchase-orders/${id}/issue`, body),
    sendForApproval: (id, body) => api.post(`/v3/purchasing/purchase-orders/${id}/send`, body),
    recall: (id) => api.post(`/v3/purchasing/purchase-orders/${id}/recall`),
    approve: (id, body) => api.post(`/v3/purchasing/purchase-orders/${id}/approve`, body),
    reject: (id, reason) => api.post(`/v3/purchasing/purchase-orders/${id}/reject`, { reason }),
    cancel: (id, reason) => api.post(`/v3/purchasing/purchase-orders/${id}/cancel`, { reason }),
    shortCloseLine: (id, lineId, reason, rest) => api.post(`/v3/purchasing/purchase-orders/${id}/lines/${lineId}/short-close`, { reason, rest }),   // rest: CLOSE | REORDER
    keepExtra: (id, lineId, reason) => api.post(`/v3/purchasing/purchase-orders/${id}/lines/${lineId}/keep-extra`, { reason }),
    undoKeepExtra: (id, lineId) => api.delete(`/v3/purchasing/purchase-orders/${id}/lines/${lineId}/keep-extra`),
    shortClose: (id, reason) => api.post(`/v3/purchasing/purchase-orders/${id}/short-close`, { reason }),

    // Deliveries (2 Jan 2027, migration 145): what suppliers still owe, passed dates, the store's questions — no prices
    deliveries: () => api.get('/v3/purchasing/deliveries'),
    deliveryDate: (line_ids, date, reason) => api.post('/v3/purchasing/deliveries/date', { line_ids, date, reason }),
    deliveryAsk: (line_ids, note) => api.post('/v3/purchasing/deliveries/ask', { line_ids, note }),
    deliveryAnswer: (askId, answer) => api.post(`/v3/purchasing/deliveries/asks/${askId}/answer`, { answer }),
    deliveryPopup: () => api.get('/v3/purchasing/deliveries/popup'),
    deliveryPopupSeen: (at) => api.post('/v3/purchasing/deliveries/popup/seen', { at }),

    // Goods receipt (GRN) — only against issued POs
    receivablePos: (params) => api.get('/v3/purchasing/receiving/pos', { params }),
    receivingView: (poId) => api.get(`/v3/purchasing/receiving/pos/${poId}`),
    challanCheck: (poId, no) => api.get(`/v3/purchasing/receiving/pos/${poId}/challan`, { params: { no } }),
    createGrn: (data) => api.post('/v3/purchasing/grns', data),
    // Direct purchase of spares / general items (25 Oct 2026): the PO is made from the bill. With a bill file → multipart.
    directSetup: () => api.get('/v3/purchasing/direct-purchases/setup'),
    createDirect: (data, file) => {
        if (!file) return api.post('/v3/purchasing/direct-purchases', data);
        const fd = new FormData(); fd.append('data', JSON.stringify(data)); fd.append('file', file);
        return api.post('/v3/purchasing/direct-purchases', fd);
    },
    grns: (params) => api.get('/v3/purchasing/grns', { params }),
    grn: (id) => api.get(`/v3/purchasing/grns/${id}`),
    grnAction: (id, action, reason) => api.post(`/v3/purchasing/grns/${id}/${action}`, reason ? { reason } : undefined),
    uploadGrnDocument: (id, file) => { const fd = new FormData(); fd.append('file', file); return api.post(`/v3/purchasing/grns/${id}/documents`, fd); },
    // Returns to supplier (from an approved GRN)
    returnable: (grnId) => api.get(`/v3/purchasing/grns/${grnId}/returnable`),
    returnNotes: (params) => api.get('/v3/purchasing/return-notes', { params }),
    returnNote: (id) => api.get(`/v3/purchasing/return-notes/${id}`),
    createReturnNote: (data) => api.post('/v3/purchasing/return-notes', data),

    // Supplier invoices (three-way match)
    billable: (supplierId) => api.get('/v3/purchasing/invoices/billable', { params: { supplier_id: supplierId } }),
    waitingInvoices: (params) => api.get('/v3/purchasing/invoices/waiting', { params }),   // GRNs waiting for a supplier invoice
    waitingApproval: (params) => api.get('/v3/purchasing/invoices/waiting-approval', { params }),   // GRNs waiting for approval — not billable yet
    orderTrail: (id) => api.get(`/v3/purchasing/purchase-orders/${id}/trail`),   // PO → GRNs → invoices → where it went
    checkInvoice: (data) => api.post('/v3/purchasing/invoices/check', data),
    invoices: (params) => api.get('/v3/purchasing/invoices', { params }),
    invoice: (id) => api.get(`/v3/purchasing/invoices/${id}`),
    createInvoice: (data, file) => { const fd = new FormData(); fd.append('payload', JSON.stringify(data)); if (file) fd.append('file', file); return api.post('/v3/purchasing/invoices', fd); },
    updateInvoice: (id, data, file) => { const fd = new FormData(); fd.append('payload', JSON.stringify(data)); if (file) fd.append('file', file); return api.put(`/v3/purchasing/invoices/${id}`, fd); },
    invoiceAction: (id, action, data) => api.post(`/v3/purchasing/invoices/${id}/${action}`, data),   // submit, approve, hold, release, send-back
    debitNotes: (params) => api.get('/v3/purchasing/debit-notes', { params }),
    debitNotesToRaise: () => api.get('/v3/purchasing/debit-notes/to-raise'),
    debitNote: (id) => api.get(`/v3/purchasing/debit-notes/${id}`),
    createDebitNote: (data) => api.post('/v3/purchasing/debit-notes', data),
    debitNoteAction: (id, action, data) => api.post(`/v3/purchasing/debit-notes/${id}/${action}`, data),   // approve, cancel
    cancelInvoice: (id, reason) => api.post(`/v3/purchasing/invoices/${id}/cancel`, { reason }),
    uploadInvoiceDocument: (id, file) => { const fd = new FormData(); fd.append('file', file); return api.post(`/v3/purchasing/invoices/${id}/documents`, fd); },

    report: (name, params) => api.get(`/v3/purchasing/reports/${name}`, { params }),

    settings: () => api.get('/v3/purchasing/settings'),
    saveSettings: (data) => api.put('/v3/purchasing/settings', data),

    uploadDocument: (id, file, displayName) => {
        const fd = new FormData();
        fd.append('file', file);
        if (displayName) fd.append('display_name', displayName);
        return api.post(`/v3/purchasing/purchase-orders/${id}/documents`, fd);
    },
};
