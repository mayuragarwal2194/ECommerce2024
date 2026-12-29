import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  archiveCategory,
  getCategories,
  getCategoryImpact,
  getTrashedCategories,
  permanentDeleteCategory,
  restoreCategory,
  trashCategory,
} from '../../../Services/api';
import { useAdminAuth } from '../../../Context/AdminAuthContext';
import { Badge, Button, Input, LoadingSpinner, Modal, Select } from '../../UI';
import CategoryListingLayout from '../Shared/CategoryListingLayout';
import { CategoryNameCell } from '../Shared/categoryCells';

const sortNodes = (list) =>
  [...list].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return (a.name || '').localeCompare(b.name || '');
  });

const buildTreeIndex = (categories = []) => {
  const byParent = new Map();
  const byId = new Map();

  categories.forEach((cat) => {
    byId.set(String(cat._id), cat);
    const parentKey = cat.parent ? String(cat.parent) : 'root';
    if (!byParent.has(parentKey)) byParent.set(parentKey, []);
    byParent.get(parentKey).push(cat);
  });

  for (const [key, list] of byParent.entries()) {
    byParent.set(key, sortNodes(list));
  }

  const allNodes = [];
  const expandableIds = [];
  const visited = new Set();

  const visit = (node, ancestorNames, depth) => {
    const idStr = String(node._id);
    if (visited.has(idStr)) return;
    visited.add(idStr);

    const children = byParent.get(idStr) || [];
    if (children.length > 0) {
      expandableIds.push(idStr);
    }

    allNodes.push({
      ...node,
      computedLevel: node.level ?? depth,
      childCount: children.length,
      breadcrumbPath: ancestorNames.join(' › '),
    });

    const nextAncestors = [...ancestorNames, node.name];
    children.forEach((child) => visit(child, nextAncestors, depth + 1));
  };

  (byParent.get('root') || []).forEach((root) => visit(root, [], 0));

  categories.forEach((cat) => {
    if (!visited.has(String(cat._id))) {
      visit(cat, [], cat.level ?? 0);
    }
  });

  return { byParent, byId, allNodes, expandableIds };
};

const getNodeStatus = (cat) => {
  if (!cat) return 'active';
  if (cat.status === 'trashed' || cat.deletedAt) return 'trashed';
  if (cat.status === 'archived' || cat.isActive === false) return 'archived';
  return 'active';
};

