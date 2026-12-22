import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { adminFetch, API_URL, getParentCategories, getTopCategories } from '../../../Services/api';
import { useAdminAuth } from '../../../Context/AdminAuthContext';
import { Button } from '../../UI';
import CategoryListingLayout from '../Shared/CategoryListingLayout';
import {
  CategoryNameCell,
  CategoryRowActions,
  MegaMenuBadge,
  NavbarVisibilityBadge,
} from '../Shared/categoryCells';

const ViewTopCategory = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const canCreateCategory = hasPermission('categories.create');
  const canUpdateCategory = hasPermission('categories.update');
  const canDeleteCategory = hasPermission('categories.delete');
  const message = location.state?.message;

  const [topCategories, setTopCategories] = useState([]);
  const [parentCategories, setParentCategories] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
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

  const fetchTopCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [topResult, parentResult] = await Promise.allSettled([
        getTopCategories(),
        getParentCategories(),
      ]);

      if (topResult.status === 'rejected') {
        throw topResult.reason;
      }

      setTopCategories(Array.isArray(topResult.value) ? topResult.value : []);
      if (parentResult.status === 'fulfilled' && Array.isArray(parentResult.value)) {
        setParentCategories(parentResult.value);
      } else {
        setParentCategories(null);
      }
    } catch (err) {
      console.error('Error fetching top categories:', err);
      setError(err.message || 'Failed to fetch top categories');
      toast.error('Failed to fetch top categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTopCategories();
  }, [fetchTopCategories]);

  const parentCountMap = useMemo(() => {
    if (!Array.isArray(parentCategories)) return null;
    const map = {};
    parentCategories.forEach((parent) => {
      const topId = parent?.topCategory?._id || parent?.topCategory;
      if (topId) {
        const key = String(topId);
        map[key] = (map[key] || 0) + 1;
      }
    });
    return map;
  }, [parentCategories]);

  const getParentCount = useCallback(
    (category) => {
      const idKey = category?._id ? String(category._id) : '';
      if (parentCountMap && idKey) {
        return parentCountMap[idKey] || 0;
      }
      return Array.isArray(category?.children) ? category.children.length : 0;
    },
    [parentCountMap]
  );

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return topCategories;
    return topCategories.filter((cat) => (cat?.name || '').toLowerCase().includes(q));
  }, [topCategories, searchQuery]);

  const handleEdit = useCallback(
    (category) => {
      navigate('/addtopcategory', { state: { category } });
    },
    [navigate]
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await adminFetch(`${API_URL}/api/v1/topcategories/${deleteTarget._id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast.success('Category deleted successfully');
        setDeleteTarget(null);
        fetchTopCategories();
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || 'Failed to delete category');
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
        header: 'Category',
        render: (category) => (
          <CategoryNameCell name={category.name} image={category.topImage} />
        ),
      },
      {
        key: 'parentCount',
        header: 'Parent Categories',
        cellClassName: 'text-text-secondary whitespace-nowrap',
        render: (category) => {
          const count = getParentCount(category);
          return `${count} ${count === 1 ? 'parent category' : 'parent categories'}`;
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
    [getParentCount, handleEdit, canUpdateCategory, canDeleteCategory]
  );

  const hasSearch = Boolean(searchQuery.trim());
  const countText = `${filteredCategories.length} ${
    filteredCategories.length === 1 ? 'top category' : 'top categories'
  }`;

  return (
    <CategoryListingLayout
      levelLabel="Level 1 · Top Category"
      title="Top Categories"
      subtitle="Root storefront navigation"
      mobileSubtitle={countText}
      addTo={canCreateCategory ? '/addtopcategory' : ''}
      addLabel="Add Top Category"
      mobileAddLabel="Add Top"
      searchId="top-category-search"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search top categories..."
      searchAriaLabel="Search top categories"
      countLabel={countText}
      items={filteredCategories}
      columns={columns}
      listAriaLabel="Top categories list"
      loading={loading}
      loadingLabel="Loading top categories..."
      error={error}
      errorTitle="Unable to load top categories"
      onRetry={fetchTopCategories}
      onDismissError={() => setError('')}
      renderMobileCardProps={(category) => {
        const count = getParentCount(category);
        return {
          name: category.name,
          image: category.topImage,
          megaMenu: category.megaMenu,
          showInNavbar: category.showInNavbar,
          relationshipContent: (
            <p className="type-body-sm text-text-secondary">
              {count} {count === 1 ? 'parent category' : 'parent categories'}
            </p>
          ),
          onEdit: canUpdateCategory ? () => handleEdit(category) : undefined,
          onDelete: canDeleteCategory ? () => setDeleteTarget(category) : undefined,
        };
      }}
      emptyState={
        hasSearch
          ? {
              icon: 'ri-search-line',
              title: 'No matching top categories',
              description: 'No top categories match your current search query.',
              action: (
                <Button variant="outline" onClick={() => setSearchQuery('')}>
                  Clear search
                </Button>
              ),
            }
          : {
              icon: 'ri-folder-3-line',
              title: 'No top categories yet',
              description:
                'Create your first top-level category to organize parent and child categories.',
              action: (
                <Link to="/addtopcategory">
                  <Button>Add Top Category</Button>
                </Link>
              ),
            }
      }
      deleteDialog={{
        isOpen: Boolean(deleteTarget),
        onClose: () => setDeleteTarget(null),
        onConfirm: handleConfirmDelete,
        title: 'Delete Top Category',
        description: deleteTarget
          ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
          : '',
        loading: deleting,
      }}
    />
  );
};

export default ViewTopCategory;
