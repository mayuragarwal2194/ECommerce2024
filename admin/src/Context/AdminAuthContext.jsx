/* eslint-disable react/prop-types */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  adminLoginRequest,
  adminLogoutRequest,
  changeAdminPasswordRequest,
  clearAdminToken,
  getAdminMeRequest,
  getAdminToken,
  registerUnauthorizedHandler,
  setAdminToken,
} from '../Services/api';

const AdminAuthContext = createContext(null);

export const AdminAuthProvider = ({ children }) => {
  const [admin, setAdmin] = useState(null);
  const [effectivePermissions, setEffectivePermissions] = useState([]);
  const [authLoading, setAuthLoading] = useState(() => Boolean(getAdminToken()));

  const resetSessionState = useCallback(() => {
    clearAdminToken();
    setAdmin(null);
    setEffectivePermissions([]);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      resetSessionState();
    });
    return () => registerUnauthorizedHandler(null);
  }, [resetSessionState]);

  useEffect(() => {
    let isMounted = true;

    const hydrateSession = async () => {
      const token = getAdminToken();
      if (!token) {
        if (isMounted) setAuthLoading(false);
        return;
      }

      try {
        const data = await getAdminMeRequest(token);
        if (!isMounted) return;
        setAdmin(data.admin || null);
        setEffectivePermissions(Array.isArray(data.effectivePermissions) ? data.effectivePermissions : []);
      } catch {
        if (!isMounted) return;
        resetSessionState();
      } finally {
        if (isMounted) setAuthLoading(false);
      }
    };

    hydrateSession();

    return () => {
      isMounted = false;
    };
  }, [resetSessionState]);

  const login = useCallback(
    async ({ email, password }) => {
      const loginData = await adminLoginRequest({ email, password });
      const token = loginData?.token;
      if (!token) {
        throw new Error('Authentication failed: no token received.');
      }

      setAdminToken(token);
      try {
        const meData = await getAdminMeRequest(token);
        const hydratedAdmin = meData?.admin || loginData.admin || null;
        const permissions = Array.isArray(meData?.effectivePermissions)
          ? meData.effectivePermissions
          : [];

        setAdmin(hydratedAdmin);
        setEffectivePermissions(permissions);
        return { admin: hydratedAdmin, effectivePermissions: permissions };
      } catch (err) {
        resetSessionState();
        throw err;
      }
    },
    [resetSessionState]
  );

  const logout = useCallback(async () => {
    const token = getAdminToken();
    try {
      if (token) {
        await adminLogoutRequest();
      }
    } catch {
      // Clear local session even if the network/logout call fails
    } finally {
      resetSessionState();
    }
  }, [resetSessionState]);

  const changePassword = useCallback(async ({ currentPassword, newPassword }) => {
    const data = await changeAdminPasswordRequest({ currentPassword, newPassword });
    if (data?.token) {
      setAdminToken(data.token);
    }
    if (data?.admin) {
      setAdmin((prev) => ({
        ...prev,
        ...data.admin,
        role: data.admin.role ?? prev?.role ?? null,
      }));
    }
    return data;
  }, []);

  const hasPermission = useCallback(
    (permissionKey) => {
      if (!admin || !admin.isActive) return false;
      if (admin.isSuperadmin === true) return true;
      if (!permissionKey) return true;
      return effectivePermissions.includes(permissionKey);
    },
    [admin, effectivePermissions]
  );

  const hasAnyPermission = useCallback(
    (permissionKeys = []) => {
      if (!Array.isArray(permissionKeys) || permissionKeys.length === 0) return true;
      return permissionKeys.some((key) => hasPermission(key));
    },
    [hasPermission]
  );

  const value = useMemo(
    () => ({
      admin,
      effectivePermissions,
      isAuthenticated: Boolean(admin),
      authLoading,
      login,
      logout,
      changePassword,
      hasPermission,
      hasAnyPermission,
    }),
    [admin, effectivePermissions, authLoading, login, logout, changePassword, hasPermission, hasAnyPermission]
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAdminAuth = () => {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  }
  return ctx;
};
