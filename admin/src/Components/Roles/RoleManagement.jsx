import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import {
  deleteAdminRoleRequest,
  getAdminAccountsRequest,
  getAdminRolesRequest,
  getPermissionCatalogRequest,
} from '../../Services/api';
import StitchIcon from '../../assets/icons/StitchIcon';
import {
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../UI';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const getPermissionBadgeVariant = (enabledCount, totalCount) => {
  if (totalCount > 0 && enabledCount === totalCount) return 'success';
  if (totalCount > 0 && enabledCount / totalCount >= 0.5) return 'info';
  return 'neutral';
};

const formatMembersLabel = (count) => {
  if (count === null || count === undefined) return '—';
  return `${count} ${count === 1 ? 'member' : 'members'}`;
};

const RoleManagement = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();

  const canCreateRole = hasPermission('roles.create');
  const canManageRole = hasPermission('roles.manage');
  const canViewAdmins = hasPermission('admins.view');

  const [roles, setRoles] = useState([]);
  const [totalPermissions, setTotalPermissions] = useState(0);
  const [staffCounts, setStaffCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (location.state?.message) {
      toast.success(location.state.message);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.pathname, location.state, navigate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [getAdminRolesRequest(), getPermissionCatalogRequest()];
      if (canViewAdmins) {
        requests.push(getAdminAccountsRequest().catch(() => null));
      }

      const [rolesRes, catalogRes, accountsRes] = await Promise.all(requests);
      setRoles(Array.isArray(rolesRes?.roles) ? rolesRes.roles : []);

      const groups = Array.isArray(catalogRes?.groups) ? catalogRes.groups : [];
      const count = groups.reduce(
        (sum, group) => sum + (Array.isArray(group.permissions) ? group.permissions.length : 0),
        0
      );
      setTotalPermissions(count);

      if (accountsRes && Array.isArray(accountsRes.admins)) {
        const byRole = {};
        let superadminCount = 0;
        let superadminUpdatedAt = null;
        for (const adminDoc of accountsRes.admins) {
          if (adminDoc.isSuperadmin) {
            superadminCount += 1;
            const candidateDate = adminDoc.updatedAt || adminDoc.createdAt;
            if (
              candidateDate &&
              (!superadminUpdatedAt || new Date(candidateDate) > new Date(superadminUpdatedAt))
            ) {
              superadminUpdatedAt = candidateDate;
            }
          } else if (adminDoc.role) {
            const roleId = String(adminDoc.role._id || adminDoc.role);
            byRole[roleId] = (byRole[roleId] || 0) + 1;
          }
        }
        setStaffCounts({ byRole, superadminCount, superadminUpdatedAt });
      } else {
        setStaffCounts(null);
      }
    } catch (err) {
      setError(err.message || 'Unable to load roles.');
    } finally {
      setLoading(false);
    }
  }, [canViewAdmins]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const rows = useMemo(() => {
    const superadminRow = {
      _id: 'superadmin',
      isSystem: true,
      name: 'Superadmin',
      description: 'Full unrestricted access across all modules and system settings.',
      enabledCount: totalPermissions,
      isActive: true,
      assignedCount: staffCounts ? staffCounts.superadminCount : null,
      updatedAt: staffCounts?.superadminUpdatedAt || null,
    };

    const customRows = roles.map((role) => ({
      ...role,
      isSystem: false,
      enabledCount: Array.isArray(role.permissions) ? role.permissions.length : 0,
      assignedCount: staffCounts ? staffCounts.byRole[String(role._id)] || 0 : null,
      updatedAt: role.updatedAt || role.createdAt || null,
    }));

    return [superadminRow, ...customRows];
  }, [roles, staffCounts, totalPermissions]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (row) =>
        String(row.name || '').toLowerCase().includes(q) ||
        String(row.description || '').toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const totalRolesCount = rows.length;
  const rolesCountLabel = `${totalRolesCount} administrative ${
    totalRolesCount === 1 ? 'role' : 'roles'
  }`;

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteAdminRoleRequest(deleteTarget._id);
      setRoles((prev) => prev.filter((r) => r._id !== deleteTarget._id));
      setDeleteTarget(null);
      toast.success(res?.message || 'Role deleted successfully.');
    } catch (err) {
      toast.error(err.message || 'Failed to delete role.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <ToastContainer position="top-right" autoClose={3500} />

      {/* Page Header */}
      <section className="flex items-start justify-between gap-3 sm:items-center">
        <div className="min-w-0">
          <h2 className="type-headline-md md:type-headline-lg text-text-primary">
            <span className="hidden sm:inline">Roles &amp; Permissions</span>
            <span className="sm:hidden">Roles</span>
          </h2>
          <p className="mt-0.5 hidden sm:block type-body-md text-text-secondary">
            Manage administrative roles and open any role to edit its module permissions.
          </p>
          <p className="mt-0.5 sm:hidden type-body-sm text-text-secondary tabular-nums">
            {rolesCountLabel}
          </p>
        </div>

        {canCreateRole && (
          <Link to="/roles/new" className="shrink-0">
            <Button className="max-md:h-9 max-md:px-3 max-md:type-label-md max-md:gap-1.5 whitespace-nowrap">
              <StitchIcon name="add" className="h-[16px] w-[16px]" />
              Create Role
            </Button>
          </Link>
        )}
      </section>

      {/* Main Listing Card */}
      <Card>
        <CardContent className="p-0">
          {/* Search & Count Toolbar */}
          <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="w-full sm:max-w-sm">
              <Input
                type="search"
                aria-label="Search roles"
                placeholder="Search roles..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leadingIcon={<StitchIcon name="search" className="h-[16px] w-[16px]" />}
              />
            </div>
            <p className="hidden sm:block type-body-sm text-text-secondary tabular-nums whitespace-nowrap">
              {rolesCountLabel}
            </p>
          </div>

          {error && (
            <div className="p-4 sm:p-5">
              <ErrorAlert
                title="Unable to load roles"
                message={error}
                onRetry={loadData}
                onDismiss={() => setError('')}
              />
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-14">
              <LoadingSpinner size="lg" label="Loading roles..." />
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon="ri-shield-user-line"
                title="No matching roles"
                description="No roles match your current search query."
              />
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Role</TableHead>
                      <TableHead>Assigned Staff</TableHead>
                      <TableHead>Permissions</TableHead>
                      <TableHead>Last Updated</TableHead>
                      <TableHead className="pr-5 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((role) => {
                      const targetHref = role.isSystem
                        ? '/roles/superadmin'
                        : canManageRole
                          ? `/roles/${role._id}/edit`
                          : `/roles/${role._id}`;

                      return (
                        <TableRow key={role._id}>
                          <TableCell className="pl-5 max-w-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={targetHref}
                                className="type-title-sm text-text-primary hover:text-primary transition-colors"
                              >
                                {role.name}
                              </Link>
                              {role.isSystem && <Badge variant="neutral">System</Badge>}
                              {!role.isSystem && !role.isActive && (
                                <Badge variant="warning">Inactive</Badge>
                              )}
                            </div>
                            <p className="mt-0.5 truncate type-body-sm text-text-secondary">
                              {role.description || 'No description'}
                            </p>
                          </TableCell>
                          <TableCell className="type-body-sm text-text-secondary whitespace-nowrap tabular-nums">
                            {formatMembersLabel(role.assignedCount)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              variant={getPermissionBadgeVariant(
                                role.enabledCount,
                                totalPermissions
                              )}
                              className="tabular-nums"
                            >
                              {role.enabledCount} / {totalPermissions} enabled
                            </Badge>
                          </TableCell>
                          <TableCell className="type-body-sm text-text-secondary whitespace-nowrap">
                            {formatDate(role.updatedAt)}
                          </TableCell>
                          <TableCell className="pr-5">
                            <div className="flex items-center justify-end gap-2">
                              {role.isSystem || !canManageRole ? (
                                <Link
                                  to={role.isSystem ? '/roles/superadmin' : `/roles/${role._id}`}
                                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 type-label-md text-text-secondary hover:bg-surface-muted hover:text-text-primary transition-colors"
                                >
                                  <StitchIcon name="eye" className="h-[15px] w-[15px]" />
                                  <span>View</span>
                                </Link>
                              ) : (
                                <>
                                  <Link
                                    to={`/roles/${role._id}/edit`}
                                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 type-label-md text-text-secondary hover:bg-surface-muted hover:text-text-primary transition-colors"
                                  >
                                    <StitchIcon name="edit" className="h-[15px] w-[15px]" />
                                    <span>Edit</span>
                                  </Link>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${role.name}`}
                                    title={`Delete ${role.name}`}
                                    onClick={() => setDeleteTarget(role)}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-danger hover:bg-danger-soft transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <StitchIcon name="delete" className="h-[15px] w-[15px]" />
                                  </button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Stacked Role Cards */}
              <div className="divide-y divide-border md:hidden">
                {filteredRows.map((role) => (
                  <div key={role._id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="type-title-sm text-text-primary">{role.name}</h3>
                          {role.isSystem && <Badge variant="neutral">System</Badge>}
                          {!role.isSystem && !role.isActive && (
                            <Badge variant="warning">Inactive</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 type-body-sm text-text-secondary">
                          {role.description || 'No description'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {role.isSystem || !canManageRole ? (
                          <Link
                            to={role.isSystem ? '/roles/superadmin' : `/roles/${role._id}`}
                            aria-label={`View ${role.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-muted hover:text-text-primary"
                          >
                            <StitchIcon name="eye" className="h-[17px] w-[17px]" />
                          </Link>
                        ) : (
                          <>
                            <Link
                              to={`/roles/${role._id}/edit`}
                              aria-label={`Edit ${role.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-primary hover:bg-accent-soft hover:text-on-accent-soft"
                            >
                              <StitchIcon name="edit" className="h-[16px] w-[16px]" />
                            </Link>
                            <button
                              type="button"
                              aria-label={`Delete ${role.name}`}
                              onClick={() => setDeleteTarget(role)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-danger hover:bg-danger-soft cursor-pointer"
                            >
                              <StitchIcon name="delete" className="h-[16px] w-[16px]" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="type-body-sm text-text-secondary tabular-nums">
                        {formatMembersLabel(role.assignedCount)}
                      </span>
                      <Badge
                        variant={getPermissionBadgeVariant(role.enabledCount, totalPermissions)}
                        className="tabular-nums"
                      >
                        {role.enabledCount} / {totalPermissions} enabled
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Role"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.name}"? Roles assigned to staff accounts cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Role"
        destructive
        loading={deleting}
      />
    </div>
  );
};

export default RoleManagement;
