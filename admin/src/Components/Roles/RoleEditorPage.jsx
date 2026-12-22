/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import {
  createAdminRoleRequest,
  getAdminRoleByIdRequest,
  getPermissionCatalogRequest,
  updateAdminRoleRequest,
  updateAdminRoleStatusRequest,
} from '../../Services/api';
import { Badge, Button, Card, CardContent, ErrorAlert, Input, LoadingSpinner } from '../UI';
import PermissionMatrix from './PermissionMatrix';

const RoleEditorPage = ({ mode = 'create' }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();

  const isSuperadminView = mode === 'superadmin';
  const isViewMode = mode === 'view' || isSuperadminView;
  const isEditMode = mode === 'edit';
  const isCreateMode = mode === 'create';
  const canManageRole = hasPermission('roles.manage');

  const [permissionGroups, setPermissionGroups] = useState([]);
  const [roleDoc, setRoleDoc] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [permissions, setPermissions] = useState([]);
  const [isActive, setIsActive] = useState(true);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const catalogRes = await getPermissionCatalogRequest();
      const groups = Array.isArray(catalogRes?.groups) ? catalogRes.groups : [];
      setPermissionGroups(groups);

      if (isSuperadminView) {
        const allKeys = groups.flatMap((g) => (g.permissions || []).map((p) => p.key));
        setName('Superadmin');
        setDescription('Full unrestricted access across all modules and system settings.');
        setPermissions(allKeys);
        setIsActive(true);
        setRoleDoc(null);
      } else if ((isEditMode || mode === 'view') && id) {
        const roleRes = await getAdminRoleByIdRequest(id);
        const role = roleRes?.role;
        if (!role) {
          throw new Error('Role not found.');
        }
        setRoleDoc(role);
        setName(role.name || '');
        setDescription(role.description || '');
        setPermissions(Array.isArray(role.permissions) ? [...role.permissions] : []);
        setIsActive(Boolean(role.isActive));
      } else {
        setRoleDoc(null);
        setName('');
        setDescription('');
        setPermissions([]);
        setIsActive(true);
      }
    } catch (err) {
      setError(err.message || 'Unable to load role details.');
    } finally {
      setLoading(false);
    }
  }, [id, isEditMode, isSuperadminView, mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pageTitle = useMemo(() => {
    if (isSuperadminView) return 'Superadmin';
    if (isCreateMode) return 'Create Role';
    if (isEditMode) return name ? `Edit Role: ${name}` : 'Edit Role';
    return name || 'Role Details';
  }, [isCreateMode, isEditMode, isSuperadminView, name]);

  const pageSubtitle = useMemo(() => {
    if (isSuperadminView) {
      return 'Protected system role with full access to all catalog permissions.';
    }
    if (isCreateMode) return 'Define role details and configure module-level permissions.';
    if (isEditMode) return 'Update role details and configure module-level permissions.';
    return 'Read-only view of this role and its configured module permissions.';
  }, [isCreateMode, isEditMode, isSuperadminView]);

  const modeBadge = isSuperadminView
    ? 'System Role'
    : isEditMode
      ? 'Editing Role'
      : isCreateMode
        ? 'New Role'
        : 'Read Only';

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (isViewMode || saving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Role name is required.');
      return;
    }

    setFormError('');
    setSaving(true);

    try {
      if (isCreateMode) {
        await createAdminRoleRequest({
          name: trimmedName,
          description: description.trim(),
          permissions,
          isActive,
        });
        toast.success('Role created successfully.');
        navigate('/roles', { state: { message: 'Role created successfully.' } });
      } else if (isEditMode && roleDoc) {
        let currentVersion = typeof roleDoc.__v === 'number' ? roleDoc.__v : 0;

        const updatedRes = await updateAdminRoleRequest(roleDoc._id, {
          name: trimmedName,
          description: description.trim(),
          permissions,
          __v: currentVersion,
        });
        if (typeof updatedRes?.role?.__v === 'number') {
          currentVersion = updatedRes.role.__v;
        }

        if (Boolean(isActive) !== Boolean(roleDoc.isActive)) {
          await updateAdminRoleStatusRequest(roleDoc._id, {
            isActive: Boolean(isActive),
            __v: currentVersion,
          });
        }

        toast.success('Role updated successfully.');
        navigate('/roles', { state: { message: 'Role updated successfully.' } });
      }
    } catch (err) {
      setFormError(err.message || 'Unable to save role.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6">
        <LoadingSpinner size="lg" label="Loading role permissions..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Link to="/roles" className="inline-flex items-center gap-1.5 type-label-md text-text-secondary hover:text-text-primary">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            arrow_back
          </span>
          Back to Roles
        </Link>
        <ErrorAlert title="Unable to load role" message={error} onRetry={loadData} />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5" noValidate>
      <ToastContainer position="top-right" autoClose={3500} />

      {/* Top Header Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Link
            to="/roles"
            aria-label="Back to Roles & Permissions"
            className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-secondary hover:bg-surface-muted hover:text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_back
            </span>
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate type-headline-md sm:type-headline-lg text-text-primary">
                {pageTitle}
              </h2>
              {isSuperadminView && <Badge variant="neutral">System</Badge>}
              {!isSuperadminView && !isCreateMode && (
                <Badge variant={isActive ? 'success' : 'neutral'}>
                  {isActive ? 'Active' : 'Inactive'}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 hidden sm:block type-body-md text-text-secondary">
              {pageSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isViewMode ? (
            <>
              <Link to="/roles">
                <Button variant="outline">Back</Button>
              </Link>
              {!isSuperadminView && canManageRole && roleDoc && (
                <Link to={`/roles/${roleDoc._id}/edit`}>
                  <Button>Edit Role</Button>
                </Link>
              )}
            </>
          ) : (
            <>
              <Link to="/roles">
                <Button variant="outline" disabled={saving}>
                  Cancel
                </Button>
              </Link>
              <Button type="submit" loading={saving} disabled={saving}>
                <span className="hidden sm:inline">
                  {saving ? 'Saving...' : isCreateMode ? 'Create Role' : 'Save Role'}
                </span>
                <span className="sm:hidden">{saving ? 'Saving...' : 'Save'}</span>
              </Button>
            </>
          )}
        </div>
      </section>

      {formError && (
        <ErrorAlert
          title="Unable to save role"
          message={formError}
          onDismiss={() => setFormError('')}
        />
      )}

      {/* Role Details Card */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <h3 className="md:hidden type-title-sm text-text-primary">Role Details</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Role Name"
              placeholder="e.g. Store Manager"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isViewMode || saving}
              required={!isViewMode}
            />
            <Input
              label="Description"
              placeholder="e.g. Catalog, orders, and inventory control"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isViewMode || saving}
            />
          </div>

          {!isSuperadminView && !isViewMode && (
            <div className="flex items-center justify-between border-t border-border pt-3">
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  disabled={saving}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-input-border accent-primary cursor-pointer"
                />
                <span className="type-label-md text-text-primary">Role is active</span>
              </label>
              <span className="hidden sm:inline type-body-sm text-text-muted">
                Inactive roles do not grant permissions to assigned staff.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Module Permissions Matrix */}
      <PermissionMatrix
        groups={permissionGroups}
        selectedPermissions={permissions}
        onChange={setPermissions}
        readOnly={isViewMode}
        disabled={saving}
        roleName={name.trim() || (isCreateMode ? 'New Role' : '')}
        modeBadge={modeBadge}
      />
    </form>
  );
};

export default RoleEditorPage;
