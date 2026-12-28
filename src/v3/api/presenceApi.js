import api from '../../utils/api';

// Admin → Users online (28 Dec 2026, migration 136) — backend routes/v3/presenceRoutes.js (/api/v3/presence). Factory admin only.
export const presenceApi = {
    home: (date) => api.get('/v3/presence', { params: { date } }),
};
