const rawApiUrl = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').trim();
export const API_URL = rawApiUrl.replace(/\/+$/, '');

const ADMIN_TOKEN_KEY = 'marwar_admin_token';
let unauthorizedHandler = null;
let unauthorizedInFlight = false;

export const getAdminToken = () => {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setAdminToken = (token) => {
  try {
    if (token) {
      window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
};

export const clearAdminToken = () => {
  try {
    window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
};

export const registerUnauthorizedHandler = (handler) => {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
};

const resolveApiUrl = (urlOrPath) => {
  if (/^https?:\/\//i.test(urlOrPath)) {
    return urlOrPath;
  }
  const normalizedPath = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`;
  return `${API_URL}${normalizedPath}`;
};

export const adminFetch = async (urlOrPath, options = {}) => {
  const { tokenOverride, headers: customHeaders, skipUnauthorizedHandler, ...restOptions } = options;
  const token = tokenOverride !== undefined ? tokenOverride : getAdminToken();
  const headers = new Headers(customHeaders || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // Never force Content-Type for FormData so the browser sets the multipart boundary
  if (restOptions.body instanceof FormData && headers.has('Content-Type')) {
    headers.delete('Content-Type');
  }

  const response = await fetch(resolveApiUrl(urlOrPath), {
    ...restOptions,
    headers,
  });

  if (
    response.status === 401 &&
    !skipUnauthorizedHandler &&
    unauthorizedHandler &&
    !unauthorizedInFlight
  ) {
    unauthorizedInFlight = true;
    try {
      await unauthorizedHandler();
    } finally {
      unauthorizedInFlight = false;
    }
  }

  return response;
};

export const parseApiError = async (response, fallbackMessage = 'Request failed') => {
  try {
    const data = await response.json();
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message;
    }
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      return data.errors.map((err) => err.msg || err.message).filter(Boolean).join(', ') || fallbackMessage;
    }
    return fallbackMessage;
  } catch {
    return fallbackMessage;
  }
};

export const adminLoginRequest = async ({ email, password }) => {
  const response = await adminFetch('/api/v1/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    tokenOverride: '',
    skipUnauthorizedHandler: true,
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Invalid email or password'));
  }

  return response.json();
};

export const getAdminMeRequest = async (tokenOverride) => {
  const response = await adminFetch('/api/v1/admin/auth/me', {
    method: 'GET',
    tokenOverride,
    skipUnauthorizedHandler: true,
  });

  if (!response.ok) {
    const error = new Error(await parseApiError(response, 'Session is invalid or expired'));
    error.status = response.status;
    throw error;
  }

  return response.json();
};

export const adminLogoutRequest = async () => {
  const response = await adminFetch('/api/v1/admin/auth/logout', {
    method: 'POST',
    skipUnauthorizedHandler: true,
  });
  return response;
};

export const changeAdminPasswordRequest = async ({ currentPassword, newPassword }) => {
  const response = await adminFetch('/api/v1/admin/auth/change-password', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update password'));
  }

  return response.json();
};

export const getPermissionCatalogRequest = async () => {
  const response = await adminFetch('/api/v1/admin/permissions', { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch permission catalog'));
  }
  return response.json();
};

export const getAdminRolesRequest = async () => {
  const response = await adminFetch('/api/v1/admin/roles', { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch roles'));
  }
  return response.json();
};

export const getAdminRoleByIdRequest = async (id) => {
  const response = await adminFetch(`/api/v1/admin/roles/${id}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch role details'));
  }
  return response.json();
};

export const createAdminRoleRequest = async (payload) => {
  const response = await adminFetch('/api/v1/admin/roles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create role'));
  }
  return response.json();
};

export const updateAdminRoleRequest = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/roles/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update role'));
  }
  return response.json();
};

export const updateAdminRoleStatusRequest = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/roles/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update role status'));
  }
  return response.json();
};

export const deleteAdminRoleRequest = async (id) => {
  const response = await adminFetch(`/api/v1/admin/roles/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete role'));
  }
  return response.json();
};

export const getAdminAccountsRequest = async () => {
  const response = await adminFetch('/api/v1/admin/accounts', { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch staff accounts'));
  }
  return response.json();
};

export const getAdminAccountByIdRequest = async (id) => {
  const response = await adminFetch(`/api/v1/admin/accounts/${id}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch staff details'));
  }
  return response.json();
};

export const createAdminAccountRequest = async (payload) => {
  const response = await adminFetch('/api/v1/admin/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create staff account'));
  }
  return response.json();
};

export const updateAdminAccountRequest = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/accounts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update staff account'));
  }
  return response.json();
};

export const assignAdminAccountRoleRequest = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/accounts/${id}/role`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to assign staff role'));
  }
  return response.json();
};

export const updateAdminAccountStatusRequest = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/accounts/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update staff status'));
  }
  return response.json();
};

export const getAdminAuditLogsRequest = async (params = {}) => {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      searchParams.set(key, String(value).trim());
    }
  }
  const queryString = searchParams.toString();
  const path = queryString
    ? `/api/v1/admin/audit-logs?${queryString}`
    : '/api/v1/admin/audit-logs';
  const response = await adminFetch(path, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch audit logs'));
  }
  return response.json();
};

export const getAdminAuditLogByIdRequest = async (id) => {
  const response = await adminFetch(`/api/v1/admin/audit-logs/${id}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch audit log details'));
  }
  return response.json();
};

export const getAllProducts = async () => {
  try {
    const response = await fetch(`${API_URL}/products`);
    if (!response.ok) {
      throw new Error('Failed to fetch products');
    }
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching products:', error);
    throw error;
  }
};

export const getProductById = async (id) => {
  try {
    const response = await fetch(`${API_URL}/products/${id}`);
    if (!response.ok) {
      throw new Error('Failed to fetch product');
    }
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching product:', error);
    throw error;
  }
};


export const getTopCategories = async () => {
  try {
    const response = await fetch(`${API_URL}/api/v1/topcategories`);
    if (!response.ok) {
      throw new Error('Failed to fetch parent categories');
    }
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching parent categories:', error);
    throw error;
  }
}

export const getParentCategories = async () => {
  try {
    const response = await fetch(`${API_URL}/api/v1/parentcategories`);
    if (!response.ok) {
      throw new Error('Failed to fetch parent categories');
    }
    const data = await response.json();
    // console.log(data);
    return data;
  } catch (error) {
    console.error('Error fetching parent categories:', error);
    throw error;
  }
};

export const getChildCategories = async () => {
  try {
    const response = await fetch(`${API_URL}/api/v1/childcategories`);
    if (!response.ok) {
      throw new Error('Failed to fetch child categories');
    }
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching child categories:', error);
    throw error;
  }
};

export const getAvailableSizes = async () => {
  try {
    const response = await fetch(`${API_URL}/api/v1/size`);
    if (!response.ok) {
      throw new Error('Network response was not ok');
    }
    const sizes = await response.json();
    // console.log(sizes);
    
    return sizes;
  } catch (error) {
    console.error('Error fetching available sizes:', error);
    throw error;
  }
};
