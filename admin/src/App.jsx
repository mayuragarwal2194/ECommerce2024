import './App.css';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AdminLayout from './Components/AdminLayout/AdminLayout';
import AdminDashboard from './Components/Dashboard/AdminDashboard';
import AdminPanel from './Components/AdminPanel';
import ProductForm from './Components/ProductForm/ProductForm'; // Import the ProductForm component
import ProductVariantsPage from './Components/ProductForm/ProductVariantsPage';
import AdminLogin from './Components/Auth/AdminLogin';
import RequireAdminAuth from './Components/Auth/RequireAdminAuth';
import AdminProfile from './Components/Profile/AdminProfile';
import RoleManagement from './Components/Roles/RoleManagement';
import RoleEditorPage from './Components/Roles/RoleEditorPage';
import StaffManagement from './Components/Staff/StaffManagement';
import AuditLogs from './Components/AuditLogs/AuditLogs';
import ViewCategories from './Components/Categories/UnifiedCategory/ViewCategories';
import AddCategory from './Components/Categories/UnifiedCategory/AddCategory';
import NavigationManager from './Components/Navigation/NavigationManager';
import MenuItemsEditor from './Components/Navigation/MenuItemsEditor';
import ViewCmsPages from './Components/CmsPages/ViewCmsPages';
import AddCmsPage from './Components/CmsPages/AddCmsPage';
import ArchiveCenter from './Components/ArchiveCenter/ArchiveCenter';
import ContactManagement from './Components/Contacts/ContactManagement';
import CouponManagement from './Components/Coupons/CouponManagement';

const App = () => {
  return (
    <div className="App">
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppContent />
      </BrowserRouter>
    </div>
  );
}

function AppContent() {
  return (
    <Routes>
      <Route path="/login" element={<AdminLogin />} />
      <Route
        path="/"
        element={
          <RequireAdminAuth>
            <AdminLayout />
          </RequireAdminAuth>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="/profile" element={<AdminProfile />} />
        <Route
          path="/roles"
          element={
            <RequireAdminAuth requiredAnyPermissions={['roles.view', 'roles.create', 'roles.manage']}>
              <RoleManagement />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/roles/new"
          element={
            <RequireAdminAuth requiredPermission="roles.create">
              <RoleEditorPage mode="create" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/roles/superadmin"
          element={
            <RequireAdminAuth requiredAnyPermissions={['roles.view', 'roles.create', 'roles.manage']}>
              <RoleEditorPage mode="superadmin" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/roles/:id/edit"
          element={
            <RequireAdminAuth requiredPermission="roles.manage">
              <RoleEditorPage mode="edit" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/roles/:id"
          element={
            <RequireAdminAuth requiredAnyPermissions={['roles.view', 'roles.manage']}>
              <RoleEditorPage mode="view" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/staff"
          element={
            <RequireAdminAuth requiredAnyPermissions={['admins.view', 'admins.create', 'admins.manage']}>
              <StaffManagement />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/audit-logs"
          element={
            <RequireAdminAuth requiredPermission="auditLogs.view">
              <AuditLogs />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/addproduct"
          element={
            <RequireAdminAuth requiredPermission="products.create">
              <ProductForm />
            </RequireAdminAuth>
          }
        >
          <Route path="variants" element={<ProductVariantsPage />} />
        </Route>
        <Route
          path="/viewproduct"
          element={
            <RequireAdminAuth requiredPermission="products.view">
              <AdminPanel activeTab="viewProducts" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/categories"
          element={
            <RequireAdminAuth requiredPermission="categories.view">
              <ViewCategories />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/categories/add"
          element={
            <RequireAdminAuth requiredPermission="categories.create">
              <AddCategory />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/categories/edit/:id"
          element={
            <RequireAdminAuth requiredPermission="categories.update">
              <AddCategory />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/navigation"
          element={
            <RequireAdminAuth requiredAnyPermissions={['navigation.view', 'navigation.manage']}>
              <NavigationManager />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/navigation/:menuId"
          element={
            <RequireAdminAuth requiredAnyPermissions={['navigation.view', 'navigation.manage']}>
              <MenuItemsEditor />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/pages"
          element={
            <RequireAdminAuth requiredAnyPermissions={['pages.view', 'pages.manage']}>
              <ViewCmsPages />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/pages/add"
          element={
            <RequireAdminAuth requiredPermission="pages.manage">
              <AddCmsPage />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/pages/edit/:id"
          element={
            <RequireAdminAuth requiredPermission="pages.manage">
              <AddCmsPage />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/archive"
          element={
            <RequireAdminAuth requiredAnyPermissions={['categories.view']}>
              <ArchiveCenter />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/contacts"
          element={
            <RequireAdminAuth requiredAnyPermissions={['contacts.view', 'contacts.manage']}>
              <ContactManagement />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/coupons"
          element={
            <RequireAdminAuth requiredAnyPermissions={['coupons.view', 'coupons.manage']}>
              <CouponManagement />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/edit/:_id"
          element={
            <RequireAdminAuth requiredPermission="products.update">
              <ProductForm />
            </RequireAdminAuth>
          }
        >
          <Route path="variants" element={<ProductVariantsPage />} />
        </Route>
      </Route>
    </Routes>
  );
}

export default App;