let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const data = await res.json().catch(() => ({}));

  if (res.status === 401) {
    if (unauthorizedHandler && !url.startsWith('/api/auth/')) {
      unauthorizedHandler();
    }
    const err = new Error(data.message || 'Authentication required');
    err.status = 401;
    err.code = data.error;
    throw err;
  }

  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.error;
    throw err;
  }

  return data;
}

export const api = {
  authStatus: () => apiRequest('/api/auth/status'),
  login: (pin) => apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify({ pin }) }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),

  getStatus: (retry = false) => apiRequest(retry ? '/api/status?retry=1' : '/api/status'),
  setOutletState: (id, action, forceUnlock = false) =>
    apiRequest(`/api/outlets/${id}/state`, {
      method: 'POST',
      body: JSON.stringify({ action, forceUnlock })
    }),
  setAllOutlets: (action, includeLocked = false) =>
    apiRequest('/api/outlets/all', {
      method: 'POST',
      body: JSON.stringify({ action, includeLocked })
    }),

  getSequences: () => apiRequest('/api/sequences'),
  saveSequence: (seq) =>
    apiRequest('/api/sequences', { method: 'POST', body: JSON.stringify(seq) }),
  deleteSequence: (id) =>
    apiRequest(`/api/sequences/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runSequence: (id) =>
    apiRequest(`/api/sequences/${encodeURIComponent(id)}/run`, { method: 'POST' }),
  abortSequence: () => apiRequest('/api/sequences/abort', { method: 'POST' }),

  getScripts: () => apiRequest('/api/scripts'),
  saveScript: (script) =>
    apiRequest('/api/scripts', { method: 'POST', body: JSON.stringify(script) }),
  deleteScript: (id) =>
    apiRequest(`/api/scripts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runScript: (id) =>
    apiRequest(`/api/scripts/${encodeURIComponent(id)}/run`, { method: 'POST' }),

  getEvents: (category = 'all') =>
    apiRequest(`/api/events?category=${encodeURIComponent(category)}`),
  clearEvents: () => apiRequest('/api/events', { method: 'DELETE' }),

  getConfig: () => apiRequest('/api/config'),
  updateOutletConfig: (id, patch) =>
    apiRequest(`/api/config/outlets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch)
    }),

  // Full EPC7 Webserver Device APIs
  syncDeviceOutlet: (id, patch) =>
    apiRequest(`/api/device/outlets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch)
    }),
  getDeviceRelay: () => apiRequest('/api/device/relay'),
  updateDeviceRelay: (patch) =>
    apiRequest('/api/device/relay', { method: 'PUT', body: JSON.stringify(patch) }),

  getDeviceAutoPing: () => apiRequest('/api/device/autoping'),
  updateDeviceAutoPing: (patch) =>
    apiRequest('/api/device/autoping', { method: 'PUT', body: JSON.stringify(patch) }),
  addAutoPingItem: (item) =>
    apiRequest('/api/device/autoping/items', { method: 'POST', body: JSON.stringify(item) }),
  updateAutoPingItem: (idx, item) =>
    apiRequest(`/api/device/autoping/items/${idx}`, { method: 'PUT', body: JSON.stringify(item) }),
  deleteAutoPingItem: (idx) =>
    apiRequest(`/api/device/autoping/items/${idx}`, { method: 'DELETE' }),

  getDeviceScriptEngine: () => apiRequest('/api/device/script-engine'),
  updateDeviceScriptEngine: (patch) =>
    apiRequest('/api/device/script-engine', { method: 'PUT', body: JSON.stringify(patch) }),
  getDeviceScriptSnippet: (name) =>
    apiRequest(`/api/device/script-engine/snippets/${encodeURIComponent(name)}`),
  runDeviceLuaFunction: (user_function) =>
    apiRequest('/api/device/script-engine/run', {
      method: 'POST',
      body: JSON.stringify({ user_function })
    }),
  stopDeviceScriptThread: (id) =>
    apiRequest(`/api/device/script-engine/threads/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getDeviceMeters: () => apiRequest('/api/device/meters'),

  getDeviceSystem: () => apiRequest('/api/device/system'),
  updateDeviceSystem: (patch) =>
    apiRequest('/api/device/system', { method: 'PUT', body: JSON.stringify(patch) }),

  getDeviceNetwork: () => apiRequest('/api/device/network'),
  updateDeviceNetwork: (patch) =>
    apiRequest('/api/device/network', { method: 'PUT', body: JSON.stringify(patch) }),

  getDeviceIntegrations: () => apiRequest('/api/device/integrations'),
  updateDeviceIntegration: (protocol, patch) =>
    apiRequest(`/api/device/integrations/${encodeURIComponent(protocol)}`, {
      method: 'PUT',
      body: JSON.stringify(patch)
    })
};
