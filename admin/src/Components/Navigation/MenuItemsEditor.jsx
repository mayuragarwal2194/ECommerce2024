import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  createNavigationMenuItem,
  deleteNavigationMenuItem,
  getCategories,
  getCmsPages,
  getNavigationMenuItems,
  reorderNavigationMenuItems,
  updateNavigationMenuItem,
} from '../../Services/api';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  Select,
} from '../UI';
import CategoryToggleSwitch from '../Categories/Shared/CategoryToggleSwitch';
import NavigationTree from './NavigationTree';

const LINK_TYPE_LABELS = {
  category: 'Category',
  page: 'Page',
  collection: 'Collection',
  customUrl: 'Custom URL',
};

const buildOrderedItems = (items = []) => {
  const byParent = new Map();
  items.forEach((item) => {
    const pKey = item.parent ? String(item.parent) : 'root';
    if (!byParent.has(pKey)) byParent.set(pKey, []);
    byParent.get(pKey).push(item);
  });

  for (const [k, list] of byParent.entries()) {
    byParent.set(
      k,
      [...list].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.label || '').localeCompare(b.label || '')
      )
    );
  }

  const ordered = [];
  const visited = new Set();

  const visit = (node, depth, trail, siblingIndex = 0, siblingCount = 1) => {
    const idStr = String(node._id);
    if (visited.has(idStr)) return;
    visited.add(idStr);
    const children = byParent.get(idStr) || [];
    ordered.push({
      ...node,
      depth,
      childCount: children.length,
      siblingIndex,
      siblingCount,
      parentTrail: trail.join(' › '),
    });
    const nextTrail = [...trail, node.label];
    children.forEach((c, idx, arr) => visit(c, depth + 1, nextTrail, idx, arr.length));
  };

  (byParent.get('root') || []).forEach((root, idx, arr) => visit(root, 0, [], idx, arr.length));
  items.forEach((item) => {
    if (!visited.has(String(item._id))) visit(item, 0, [], 0, 1);
  });

  return { ordered, byParent };
};

const parseFiniteSortOrder = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const getNextSiblingSortOrder = (byParent, parentId = '') => {
  const pKey = parentId ? String(parentId) : 'root';
  const siblings = byParent.get(pKey) || [];
  let maxOrder = null;
  siblings.forEach((item) => {
    const val = parseFiniteSortOrder(item.sortOrder);
    if (val !== null) {
      maxOrder = maxOrder === null ? val : Math.max(maxOrder, val);
    }
  });
  return String(maxOrder === null ? 1 : maxOrder + 1);
};

const buildCategoryOptions = (categories = []) => {
  const byParent = new Map();
  categories.forEach((cat) => {
    const pKey = cat.parent ? String(cat.parent) : 'root';
    if (!byParent.has(pKey)) byParent.set(pKey, []);
    byParent.get(pKey).push(cat);
  });

  const ordered = [];
  const visited = new Set();
  const visit = (node, trail) => {
    const idStr = String(node._id);
    if (visited.has(idStr)) return;
    visited.add(idStr);
    const nextTrail = [...trail, node.name];
    ordered.push({ ...node, displayPath: nextTrail.join(' › ') });
    (byParent.get(idStr) || [])
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.name || '').localeCompare(b.name || ''))
      .forEach((child) => visit(child, nextTrail));
  };

  (byParent.get('root') || [])
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.name || '').localeCompare(b.name || ''))
    .forEach((root) => visit(root, []));

  return ordered;
};

const INITIAL_ITEM_FORM = {
  label: '',
  linkType: 'category',
  referenceId: '',
  url: '',
  parent: '',
  sortOrder: '1',
  isActive: true,
  openInNewTab: false,
  isMegaMenu: false,
  includeCategoryChildren: false,
  maxDepth: '2',
};

