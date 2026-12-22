import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import {
  assignAdminAccountRoleRequest,
  createAdminAccountRequest,
  getAdminAccountByIdRequest,
  getAdminAccountsRequest,
  getAdminRolesRequest,
  updateAdminAccountRequest,
  updateAdminAccountStatusRequest,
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
  Modal,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../UI';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const formatDateTime = (value) => {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getInitials = (name, email) => {
  const source = (name || email || 'A').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

const EMPTY_CREATE_FORM = {
  name: '',
  email: '',
  password: '',
  roleId: '',
};

const EMPTY_EDIT_FORM = {
  name: '',
  email: '',
  roleId: '',
};

const StaffManagement = () => {
  const { admin: currentAdmin, hasPermission } = useAdminAuth();
  const canCreateStaff = hasPermission('admins.create');
  const canManageStaff = hasPermission('admins.manage');

  const [staffList, setStaffList] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit modal state
  const [editingStaff, setEditingStaff] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_EDIT_FORM);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Details modal state
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [detailsData, setDetailsData] = useState(null);

  // Status toggle confirmation state
  const [statusTarget, setStatusTarget] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [accountsRes, rolesRes] = await Promise.all([
        getAdminAccountsRequest(),
        getAdminRolesRequest(),
      ]);
      setStaffList(Array.isArray(accountsRes?.admins) ? accountsRes.admins : []);
      setRoles(Array.isArray(rolesRes?.roles) ? rolesRes.roles : []);
    } catch (err) {
      setError(err.message || 'Unable to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeRoles = useMemo(() => roles.filter((r) => r.isActive), [roles]);

  const summary = useMemo(() => {
    const activeCount = staffList.filter((item) => item.isActive).length;
    return {
      total: staffList.length,
      active: activeCount,
      inactive: staffList.length - activeCount,
      availableRoles: activeRoles.length,
    };
  }, [staffList, activeRoles.length]);

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staffList.filter((item) => {
      if (q) {
        const nameMatch = String(item.name || '').toLowerCase().includes(q);
        const emailMatch = String(item.email || '').toLowerCase().includes(q);
        if (!nameMatch && !emailMatch) return false;
      }

      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;

      if (roleFilter === 'superadmin') {
        if (!item.isSuperadmin) return false;
      } else if (roleFilter === 'unassigned') {
        if (item.isSuperadmin || item.role) return false;
      } else if (roleFilter !== 'all') {
        const itemRoleId = item.role?._id || item.role || '';
        if (String(itemRoleId) !== roleFilter) return false;
      }

      return true;
    });
  }, [staffList, searchQuery, roleFilter, statusFilter]);

  const isTargetProtected = (item) =>
    Boolean(item?.isSuperadmin) || String(item?.id) === String(currentAdmin?.id);

  const openCreateModal = () => {
    setCreateForm(EMPTY_CREATE_FORM);
    setCreateError('');
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (creating) return;

    const trimmedName = createForm.name.trim();
    const trimmedEmail = createForm.email.trim().toLowerCase();

    if (!trimmedName) {
      setCreateError('Staff name is required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setCreateError('Please enter a valid email address.');
      return;
    }
    if (!createForm.password || createForm.password.trim().length < 8) {
      setCreateError(
        'Initial password must be at least 8 characters and include uppercase, lowercase, number, and symbol.'
      );
      return;
    }

    setCreateError('');
    setCreating(true);
    try {
      await createAdminAccountRequest({
        name: trimmedName,
        email: trimmedEmail,
        password: createForm.password,
        roleId: createForm.roleId || null,
      });
      toast.success('Staff account created successfully.');
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      setCreateError(err.message || 'Unable to create staff account.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (staff) => {
    setEditingStaff(staff);
    setEditForm({
      name: staff.name || '',
      email: staff.email || '',
      roleId: staff.role?._id ? String(staff.role._id) : '',
    });
    setEditError('');
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingStaff || savingEdit) return;

    const trimmedName = editForm.name.trim();
    const trimmedEmail = editForm.email.trim().toLowerCase();

    if (!trimmedName) {
      setEditError('Staff name is required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setEditError('Please enter a valid email address.');
      return;
    }

    const originalName = (editingStaff.name || '').trim();
    const originalEmail = (editingStaff.email || '').trim().toLowerCase();
    const originalRoleId = editingStaff.role?._id ? String(editingStaff.role._id) : '';

    const profileChanged = trimmedName !== originalName || trimmedEmail !== originalEmail;
    const roleChanged = editForm.roleId !== originalRoleId;

    if (!profileChanged && !roleChanged) {
      setEditingStaff(null);
      return;
    }

    setEditError('');
    setSavingEdit(true);

    try {
      let currentVersion = typeof editingStaff.__v === 'number' ? editingStaff.__v : 0;

      if (profileChanged) {
        const profileRes = await updateAdminAccountRequest(editingStaff.id, {
          name: trimmedName,
          email: trimmedEmail,
          __v: currentVersion,
        });
        if (typeof profileRes?.admin?.__v === 'number') {
          currentVersion = profileRes.admin.__v;
        }
      }

      if (roleChanged) {
        await assignAdminAccountRoleRequest(editingStaff.id, {
          roleId: editForm.roleId || null,
          __v: currentVersion,
        });
      }

      toast.success('Staff account updated successfully.');
      setEditingStaff(null);
      await loadData();
    } catch (err) {
      setEditError(err.message || 'Unable to update staff account.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleViewDetails = async (staff) => {
    setDetailsOpen(true);
    setDetailsLoading(true);
    setDetailsError('');
    setDetailsData({ admin: staff, effectivePermissions: [] });

    try {
      const res = await getAdminAccountByIdRequest(staff.id);
      setDetailsData({
        admin: res?.admin || staff,
        effectivePermissions: Array.isArray(res?.effectivePermissions)
          ? res.effectivePermissions
          : [],
      });
    } catch (err) {
      setDetailsError(err.message || 'Failed to load staff permissions.');
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || updatingStatus) return;
    setUpdatingStatus(true);
    const nextIsActive = !statusTarget.isActive;
    try {
      await updateAdminAccountStatusRequest(statusTarget.id, {
        isActive: nextIsActive,
        __v: typeof statusTarget.__v === 'number' ? statusTarget.__v : 0,
      });
      toast.success(
        `Staff account ${nextIsActive ? 'activated' : 'deactivated'} successfully.`
      );
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update staff account status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const renderRoleBadge = (staff) => {
    if (staff.isSuperadmin) {
      return <Badge variant="info">Superadmin</Badge>;
    }
    if (!staff.role) {
      return <Badge variant="neutral">Unassigned</Badge>;
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">{staff.role.name}</Badge>
        {staff.role.isActive === false && <Badge variant="warning">Role Inactive</Badge>}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <ToastContainer position="top-right" autoClose={3500} />

      {/* Page Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="type-headline-lg text-text-primary">Staff Management</h2>
          <p className="mt-0.5 type-body-md text-text-secondary">
            Manage internal administrator accounts, role assignments, and account status.
          </p>
        </div>

        {canCreateStaff && (
          <Button onClick={openCreateModal} className="w-full sm:w-auto shrink-0">
            <StitchIcon name="add" className="h-[18px] w-[18px]" />
            Create Staff
          </Button>
        )}
      </section>

      {/* Summary Cards */}
      <section aria-label="Staff summary metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="type-label-sm text-text-secondary">Total Staff</p>
            <p className="mt-1 type-headline-lg text-text-primary tabular-nums">{summary.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="type-label-sm text-text-secondary">Active Staff</p>
            <p className="mt-1 type-headline-lg text-success tabular-nums">{summary.active}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="type-label-sm text-text-secondary">Inactive Staff</p>
            <p className="mt-1 type-headline-lg text-text-muted tabular-nums">
              {summary.inactive}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="type-label-sm text-text-secondary">Available Roles</p>
            <p className="mt-1 type-headline-lg text-accent tabular-nums">
              {summary.availableRoles}
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Search, Filters & Directory */}
      <Card>
        <CardContent className="p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
            <div className="md:col-span-5">
              <Input
                type="search"
                aria-label="Search staff by name or email"
                placeholder="Search staff by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leadingIcon={<StitchIcon name="search" className="h-[16px] w-[16px]" />}
              />
            </div>

            <div className="md:col-span-3">
              <Select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="all">All Roles</option>
                <option value="superadmin">Superadmin</option>
                <option value="unassigned">Unassigned</option>
                {roles.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name}
                    {r.isActive ? '' : ' (Inactive)'}
                  </option>
                ))}
              </Select>
            </div>

            <div className="md:col-span-2">
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>

            <div className="md:col-span-2 md:text-right">
              <p className="type-body-sm text-text-secondary tabular-nums">
                Showing {filteredStaff.length} of {staffList.length}
              </p>
            </div>
          </div>

          {error && (
            <ErrorAlert
              title="Unable to load staff directory"
              message={error}
              onRetry={loadData}
              onDismiss={() => setError('')}
            />
          )}

          {loading ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner size="lg" label="Loading staff directory..." />
            </div>
          ) : filteredStaff.length === 0 ? (
            <EmptyState
              icon="ri-team-line"
              title="No matching staff accounts"
              description={
                searchQuery.trim() || roleFilter !== 'all' || statusFilter !== 'all'
                  ? 'Try adjusting your search or filter criteria.'
                  : 'Create a staff account to delegate catalog and store permissions.'
              }
              action={
                canCreateStaff &&
                !searchQuery.trim() &&
                roleFilter === 'all' &&
                statusFilter === 'all' ? (
                  <Button onClick={openCreateModal}>
                    <StitchIcon name="add" className="h-[16px] w-[16px]" />
                    Create Staff
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff Member</TableHead>
                      <TableHead>Assigned Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Last Login</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStaff.map((staff) => {
                      const protectedAccount = isTargetProtected(staff);
                      return (
                        <TableRow key={staff.id}>
                          <TableCell>
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-accent-soft text-on-accent-soft type-label-md">
                                {getInitials(staff.name, staff.email)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate type-title-sm text-text-primary">
                                  {staff.name}
                                </p>
                                <p className="truncate type-body-sm text-text-secondary">
                                  {staff.email}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>{renderRoleBadge(staff)}</TableCell>
                          <TableCell>
                            <Badge variant={staff.isActive ? 'success' : 'danger'}>
                              {staff.isActive ? 'Active' : 'Inactive'}
                            </Badge>
                          </TableCell>
                          <TableCell className="type-body-sm text-text-secondary whitespace-nowrap">
                            {formatDateTime(staff.lastLoginAt)}
                          </TableCell>
                          <TableCell className="type-body-sm text-text-secondary whitespace-nowrap">
                            {formatDate(staff.createdAt)}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                iconOnly
                                aria-label={`View ${staff.name}`}
                                title={`View ${staff.name}`}
                                onClick={() => handleViewDetails(staff)}
                              >
                                <StitchIcon name="eye" className="h-[16px] w-[16px]" />
                              </Button>

                              {canManageStaff && !protectedAccount && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    iconOnly
                                    aria-label={`Edit ${staff.name}`}
                                    title={`Edit ${staff.name}`}
                                    onClick={() => openEditModal(staff)}
                                  >
                                    <StitchIcon name="edit" className="h-[15px] w-[15px]" />
                                  </Button>

                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setStatusTarget(staff)}
                                  >
                                    {staff.isActive ? 'Deactivate' : 'Activate'}
                                  </Button>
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

              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {filteredStaff.map((staff) => {
                  const protectedAccount = isTargetProtected(staff);
                  return (
                    <div
                      key={staff.id}
                      className="rounded-lg border border-border bg-surface p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-accent-soft text-on-accent-soft type-label-md">
                          {getInitials(staff.name, staff.email)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="truncate type-title-sm text-text-primary">{staff.name}</h3>
                            <Badge variant={staff.isActive ? 'success' : 'danger'}>
                              {staff.isActive ? 'Active' : 'Inactive'}
                            </Badge>
                          </div>
                          <p className="truncate type-body-sm text-text-secondary">{staff.email}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                        {renderRoleBadge(staff)}
                        <span className="type-body-sm text-text-muted">
                          Last login: {formatDateTime(staff.lastLoginAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => handleViewDetails(staff)}
                        >
                          View
                        </Button>
                        {canManageStaff && !protectedAccount && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => openEditModal(staff)}
                            >
                              Edit
                            </Button>
                            <Button
                              variant={staff.isActive ? 'destructive' : 'outline'}
                              size="sm"
                              className="w-full"
                              onClick={() => setStatusTarget(staff)}
                            >
                              {staff.isActive ? 'Deactivate Account' : 'Activate Account'}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Create Staff Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Create Staff Account"
        size="md"
        closeOnBackdrop={!creating}
        footer={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button type="submit" form="create-staff-form" loading={creating} disabled={creating}>
              {creating ? 'Creating...' : 'Create Staff'}
            </Button>
          </div>
        }
      >
        <form id="create-staff-form" onSubmit={handleCreateSubmit} className="space-y-4" noValidate>
          {createError && (
            <ErrorAlert
              title="Unable to create staff"
              message={createError}
              onDismiss={() => setCreateError('')}
            />
          )}

          <Input
            label="Full Name"
            placeholder="e.g. Ananya Mehta"
            value={createForm.name}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
            disabled={creating}
            required
          />

          <Input
            label="Email Address"
            type="email"
            placeholder="ananya@marwarshop.com"
            value={createForm.email}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, email: e.target.value }))}
            disabled={creating}
            required
          />

          <Input
            label="Initial Password"
            type="password"
            autoComplete="new-password"
            placeholder="Minimum 8 strong characters"
            helperText="Must include uppercase, lowercase, number, and symbol."
            value={createForm.password}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, password: e.target.value }))}
            disabled={creating}
            required
          />

          <Select
            label="Assign Role"
            value={createForm.roleId}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, roleId: e.target.value }))}
            disabled={creating}
          >
            <option value="">No Role (Unassigned)</option>
            {activeRoles.map((role) => (
              <option key={role._id} value={role._id}>
                {role.name}
              </option>
            ))}
          </Select>
        </form>
      </Modal>

      {/* Edit Staff Modal */}
      <Modal
        isOpen={Boolean(editingStaff)}
        onClose={() => !savingEdit && setEditingStaff(null)}
        title={editingStaff ? `Edit Staff: ${editingStaff.name}` : 'Edit Staff'}
        size="md"
        closeOnBackdrop={!savingEdit}
        footer={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setEditingStaff(null)} disabled={savingEdit}>
              Cancel
            </Button>
            <Button type="submit" form="edit-staff-form" loading={savingEdit} disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        }
      >
        <form id="edit-staff-form" onSubmit={handleEditSubmit} className="space-y-4" noValidate>
          {editError && (
            <ErrorAlert
              title="Unable to update staff"
              message={editError}
              onDismiss={() => setEditError('')}
            />
          )}

          <Input
            label="Full Name"
            value={editForm.name}
            onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
            disabled={savingEdit}
            required
          />

          <Input
            label="Email Address"
            type="email"
            value={editForm.email}
            onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
            disabled={savingEdit}
            required
          />

          <Select
            label="Assigned Role"
            value={editForm.roleId}
            onChange={(e) => setEditForm((prev) => ({ ...prev, roleId: e.target.value }))}
            disabled={savingEdit}
          >
            <option value="">No Role (Unassigned)</option>
            {editingStaff?.role && editingStaff.role.isActive === false && (
              <option value={editingStaff.role._id} disabled>
                {editingStaff.role.name} (Inactive — select an active role to reassign)
              </option>
            )}
            {activeRoles.map((role) => (
              <option key={role._id} value={role._id}>
                {role.name}
              </option>
            ))}
          </Select>
        </form>
      </Modal>

      {/* Staff Details Modal */}
      <Modal
        isOpen={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        title={detailsData?.admin ? `Staff: ${detailsData.admin.name}` : 'Staff Details'}
        size="lg"
        footer={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setDetailsOpen(false)}>
              Close
            </Button>
            {canManageStaff &&
              detailsData?.admin &&
              !isTargetProtected(detailsData.admin) && (
                <Button
                  onClick={() => {
                    const target = detailsData.admin;
                    setDetailsOpen(false);
                    openEditModal(target);
                  }}
                >
                  Edit Staff
                </Button>
              )}
          </div>
        }
      >
        {detailsData?.admin && (
          <div className="space-y-5">
            {detailsError && (
              <ErrorAlert
                title="Permissions unavailable"
                message={detailsError}
                onDismiss={() => setDetailsError('')}
              />
            )}

            <dl className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface-muted/40 p-4 sm:grid-cols-2">
              <div>
                <dt className="type-label-sm text-text-secondary">Name</dt>
                <dd className="mt-1 type-body-md text-text-primary font-medium">
                  {detailsData.admin.name}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Email</dt>
                <dd className="mt-1 type-body-md text-text-primary break-all">
                  {detailsData.admin.email}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Role</dt>
                <dd className="mt-1">{renderRoleBadge(detailsData.admin)}</dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Status</dt>
                <dd className="mt-1">
                  <Badge variant={detailsData.admin.isActive ? 'success' : 'danger'}>
                    {detailsData.admin.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Superadmin</dt>
                <dd className="mt-1 type-body-sm text-text-primary">
                  {detailsData.admin.isSuperadmin ? 'Yes (Protected Superadmin)' : 'No'}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Account ID</dt>
                <dd className="mt-1 type-mono-sm text-text-secondary break-all">
                  {detailsData.admin.id}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Last Login</dt>
                <dd className="mt-1 type-body-sm text-text-secondary">
                  {formatDateTime(detailsData.admin.lastLoginAt)}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Created At</dt>
                <dd className="mt-1 type-body-sm text-text-secondary">
                  {formatDateTime(detailsData.admin.createdAt)}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <p className="type-label-sm text-text-secondary">
                Effective Permissions ({detailsData.effectivePermissions.length})
              </p>
              {detailsLoading ? (
                <LoadingSpinner size="sm" label="Loading effective permissions..." />
              ) : detailsData.effectivePermissions.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {detailsData.effectivePermissions.map((perm) => (
                    <Badge key={perm} variant="neutral" className="type-mono-sm">
                      {perm}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="type-body-sm text-text-muted">No effective permissions assigned.</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Activate / Deactivate Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={() => !updatingStatus && setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        title={statusTarget?.isActive ? 'Deactivate Staff Account' : 'Activate Staff Account'}
        description={
          statusTarget
            ? statusTarget.isActive
              ? `Are you sure you want to deactivate "${statusTarget.name}" (${statusTarget.email})? Existing sessions will be invalidated immediately.`
              : `Activate "${statusTarget.name}" (${statusTarget.email}) so they can sign in to the Admin Panel?`
            : ''
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        destructive={Boolean(statusTarget?.isActive)}
        loading={updatingStatus}
      />
    </div>
  );
};

export default StaffManagement;
