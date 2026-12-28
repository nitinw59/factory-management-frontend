import api from '../../utils/api';

// Version 3.0 quality manager's portal (27 Dec 2026, migration 135) — backend routes/v3/qualityRoutes.js (/api/v3/quality).
export const qualityApi = {
    permissions: () => api.get('/v3/quality/permissions'),
    home: (date) => api.get('/v3/quality/home', { params: { date } }),
    aql: (params) => api.get('/v3/quality/aql', { params }),
    orders: () => api.get('/v3/quality/orders'),
    lots: (orderId) => api.get('/v3/quality/lots', { params: { order_id: orderId } }),
    audits: (params) => api.get('/v3/quality/audits', { params }),
    audit: (id) => api.get(`/v3/quality/audits/${id}`),
    createAudit: (body) => api.post('/v3/quality/audits', body),
    addDefect: (id, body) => api.post(`/v3/quality/audits/${id}/defects`, body),
    removeDefect: (id, defectId) => api.delete(`/v3/quality/audits/${id}/defects/${defectId}`),
    finish: (id, resultNote) => api.post(`/v3/quality/audits/${id}/finish`, { result_note: resultNote }),
    cancel: (id, reason) => api.post(`/v3/quality/audits/${id}/cancel`, { reason }),
    reaudit: (id, body) => api.post(`/v3/quality/audits/${id}/reaudit`, body),
    bulletins: () => api.get('/v3/quality/defect-operations'),
    bulletin: (obId) => api.get(`/v3/quality/defect-operations/${obId}`),
    saveLinks: (obId, links) => api.put(`/v3/quality/defect-operations/${obId}`, { links }),
    copyLinks: (obId, fromObId) => api.put(`/v3/quality/defect-operations/${obId}`, { copy_from_ob_id: fromObId }),
    operators: (params) => api.get('/v3/quality/operators', { params }),
};

export const AUDITOR = { INTERNAL: 'Our QA', BUYER: 'Buyer', THIRD_PARTY: 'Third party' };
export const AQLS = [0.65, 1, 1.5, 2.5, 4, 6.5];
const STATUS_CLS = { OPEN: 'bg-sky-100 text-sky-800', PASSED: 'bg-emerald-100 text-emerald-800', FAILED: 'bg-rose-100 text-rose-800', CANCELLED: 'bg-slate-100 text-slate-500' };
export const AuditStatus = ({ s }) => <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${STATUS_CLS[s] || 'bg-slate-100'}`}>{s ? s[0] + s.slice(1).toLowerCase() : ''}</span>;
export const fmtDateTime = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const todayIst = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
