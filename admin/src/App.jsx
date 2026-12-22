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

const App = () => {
  return (
    <div className="App">
      <BrowserRouter>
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
          path="/addtopcategory"
          element={
            <RequireAdminAuth requiredAnyPermissions={['categories.create', 'categories.update']}>
              <AdminPanel activeTab="addTopCategory" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/viewtopcategory"
          element={
            <RequireAdminAuth requiredPermission="categories.view">
              <AdminPanel activeTab="viewTopCategory" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/parentcategories/add"
          element={
            <RequireAdminAuth requiredAnyPermissions={['categories.create', 'categories.update']}>
              <AdminPanel activeTab="addParentCategory" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/parentcategories/view"
          element={
            <RequireAdminAuth requiredPermission="categories.view">
              <AdminPanel activeTab="viewParentCategories" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/childcategories/add"
          element={
            <RequireAdminAuth requiredAnyPermissions={['categories.create', 'categories.update']}>
              <AdminPanel activeTab="addChildCategory" />
            </RequireAdminAuth>
          }
        />
        <Route
          path="/childcategories/view"
          element={
            <RequireAdminAuth requiredPermission="categories.view">
              <AdminPanel activeTab="viewChildCategories" />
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