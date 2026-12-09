const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api').replace(/\/+$/, '');

const getAccessToken = () => localStorage.getItem('classSpaceAccessToken');
const getRefreshToken = () => localStorage.getItem('classSpaceRefreshToken');

const saveSession = (session) => {
  if (session?.accessToken) {
    localStorage.setItem('classSpaceAccessToken', session.accessToken);
  }
  if (session?.refreshToken) {
    localStorage.setItem('classSpaceRefreshToken', session.refreshToken);
  }
  if (session?.user) {
    localStorage.setItem('classSpaceUserRole', session.user.role);
    localStorage.setItem('classSpaceUserName', session.user.name);
    localStorage.setItem('classSpaceUserEmail', session.user.email);
  }
};

const clearSession = () => {
  localStorage.removeItem('classSpaceAccessToken');
  localStorage.removeItem('classSpaceRefreshToken');
  localStorage.removeItem('classSpaceUserRole');
  localStorage.removeItem('classSpaceUserName');
  localStorage.removeItem('classSpaceUserEmail');
};

const notifyUnauthorized = () => {
  clearSession();
  window.dispatchEvent(new Event('classspace:unauthorized'));
};

let refreshInFlight = null;

const tryRefreshSession = async () => {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = await res.json().catch(() => null);
        if (!data?.accessToken) return false;
        saveSession(data);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }

  return refreshInFlight;
};

const request = async (path, options = {}, allowRetry = true) => {
  const headers = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };

  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('Brak połączenia z serwerem API. Upewnij się, że backend jest uruchomiony.');
  }

  const isAuthPath =
    path.startsWith('/auth/login') ||
    path.startsWith('/auth/register') ||
    path.startsWith('/auth/refresh');

  if (response.status === 401 && allowRetry && !isAuthPath) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return request(path, options, false);
    }
    notifyUnauthorized();
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = Array.isArray(data?.message)
      ? data.message.join(' ')
      : data?.message || `Błąd serwera (${response.status})`;
    throw new Error(message);
  }

  return data;
};