const MenuItemsEditor = () => {
  const { menuId } = useParams();
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission('navigation.manage');

  const [menu, setMenu] = useState(null);
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(INITIAL_ITEM_FORM);
  const [sortOrderTouched, setSortOrderTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [saveStatus, setSaveStatus] = useState('idle');
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const hasInitializedExpandRef = useRef(false);
  const savedTimerRef = useRef(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [menuRes, catRes, pageRes] = await Promise.all([
        getNavigationMenuItems(menuId),
        getCategories().catch(() => []),
        getCmsPages().catch(() => []),
      ]);
      setMenu(menuRes.menu || null);
      setItems(Array.isArray(menuRes.items) ? menuRes.items : []);
      setCategories(Array.isArray(catRes) ? catRes : []);
      setPages(Array.isArray(pageRes) ? pageRes : []);
    } catch (err) {
      setError(err.message || 'Failed to load menu items');
    } finally {
      setLoading(false);
    }
  }, [menuId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const { ordered: orderedItems, byParent } = useMemo(() => buildOrderedItems(items), [items]);
  const expandableIds = useMemo(
    () => orderedItems.filter((it) => it.childCount > 0).map((it) => String(it._id)),
    [orderedItems]
  );

  useEffect(() => {
    if (items.length === 0) return;
    if (!hasInitializedExpandRef.current) {
      hasInitializedExpandRef.current = true;
      if (items.length <= 25) {
        setExpandedIds(new Set(expandableIds));
      } else {
        setExpandedIds(
          new Set(
            orderedItems
              .filter((it) => it.depth === 0 && it.childCount > 0)
              .map((it) => String(it._id))
          )
        );
      }
      return;
    }
    setExpandedIds((prev) => {
      const valid = new Set(expandableIds);
      const next = new Set();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
      });
      return next;
    });
  }, [items.length, expandableIds, orderedItems]);
  const categoryOptions = useMemo(() => buildCategoryOptions(categories), [categories]);
  const categoryMap = useMemo(
    () => new Map(categoryOptions.map((c) => [String(c._id), c])),
    [categoryOptions]
  );
  const publishedPages = useMemo(
    () => pages.filter((p) => p.status === 'published'),
    [pages]
  );
  const pageMap = useMemo(
    () => new Map(pages.map((p) => [String(p._id), p])),
    [pages]
  );

  // Exclude self & descendants when choosing parent in edit mode
  const eligibleParentItems = useMemo(() => {
    if (!editingItem) return orderedItems;
    const excluded = new Set([String(editingItem._id)]);
    let added = true;
    while (added) {
      added = false;
      items.forEach((it) => {
        const idStr = String(it._id);
        if (!excluded.has(idStr) && it.parent && excluded.has(String(it.parent))) {
          excluded.add(idStr);
          added = true;
        }
      });
    }
    return orderedItems.filter((it) => !excluded.has(String(it._id)));
  }, [orderedItems, items, editingItem]);

  const openAddModal = (parentId = '') => {
    const normalizedParent = parentId ? String(parentId) : '';
    setEditingItem(null);
    setSortOrderTouched(false);
    setForm({
      ...INITIAL_ITEM_FORM,
      parent: normalizedParent,
      sortOrder: getNextSiblingSortOrder(byParent, normalizedParent),
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    const currentSortOrder = parseFiniteSortOrder(item.sortOrder);
    setEditingItem(item);
    setSortOrderTouched(false);
    setForm({
      label: item.label || '',
      linkType: item.linkType || 'customUrl',
      referenceId: item.referenceId ? String(item.referenceId) : '',
      url: item.url || '',
      parent: item.parent ? String(item.parent) : '',
      sortOrder: String(currentSortOrder !== null ? currentSortOrder : 0),
      isActive: item.isActive !== false,
      openInNewTab: Boolean(item.openInNewTab),
      isMegaMenu: Boolean(item.displaySettings?.isMegaMenu),
      includeCategoryChildren: Boolean(item.displaySettings?.includeCategoryChildren),
      maxDepth: String(item.displaySettings?.maxDepth ?? 2),
    });
    setModalOpen(true);
  };

  const handleLinkTypeChange = (nextLinkType) => {
    setForm((prev) => {
      if (prev.linkType === nextLinkType) return prev;
      return {
        ...prev,
        linkType: nextLinkType,
        referenceId: '',
        url: '',
        includeCategoryChildren:
          nextLinkType === 'category' ? prev.includeCategoryChildren : false,
      };
    });
  };

  const handleParentChange = (nextParent) => {
    setForm((prev) => ({
      ...prev,
      parent: nextParent,
      ...(!editingItem && !sortOrderTouched
        ? { sortOrder: getNextSiblingSortOrder(byParent, nextParent) }
        : {}),
    }));
  };

  const commitSiblingReorder = async (parentId, nextOrderedIds) => {
    if (reordering || !canManage) return;

    const pKey = parentId ? String(parentId) : 'root';
    const currentSiblings = byParent.get(pKey) || [];
    if (currentSiblings.length === 0) return;

    const unchanged =
      nextOrderedIds.length === currentSiblings.length &&
      nextOrderedIds.every(
        (id, idx) =>
          id === String(currentSiblings[idx]._id) &&
          parseFiniteSortOrder(currentSiblings[idx].sortOrder) === idx + 1
      );
    if (unchanged) return;

    const previousItems = items;
    const orderById = new Map(nextOrderedIds.map((id, idx) => [id, idx + 1]));
    const optimisticItems = items.map((entry) => {
      const nextOrder = orderById.get(String(entry._id));
      return nextOrder !== undefined ? { ...entry, sortOrder: nextOrder } : entry;
    });

    if (savedTimerRef.current) {
      clearTimeout(savedTimerRef.current);
      savedTimerRef.current = null;
    }

    setItems(optimisticItems);
    setReordering(true);
    setSaveStatus('saving');

    try {
      await reorderNavigationMenuItems(menuId, {
        parentId: parentId || null,
        orderedItemIds: nextOrderedIds,
      });
      setSaveStatus('saved');
      savedTimerRef.current = setTimeout(() => {
        setSaveStatus((current) => (current === 'saved' ? 'idle' : current));
      }, 2500);
    } catch (err) {
      setItems(previousItems);
      setSaveStatus('error');
      toast.error(err.message || 'Failed to reorder items');
      if (err.status === 409) {
        loadData();
      }
    } finally {
      setReordering(false);
    }
  };

  const handleMoveOrder = (item, direction) => {
    if (reordering) return;
    const pKey = item.parent ? String(item.parent) : 'root';
    const siblings = byParent.get(pKey) || [];
    const idx = siblings.findIndex((s) => String(s._id) === String(item._id));
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;

    const reordered = [...siblings];
    [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];

    commitSiblingReorder(
      item.parent ? String(item.parent) : null,
      reordered.map((s) => String(s._id))
    );
  };

  const handleToggleExpand = (itemId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedIds(new Set(expandableIds));
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (saving) return;

    if (!form.label.trim()) {
      toast.error('Item label is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        label: form.label.trim(),
        linkType: form.linkType,
        referenceId:
          form.linkType === 'category'
            ? form.referenceId
            : form.linkType === 'page'
              ? form.referenceId || null
              : null,
        url:
          form.linkType === 'category' || (form.linkType === 'page' && form.referenceId)
            ? ''
            : form.url.trim(),
        parent: form.parent || null,
        sortOrder: parseFiniteSortOrder(form.sortOrder) ?? 0,
        isActive: form.isActive,
        openInNewTab: form.openInNewTab,
        displaySettings: {
          isMegaMenu: form.isMegaMenu,
          includeCategoryChildren: form.linkType === 'category' && form.includeCategoryChildren,
          maxDepth: Number(form.maxDepth) || 2,
        },
      };

      if (editingItem) {
        await updateNavigationMenuItem(editingItem._id, payload);
        toast.success('Menu item updated');
      } else {
        await createNavigationMenuItem(menuId, payload);
        if (payload.parent) {
          setExpandedIds((prev) => new Set(prev).add(String(payload.parent)));
        }
        toast.success('Menu item added');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save menu item');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteNavigationMenuItem(deleteTarget._id, {
        cascade: (deleteTarget.childCount || 0) > 0,
      });
      toast.success('Menu item deleted');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to delete menu item');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex items-start justify-between gap-3 sm:items-center">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/navigation"
            aria-label="Back to Navigation Manager"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_back
            </span>
          </Link>
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
              {menu?.location ? `${menu.location} menu` : 'Menu Items'}
            </span>
            <h2 className="mt-1 truncate type-headline-md md:type-headline-lg text-text-primary">
              {menu?.name || 'Menu Items'}
            </h2>
          </div>
        </div>

        {canManage && (
          <Button onClick={() => openAddModal('')} className="shrink-0 whitespace-nowrap">
            Add Menu Item
          </Button>
        )}
      </section>

      {error && (
        <ErrorAlert
          title="Unable to load menu items"
          message={error}
          onRetry={loadData}
          onDismiss={() => setError('')}
        />
      )}

      {loading ? (
        <Card className="flex items-center justify-center py-12">
          <LoadingSpinner size="md" label="Loading menu items..." />
        </Card>
      ) : orderedItems.length === 0 ? (
        <EmptyState
          icon="list"
          title="No menu items yet"
          description="Add links to unified categories, pages, collections, or custom URLs."
          action={
            canManage ? <Button onClick={() => openAddModal('')}>Add Menu Item</Button> : null
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/50 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="type-label-md text-text-secondary">
                {orderedItems.length} {orderedItems.length === 1 ? 'item' : 'items'}
              </span>
              {canManage && (
                <span className="type-body-sm text-text-muted">
                  Drag handles reorder siblings within the same level.
                </span>
              )}
              {saveStatus === 'saving' && (
                <Badge variant="info">Saving order...</Badge>
              )}
              {saveStatus === 'saved' && (
                <Badge variant="success">Order saved</Badge>
              )}
              {saveStatus === 'error' && (
                <Badge variant="danger">Reorder failed</Badge>
              )}
            </div>

            {expandableIds.length > 0 && (
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={handleExpandAll}>
                  Expand All
                </Button>
                <Button variant="ghost" size="sm" onClick={handleCollapseAll}>
                  Collapse All
                </Button>
              </div>
            )}
          </div>

          <NavigationTree
            items={items}
            byParent={byParent}
            expandedIds={expandedIds}
            canManage={canManage}
            reordering={reordering}
            categoryMap={categoryMap}
            pageMap={pageMap}
            linkTypeLabels={LINK_TYPE_LABELS}
            onToggleExpand={handleToggleExpand}
            onMoveOrder={handleMoveOrder}
            onReorderSiblings={commitSiblingReorder}
            onAddChild={openAddModal}
            onEdit={openEditModal}
            onDelete={setDeleteTarget}
          />
        </Card>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingItem ? 'Edit Menu Item' : 'Add Menu Item'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="nav-item-form" loading={saving}>
              {editingItem ? 'Save Item' : 'Add Item'}
            </Button>
          </>
        }
      >
        <form id="nav-item-form" onSubmit={handleSaveItem} className="space-y-4">
          <Input
            id="nav-item-label"
            label="Label"
            placeholder="e.g. Men, Shop, About Us"
            value={form.label}
            onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
            required
          />

          <Select
            id="nav-item-type"
            label="Link Type"
            value={form.linkType}
            onChange={(e) => handleLinkTypeChange(e.target.value)}
          >
            <option value="category">Unified Category</option>
            <option value="page">Page Route</option>
            <option value="collection">Collection</option>
            <option value="customUrl">Custom URL</option>
          </Select>

          {form.linkType === 'category' ? (
            <Select
              id="nav-item-category"
              label="Target Category"
              value={form.referenceId}
              onChange={(e) => setForm((prev) => ({ ...prev, referenceId: e.target.value }))}
              hint={
                categoryOptions.length === 0
                  ? 'No unified categories found. Create or migrate categories first.'
                  : undefined
              }
              required
            >
              <option value="">Select Category</option>
              {categoryOptions.map((cat) => {
                const isArchived = cat.status === 'archived' || cat.isActive === false;
                return (
                  <option key={cat._id} value={String(cat._id)}>
                    {cat.displayPath}
                    {isArchived ? ' (Archived)' : ''}
                  </option>
                );
              })}
            </Select>
          ) : form.linkType === 'page' ? (
            <div className="space-y-4">
              <Select
                id="nav-item-page"
                label="CMS Page"
                value={form.referenceId}
                onChange={(e) => {
                  const nextRef = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    referenceId: nextRef,
                    url: nextRef ? '' : prev.url,
                  }));
                }}
                hint={
                  form.referenceId &&
                  (!pageMap.get(String(form.referenceId)) ||
                    pageMap.get(String(form.referenceId))?.status !== 'published')
                    ? 'Current page target is missing or not published. Choose a published CMS page.'
                    : 'Select a published CMS page, or choose Custom Page Route below.'
                }
              >
                <option value="">Custom Page Route (URL)</option>
                {publishedPages.map((p) => (
                  <option key={p._id} value={String(p._id)}>
                    {`${p.title} (/pages/${p.slug})`}
                  </option>
                ))}
              </Select>
              {!form.referenceId && (
                <Input
                  id="nav-item-url"
                  label="Page Route URL"
                  placeholder="/about or /contact"
                  value={form.url}
                  onChange={(e) => setForm((prev) => ({ ...prev, url: e.target.value }))}
                  required
                />
              )}
            </div>
          ) : (
            <Input
              id="nav-item-url"
              label="Target URL"
              placeholder="/shop"
              value={form.url}
              onChange={(e) => setForm((prev) => ({ ...prev, url: e.target.value }))}
              required
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              id="nav-item-parent"
              label="Parent Item"
              value={form.parent}
              onChange={(e) => handleParentChange(e.target.value)}
            >
              <option value="">None (Top Level)</option>
              {eligibleParentItems.map((it) => (
                <option key={it._id} value={String(it._id)}>
                  {it.parentTrail ? `${it.parentTrail} › ${it.label}` : it.label}
                </option>
              ))}
            </Select>

            <Input
              id="nav-item-order"
              label="Sort Order"
              type="number"
              value={form.sortOrder}
              onChange={(e) => {
                setSortOrderTouched(true);
                setForm((prev) => ({ ...prev, sortOrder: e.target.value }));
              }}
            />
          </div>

          <div className="border-t border-border pt-3 space-y-2">
            <CategoryToggleSwitch
              id="nav-item-active"
              label="Visible"
              checked={form.isActive}
              onChange={(checked) => setForm((prev) => ({ ...prev, isActive: checked }))}
            />
            <CategoryToggleSwitch
              id="nav-item-megamenu"
              label="Mega Menu"
              description="Render dropdown/mega-menu panel for top-level header items."
              checked={form.isMegaMenu}
              onChange={(checked) => setForm((prev) => ({ ...prev, isMegaMenu: checked }))}
            />
            {form.linkType === 'category' && (
              <CategoryToggleSwitch
                id="nav-item-auto-children"
                label="Auto-expand Category Children"
                description="Automatically include active child categories if no manual sub-items are added."
                checked={form.includeCategoryChildren}
                onChange={(checked) =>
                  setForm((prev) => ({ ...prev, includeCategoryChildren: checked }))
                }
              />
            )}
            <CategoryToggleSwitch
              id="nav-item-new-tab"
              label="Open in New Tab"
              checked={form.openInNewTab}
              onChange={(checked) => setForm((prev) => ({ ...prev, openInNewTab: checked }))}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Menu Item"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.label}"${
                deleteTarget.childCount > 0
                  ? ` and its ${deleteTarget.childCount} nested child item(s)`
                  : ''
              }?`
            : ''
        }
        confirmLabel="Delete Item"
        destructive
        loading={deleting}
      />

      <ToastContainer />
    </div>
  );
};

export default MenuItemsEditor;
