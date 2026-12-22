import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  adminFetch,
  API_URL,
  getChildCategories,
  getParentCategories,
  getTopCategories,
} from '../../../Services/api';
import { useAdminAuth } from '../../../Context/AdminAuthContext';
import { Badge, Button, Select } from '../../UI';
import CategoryListingLayout from '../Shared/CategoryListingLayout';
import {
  CategoryNameCell,
  CategoryRowActions,
  MegaMenuBadge,
  NavbarVisibilityBadge,
} from '../Shared/categoryCells';

const ViewChildCategory = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const canCreateCategory = hasPermission('categories.create');
  const canUpdateCategory = hasPermission('categories.update');
  const canDeleteCategory = hasPermission('categories.delete');
  const message = location.state?.message;

  const [categories, setCategories] = useState([]);
  const [topCategories, setTopCategories] = useState([]);
  const [parentCategories, setParentCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [topFilter, setTopFilter] = useState('all');
  const [parentFilter, setParentFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (message) {
      toast.success(message);
      navigate(location.pathname, { replace: true });
    }
  }, [message, navigate, location.pathname]);

  const fetchChildCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [childResult, topResult, parentResult] = await Promise.allSettled([
        getChildCategories(),
        getTopCategories(),
        getParentCategories(),
      ]);

      if (childResult.status === 'rejected') {
        throw childResult.reason;
      }

      setCategories(Array.isArray(childResult.value) ? childResult.value : []);
      setTopCategories(
        topResult.status === 'fulfilled' && Array.isArray(topResult.value)
          ? topResult.value
          : []
      );
      setParentCategories(
        parentResult.status === 'fulfilled' && Array.isArray(parentResult.value)
          ? parentResult.value
          : []
      );
    } catch (err) {
      console.error('Error fetching child categories:', err);
      setError(err.message || 'Error fetching child categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchChildCategories();
  }, [fetchChildCategories]);

  const topOptions = useMemo(() => {
    const map = new Map();
    topCategories.forEach((top) => {
      if (top?._id && top?.name) {
        map.set(String(top._id), top.name);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [topCategories]);

  const parentOptions = useMemo(() => {
    const map = new Map();
    parentCategories.forEach((parent) => {
      if (!parent?._id || !parent?.name) return;
      const rawTop = parent?.topCategory?._id || parent?.topCategory;
      const parentTopId = rawTop ? String(rawTop) : '';
      if (topFilter !== 'all' && parentTopId !== topFilter) return;
      map.set(String(parent._id), parent.name);
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [parentCategories, topFilter]);

  useEffect(() => {
    if (
      parentFilter !== 'all' &&
      !parentOptions.some((opt) => opt.id === parentFilter)
    ) {
      setParentFilter('all');
    }
  }, [parentFilter, parentOptions]);

  const handleTopFilterChange = (nextTop) => {
    setTopFilter(nextTop);
  };

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories.filter((cat) => {
      const matchesQuery = !q || (cat?.name || '').toLowerCase().includes(q);
      const topId = cat?.parent?.topCategory?._id
        ? String(cat.parent.topCategory._id)
        : '';
      const parentId = cat?.parent?._id ? String(cat.parent._id) : '';
      const matchesTop = topFilter === 'all' || topId === topFilter;
      const matchesParent = parentFilter === 'all' || parentId === parentFilter;
      return matchesQuery && matchesTop && matchesParent;
    });
  }, [categories, searchQuery, topFilter, parentFilter]);

  const handleEdit = useCallback(
    (category) => {
      navigate('/childcategories/add', { state: { category, isEditMode: true } });
    },
    [navigate]
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await adminFetch(`${API_URL}/api/v1/childcategories/${deleteTarget._id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast.success('Category deleted successfully');
        setDeleteTarget(null);
        fetchChildCategories();
      } else {
        toast.error('Failed to delete category');
      }
    } catch (err) {
      console.error('Error deleting category:', err);
      toast.error('Error deleting category');
    } finally {
      setDeleting(false);
    }
  };

  const renderHierarchy = (category) => {
    const topName = category?.parent?.topCategory?.name || '';
    const parentName = category?.parent?.name || '';

    if (!topName && !parentName) {
      return <span className="type-body-sm text-text-muted">Unassigned</span>;
    }

    return (
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {topName && (
          <Badge variant="neutral" className="type-label-sm">
            {topName}
          </Badge>
        )}
        {topName && parentName && (
          <span className="type-body-sm text-text-muted" aria-hidden="true">
            ›
          </span>
        )}
        {parentName && (
          <span className="truncate type-body-sm text-text-secondary">{parentName}</span>
        )}
      </div>
    );
  };

  const columns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Category',
        render: (category) => (
          <CategoryNameCell name={category.name} image={category.childImage} />
        ),
      },
      {
        key: 'hierarchy',
        header: 'Top & Parent Category',
        render: (category) => renderHierarchy(category),
      },
      {
        key: 'megaMenu',
        header: 'Mega Menu',
        cellClassName: 'whitespace-nowrap',
        render: (category) => <MegaMenuBadge enabled={Boolean(category.megaMenu)} />,
      },
      {
        key: 'showInNavbar',
        header: 'Navbar Visibility',
        cellClassName: 'whitespace-nowrap',
        render: (category) => (
          <NavbarVisibilityBadge visible={Boolean(category.showInNavbar)} />
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (category) => (
          <CategoryRowActions
            name={category.name}
            onEdit={canUpdateCategory ? () => handleEdit(category) : undefined}
            onDelete={canDeleteCategory ? () => setDeleteTarget(category) : undefined}
          />
        ),
      },
    ],
    [handleEdit, canUpdateCategory, canDeleteCategory]
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || topFilter !== 'all' || parentFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setTopFilter('all');
    setParentFilter('all');
  };

  const countText = `${filteredCategories.length} ${
    filteredCategories.length === 1 ? 'child category' : 'child categories'
  }`;

  return (
    <CategoryListingLayout
      levelLabel="Level 3 · Child Category"
      title="Child Categories"
      subtitle="Leaf product collections under Parent Categories"
      mobileSubtitle={countText}
      addTo={canCreateCategory ? '/childcategories/add' : ''}
      addLabel="Add Child Category"
      mobileAddLabel="Add Child"
      searchId="child-category-search"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search child categories..."
      searchAriaLabel="Search child categories"
      countLabel={countText}
      desktopFilters={
        <>
          <Select
            id="child-top-category-filter"
            aria-label="Filter by top category"
            value={topFilter}
            onChange={(e) => handleTopFilterChange(e.target.value)}
            containerClassName="w-44"
          >
            <option value="all">All Top Categories</option>
            {topOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </Select>
          <Select
            id="child-parent-category-filter"
            aria-label="Filter by parent category"
            value={parentFilter}
            onChange={(e) => setParentFilter(e.target.value)}
            containerClassName="w-48"
          >
            <option value="all">All Parent Categories</option>
            {parentOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </Select>
        </>
      }
      mobileFilters={
        <div className="grid grid-cols-2 gap-2">
          <Select
            aria-label="Filter by top category"
            value={topFilter}
            onChange={(e) => handleTopFilterChange(e.target.value)}
            className="type-body-sm"
          >
            <option value="all">All Top</option>
            {topOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by parent category"
            value={parentFilter}
            onChange={(e) => setParentFilter(e.target.value)}
            className="type-body-sm"
          >
            <option value="all">All Parents</option>
            {parentOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </Select>
        </div>
      }
      items={filteredCategories}
      columns={columns}
      listAriaLabel="Child categories list"
      loading={loading}
      loadingLabel="Loading child categories..."
      error={error}
      errorTitle="Unable to load child categories"
      onRetry={fetchChildCategories}
      onDismissError={() => setError('')}
      renderMobileCardProps={(category) => ({
        name: category.name,
        image: category.childImage,
        megaMenu: category.megaMenu,
        showInNavbar: category.showInNavbar,
        relationshipContent: renderHierarchy(category),
        onEdit: canUpdateCategory ? () => handleEdit(category) : undefined,
        onDelete: canDeleteCategory ? () => setDeleteTarget(category) : undefined,
      })}
      emptyState={
        hasActiveFilters
          ? {
              icon: 'ri-search-line',
              title: 'No matching child categories',
              description: 'No child categories match your current search or filter criteria.',
              action: (
                <Button variant="outline" onClick={resetFilters}>
                  Clear filters
                </Button>
              ),
            }
          : {
              icon: 'ri-price-tag-3-line',
              title: 'No child categories yet',
              description: 'Create a child category under an existing parent category.',
              action: (
                <Link to="/childcategories/add">
                  <Button>Add Child Category</Button>
                </Link>
              ),
            }
      }
      deleteDialog={{
        isOpen: Boolean(deleteTarget),
        onClose: () => setDeleteTarget(null),
        onConfirm: handleConfirmDelete,
        title: 'Delete Child Category',
        description: deleteTarget
          ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
          : '',
        loading: deleting,
      }}
    />
  );
};

export default ViewChildCategory;