export const ApiService = {
  clearSession,

  loginUser: async (email, password) => {
    const session = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    saveSession(session);
    return session.user;
  },

  registerUser: async (name, email, password) => {
    const session = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    saveSession(session);
    return session.user;
  },

  logout: async () => {
    try {
      await request('/auth/logout', { method: 'POST' }, false);
    } catch {
      // Ignoruj błąd sieci przy wylogowaniu
    } finally {
      clearSession();
    }
  },

  logoutAll: async () => {
    try {
      await request('/auth/logout-all', { method: 'POST' }, false);
    } catch {
      // Ignoruj błąd sieci przy wylogowaniu
    } finally {
      clearSession();
    }
  },

  fetchMe: async () => {
    const user = await request('/auth/me');
    if (user?.role) {
      localStorage.setItem('classSpaceUserRole', user.role);
      localStorage.setItem('classSpaceUserName', user.name);
      localStorage.setItem('classSpaceUserEmail', user.email);
    }
    return user;
  },

  requestPasswordReset: (email) =>
    request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token, newPassword) =>
    request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  getSsoConfig: () => request('/auth/sso/config'),

  exchangeSsoCode: async (code, redirectUri) => {
    const session = await request('/auth/sso/exchange', {
      method: 'POST',
      body: JSON.stringify({ code, ...(redirectUri ? { redirectUri } : {}) }),
    });
    saveSession(session);
    return session.user;
  },

  fetchAvailableRooms: (targetDate, targetStartTime, targetEndTime, filters = {}) => {
    const params = new URLSearchParams({
      date: targetDate,
      startTime: targetStartTime,
      endTime: targetEndTime,
    });
    if (filters.floor !== null && filters.floor !== undefined) {
      params.set('floor', String(filters.floor));
    }
    if (filters.minCapacity) {
      params.set('minCapacity', String(filters.minCapacity));
    }
    if (filters.needsProjector) {
      params.set('needsProjector', 'true');
    }
    if (filters.type) {
      params.set('type', filters.type);
    }
    if (filters.equipment) {
      params.set('equipment', filters.equipment);
    }
    return request(`/rooms/available?${params.toString()}`);
  },

  fetchRoomSchedule: (roomId, date) =>
    request(`/rooms/${encodeURIComponent(roomId)}/schedule?date=${encodeURIComponent(date)}`),

  subscribeToRooms: (onRoomsUpdatedCallback) => {
    let active = true;

    const loadRooms = async () => {
      try {
        const date = new Date().toLocaleDateString('en-CA');
        const rooms = await request(`/rooms?date=${date}`);
        if (active) {
          onRoomsUpdatedCallback(rooms);
        }
      } catch (error) {
        console.error('Błąd synchronizacji sal:', error);
      }
    };

    void loadRooms();
    const interval = setInterval(loadRooms, 8000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  },

  parseRoomPrompt: (prompt, context = {}) =>
    request('/ai/parse', {
      method: 'POST',
      body: JSON.stringify({ prompt, ...context }),
    }),

  bookRoom: (roomId, date, subject, startTime, endTime) =>
    request('/reservations', {
      method: 'POST',
      body: JSON.stringify({ roomId, date, subject, startTime, endTime }),
    }),

  fetchMyReservations: (scope = 'ALL') =>
    request(`/reservations/mine?scope=${encodeURIComponent(scope)}`),

  cancelRoom: (reservationId, reason) =>
    request(`/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'DELETE',
      body: JSON.stringify(reason ? { reason } : {}),
    }),

  downloadReservationIcs: async (reservationId, fallbackName = 'rezerwacja.ics') => {
    const fetchFile = () => {
      const token = getAccessToken();
      return fetch(
        `${API_URL}/reservations/${encodeURIComponent(reservationId)}/ics`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
    };

    let response = await fetchFile();
    if (response.status === 401) {
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        response = await fetchFile();
      } else {
        notifyUnauthorized();
      }
    }

    if (!response.ok) {
      throw new Error('Nie udało się wygenerować pliku kalendarza (.ics).');
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  fetchIssues: (status = 'ALL') =>
    request(`/issues?status=${encodeURIComponent(status)}`),

  reportIssue: (roomId, description) =>
    request('/issues', {
      method: 'POST',
      body: JSON.stringify({ roomId, description }),
    }),

  updateIssueStatus: (issueId, status) =>
    request(`/issues/${encodeURIComponent(issueId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  resolveIssue: (issueId, resolution) =>
    request(`/issues/${encodeURIComponent(issueId)}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify({ resolution }),
    }),

  fetchAdminOverview: () => request('/admin/overview'),

  fetchAdminUsers: () => request('/admin/users'),

  updateAdminUser: (userId, payload) =>
    request(`/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  fetchAdminRooms: (date) => {
    const target = date || new Date().toLocaleDateString('en-CA');
    return request(`/admin/rooms?date=${encodeURIComponent(target)}`);
  },

  createAdminRoom: (payload) =>
    request('/admin/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminRoom: (roomId, payload) =>
    request(`/admin/rooms/${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deactivateAdminRoom: (roomId) =>
    request(`/admin/rooms/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
    }),

  fetchAdminReservations: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.date) params.set('date', filters.date);
    if (filters.status) params.set('status', filters.status);
    if (filters.roomId) params.set('roomId', filters.roomId);
    const query = params.toString();
    return request(`/admin/reservations${query ? `?${query}` : ''}`);
  },

  cancelAdminReservation: (reservationId, reason) =>
    request(`/admin/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'DELETE',
      body: JSON.stringify(reason ? { reason } : {}),
    }),

  fetchSystemLogs: (limit = 100) => request(`/admin/logs?limit=${limit}`),

  fetchAiMetrics: () => request('/admin/ai-metrics'),
};