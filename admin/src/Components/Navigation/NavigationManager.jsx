import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  createNavigationMenu,
  deleteNavigationMenu,
  getNavigationMenus,
  updateNavigationMenu,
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
import CategoryToggleSwitch from '../Categories/Shared/CategoryToggleSwitch';

const LOCATION_LABELS = {
  header: 'Header Navbar',
  mobile: 'Mobile Drawer',
  footer: 'Footer Links',
};

const NavigationManager = () => {
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission('navigation.manage');

  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState(null);
  const [form, setForm] = useState({ name: '', location: 'header', isActive: true });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchMenus = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getNavigationMenus();
      setMenus(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Failed to load navigation menus');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMenus();
  }, [fetchMenus]);

  const openCreateModal = () => {
    setEditingMenu(null);
    setForm({ name: '', location: 'header', isActive: true });
    setModalOpen(true);
  };

  const openEditModal = (menu) => {
    setEditingMenu(menu);
    setForm({
      name: menu.name || '',
      location: menu.location || 'header',
      isActive: menu.isActive !== false,
    });
    setModalOpen(true);
  };

  const handleSaveMenu = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (form.name.trim().length < 2) {
      toast.error('Menu name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        location: form.location,
        isActive: form.isActive,
      };
      if (editingMenu) {
        await updateNavigationMenu(editingMenu._id, payload);
        toast.success('Navigation menu updated');
      } else {
        await createNavigationMenu(payload);
        toast.success('Navigation menu created');
      }
      setModalOpen(false);
      fetchMenus();
    } catch (err) {
      toast.error(err.message || 'Failed to save menu');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteNavigationMenu(deleteTarget._id, {
        cascade: (deleteTarget.itemCount || 0) > 0,
      });
      toast.success('Navigation menu deleted');
      setDeleteTarget(null);
      fetchMenus();
    } catch (err) {
      toast.error(err.message || 'Failed to delete menu');
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Menu',
      render: (menu) => (
        <div className="min-w-0">
          <span className="block truncate type-title-sm text-text-primary">{menu.name}</span>
          <span className="block type-body-sm text-text-secondary">
            {menu.itemCount || 0} {menu.itemCount === 1 ? 'item' : 'items'}
          </span>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      cellClassName: 'whitespace-nowrap',
      render: (menu) => (
        <Badge variant="info">{LOCATION_LABELS[menu.location] || menu.location}</Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (menu) => (
        <Badge variant={menu.isActive !== false ? 'success' : 'neutral'} dot>
          {menu.isActive !== false ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (menu) => (
        <div className="flex items-center justify-end gap-2">
          <Link to={`/navigation/${menu._id}`}>
            <Button variant="outline" size="sm">
              Manage Items
            </Button>
          </Link>
          {canManage && (
            <>
              <Button variant="ghost" size="sm" onClick={() => openEditModal(menu)}>
                Edit
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(menu)}>
                Delete
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex items-start justify-between gap-3 sm:items-center">
        <div>
          <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
            Storefront Menus
          </span>
          <h2 className="mt-1 type-headline-md md:type-headline-lg text-text-primary">
            Navigation Manager
          </h2>
          <p className="type-body-sm text-text-secondary">
            Configure header, mobile, and footer navigation independently of product categories.
          </p>
        </div>

        {canManage && (
          <Button onClick={openCreateModal} className="shrink-0 whitespace-nowrap">
            Create Menu
          </Button>
        )}
      </section>

      {error && (
        <ErrorAlert
          title="Unable to load menus"
          message={error}
          onRetry={fetchMenus}
          onDismiss={() => setError('')}
        />
      )}

      {loading ? (
        <Card className="flex items-center justify-center py-12">
          <LoadingSpinner size="md" label="Loading navigation menus..." />
        </Card>
      ) : (
        <DataTable
          columns={columns}
          data={menus}
          rowKey="_id"
          ariaLabel="Navigation menus"
          emptyState={
            <EmptyState
              icon="menu"
              title="No navigation menus yet"
              description="Create a Header, Mobile, or Footer menu to manage storefront links."
              action={
                canManage ? <Button onClick={openCreateModal}>Create Menu</Button> : null
              }
            />
          }
        />
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingMenu ? 'Edit Navigation Menu' : 'Create Navigation Menu'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="nav-menu-form" loading={saving}>
              {editingMenu ? 'Save Changes' : 'Create Menu'}
            </Button>
          </>
        }
      >
        <form id="nav-menu-form" onSubmit={handleSaveMenu} className="space-y-4">
          <Input
            id="nav-menu-name"
            label="Menu Name"
            placeholder="e.g. Main Header"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            required
          />
          <Select
            id="nav-menu-location"
            label="Location"
            value={form.location}
            onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
          >
            <option value="header">Header Navbar</option>
            <option value="mobile">Mobile Drawer</option>
            <option value="footer">Footer Links</option>
          </Select>
          <CategoryToggleSwitch
            id="nav-menu-active"
            label="Active"
            description="Inactive menus are not returned to the storefront."
            checked={form.isActive}
            onChange={(checked) => setForm((prev) => ({ ...prev, isActive: checked }))}
          />
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Navigation Menu"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}"${
                deleteTarget.itemCount > 0
                  ? ` and its ${deleteTarget.itemCount} menu item(s)`
                  : ''
              }?`
            : ''
        }
        confirmLabel="Delete Menu"
        destructive
        loading={deleting}
      />

      <ToastContainer />
    </div>
  );
};

export default NavigationManager;
