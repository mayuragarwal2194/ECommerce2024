import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  deleteCmsPage,
  getCmsPages,
  updateCmsPageStatus,
} from '../../Services/api';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import StitchIcon from '../../assets/icons/StitchIcon';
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

const STATUS_BADGE_VARIANT = {
  published: 'success',
  draft: 'warning',
  archived: 'neutral',
};

const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const ViewCmsPages = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission('pages.manage');
  const message = location.state?.message;

  const [pages, setPages] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewPage, setPreviewPage] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (message) {
      toast.success(message);
      navigate(location.pathname, { replace: true });
    }
  }, [message, navigate, location.pathname]);

  const fetchPages = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getCmsPages();
      setPages(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Failed to fetch CMS pages');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPages();
  }, [fetchPages]);

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pages.filter((p) => {
      const matchesQuery =
        !q ||
        (p.title || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [pages, searchQuery, statusFilter]);

  const handleStatusToggle = async (page, nextStatus) => {
    try {
      await updateCmsPageStatus(page._id, nextStatus);
      toast.success(`Page marked as ${nextStatus}`);
      fetchPages();
    } catch (err) {
      toast.error(err.message || 'Failed to update page status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCmsPage(deleteTarget._id);
      toast.success('Page deleted successfully');
      setDeleteTarget(null);
      fetchPages();
    } catch (err) {
      toast.error(err.message || 'Failed to delete page');
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'title',
      header: 'Page',
      render: (page) => (
        <div className="min-w-0">
          <span className="block truncate type-title-sm text-text-primary">{page.title}</span>
          {page.excerpt && (
            <span className="block truncate type-body-sm text-text-secondary">
              {page.excerpt}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'slug',
      header: 'Slug',
      cellClassName: 'whitespace-nowrap',
      render: (page) => (
        <span className="type-mono-sm text-text-secondary">/pages/{page.slug}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (page) => (
        <Badge variant={STATUS_BADGE_VARIANT[page.status] || 'neutral'} dot>
          {page.status}
        </Badge>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Last Updated',
      cellClassName: 'whitespace-nowrap text-text-secondary',
      render: (page) => formatDate(page.updatedAt),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (page) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPreviewPage(page)}
            title={`Preview ${page.title}`}
          >
            Preview
          </Button>
          {canManage && (
            <>
              {page.status !== 'published' ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleStatusToggle(page, 'published')}
                >
                  Publish
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleStatusToggle(page, 'archived')}
                >
                  Archive
                </Button>
              )}
              <Link to={`/pages/edit/${page._id}`} state={{ page }}>
                <Button variant="ghost" size="sm">
                  Edit
                </Button>
              </Link>
              <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(page)}>
                Delete
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  const isFiltered = Boolean(searchQuery.trim()) || statusFilter !== 'all';

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex items-start justify-between gap-3 sm:items-center">
        <div>
          <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
            Storefront Content
          </span>
          <h2 className="mt-1 type-headline-md md:type-headline-lg text-text-primary">
            CMS Pages
          </h2>
          <p className="type-body-sm text-text-secondary">
            Manage informational pages (About Us, FAQ, Privacy Policy, Terms) independently of product categories.
          </p>
        </div>

        {canManage && (
          <Link to="/pages/add" className="shrink-0">
            <Button className="whitespace-nowrap">
              <StitchIcon name="add" className="h-[16px] w-[16px]" />
              <span>Add Page</span>
            </Button>
          </Link>
        )}
      </section>

      {error && (
        <ErrorAlert
          title="Unable to load CMS pages"
          message={error}
          onRetry={fetchPages}
          onDismiss={() => setError('')}
        />
      )}

      {loading ? (
        <Card className="flex items-center justify-center py-12">
          <LoadingSpinner size="md" label="Loading CMS pages..." />
        </Card>
      ) : (
        <Card className="p-4 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex-1 max-w-sm">
              <Input
                id="cms-page-search"
                type="search"
                placeholder="Search by title or slug..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
              />
            </div>
            <Select
              id="cms-page-status-filter"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full sm:w-44"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </Select>
          </div>

          <DataTable
            columns={columns}
            data={filteredPages}
            rowKey="_id"
            withCard={false}
            ariaLabel="CMS pages"
            emptyState={
              isFiltered ? (
                <EmptyState
                  icon="search_off"
                  title="No matching pages"
                  description="Try adjusting your search or status filter."
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                      }}
                    >
                      Clear Filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon="description"
                  title="No CMS pages yet"
                  description="Create your first informational page such as About Us, FAQ, or Privacy Policy."
                  action={
                    canManage ? (
                      <Link to="/pages/add">
                        <Button>Add Page</Button>
                      </Link>
                    ) : null
                  }
                />
              )
            }
          />
        </Card>
      )}

      {/* Safe Escaped Plain-Text / Markdown Preview Modal */}
      <Modal
        isOpen={Boolean(previewPage)}
        onClose={() => setPreviewPage(null)}
        title={previewPage ? `Preview: ${previewPage.title}` : 'Page Preview'}
        size="lg"
        footer={
          <Button variant="outline" onClick={() => setPreviewPage(null)}>
            Close
          </Button>
        }
      >
        {previewPage && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
              <Badge variant={STATUS_BADGE_VARIANT[previewPage.status] || 'neutral'}>
                {previewPage.status}
              </Badge>
              <span className="type-mono-sm text-text-secondary">/pages/{previewPage.slug}</span>
            </div>
            {previewPage.excerpt && (
              <p className="type-body-md text-text-secondary italic">{previewPage.excerpt}</p>
            )}
            <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-surface-muted/40 p-4 font-sans type-body-md text-text-primary">
              {previewPage.content || '(No content yet)'}
            </pre>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete CMS Page"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.title}" (/pages/${deleteTarget.slug})?`
            : ''
        }
        confirmLabel="Delete Page"
        destructive
        loading={deleting}
      />

      <ToastContainer />
    </div>
  );
};

export default ViewCmsPages;
