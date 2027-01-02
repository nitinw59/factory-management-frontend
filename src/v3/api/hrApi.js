import api from '../../utils/api';

// HR phase A (/api/v3/hr) — the absentee desk, missed-punch fixes, new joiners, the exit register (30 Nov 2026, migration 100).
export const hrApi = {
    permissions: () => api.get('/v3/hr/permissions'),
    lists: () => api.get('/v3/hr/lists'),
    settings: () => api.get('/v3/hr/settings'),
    saveSettings: (data) => api.put('/v3/hr/settings', data),
    attendanceNow: () => api.get('/v3/hr/attendance-now'),   // HR home: present / on the roll (3 Jan 2027)
    absentees: (date) => api.get('/v3/hr/absentees', { params: { date } }),
    call: (data) => api.post('/v3/hr/calls', data),
    carry: (callId, data) => api.post(`/v3/hr/calls/${callId}/carry`, data),   // { date, skip: true } | { skip: false }
    absenceReport: (from, to) => api.get('/v3/hr/absence-report', { params: { from, to } }),
    missed: (date) => api.get('/v3/hr/missed-punches', { params: { date } }),
    fixes: (params) => api.get('/v3/hr/punch-fixes', { params }),
    requestFix: (data) => api.post('/v3/hr/punch-fixes', data),
    decideFix: (id, approve, note) => api.post(`/v3/hr/punch-fixes/${id}/decide`, { approve, note }),
    enteredFix: (id) => api.post(`/v3/hr/punch-fixes/${id}/entered`),
    joiners: (days) => api.get('/v3/hr/joiners', { params: { days } }),
    checkin: (data) => api.post('/v3/hr/checkins', data),
    search: (search, all) => api.get('/v3/hr/people', { params: { search, all: all ? '1' : undefined } }),
    person: (id) => api.get(`/v3/hr/people/${id}`),
    saveProfile: (id, data) => api.put(`/v3/hr/people/${id}/profile`, data),
    exits: (params) => api.get('/v3/hr/exits', { params }),
    recordExit: (data) => api.post('/v3/hr/exits', data),
    updateExit: (id, data) => api.put(`/v3/hr/exits/${id}`, data),
    voidExit: (id, reason) => api.post(`/v3/hr/exits/${id}/void`, { reason }),
};

// The HR portal moved from 2.0 (/api/v3/hr-data) — imports with preview, shifts, the day's attendance, the directory (30 Nov 2026, migration 101).
const form = (file, fields = {}) => { const fd = new FormData(); fd.append('file', file); Object.entries(fields).forEach(([k, v]) => v != null && fd.append(k, String(v))); return fd; };
export const hrDataApi = {
    permissions: () => api.get('/v3/hr-data/permissions'),
    imports: () => api.get('/v3/hr-data/imports'),
    importEmployees: (file, fields) => api.post('/v3/hr-data/import/employees', form(file, fields)),
    importAttendance: (file, fields) => api.post('/v3/hr-data/import/attendance', form(file, fields)),
    importAssignments: (file, fields) => api.post('/v3/hr-data/import/shift-assignments', form(file, fields)),
    shifts: () => api.get('/v3/hr-data/shifts'),
    saveShift: (id, data) => (id ? api.put(`/v3/hr-data/shifts/${id}`, data) : api.post('/v3/hr-data/shifts', data)),
    pasteShifts: (text, apply) => api.post('/v3/hr-data/shifts/paste', { text, apply: apply ? 1 : undefined }),
    assign: (data) => api.put('/v3/hr-data/assign', data),
    attendance: (date) => api.get('/v3/hr-data/attendance', { params: { date } }),
    attendanceRegister: (month) => api.get('/v3/hr-data/attendance/register', { params: { month } }),   // the month: everyone × every day (29 Dec 2026)
    attendanceOutPending: (days) => api.get('/v3/hr-data/attendance/out-pending', { params: { days } }),   // days to import again: punch-outs not in yet (29 Dec 2026)
    employees: (status) => api.get('/v3/hr-data/employees', { params: { status } }),
};
