import { useCallback, useEffect, useState } from 'react';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  deleteAdminContact,
  getAdminContactById,
  getAdminContacts,
  updateAdminContact,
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
  Textarea,
} from '../UI';

const STATUS_BADGE = {
  new: { variant: 'info', label: 'New' },
  in_progress: { variant: 'warning', label: 'In Progress' },
  resolved: { variant: 'success', label: 'Resolved' },
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const ContactManagement = () => {
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission('contacts.manage');

  const [contacts, setContacts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedContact, setSelectedContact] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editStatus, setEditStatus] = useState('new');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchContacts = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getAdminContacts({
        page,
        limit: 15,
        search: searchQuery,
        status: statusFilter,
      });
      setContacts(Array.isArray(data.contacts) ? data.contacts : []);
      if (data.pagination) {
        setPagination(data.pagination);
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch contact submissions');
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, statusFilter]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleStatusFilterChange = (e) => {
    setPage(1);
    setStatusFilter(e.target.value);
  };

  const handleOpenDetail = async (contact) => {
    setSelectedContact(contact);
    setEditStatus(contact.status || 'new');
    setEditNotes('');
    setDetailLoading(true);
    try {
      const data = await getAdminContactById(contact._id);
      if (data.contact) {
        setSelectedContact(data.contact);
        setEditStatus(data.contact.status || 'new');
        setEditNotes(data.contact.adminNotes || '');
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load contact details');
      setSelectedContact(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    if (!selectedContact || !canManage) return;
    setSaving(true);
    try {
      const data = await updateAdminContact(selectedContact._id, {
        status: editStatus,
        adminNotes: editNotes,
      });
      toast.success('Contact submission updated');
      if (data.contact) {
        setSelectedContact(data.contact);
      }
      fetchContacts();
    } catch (err) {
      toast.error(err.message || 'Failed to update contact submission');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setDeleting(true);
    try {
      await deleteAdminContact(deleteTarget._id);
      toast.success('Contact submission deleted');
      if (selectedContact?._id === deleteTarget._id) {
        setSelectedContact(null);
      }
      setDeleteTarget(null);
      if (contacts.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        fetchContacts();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to delete contact submission');
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'username',
      header: 'Customer',
      render: (row) => (
        <div className="min-w-0">
          <p className="type-label-md text-text-primary truncate">{row.username}</p>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email',
      render: (row) => (
        <span className="type-body-sm text-text-secondary break-all">{row.email}</span>
      ),
    },
    {
      key: 'submittedAt',
      header: 'Submitted',
      render: (row) => (
        <span className="type-body-sm text-text-secondary whitespace-nowrap">
          {formatDateTime(row.submittedAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const badge = STATUS_BADGE[row.status] || STATUS_BADGE.new;
        return (
          <Badge variant={badge.variant} dot>
            {badge.label}
          </Badge>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => handleOpenDetail(row)}>
            View
          </Button>
          {canManage && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setDeleteTarget(row)}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <ToastContainer position="top-right" autoClose={3000} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-heading-lg text-text-primary">Contact Messages</h1>
          <p className="mt-1 type-body-sm text-text-muted">
            Review customer inquiries, track resolution status, and record internal notes.
          </p>
        </div>
        <Button variant="secondary" onClick={fetchContacts} disabled={loading}>
          Refresh
        </Button>
      </div>

      <Card padding="md">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <Input
              label="Search"
              placeholder="Search by name or email..."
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
              <option value="new">New</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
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

      {error && (
        <ErrorAlert
          message={error}
          onRetry={fetchContacts}
        />
      )}

      {loading ? (
        <Card padding="lg">
          <div className="flex justify-center py-8">
            <LoadingSpinner label="Loading contact submissions..." />
          </div>
        </Card>
      ) : (
        <>
          <DataTable
            columns={columns}
            data={contacts}
            rowKey="_id"
            ariaLabel="Contact submissions"
            emptyState={
              <Card padding="lg">
                <EmptyState
                  title="No contact submissions found"
                  description={
                    searchQuery || statusFilter !== 'all'
                      ? 'Try adjusting your search or status filter.'
                      : 'Customer messages submitted on the storefront will appear here.'
                  }
                />
              </Card>
            }
          />

          {pagination.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="type-body-sm text-text-muted">
                Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        isOpen={Boolean(selectedContact)}
        onClose={() => setSelectedContact(null)}
        title="Contact Submission Details"
        size="lg"
      >
        {detailLoading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner label="Loading details..." />
          </div>
        ) : (
          selectedContact && (
            <form onSubmit={handleSaveDetails} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted p-4 sm:grid-cols-2">
                <div>
                  <p className="type-label-sm text-text-muted">Customer Name</p>
                  <p className="type-body-md text-text-primary">{selectedContact.username}</p>
                </div>
                <div>
                  <p className="type-label-sm text-text-muted">Email</p>
                  <p className="type-body-md text-text-primary break-all">{selectedContact.email}</p>
                </div>
                <div>
                  <p className="type-label-sm text-text-muted">Submitted At</p>
                  <p className="type-body-sm text-text-secondary">
                    {formatDateTime(selectedContact.submittedAt)}
                  </p>
                </div>
                <div>
                  <p className="type-label-sm text-text-muted">Last Updated</p>
                  <p className="type-body-sm text-text-secondary">
                    {formatDateTime(selectedContact.updatedAt)}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-1.5 type-label-lg text-text-primary">Message</p>
                <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-surface-muted p-3 type-body-md text-text-primary">
                  {selectedContact.message || '—'}
                </div>
              </div>

              <Select
                label="Status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
                disabled={!canManage || saving}
              >
                <option value="new">New</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </Select>

              <Textarea
                label="Admin Notes"
                rows={3}
                maxLength={2000}
                placeholder="Add internal notes about this inquiry..."
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                disabled={!canManage || saving}
                helperText="Visible to administrators only (max 2000 characters)."
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {canManage ? (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={saving}
                    onClick={() => setDeleteTarget(selectedContact)}
                  >
                    Delete
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setSelectedContact(null)}
                  >
                    Close
                  </Button>
                  {canManage && (
                    <Button type="submit" variant="primary" disabled={saving}>
                      {saving ? 'Saving...' : 'Save Changes'}
                    </Button>
                  )}
                </div>
              </div>
            </form>
          )
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Contact Submission"
        message={`Are you sure you want to permanently delete the inquiry from "${deleteTarget?.username || ''}"?`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
};

export default ContactManagement;
