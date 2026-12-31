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


export const getCategories = async ({ tree = false, activeOnly = false, status = '' } = {}) => {
  const params = new URLSearchParams();
  if (tree) params.set('tree', 'true');
  if (activeOnly) params.set('activeOnly', 'true');
  if (status) params.set('status', status);
  const qs = params.toString();
  const response = await adminFetch(`/api/v1/categories${qs ? `?${qs}` : ''}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch categories'));
  }
  return response.json();
};

export const getTrashedCategories = async () => {
  const response = await adminFetch('/api/v1/categories/trash', { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch trashed categories'));
  }
  return response.json();
};

export const getCategoryImpact = async (id) => {
  const response = await adminFetch(`/api/v1/categories/${id}/impact`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to inspect category dependencies'));
  }
  return response.json();
};

export const getCategoryByIdOrSlug = async (idOrSlug) => {
  const response = await adminFetch(`/api/v1/categories/${encodeURIComponent(idOrSlug)}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch category'));
  }
  return response.json();
};

export const createCategory = async (formData) => {
  const response = await adminFetch('/api/v1/categories', {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create category'));
  }
  return response.json();
};

export const updateCategory = async (id, formData) => {
  const response = await adminFetch(`/api/v1/categories/${id}`, {
    method: 'PUT',
    body: formData,
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update category'));
  }
  return response.json();
};

export const archiveCategory = async (id) => {
  const response = await adminFetch(`/api/v1/categories/${id}/archive`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to archive category'));
  }
  return response.json();
};

export const trashCategory = async (id) => {
  const response = await adminFetch(`/api/v1/categories/${id}/trash`, {
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to move category to Trash'));
  }
  return response.json();
};

export const restoreCategory = async (id, { restoreDescendants = false } = {}) => {
  const response = await adminFetch(`/api/v1/categories/${id}/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ restoreDescendants }),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to restore category'));
  }
  return response.json();
};

export const permanentDeleteCategory = async (id, { confirmName = '' } = {}) => {
  const response = await adminFetch(`/api/v1/categories/${id}/permanent`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmName }),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to permanently delete category'));
  }
  return response.json();
};

export const deleteCategory = async (id) => {
  const response = await adminFetch(`/api/v1/categories/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete category'));
  }
  return response.json();
};

export const getNavigationMenus = async () => {
  const response = await adminFetch('/api/v1/admin/navigation/menus', { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch navigation menus'));
  }
  return response.json();
};

export const createNavigationMenu = async (payload) => {
  const response = await adminFetch('/api/v1/admin/navigation/menus', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create navigation menu'));
  }
  return response.json();
};

export const updateNavigationMenu = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/navigation/menus/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update navigation menu'));
  }
  return response.json();
};

export const deleteNavigationMenu = async (id, { cascade = false } = {}) => {
  const response = await adminFetch(
    `/api/v1/admin/navigation/menus/${id}${cascade ? '?cascade=true' : ''}`,
    { method: 'DELETE' }
  );
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete navigation menu'));
  }
  return response.json();
};

export const getNavigationMenuItems = async (menuId) => {
  const response = await adminFetch(`/api/v1/admin/navigation/menus/${menuId}/items`, {
    method: 'GET',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch menu items'));
  }
  return response.json();
};

export const createNavigationMenuItem = async (menuId, payload) => {
  const response = await adminFetch(`/api/v1/admin/navigation/menus/${menuId}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create menu item'));
  }
  return response.json();
};

export const updateNavigationMenuItem = async (itemId, payload) => {
  const response = await adminFetch(`/api/v1/admin/navigation/items/${itemId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update menu item'));
  }
  return response.json();
};

export const deleteNavigationMenuItem = async (itemId, { cascade = false } = {}) => {
  const response = await adminFetch(
    `/api/v1/admin/navigation/items/${itemId}${cascade ? '?cascade=true' : ''}`,
    { method: 'DELETE' }
  );
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete menu item'));
  }
  return response.json();
};

export const reorderNavigationMenuItems = async (menuId, payload) => {
  const response = await adminFetch(`/api/v1/admin/navigation/menus/${menuId}/reorder`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const errorMessage = await parseApiError(response, 'Failed to reorder menu items');
    const error = new Error(errorMessage);
    error.status = response.status;
    throw error;
  }
  return response.json();
};

export const getCmsPages = async ({ status } = {}) => {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const response = await adminFetch(`/api/v1/admin/pages${qs}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch CMS pages'));
  }
  return response.json();
};

export const getCmsPageById = async (id) => {
  const response = await adminFetch(`/api/v1/admin/pages/${id}`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch CMS page'));
  }
  return response.json();
};

export const createCmsPage = async (payload) => {
  const response = await adminFetch('/api/v1/admin/pages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create CMS page'));
  }
  return response.json();
};

export const updateCmsPage = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/pages/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update CMS page'));
  }
  return response.json();
};

export const updateCmsPageStatus = async (id, status) => {
  const response = await adminFetch(`/api/v1/admin/pages/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update page status'));
  }
  return response.json();
};

export const deleteCmsPage = async (id) => {
  const response = await adminFetch(`/api/v1/admin/pages/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete CMS page'));
  }
  return response.json();
};

export const getAdminContacts = async ({
  page = 1,
  limit = 15,
  search = '',
  status = 'all',
} = {}) => {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  if (search && search.trim()) params.set('search', search.trim());
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  const response = await adminFetch(`/api/v1/admin/contacts${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch contact submissions'));
  }
  return response.json();
};

export const getAdminContactById = async (id) => {
  const response = await adminFetch(`/api/v1/admin/contacts/${id}`, {
    method: 'GET',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch contact details'));
  }
  return response.json();
};

export const updateAdminContact = async (id, payload) => {
  const response = await adminFetch(`/api/v1/admin/contacts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update contact submission'));
  }
  return response.json();
};

export const deleteAdminContact = async (id) => {
  const response = await adminFetch(`/api/v1/admin/contacts/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete contact submission'));
  }
  return response.json();
};

export const getArchiveItemsRequest = async ({
  module = '',
  search = '',
  page = 1,
  limit = 15,
} = {}) => {
  const params = new URLSearchParams();
  if (module) params.set('module', module);
  if (search) params.set('search', search);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const qs = params.toString();
  const response = await adminFetch(`/api/v1/admin/archive${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch archived items'));
  }
  return response.json();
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

export const getAdminCoupons = async ({ page = 1, limit = 15, search = '', status = 'all' } = {}) => {
  const params = new URLSearchParams();
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));
  if (search && search.trim()) params.set('search', search.trim());
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  const response = await adminFetch(`/api/v1/coupon${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to fetch coupons'));
  }
  return response.json();
};

export const createAdminCoupon = async (payload) => {
  const response = await adminFetch('/api/v1/coupon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create coupon'));
  }
  return response.json();
};

export const updateAdminCoupon = async (id, payload) => {
  const response = await adminFetch(`/api/v1/coupon/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update coupon'));
  }
  return response.json();
};

export const deleteAdminCoupon = async (id) => {
  const response = await adminFetch(`/api/v1/coupon/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete coupon'));
  }
  return response.json();
};