const formatDateShort = (dateValue) => {
  if (!dateValue) return '—';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const ViewCategories = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const canCreate = hasPermission('categories.create');
  const canUpdate = hasPermission('categories.update');
  const canDelete = hasPermission('categories.delete');
  const canPermanentDelete = hasPermission('categories.permanent_delete');
  const message = location.state?.message;

  const [categories, setCategories] = useState([]);
  const [trashedCategories, setTrashedCategories] = useState([]);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Lifecycle modal state: action in ('archive' | 'trash' | 'restore' | 'permanentDelete')
  const [modalAction, setModalAction] = useState(null);
  const [modalTarget, setModalTarget] = useState(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState('');
  const [impactData, setImpactData] = useState(null);
  const [restoreDescendants, setRestoreDescendants] = useState(false);
  const [confirmNameInput, setConfirmNameInput] = useState('');
  const [modalError, setModalError] = useState('');
  const [actionSubmitting, setActionSubmitting] = useState(false);

  useEffect(() => {
    if (message) {
      toast.success(message);
      navigate(location.pathname, { replace: true });
    }
  }, [message, navigate, location.pathname]);

  const fetchAllCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [activeAndArchived, trashed] = await Promise.all([
        getCategories(),
        getTrashedCategories().catch(() => []),
      ]);
      setCategories(Array.isArray(activeAndArchived) ? activeAndArchived : []);
      setTrashedCategories(Array.isArray(trashed) ? trashed : []);
    } catch (err) {
      console.error('Error fetching categories:', err);
      setError(err.message || 'Failed to fetch categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllCategories();
  }, [fetchAllCategories]);

  const isTrashView = statusFilter === 'trashed';
  const treeIndex = useMemo(() => buildTreeIndex(categories), [categories]);
  const isFiltered = Boolean(searchQuery.trim()) || statusFilter !== 'all';

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    if (isTrashView) {
      return trashedCategories
        .filter((cat) => {
          if (!q) return true;
          return (
            (cat.name || '').toLowerCase().includes(q) ||
            (cat.slug || '').toLowerCase().includes(q)
          );
        })
        .map((cat) => {
          const ancestorNames = Array.isArray(cat.ancestors)
            ? cat.ancestors.map((a) => a?.name).filter(Boolean)
            : [];
          return {
            ...cat,
            computedLevel: cat.level ?? ancestorNames.length,
            childCount: cat.directChildCount ?? 0,
            breadcrumbPath: ancestorNames.join(' › '),
            status: 'trashed',
          };
        });
    }

    const { byParent, byId, allNodes } = treeIndex;

    if (!isFiltered) {
      const rows = [];
      const visited = new Set();
      const nodeMap = new Map(allNodes.map((n) => [String(n._id), n]));

      const walk = (nodeId) => {
        const idStr = String(nodeId);
        if (visited.has(idStr)) return;
        visited.add(idStr);
        const enriched = nodeMap.get(idStr);
        if (!enriched) return;
        rows.push(enriched);

        if (expandedIds.has(idStr)) {
          (byParent.get(idStr) || []).forEach((child) => walk(child._id));
        }
      };

      (byParent.get('root') || []).forEach((root) => walk(root._id));

      // Include any orphaned nodes whose parent is missing
      allNodes.forEach((n) => {
        if (!visited.has(String(n._id)) && (!n.parent || !byId.has(String(n.parent)))) {
          walk(n._id);
        }
      });

      return rows;
    }

    // Filtered / Search mode: show matching nodes and their ancestor chain for context
    const matchedIds = new Set();
    const includedIds = new Set();

    allNodes.forEach((cat) => {
      const nodeStatus = getNodeStatus(cat);
      const matchesQuery =
        !q ||
        (cat.name || '').toLowerCase().includes(q) ||
        (cat.slug || '').toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && nodeStatus === 'active') ||
        (statusFilter === 'archived' && nodeStatus === 'archived');

      if (matchesQuery && matchesStatus) {
        matchedIds.add(String(cat._id));
        includedIds.add(String(cat._id));
        (cat.ancestors || []).forEach((ancId) => includedIds.add(String(ancId)));
        let currParent = cat.parent ? String(cat.parent) : null;
        const guard = new Set();
        while (currParent && !guard.has(currParent)) {
          guard.add(currParent);
          includedIds.add(currParent);
          const pNode = byId.get(currParent);
          currParent = pNode?.parent ? String(pNode.parent) : null;
        }
      }
    });

    return allNodes
      .filter((n) => includedIds.has(String(n._id)))
      .map((n) => ({ ...n, isContextOnly: !matchedIds.has(String(n._id)) }));
  }, [treeIndex, expandedIds, isFiltered, isTrashView, trashedCategories, searchQuery, statusFilter]);

  const toggleExpand = useCallback((id) => {
    const idStr = String(id);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(idStr)) {
        next.delete(idStr);
      } else {
        next.add(idStr);
      }
      return next;
    });
  }, []);

  const hasAnyExpandable = !isTrashView && treeIndex.expandableIds.length > 0;
  const allExpanded =
    hasAnyExpandable && treeIndex.expandableIds.every((id) => expandedIds.has(id));

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(treeIndex.expandableIds));
    }
  };

  const handleEdit = useCallback(
    (category) => {
      navigate(`/categories/edit/${category._id}`, { state: { category } });
    },
    [navigate]
  );

  const closeLifecycleModal = useCallback(() => {
    if (actionSubmitting) return;
    setModalAction(null);
    setModalTarget(null);
    setImpactData(null);
    setImpactError('');
    setModalError('');
    setRestoreDescendants(false);
    setConfirmNameInput('');
  }, [actionSubmitting]);

  const openLifecycleModal = useCallback(async (action, category) => {
    setModalAction(action);
    setModalTarget(category);
    setImpactData(null);
    setImpactError('');
    setModalError('');
    setRestoreDescendants(false);
    setConfirmNameInput('');
    setImpactLoading(true);
    try {
      const impact = await getCategoryImpact(category._id);
      setImpactData(impact);
    } catch (err) {
      setImpactError(err.message || 'Unable to inspect category dependencies.');
    } finally {
      setImpactLoading(false);
    }
  }, []);

  const handleConfirmLifecycleAction = async () => {
    if (!modalTarget || !modalAction || actionSubmitting) return;
    setActionSubmitting(true);
    try {
      if (modalAction === 'archive') {
        const res = await archiveCategory(modalTarget._id);
        toast.success(res.message || 'Category archived successfully.');
      } else if (modalAction === 'trash') {
        const res = await trashCategory(modalTarget._id);
        toast.success(res.message || 'Category moved to Trash.');
      } else if (modalAction === 'restore') {
        const res = await restoreCategory(modalTarget._id, { restoreDescendants });
        toast.success(res.message || 'Category restored successfully.');
      } else if (modalAction === 'permanentDelete') {
        const res = await permanentDeleteCategory(modalTarget._id, {
          confirmName: confirmNameInput.trim(),
        });
        toast.success(res.message || 'Category permanently deleted.');
      }
      setModalAction(null);
      setModalTarget(null);
      setImpactData(null);
      setModalError('');
      setConfirmNameInput('');
      fetchAllCategories();
    } catch (err) {
      const msg = err.message || 'Operation failed';
      setModalError(msg);
      toast.error(msg);
    } finally {
      setActionSubmitting(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Category',
        render: (cat) => {
          const depth = cat.computedLevel ?? cat.level ?? 0;
          const indentPx = isTrashView ? 0 : Math.min(depth * 20, 100);
          const idStr = String(cat._id);
          const isExpanded = !isTrashView && (isFiltered || expandedIds.has(idStr));
          const nodeStatus = getNodeStatus(cat);

          const subtitle = isTrashView
            ? `${cat.breadcrumbPath ? `${cat.breadcrumbPath} · ` : ''}Deleted ${formatDateShort(cat.deletedAt)}${
                cat.productCount ? ` · ${cat.productCount} product(s)` : ''
              }${cat.navigationCount ? ` · ${cat.navigationCount} nav link(s)` : ''}`
            : cat.childCount > 0
              ? `${cat.breadcrumbPath ? `${cat.breadcrumbPath} · ` : ''}${cat.childCount} ${
                  cat.childCount === 1 ? 'child' : 'children'
                }`
              : cat.breadcrumbPath || 'Root category';

          return (
            <div style={{ paddingLeft: `${indentPx}px` }} className="flex items-center gap-1.5 min-w-0">
              {!isTrashView && cat.childCount > 0 ? (
                <button
                  type="button"
                  onClick={() => !isFiltered && toggleExpand(idStr)}
                  disabled={isFiltered}
                  aria-expanded={isExpanded}
                  aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${cat.name}`}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-muted hover:bg-surface-muted hover:text-text-primary disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {isExpanded ? 'expand_more' : 'chevron_right'}
                  </span>
                </button>
              ) : !isTrashView ? (
                <span className="inline-block w-6 shrink-0" aria-hidden="true" />
              ) : null}
              <div className={`${cat.isContextOnly && nodeStatus !== 'archived' ? 'opacity-65 ' : ''}min-w-0 max-w-[240px] xl:max-w-[320px]`}>
                <CategoryNameCell
                  name={cat.name}
                  image={cat.image}
                  subtitle={subtitle}
                />
              </div>
            </div>
          );
        },
      },
      {
        key: 'slug',
        header: 'Slug',
        cellClassName: 'max-w-[200px] xl:max-w-[260px]',
        render: (cat) => (
          <span
            className="block truncate type-mono-sm text-text-secondary"
            title={`/${cat.slug}`}
          >
            /{cat.slug}
          </span>
        ),
      },
      {
        key: 'level',
        header: 'Depth',
        cellClassName: 'whitespace-nowrap',
        render: (cat) => {
          const depth = cat.computedLevel ?? cat.level ?? 0;
          return (
            <Badge variant={depth === 0 ? 'info' : 'neutral'}>
              {depth === 0 ? 'Root (L0)' : `Level ${depth}`}
            </Badge>
          );
        },
      },
      {
        key: 'sortOrder',
        header: 'Order',
        cellClassName: 'whitespace-nowrap tabular-nums text-text-secondary',
        render: (cat) => cat.sortOrder ?? 0,
      },
      {
        key: 'status',
        header: 'Status',
        cellClassName: 'whitespace-nowrap',
        render: (cat) => {
          const nodeStatus = getNodeStatus(cat);
          if (nodeStatus === 'trashed') {
            return (
              <Badge variant="error" dot>
                Trashed
              </Badge>
            );
          }
          if (nodeStatus === 'archived') {
            return (
              <Badge variant="warning" dot>
                Archived
              </Badge>
            );
          }
          return (
            <Badge variant="success" dot>
              Active
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (cat) => {
          if (cat.isLegacyFallback) {
            return <Badge variant="neutral">Legacy (Read-Only)</Badge>;
          }

          const nodeStatus = getNodeStatus(cat);

          if (nodeStatus === 'trashed') {
            return (
              <div className="flex items-center justify-end gap-1.5">
                {(canUpdate || canDelete) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openLifecycleModal('restore', cat)}
                  >
                    Restore
                  </Button>
                )}
                {canPermanentDelete && (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => openLifecycleModal('permanentDelete', cat)}
                  >
                    Delete Permanently
                  </Button>
                )}
              </div>
            );
          }

          return (
            <div className="flex items-center justify-end gap-1">
              {canCreate && nodeStatus === 'active' && (
                <Link
                  to={`/categories/add?parent=${cat._id}`}
                  title={`Add child under ${cat.name}`}
                  aria-label={`Add child under ${cat.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add
                  </span>
                </Link>
              )}
              {canUpdate && (
                <button
                  type="button"
                  onClick={() => handleEdit(cat)}
                  aria-label={`Edit ${cat.name}`}
                  title={`Edit ${cat.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    edit
                  </span>
                </button>
              )}
              {canUpdate && nodeStatus === 'active' && (
                <button
                  type="button"
                  onClick={() => openLifecycleModal('archive', cat)}
                  aria-label={`Archive ${cat.name}`}
                  title={`Archive ${cat.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    archive
                  </span>
                </button>
              )}
              {canUpdate && nodeStatus === 'archived' && (
                <button
                  type="button"
                  onClick={() => openLifecycleModal('restore', cat)}
                  aria-label={`Restore ${cat.name}`}
                  title={`Restore ${cat.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    unarchive
                  </span>
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => openLifecycleModal('trash', cat)}
                  aria-label={`Move ${cat.name} to Trash`}
                  title={`Move ${cat.name} to Trash`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    delete
                  </span>
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [
      isTrashView,
      isFiltered,
      expandedIds,
      toggleExpand,
      canCreate,
      canUpdate,
      canDelete,
      canPermanentDelete,
      handleEdit,
      openLifecycleModal,
    ]
  );

  const countText = isTrashView
    ? `${visibleRows.length} trashed · ${categories.length} active/archived`
    : `${visibleRows.length} visible · ${categories.length} total${
        trashedCategories.length > 0 ? ` · ${trashedCategories.length} in trash` : ''
      }`;

  const trashOptionLabel = `Trash (${trashedCategories.length})`;

  const renderStatusSelectOptions = () => (
    <>
      <option value="all">All (Active & Archived)</option>
      <option value="active">Active Only</option>
      <option value="archived">Archived</option>
      <option value="trashed">{trashOptionLabel}</option>
    </>
  );

  const canSubmitModal = (() => {
    if (impactLoading || actionSubmitting) return false;
    if (!modalTarget || !modalAction) return false;
    if (modalAction === 'restore') {
      const hasBlockingParent =
        impactData &&
        (impactData.category?.hasParent || impactData.category?.parent) &&
        impactData.category?.parentStatus !== 'active';
      if (hasBlockingParent) {
        return false;
      }
      return true;
    }
    if (modalAction === 'permanentDelete') {
      if (!impactData?.canPermanentDelete) return false;
      return confirmNameInput.trim() === String(modalTarget.name || '').trim();
    }
    return true;
  })();

  const modalTitle =
    modalAction === 'archive'
      ? 'Archive Category'
      : modalAction === 'trash'
        ? 'Move Category to Trash'
        : modalAction === 'restore'
          ? 'Restore Category'
          : modalAction === 'permanentDelete'
            ? 'Permanently Delete Category'
            : 'Confirm Action';

  return (
    <>
      <CategoryListingLayout
        levelLabel={isTrashView ? 'Recycle Bin · Recoverable' : 'Unified Taxonomy · Any Depth'}
        title={isTrashView ? 'Category Trash' : 'Categories'}
        subtitle={
          isTrashView
            ? 'Restore deleted categories or permanently purge unreferenced records'
            : 'Hierarchical product category tree'
        }
        mobileSubtitle={countText}
        addTo={!isTrashView && canCreate ? '/categories/add' : ''}
        addLabel="Add Category"
        mobileAddLabel="Add"
        searchId="unified-category-search"
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by name or slug..."
        searchAriaLabel="Search categories"
        desktopFilters={
          <div className="flex items-center gap-2">
            {hasAnyExpandable && !isFiltered && (
              <Button variant="outline" size="sm" onClick={handleToggleExpandAll}>
                {allExpanded ? 'Collapse All' : 'Expand All'}
              </Button>
            )}
            <Select
              id="category-status-filter"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-48"
            >
              {renderStatusSelectOptions()}
            </Select>
          </div>
        }
        mobileFilters={
          <div className="flex items-center gap-2">
            {hasAnyExpandable && !isFiltered && (
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={handleToggleExpandAll}
              >
                {allExpanded ? 'Collapse All' : 'Expand All'}
              </Button>
            )}
            <Select
              id="mobile-category-status-filter"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1"
            >
              {renderStatusSelectOptions()}
            </Select>
          </div>
        }
        countLabel={countText}
        items={visibleRows}
        columns={columns}
        renderMobileCardProps={(cat) => {
          const idStr = String(cat._id);
          const nodeStatus = getNodeStatus(cat);
          return {
            name: cat.name,
            image: cat.image,
            relationshipContent: (
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Badge variant={(cat.computedLevel ?? cat.level ?? 0) === 0 ? 'info' : 'neutral'}>
                  L{cat.computedLevel ?? cat.level ?? 0}
                </Badge>
                <span className="type-mono-sm text-text-secondary break-all min-w-0">/{cat.slug}</span>
                {cat.breadcrumbPath && (
                  <span className="type-body-sm text-text-muted truncate min-w-0 max-w-full">
                    {cat.breadcrumbPath}
                  </span>
                )}
              </div>
            ),
            isActive: nodeStatus === 'active',
            status: nodeStatus,
            hasChildren: !isTrashView && cat.childCount > 0 && !cat.isLegacyFallback,
            isExpanded: !isTrashView && (isFiltered || expandedIds.has(idStr)),
            onToggleExpand: !isTrashView && !isFiltered ? () => toggleExpand(idStr) : undefined,
            onAddChild:
              !isTrashView && canCreate && nodeStatus === 'active' && !cat.isLegacyFallback
                ? () => navigate(`/categories/add?parent=${cat._id}`)
                : undefined,
            onEdit:
              !isTrashView && canUpdate && !cat.isLegacyFallback ? () => handleEdit(cat) : undefined,
            onArchive:
              !isTrashView && canUpdate && nodeStatus === 'active' && !cat.isLegacyFallback
                ? () => openLifecycleModal('archive', cat)
                : undefined,
            onRestore:
              (nodeStatus === 'archived' && canUpdate) ||
              (nodeStatus === 'trashed' && (canUpdate || canDelete))
                ? () => openLifecycleModal('restore', cat)
                : undefined,
            onTrash:
              nodeStatus !== 'trashed' && canDelete && !cat.isLegacyFallback
                ? () => openLifecycleModal('trash', cat)
                : undefined,
            onPermanentDelete:
              nodeStatus === 'trashed' && canPermanentDelete && !cat.isLegacyFallback
                ? () => openLifecycleModal('permanentDelete', cat)
                : undefined,
          };
        }}
        loading={loading}
        error={error}
        onRetry={fetchAllCategories}
        onDismissError={() => setError('')}
        emptyState={
          isTrashView
            ? {
                icon: 'delete_outline',
                title: searchQuery.trim() ? 'No matching trashed categories' : 'Trash is empty',
                description: searchQuery.trim()
                  ? 'Try adjusting your search query.'
                  : 'Categories moved to Trash appear here and can be restored anytime.',
                action: searchQuery.trim() ? (
                  <Button variant="outline" onClick={() => setSearchQuery('')}>
                    Clear Search
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => setStatusFilter('all')}>
                    Back to Categories
                  </Button>
                ),
              }
            : isFiltered
              ? {
                  icon: 'search_off',
                  title: 'No matching categories',
                  description: 'Try adjusting your search or status filter.',
                  action: (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                      }}
                    >
                      Clear Filters
                    </Button>
                  ),
                }
              : {
                  icon: 'category',
                  title: 'No unified categories yet',
                  description: 'Create your first root category to begin organizing products.',
                  action: canCreate ? (
                    <Link to="/categories/add">
                      <Button>Add Category</Button>
                    </Link>
                  ) : null,
                }
        }
      />

      <Modal
        isOpen={Boolean(modalAction && modalTarget)}
        onClose={closeLifecycleModal}
        title={modalTitle}
        size="md"
        closeOnBackdrop={!actionSubmitting}
        footer={
          <>
            <Button variant="outline" onClick={closeLifecycleModal} disabled={actionSubmitting}>
              Cancel
            </Button>
            <Button
              variant={
                modalAction === 'trash' || modalAction === 'permanentDelete'
                  ? 'destructive'
                  : 'primary'
              }
              onClick={handleConfirmLifecycleAction}
              disabled={!canSubmitModal}
              loading={actionSubmitting}
            >
              {modalAction === 'archive'
                ? 'Archive Category'
                : modalAction === 'trash'
                  ? 'Move to Trash'
                  : modalAction === 'restore'
                    ? 'Restore Category'
                    : 'Delete Permanently'}
            </Button>
          </>
        }
      >
        {modalTarget && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-surface-muted/50 p-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <span className="type-title-sm text-text-primary break-words min-w-0">{modalTarget.name}</span>
                <span className="type-mono-sm text-text-secondary break-all">/{modalTarget.slug}</span>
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
              impactData && (
                <>
                  {modalAction === 'archive' && (
                    <div className="space-y-2.5 type-body-sm text-text-secondary">
                      <p>
                        Archiving hides this category from Storefront listings, search, breadcrumbs,
                        and public navigation while keeping its hierarchy, URL identity, and product
                        assignments intact.
                      </p>
                      <ul className="list-disc pl-5 space-y-1">
                        <li>
                          Active subcategories affected:{' '}
                          <strong className="text-text-primary">
                            {impactData.activeDescendantCount}
                          </strong>
                        </li>
                        <li>
                          Assigned products preserved (not deleted):{' '}
                          <strong className="text-text-primary">
                            {impactData.subtreeProductCount}
                          </strong>
                        </li>
                        <li>
                          Navigation links hidden publicly until restored:{' '}
                          <strong className="text-text-primary">
                            {impactData.subtreeNavigationCount}
                          </strong>
                        </li>
                      </ul>
                    </div>
                  )}

                  {modalAction === 'trash' && (
                    <div className="space-y-2.5 type-body-sm text-text-secondary">
                      <p>
                        Moving this category to Trash removes it from active catalog views and public
                        Storefront pages. You can restore it later from the Trash view.
                      </p>
                      <ul className="list-disc pl-5 space-y-1">
                        <li>
                          Subcategories also moved to Trash:{' '}
                          <strong className="text-text-primary">
                            {impactData.nonTrashedDescendantCount}
                          </strong>
                        </li>
                        <li>
                          Assigned products kept safely intact (not deleted):{' '}
                          <strong className="text-text-primary">
                            {impactData.subtreeProductCount}
                          </strong>
                        </li>
                        <li>
                          Navigation links hidden on Storefront until restored:{' '}
                          <strong className="text-text-primary">
                            {impactData.subtreeNavigationCount}
                          </strong>
                        </li>
                      </ul>
                    </div>
                  )}

                  {modalAction === 'restore' && (
                    <div className="space-y-3 type-body-sm text-text-secondary">
                      <p>
                        Restoring returns <strong>{modalTarget.name}</strong> to Active status and
                        makes it eligible for Storefront browsing and navigation again.
                      </p>
                      {(impactData.category?.hasParent || impactData.category?.parent) &&
                        impactData.category?.parentStatus !== 'active' && (
                          <div className="rounded-md border border-danger/30 bg-danger-soft/50 p-3 text-danger">
                            Parent category{' '}
                            <strong>{impactData.category?.parent?.name || 'Parent'}</strong> is{' '}
                            {impactData.category?.parentStatus || 'unavailable'}. Restore the parent
                            category first.
                          </div>
                        )}
                      {(impactData.archivedDescendantCount > 0 ||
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

                  {modalAction === 'permanentDelete' && (
                    <div className="space-y-3 type-body-sm text-text-secondary">
                      {!impactData.canPermanentDelete ? (
                        <div className="rounded-md border border-danger/30 bg-danger-soft/60 p-3 space-y-2 text-danger">
                          <p className="font-semibold">
                            Permanent deletion is blocked by remaining dependencies:
                          </p>
                          <ul className="list-disc pl-5 space-y-1">
                            {(impactData.permanentDeleteBlockers || []).map((blocker) => (
                              <li key={blocker.code}>{blocker.message}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <>
                          <div className="rounded-md border border-danger/30 bg-danger-soft/50 p-3 text-danger">
                            This action is irreversible and removes the category document and its
                            image file permanently.
                          </div>
                          <Input
                            id="confirm-permanent-delete-name"
                            label={`Type "${modalTarget.name}" to confirm`}
                            placeholder={modalTarget.name}
                            value={confirmNameInput}
                            onChange={(e) => setConfirmNameInput(e.target.value)}
                            autoComplete="off"
                          />
                        </>
                      )}
                    </div>
                  )}
                </>
              )
            )}
          </div>
        )}
      </Modal>
    </>
  );
};

export default ViewCategories;
