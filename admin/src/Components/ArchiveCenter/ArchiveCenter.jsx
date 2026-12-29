import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  getArchiveItemsRequest,
  getCategoryImpact,
  restoreCategory,
} from '../../Services/api';
import StitchIcon from '../../assets/icons/StitchIcon';
import { CategoryNameCell, CategoryThumbnail } from '../Categories/Shared/categoryCells';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
} from '../UI';

const DEFAULT_PAGE_SIZE = 15;

const formatArchiveDate = (value) => {
  if (!value) return 'Not recorded';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Not recorded';
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const ENTITY_IMPACT_LOADERS = {
  categories: (id) => getCategoryImpact(id),
};

const ENTITY_RESTORERS = {
  categories: (id, options) => restoreCategory(id, options),
};

const ArchiveCenter = () => {
  const [items, setItems] = useState([]);
  const [modules, setModules] = useState([]);
  const [activeModule, setActiveModule] = useState('');
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // View / Restore modal state ('view' | 'restore')
  const [modalMode, setModalMode] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState('');
  const [impactData, setImpactData] = useState(null);
  const [restoreDescendants, setRestoreDescendants] = useState(false);
  const [modalError, setModalError] = useState('');
  const [restoring, setRestoring] = useState(false);

  const loadArchiveItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getArchiveItemsRequest({
        module: activeModule,
        search: searchQuery.trim(),
        page,
        limit: DEFAULT_PAGE_SIZE,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setModules(Array.isArray(data?.modules) ? data.modules : []);
      if (data?.activeModule && !activeModule) {
        setActiveModule(data.activeModule);
      }
      if (data?.pagination) {
        setPagination(data.pagination);
      }
    } catch (err) {
      setError(err.message || 'Failed to load archived items');
    } finally {
      setLoading(false);
    }
  }, [activeModule, searchQuery, page]);

  useEffect(() => {
    loadArchiveItems();
  }, [loadArchiveItems]);

  const closeModal = useCallback(() => {
    if (restoring) return;
    setModalMode(null);
    setSelectedItem(null);
    setImpactData(null);
    setImpactError('');
    setModalError('');
    setRestoreDescendants(false);
  }, [restoring]);

  const openItemModal = useCallback(async (mode, item) => {
    setModalMode(mode);
    setSelectedItem(item);
    setImpactData(null);
    setImpactError('');
    setModalError('');
    setRestoreDescendants(false);

    const loadImpact = ENTITY_IMPACT_LOADERS[item.entityType];
    if (!loadImpact) return;

    setImpactLoading(true);
    try {
      const impact = await loadImpact(item._id);
      setImpactData(impact);
    } catch (err) {
      setImpactError(err.message || 'Unable to inspect item dependencies.');
    } finally {
      setImpactLoading(false);
    }
  }, []);

  const handleConfirmRestore = async () => {
    if (!selectedItem || restoring) return;
    const restoreAction = ENTITY_RESTORERS[selectedItem.entityType];
    if (!restoreAction) {
      setModalError(`Restore is not supported for module "${selectedItem.entityType}".`);
      return;
    }

    setRestoring(true);
    setModalError('');
    try {
      const res = await restoreAction(selectedItem._id, { restoreDescendants });
      toast.success(res.message || `${selectedItem.entityLabel || 'Item'} restored successfully.`);
      setModalMode(null);
      setSelectedItem(null);
      setImpactData(null);
      setRestoreDescendants(false);
      await loadArchiveItems();
    } catch (err) {
      const msg = err.message || 'Failed to restore item';
      setModalError(msg);
      toast.error(msg);
    } finally {
      setRestoring(false);
    }
  };

  const handleModuleChange = (moduleType) => {
    setActiveModule(moduleType);
    setPage(1);
  };

  const handleSearchChange = (value) => {
    setSearchQuery(value);
    setPage(1);
  };

  const hasBlockingParent =
    modalMode === 'restore' &&
    impactData &&
    (impactData.category?.hasParent || impactData.category?.parent) &&
    impactData.category?.parentStatus !== 'active';

  const canSubmitRestore =
    modalMode === 'restore' &&
    !impactLoading &&
    !restoring &&
    Boolean(selectedItem?.canRestore) &&
    !hasBlockingParent;

  const columns = [
    {
      key: 'name',
      header: 'Category',
      render: (item) => {
        const level = item.metadata?.level ?? 0;
        return (
          <div className="min-w-0 max-w-[200px] xl:max-w-[230px]">
            <CategoryNameCell
              name={item.name}
              image={item.metadata?.image}
              subtitle={level === 0 ? 'Root (L0)' : `Level ${level}`}
            />
          </div>
        );
      },
    },
    {
      key: 'slug',
      header: 'Slug',
      cellClassName: 'max-w-[150px] xl:max-w-[180px]',
      render: (item) => (
        <span
          className="block truncate type-mono-sm text-text-secondary"
          title={`/${item.slug}`}
        >
          /{item.slug}
        </span>
      ),
    },
    {
      key: 'hierarchy',
      header: 'Hierarchy',
      render: (item) => {
        const pathLabel = item.metadata?.hierarchyPath;
        const parentStatus = item.metadata?.parentStatus;
        return (
          <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-[170px] xl:max-w-[200px]">
            <span className="truncate type-body-sm text-text-secondary" title={pathLabel || 'Root category'}>
              {pathLabel || 'Root category'}
            </span>
            {parentStatus && parentStatus !== 'active' && (
              <Badge variant="warning">Parent {parentStatus}</Badge>
            )}
          </div>
        );
      },
    },
    {
      key: 'archivedAt',
      header: 'Archived On',
      cellClassName: 'whitespace-nowrap type-body-sm text-text-secondary',
      render: (item) => formatArchiveDate(item.archivedAt),
    },
    {
      key: 'archivedBy',
      header: 'Archived By',
      cellClassName: 'whitespace-nowrap type-body-sm text-text-secondary',
      render: (item) => item.archivedByName || 'System',
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (item) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openItemModal('view', item)}
          >
            View
          </Button>
          {item.canRestore && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openItemModal('restore', item)}
            >
              Restore
            </Button>
          )}
        </div>
      ),
    },
  ];

  const activeModuleMeta = modules.find((m) => m.type === activeModule) || modules[0];
  const activeCount = pagination.total ?? 0;
  const startIndex = activeCount > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const endIndex = Math.min(activeCount, pagination.page * pagination.limit);
  const countText = searchQuery.trim()
    ? `${activeCount} match${activeCount === 1 ? '' : 'es'}`
    : activeCount > 0
      ? `Showing ${startIndex}-${endIndex} of ${activeCount} archived`
      : '0 archived';

  const renderedEmptyState = searchQuery.trim() ? (
    <EmptyState
      icon="search_off"
      title="No matching archived items"
      description="Try adjusting your search query or clearing the filter."
      action={
        <Button variant="outline" onClick={() => handleSearchChange('')}>
          Clear Search
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon="inventory_2"
      title={`No archived ${(activeModuleMeta?.label || 'items').toLowerCase()}`}
      description="Archived records appear here while preserving their original hierarchy, URLs, and relationships."
      action={
        <Link to="/categories">
          <Button variant="outline">Go to Categories</Button>
        </Link>
      }
    />
  );

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <section className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
              Centralized Archive
            </span>
            <span className="hidden md:inline type-body-sm text-text-secondary">
              Module-delegated archive overview & restoration
            </span>
          </div>
          <h2 className="mt-1 type-headline-md md:type-headline-lg text-text-primary">
            Archive Center
          </h2>
          <p className="mt-0.5 type-body-sm text-text-secondary">
            Review archived entities across integrated modules. Each module retains ownership of its own rules and history.
          </p>
        </div>

        <Link to="/categories" className="shrink-0">
          <Button variant="outline" size="sm">
            Manage Categories
          </Button>
        </Link>
      </section>

      {/* Integrated Module Tabs */}
      {modules.length > 0 && (
        <div
          role="tablist"
          aria-label="Archived entity modules"
          className="flex flex-wrap items-center gap-2 border-b border-border pb-2"
        >
          {modules.map((mod) => {
            const isSelected = (activeModule || modules[0]?.type) === mod.type;
            return (
              <button
                key={mod.type}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleModuleChange(mod.type)}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 type-label-md transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface text-text-secondary border border-border hover:bg-surface-muted hover:text-text-primary'
                }`}
              >
                <span>{mod.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 type-label-sm tabular-nums ${
                    isSelected
                      ? 'bg-white/20 text-on-primary'
                      : 'bg-surface-muted text-text-secondary'
                  }`}
                >
                  {mod.count ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <ErrorAlert
          title="Unable to load Archive Center"
          message={error}
          onRetry={loadArchiveItems}
          onDismiss={() => setError('')}
        />
      )}

      {loading ? (
        <Card className="flex items-center justify-center py-12">
          <LoadingSpinner size="md" label="Loading archived items..." />
        </Card>
      ) : (
        <>
          {/* Mobile Search */}
          <div className="flex flex-col gap-2 md:hidden">
            <Input
              id="mobile-archive-search"
              type="search"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search archived name or slug..."
              aria-label="Search archived items"
              leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
            />
          </div>

          {/* Desktop Card + Toolbar + Table */}
          <Card className="hidden md:block overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div className="min-w-[240px] max-w-sm flex-1">
                <Input
                  id="archive-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search archived name or slug..."
                  aria-label="Search archived items"
                  leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
                />
              </div>
              <span className="type-body-sm text-text-secondary tabular-nums whitespace-nowrap">
                {countText}
              </span>
            </div>

            {items.length === 0 ? (
              <div className="p-6">{renderedEmptyState}</div>
            ) : (
              <DataTable
                withCard={false}
                columns={columns}
                data={items}
                rowKey="_id"
                ariaLabel="Archived items"
              />
            )}
          </Card>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.length === 0 ? (
              renderedEmptyState
            ) : (
              <section aria-label="Archived items" className="flex flex-col gap-3">
                {items.map((item) => {
                  const parentStatus = item.metadata?.parentStatus;
                  return (
                    <article
                      key={item._id}
                      className="rounded-lg border border-border bg-surface p-3.5 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <CategoryThumbnail src={item.metadata?.image} alt={item.name} size="lg" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="truncate type-title-sm text-text-primary min-w-0">
                              {item.name}
                            </h3>
                            <Badge variant="warning" dot className="shrink-0">
                              Archived
                            </Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 min-w-0">
                            <Badge variant={(item.metadata?.level ?? 0) === 0 ? 'info' : 'neutral'}>
                              L{item.metadata?.level ?? 0}
                            </Badge>
                            <span className="type-mono-sm text-text-secondary break-all min-w-0">
                              /{item.slug}
                            </span>
                          </div>
                          {item.metadata?.hierarchyPath && (
                            <p className="mt-1 truncate type-body-sm text-text-muted">
                              {item.metadata.hierarchyPath}
                            </p>
                          )}
                          {parentStatus && parentStatus !== 'active' && (
                            <div className="mt-1">
                              <Badge variant="warning">Parent {parentStatus}</Badge>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 type-body-sm text-text-secondary">
                        <div className="min-w-0">
                          <span className="block truncate">
                            {formatArchiveDate(item.archivedAt)} · {item.archivedByName || 'System'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openItemModal('view', item)}
                          >
                            View
                          </Button>
                          {item.canRestore && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openItemModal('restore', item)}
                            >
                              Restore
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-3">
              <p className="type-body-sm text-text-secondary tabular-nums">
                Page {pagination.page} of {pagination.totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || loading}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* View / Restore Modal */}
      <Modal
        isOpen={Boolean(modalMode && selectedItem)}
        onClose={closeModal}
        title={modalMode === 'restore' ? 'Restore Archived Category' : 'Archived Category Details'}
        size="md"
        closeOnBackdrop={!restoring}
        footer={
          modalMode === 'restore' ? (
            <>
              <Button variant="outline" onClick={closeModal} disabled={restoring}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleConfirmRestore}
                disabled={!canSubmitRestore}
                loading={restoring}
              >
                Restore Category
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={closeModal}>
                Close
              </Button>
              {selectedItem?.canRestore && (
                <Button
                  variant="primary"
                  onClick={() => openItemModal('restore', selectedItem)}
                >
                  Restore Category
                </Button>
              )}
            </>
          )
        }
      >
        {selectedItem && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-surface-muted/50 p-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <span className="type-title-sm text-text-primary break-words min-w-0">
                  {selectedItem.name}
                </span>
                <span className="type-mono-sm text-text-secondary break-all">
                  /{selectedItem.slug}
                </span>
              </div>
            </div>

            {modalError && (
              <div className="rounded-md border border-danger/30 bg-danger-soft/50 p-3 type-body-sm text-danger">
                {modalError}
              </div>
            )}

            {impactLoading ? (
              <div className="flex items-center justify-center py-6">
                <LoadingSpinner size="sm" label="Checking category dependencies..." />
              </div>
            ) : impactError ? (
              <div className="rounded-md border border-danger/30 bg-danger-soft/50 p-3 type-body-sm text-danger">
                {impactError}
              </div>
            ) : (
              <>
                {modalMode === 'view' && (
                  <dl className="space-y-2 rounded-lg border border-border bg-surface p-3 type-body-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-text-secondary">Module</dt>
                      <dd className="text-text-primary font-medium">{selectedItem.entityLabel}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-text-secondary">Hierarchy</dt>
                      <dd className="text-text-primary text-right break-words">
                        {selectedItem.metadata?.hierarchyPath || 'Root category'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-text-secondary">Archived On</dt>
                      <dd className="text-text-primary">{formatArchiveDate(selectedItem.archivedAt)}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-text-secondary">Archived By</dt>
                      <dd className="text-text-primary">{selectedItem.archivedByName || 'System'}</dd>
                    </div>
                    {impactData && (
                      <>
                        <div className="flex justify-between gap-4">
                          <dt className="text-text-secondary">Archived Subcategories</dt>
                          <dd className="text-text-primary tabular-nums">
                            {impactData.archivedDescendantCount ?? 0}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-text-secondary">Preserved Products</dt>
                          <dd className="text-text-primary tabular-nums">
                            {impactData.subtreeProductCount ?? 0}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-text-secondary">Navigation Links</dt>
                          <dd className="text-text-primary tabular-nums">
                            {impactData.subtreeNavigationCount ?? 0}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                )}

                {modalMode === 'restore' && (
                  <div className="space-y-3 type-body-sm text-text-secondary">
                    <p>
                      Restoring returns <strong>{selectedItem.name}</strong> to Active status and
                      makes it eligible for Storefront browsing and navigation again.
                    </p>
                    {hasBlockingParent && (
                      <div className="rounded-md border border-danger/30 bg-danger-soft/50 p-3 text-danger">
                        Parent category{' '}
                        <strong>{impactData.category?.parent?.name || 'Parent'}</strong> is{' '}
                        {impactData.category?.parentStatus || 'unavailable'}. Restore the parent
                        category first.
                      </div>
                    )}
                    {impactData &&
                      (impactData.archivedDescendantCount > 0 ||
                        impactData.trashedDescendantCount > 0) && (
                        <label className="flex items-start gap-2 rounded-md border border-border p-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={restoreDescendants}
                            onChange={(e) => setRestoreDescendants(e.target.checked)}
                            className="mt-0.5"
                          />
                          <span>
                            Also restore eligible archived/trashed descendant categories (
                            {impactData.archivedDescendantCount + impactData.trashedDescendantCount})
                          </span>
                        </label>
                      )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      <ToastContainer position="bottom-right" />
    </div>
  );
};

export default ArchiveCenter;
