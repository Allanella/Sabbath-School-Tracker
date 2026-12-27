import api from './api';

const classMemberService = {
  getQuarterSummary: async (quarterId) => {
    const response = await api.get(`/class-members/quarter/${quarterId}/summary`);
    return response?.data ?? response;
  },

  checkNameInQuarter: async (quarterId, memberName, classId = '', excludeMemberId = '') => {
    const params = { member_name: memberName };
    if (classId) params.class_id = classId;
    if (excludeMemberId) params.exclude_member_id = excludeMemberId;
    const response = await api.get(`/class-members/quarter/${quarterId}/check`, { params });
    return response?.data ?? response;
  },

  getByClass: async (classId, quarterId = '') => {
    const response = await api.get(`/class-members/class/${classId}`);
    return response?.data ?? response;
  },

  getAll: async (classId = '', quarterId = '') => {
    const params = {};
    if (classId) params.class_id = classId;
    if (quarterId) params.quarter_id = quarterId;

    const response = await api.get('/class-members', { params });
    return response?.data ?? response;
  },

  create: async (memberData) => {
    const response = await api.post('/class-members', memberData);
    return response?.data ?? response;
  },

  update: async (id, memberData) => {
    const response = await api.put(`/class-members/${id}`, memberData);
    return response?.data ?? response;
  },

  delete: async (id) => {
    const response = await api.delete(`/class-members/${id}`);
    return response?.data ?? response;
  },

  deleteAllByClass: async (classId) => {
    const response = await api.delete(`/class-members/class/${classId}/all`);
    return response?.data ?? response;
  },

  deleteMany: async (memberIds) => {
    const ids = (memberIds || []).filter((id) => id && !String(id).startsWith('temp-'));
    if (!ids.length) return { removedCount: 0 };

    const results = await Promise.allSettled(ids.map((id) => api.delete(`/class-members/${id}`)));
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length) {
      const err = failed[0].reason;
      throw err;
    }
    return { removedCount: ids.length };
  },
};

export default classMemberService;