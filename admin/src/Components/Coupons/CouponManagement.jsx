import { useCallback, useEffect, useState } from 'react';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  createAdminCoupon,
  deleteAdminCoupon,
  getAdminCoupons,
  updateAdminCoupon,
} from '../../Services/api';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  Select,
} from '../UI';

const INITIAL_FORM = {
  code: '',
  discountType: 'percentage',
  discountValue: '',
  minimumOrderValue: '0',
  maximumDiscountValue: '',
  expiresAt: '',
  usageLimit: '',
  perUserLimit: '',
  isActive: true,
};

const toDateTimeLocalValue = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const validateCouponForm = (form, isEditing) => {
  const errors = {};
  const normalizedCode = String(form.code || '').trim().toUpperCase();
  if (!normalizedCode) {
    errors.code = 'Coupon code is required.';
  } else if (normalizedCode.length > 64) {
    errors.code = 'Coupon code must be 64 characters or fewer.';
  }

  if (form.discountType !== 'percentage' && form.discountType !== 'fixed') {
    errors.discountType = 'Select a valid discount type.';
  }

  const discountVal = Number(form.discountValue);
  if (form.discountValue === '' || !Number.isFinite(discountVal) || discountVal <= 0) {
    errors.discountValue = 'Discount value must be greater than 0.';
  } else if (form.discountType === 'percentage' && discountVal > 100) {
    errors.discountValue = 'Percentage discount cannot exceed 100%.';
  }

  const minVal = form.minimumOrderValue === '' ? 0 : Number(form.minimumOrderValue);
  if (!Number.isFinite(minVal) || minVal < 0) {
    errors.minimumOrderValue = 'Minimum order value cannot be negative.';
  }

  if (form.maximumDiscountValue !== '') {
    const maxVal = Number(form.maximumDiscountValue);
    if (!Number.isFinite(maxVal) || maxVal <= 0) {
      errors.maximumDiscountValue = 'Maximum discount must be greater than 0.';
    }
  }

  if (!form.expiresAt) {
    errors.expiresAt = 'Expiry date and time are required.';
  } else {
    const parsedExpiry = new Date(form.expiresAt);
    if (Number.isNaN(parsedExpiry.getTime())) {
      errors.expiresAt = 'Enter a valid expiry date.';
    } else if (!isEditing && parsedExpiry <= new Date()) {
      errors.expiresAt = 'Expiry date must be in the future.';
    }
  }

  if (form.usageLimit !== '') {
    const uLimit = Number(form.usageLimit);
    if (!Number.isInteger(uLimit) || uLimit < 1) {
      errors.usageLimit = 'Global usage limit must be a positive integer.';
    }
  }

  if (form.perUserLimit !== '') {
    const pLimit = Number(form.perUserLimit);
    if (!Number.isInteger(pLimit) || pLimit < 1) {
      errors.perUserLimit = 'Per-user limit must be a positive integer.';
    }
  }

  return errors;
};

