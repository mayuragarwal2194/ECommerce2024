import { useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import AdminSidebar from '../AdminSidebar/AdminSidebar';
import AdminHeader from '../AdminHeader/AdminHeader';

const AdminLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const menuButtonRef = useRef(null);

  return (
    <div className="flex min-h-screen bg-canvas text-text-primary font-sans">
      <AdminSidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        returnFocusRef={menuButtonRef}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader
          isMenuOpen={isSidebarOpen}
          onMenuOpen={() => setIsSidebarOpen(true)}
          menuButtonRef={menuButtonRef}
        />
        <main className="admin-main-content mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
