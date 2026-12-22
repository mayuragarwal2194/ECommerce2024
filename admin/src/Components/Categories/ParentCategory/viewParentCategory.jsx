import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { adminFetch, API_URL, getParentCategories, getTopCategories } from '../../../Services/api';
import { useAdminAuth } from '../../../Context/AdminAuthContext';
import { Badge, Button, Select } from '../../UI';
import CategoryListingLayout from '../Shared/CategoryListingLayout';
import {
  CategoryNameCell,
  CategoryRowActions,
  MegaMenuBadge,
  NavbarVisibilityBadge,
} from '../Shared/categoryCells';

const ViewParentCategory = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const canCreateCategory = hasPermission('categories.create');
  const canUpdateCategory = hasPermission('categories.update');
  const canDeleteCategory = hasPermission('categories.delete');
  const message = location.state?.message;

  const [categories, setCategories] = useState([]);
  const [topCategories, setTopCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [topFilter, setTopFilter] = useState('all');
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

  const fetchParentCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [parentResult, topResult] = await Promise.allSettled([
        getParentCategories(),
        getTopCategories(),
      ]);

      if (parentResult.status === 'rejected') {
        throw parentResult.reason;
      }

      setCategories(Array.isArray(parentResult.value) ? parentResult.value : []);
      if (topResult.status === 'fulfilled' && Array.isArray(topResult.value)) {
        setTopCategories(topResult.value);
      } else {
        setTopCategories([]);
      }
    } catch (err) {
      console.error('Error fetching parent categories:', err);
      setError(err.message || 'Failed to fetch parent categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchParentCategories();
  }, [fetchParentCategories]);

  const topCategoryMap = useMemo(() => {
    const map = {};
    topCategories.forEach((top) => {
      if (top?._id && top?.name) {
        map[String(top._id)] = top.name;
      }
    });
    return map;
  }, [topCategories]);

  const getTopCategoryId = useCallback((category) => {
    const raw = category?.topCategory?._id || category?.topCategory;
    return raw ? String(raw) : '';
  }, []);

  const getTopCategoryName = useCallback(
    (category) => {
      if (category?.topCategory?.name) return category.topCategory.name;
      const topId = getTopCategoryId(category);
      return topId ? topCategoryMap[topId] || '' : '';
    },
    [getTopCategoryId, topCategoryMap]
  );

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories.filter((cat) => {
      const matchesQuery = !q || (cat?.name || '').toLowerCase().includes(q);
      const matchesTop = topFilter === 'all' || getTopCategoryId(cat) === topFilter;
      return matchesQuery && matchesTop;
    });
  }, [categories, searchQuery, topFilter, getTopCategoryId]);

  const handleEdit = useCallback(
    (category) => {
      navigate('/parentcategories/add', { state: { category, isEditMode: true } });
    },
    [navigate]
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await adminFetch(`${API_URL}/api/v1/parentcategories/${deleteTarget._id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast.success('Category deleted successfully');
        setDeleteTarget(null);
        fetchParentCategories();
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

  const columns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Parent Category',
        render: (category) => (
          <CategoryNameCell name={category.name} image={category.parentImage} />
        ),
      },
      {
        key: 'topCategory',
        header: 'Associated Top Category',
        cellClassName: 'whitespace-nowrap',
        render: (category) => {
          const topName = getTopCategoryName(category);
          return topName ? (
            <Badge variant="neutral">{topName}</Badge>
          ) : (
            <span className="type-body-sm text-text-muted">—</span>
          );
        },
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
    [getTopCategoryName, handleEdit, canUpdateCategory, canDeleteCategory]
  );

  const hasActiveFilters = Boolean(searchQuery.trim()) || topFilter !== 'all';
  const resetFilters = () => {
    setSearchQuery('');
    setTopFilter('all');
  };

  const topFilterOptions = useMemo(
    () =>
      topCategories.map((top) => (
        <option key={top._id} value={String(top._id)}>
          {top.name}
        </option>
      )),
    [topCategories]
  );

  const countText = `${filteredCategories.length} ${
    filteredCategories.length === 1 ? 'parent category' : 'parent categories'
  }`;

  return (
    <CategoryListingLayout
      levelLabel="Level 2 · Parent Category"
      title="Parent Categories"
      subtitle="Grouped under Top Categories"
      addTo={canCreateCategory ? '/parentcategories/add' : ''}
      addLabel="Add Parent Category"
      mobileAddLabel="Add Parent"
      searchId="parent-category-search"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search parent categories..."
      searchAriaLabel="Search parent categories"
      countLabel={countText}
      desktopFilters={
        <Select
          id="parent-top-category-filter"
          aria-label="Filter by top category"
          value={topFilter}
          onChange={(e) => setTopFilter(e.target.value)}
          containerClassName="w-48"
        >
          <option value="all">All Top Categories</option>
          {topFilterOptions}
        </Select>
      }
      mobileFilters={
        <Select
          aria-label="Filter by top category"
          value={topFilter}
          onChange={(e) => setTopFilter(e.target.value)}
          className="type-body-sm"
        >
          <option value="all">All Top Categories</option>
          {topFilterOptions}
        </Select>
      }
      items={filteredCategories}
      columns={columns}
      listAriaLabel="Parent categories list"
      loading={loading}
      loadingLabel="Loading parent categories..."
      error={error}
      errorTitle="Unable to load parent categories"
      onRetry={fetchParentCategories}
      onDismissError={() => setError('')}
      renderMobileCardProps={(category) => {
        const topName = getTopCategoryName(category);
        return {
          name: category.name,
          image: category.parentImage,
          megaMenu: category.megaMenu,
          showInNavbar: category.showInNavbar,
          relationshipContent: (
            <Badge variant="neutral" className="type-label-sm">
              Top: {topName || 'Unassigned'}
            </Badge>
          ),
          onEdit: canUpdateCategory ? () => handleEdit(category) : undefined,
          onDelete: canDeleteCategory ? () => setDeleteTarget(category) : undefined,
        };
      }}
      emptyState={
        hasActiveFilters
          ? {
              icon: 'ri-search-line',
              title: 'No matching parent categories',
              description: 'No parent categories match your current search or filter criteria.',
              action: (
                <Button variant="outline" onClick={resetFilters}>
                  Clear filters
                </Button>
              ),
            }
          : {
              icon: 'ri-node-tree',
              title: 'No parent categories yet',
              description: 'Create a parent category under an existing top category.',
              action: (
                <Link to="/parentcategories/add">
                  <Button>Add Parent Category</Button>
                </Link>
              ),
            }
      }
      deleteDialog={{
        isOpen: Boolean(deleteTarget),
        onClose: () => setDeleteTarget(null),
        onConfirm: handleConfirmDelete,
        title: 'Delete Parent Category',
        description: deleteTarget
          ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
          : '',
        loading: deleting,
      }}
    />
  );
};

export default ViewParentCategory;