const CouponManagement = () => {
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission('coupons.manage');

  const [coupons, setCoupons] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formApiError, setFormApiError] = useState('');
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCoupons = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await getAdminCoupons({
        page,
        limit: 15,
        search: searchQuery,
        status: statusFilter,
      });
      setCoupons(Array.isArray(res.data) ? res.data : []);
      if (res.pagination) {
        setPagination(res.pagination);
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch coupons');
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, statusFilter]);

  useEffect(() => {
    fetchCoupons();
  }, [fetchCoupons]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim().toUpperCase());
  };

  const handleStatusFilterChange = (e) => {
    setPage(1);
    setStatusFilter(e.target.value);
  };

  const openCreateModal = () => {
    setEditingCoupon(null);
    setForm(INITIAL_FORM);
    setFieldErrors({});
    setFormApiError('');
    setFormModalOpen(true);
  };

  const openEditModal = (coupon) => {
    setEditingCoupon(coupon);
    setForm({
      code: coupon.code || '',
      discountType: coupon.discountType || 'percentage',
      discountValue: coupon.discountValue !== undefined && coupon.discountValue !== null ? String(coupon.discountValue) : '',
      minimumOrderValue:
        coupon.minimumOrderValue !== undefined && coupon.minimumOrderValue !== null
          ? String(coupon.minimumOrderValue)
          : '0',
      maximumDiscountValue:
        coupon.maximumDiscountValue !== undefined && coupon.maximumDiscountValue !== null
          ? String(coupon.maximumDiscountValue)
          : '',
      expiresAt: toDateTimeLocalValue(coupon.expiresAt),
      usageLimit:
        coupon.usageLimit !== undefined && coupon.usageLimit !== null ? String(coupon.usageLimit) : '',
      perUserLimit:
        coupon.perUserLimit !== undefined && coupon.perUserLimit !== null ? String(coupon.perUserLimit) : '',
      isActive: Boolean(coupon.isActive),
    });
    setFieldErrors({});
    setFormApiError('');
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    if (saving) return;
    setFormModalOpen(false);
    setEditingCoupon(null);
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (formApiError) setFormApiError('');
  };

  const handleSaveCoupon = async (e) => {
    e.preventDefault();
    if (!canManage || saving) return;

    const errors = validateCouponForm(form, Boolean(editingCoupon));
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const payload = {
      code: form.code.trim().toUpperCase(),
      discountType: form.discountType,
      discountValue: Number(form.discountValue),
      minimumOrderValue: form.minimumOrderValue === '' ? 0 : Number(form.minimumOrderValue),
      maximumDiscountValue: form.maximumDiscountValue === '' ? null : Number(form.maximumDiscountValue),
      expiresAt: new Date(form.expiresAt).toISOString(),
      usageLimit: form.usageLimit === '' ? null : Number(form.usageLimit),
      perUserLimit: form.perUserLimit === '' ? null : Number(form.perUserLimit),
      isActive: Boolean(form.isActive),
    };

    setSaving(true);
    setFormApiError('');
    try {
      if (editingCoupon) {
        await updateAdminCoupon(editingCoupon._id, payload);
        toast.success(`Coupon "${payload.code}" updated`);
      } else {
        await createAdminCoupon(payload);
        toast.success(`Coupon "${payload.code}" created`);
      }
      setFormModalOpen(false);
      setEditingCoupon(null);
      fetchCoupons();
    } catch (err) {
      const msg = err.message || 'Failed to save coupon';
      setFormApiError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!toggleTarget || !canManage || toggling) return;
    setToggling(true);
    try {
      const nextActive = !toggleTarget.isActive;
      await updateAdminCoupon(toggleTarget._id, { isActive: nextActive });
      toast.success(`Coupon "${toggleTarget.code}" ${nextActive ? 'activated' : 'deactivated'}`);
      setToggleTarget(null);
      fetchCoupons();
    } catch (err) {
      toast.error(err.message || 'Failed to update coupon status');
    } finally {
      setToggling(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canManage || deleting) return;
    setDeleting(true);
    try {
      await deleteAdminCoupon(deleteTarget._id);
      toast.success(`Coupon "${deleteTarget.code}" deleted`);
      setDeleteTarget(null);
      if (coupons.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        fetchCoupons();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to delete coupon');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'code',
      header: 'Code',
      render: (row) => (
        <div className="min-w-0">
          <p className="type-label-md font-mono text-text-primary truncate">{row.code}</p>
          <p className="type-caption text-text-muted">
            Min: ₹{Number(row.minimumOrderValue || 0).toFixed(0)}
          </p>
        </div>
      ),
    },
    {
      key: 'discount',
      header: 'Discount',
      render: (row) => (
        <div className="min-w-0">
          <p className="type-label-md text-text-primary">
            {row.discountType === 'percentage'
              ? `${row.discountValue}%`
              : `₹${Number(row.discountValue).toFixed(2)}`}
          </p>
          {row.maximumDiscountValue !== null && row.maximumDiscountValue !== undefined && (
            <p className="type-caption text-text-muted">Max: ₹{row.maximumDiscountValue}</p>
          )}
        </div>
      ),
    },
    {
      key: 'usage',
      header: 'Usage',
      render: (row) => (
        <div className="min-w-0">
          <p className="type-body-sm text-text-primary">
            {row.usedCount ?? 0} / {row.usageLimit ?? '∞'}
          </p>
          <p className="type-caption text-text-muted">
            Per user: {row.perUserLimit ?? '∞'}
          </p>
        </div>
      ),
    },
    {
      key: 'expiresAt',
      header: 'Expiry',
      render: (row) => {
        const isExpired = row.expiresAt && new Date(row.expiresAt) <= new Date();
        return (
          <div>
            <span className="type-body-sm text-text-secondary whitespace-nowrap">
              {formatDateTime(row.expiresAt)}
            </span>
            {isExpired && (
              <p className="type-caption text-danger">Expired</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.isActive ? 'success' : 'neutral'} dot>
          {row.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => {
        if (!canManage) {
          return <span className="type-caption text-text-muted">View only</span>;
        }
        const hasUsage = (row.usedCount || 0) > 0 || (row.activeReservationsCount || 0) > 0;
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => openEditModal(row)}>
              Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setToggleTarget(row)}
            >
              {row.isActive ? 'Deactivate' : 'Activate'}
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={hasUsage}
              title={hasUsage ? 'Coupons with redemptions cannot be deleted; deactivate instead.' : 'Delete coupon'}
              onClick={() => setDeleteTarget(row)}
            >
              Delete
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <ToastContainer position="top-right" autoClose={3000} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-heading-lg text-text-primary">Coupons</h1>
          <p className="mt-1 type-body-sm text-text-muted">
            Create and manage discount codes, eligibility thresholds, and redemption limits.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={fetchCoupons} disabled={loading}>
            Refresh
          </Button>
          {canManage && (
            <Button variant="primary" onClick={openCreateModal}>
              Add Coupon
            </Button>
          )}
        </div>
      </div>

      <Card padding="md">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <Input
              label="Search"
              placeholder="Search by coupon code..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select
              label="Status"
              value={statusFilter}
              onChange={handleStatusFilterChange}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
          <Button type="submit" variant="primary" disabled={loading}>
            Search
          </Button>
          {(searchQuery || statusFilter !== 'all') && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSearchInput('');
                setSearchQuery('');
                setStatusFilter('all');
                setPage(1);
              }}
            >
              Reset
            </Button>
          )}
        </form>
      </Card>

      {error && <ErrorAlert message={error} onRetry={fetchCoupons} />}

      {loading ? (
        <Card padding="lg">
          <div className="flex justify-center py-8">
            <LoadingSpinner label="Loading coupons..." />
          </div>
        </Card>
      ) : (
        <>
          <DataTable
            columns={columns}
            data={coupons}
            rowKey="_id"
            ariaLabel="Coupons"
            emptyState={
              <Card padding="lg">
                <EmptyState
                  title="No coupons found"
                  description={
                    searchQuery || statusFilter !== 'all'
                      ? 'Try clearing your search or status filter.'
                      : 'Create your first discount coupon to get started.'
                  }
                  action={
                    canManage && !searchQuery && statusFilter === 'all' ? (
                      <Button variant="primary" onClick={openCreateModal}>
                        Add Coupon
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            }
          />

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="type-body-sm text-text-muted">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Create / Edit Coupon Modal */}
      <Modal
        isOpen={formModalOpen}
        onClose={closeFormModal}
        title={editingCoupon ? `Edit Coupon: ${editingCoupon.code}` : 'Add New Coupon'}
        size="lg"
      >
        <form onSubmit={handleSaveCoupon} className="space-y-4">
          {formApiError && <ErrorAlert message={formApiError} />}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Coupon Code"
              required
              placeholder="e.g. SAVE20"
              value={form.code}
              error={fieldErrors.code}
              onChange={(e) => handleFieldChange('code', e.target.value.toUpperCase())}
            />

            <Select
              label="Discount Type"
              required
              value={form.discountType}
              error={fieldErrors.discountType}
              onChange={(e) => handleFieldChange('discountType', e.target.value)}
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed Amount (₹)</option>
            </Select>

            <Input
              label={form.discountType === 'percentage' ? 'Discount Percentage (%)' : 'Discount Amount (₹)'}
              type="number"
              step="0.01"
              min="0.01"
              max={form.discountType === 'percentage' ? '100' : undefined}
              required
              value={form.discountValue}
              error={fieldErrors.discountValue}
              onChange={(e) => handleFieldChange('discountValue', e.target.value)}
            />

            <Input
              label="Minimum Order Value (₹)"
              type="number"
              step="0.01"
              min="0"
              value={form.minimumOrderValue}
              error={fieldErrors.minimumOrderValue}
              onChange={(e) => handleFieldChange('minimumOrderValue', e.target.value)}
            />

            <Input
              label="Maximum Discount Cap (₹, optional)"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Leave blank for no cap"
              value={form.maximumDiscountValue}
              error={fieldErrors.maximumDiscountValue}
              onChange={(e) => handleFieldChange('maximumDiscountValue', e.target.value)}
            />

            <Input
              label="Expiry Date & Time"
              type="datetime-local"
              required
              value={form.expiresAt}
              error={fieldErrors.expiresAt}
              onChange={(e) => handleFieldChange('expiresAt', e.target.value)}
            />

            <Input
              label="Global Usage Limit (optional)"
              type="number"
              step="1"
              min="1"
              placeholder="Leave blank for unlimited"
              value={form.usageLimit}
              error={fieldErrors.usageLimit}
              onChange={(e) => handleFieldChange('usageLimit', e.target.value)}
            />

            <Input
              label="Per-User Limit (optional)"
              type="number"
              step="1"
              min="1"
              placeholder="Leave blank for unlimited"
              value={form.perUserLimit}
              error={fieldErrors.perUserLimit}
              onChange={(e) => handleFieldChange('perUserLimit', e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => handleFieldChange('isActive', e.target.checked)}
              className="h-4 w-4 rounded border-border text-accent focus:ring-accent"
            />
            <span className="type-label-md text-text-primary">Coupon is active</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={closeFormModal} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : editingCoupon ? 'Save Changes' : 'Create Coupon'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Activate / Deactivate Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(toggleTarget)}
        onClose={() => !toggling && setToggleTarget(null)}
        onConfirm={handleConfirmToggleStatus}
        title={toggleTarget?.isActive ? 'Deactivate Coupon' : 'Activate Coupon'}
        message={
          toggleTarget?.isActive
            ? `Deactivate "${toggleTarget?.code}"? Customers will no longer be able to apply or checkout with this coupon.`
            : `Activate "${toggleTarget?.code}" so eligible customers can apply it?`
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        variant={toggleTarget?.isActive ? 'warning' : 'primary'}
        loading={toggling}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Coupon"
        message={`Permanently delete coupon "${deleteTarget?.code}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
};

export default CouponManagement;
