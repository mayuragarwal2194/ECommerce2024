/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../../Context/ThemeContext';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import StitchIcon from '../../assets/icons/StitchIcon';
import { Badge } from '../UI';

const ROUTE_TITLES = {
  '/': 'Dashboard',
  '/viewproduct': 'All Products',
  '/addproduct': 'Add Product',
  '/viewtopcategory': 'Top Categories',
  '/addtopcategory': 'Add Top Category',
  '/parentcategories/view': 'Parent Categories',
  '/parentcategories/add': 'Add Parent Category',
  '/childcategories/view': 'Child Categories',
  '/childcategories/add': 'Add Child Category',
  '/profile': 'My Profile',
  '/roles': 'Roles & Permissions',
  '/roles/new': 'Create Role',
  '/roles/superadmin': 'Superadmin Role',
  '/staff': 'Staff Management',
  '/audit-logs': 'Audit Logs',
};

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: 'light-mode' },
  { value: 'dark', label: 'Dark', icon: 'dark-mode' },
  { value: 'system', label: 'System', icon: 'desktop-windows' },
];

const getPageTitle = (pathname) => {
  if (ROUTE_TITLES[pathname]) {
    return ROUTE_TITLES[pathname];
  }
  if (pathname.startsWith('/edit/')) {
    return 'Edit Product';
  }
  if (pathname.startsWith('/roles/') && pathname.endsWith('/edit')) {
    return 'Edit Role';
  }
  if (pathname.startsWith('/roles/')) {
    return 'Role Details';
  }
  return 'Admin Panel';
};

const getInitials = (name, email) => {
  const source = (name || email || 'A').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

const AdminHeader = ({ onMenuOpen, isMenuOpen, menuButtonRef }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { admin, logout } = useAdminAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuContainerRef = useRef(null);
  const triggerButtonRef = useRef(null);

  const pageTitle = getPageTitle(pathname);
  const nextMobileTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
  const displayName = admin?.name || 'Administrator';
  const displayEmail = admin?.email || '';
  const displayRole = admin?.isSuperadmin
    ? 'Superadmin'
    : admin?.role?.name || 'Staff';
  const initials = getInitials(admin?.name, admin?.email);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerButtonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleNavigate = (to) => {
    setMenuOpen(false);
    navigate(to);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      setMenuOpen(false);
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="admin-shell-header sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6 lg:px-8">
      {/* Left: Mobile Drawer Trigger + Breadcrumb / Page Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={onMenuOpen}
          aria-label="Open navigation menu"
          aria-expanded={isMenuOpen}
          aria-controls="admin-sidebar-drawer"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted lg:hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            menu
          </span>
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0 overflow-hidden">
          <span className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
            <span className="type-body-sm text-text-secondary">Marwar Shop</span>
            <StitchIcon name="chevron-right" className="h-4 w-4 text-text-secondary" />
          </span>
          <h1 className="truncate type-title-sm text-text-primary">{pageTitle}</h1>
        </nav>
      </div>

      {/* Right: Search (disabled preview), Theme Selector, Notifications (disabled preview), Profile */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="relative hidden lg:flex items-center w-56 xl:w-72">
          <StitchIcon
            name="search"
            className="h-[18px] w-[18px] text-text-secondary absolute left-3 pointer-events-none"
          />
          <input
            type="search"
            disabled
            aria-label="Search orders, products, SKUs (coming soon)"
            placeholder="Search orders, products, SKUs..."
            title="Global search is not available yet"
            className="h-9 w-full rounded-md border border-input-border bg-input pl-9 pr-12 type-body-sm text-text-primary placeholder:text-text-secondary opacity-70 cursor-not-allowed"
          />
          <span
            aria-hidden="true"
            className="type-mono-sm text-text-muted absolute right-2.5 rounded bg-surface-muted px-1.5 py-0.5 pointer-events-none"
          >
            ⌘K
          </span>
        </div>

        {/* Desktop / Tablet Segmented Theme Selector */}
        <div
          role="group"
          aria-label="Theme preference"
          className="hidden sm:inline-flex items-center rounded-md border border-border bg-surface-muted p-0.5"
        >
          {THEME_OPTIONS.map((option) => {
            const isSelected = theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-label={`Switch to ${option.label} theme`}
                aria-pressed={isSelected}
                onClick={() => setTheme(option.value)}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 type-label-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isSelected
                    ? 'bg-surface text-text-primary'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <StitchIcon name={option.icon} className="h-[15px] w-[15px]" />
                <span className="hidden md:inline">{option.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mobile Compact Theme Toggle */}
        <button
          type="button"
          onClick={() => setTheme(nextMobileTheme)}
          aria-label={`Switch to ${nextMobileTheme} theme`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-text-muted hover:bg-surface-muted hover:text-text-primary sm:hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <StitchIcon
            name={resolvedTheme === 'dark' ? 'light-mode' : 'dark-mode'}
            className="h-[19px] w-[19px]"
          />
        </button>

        {/* Notifications (disabled preview) */}
        <button
          type="button"
          disabled
          aria-label="Notifications (coming soon)"
          title="Notifications are not available yet"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-text-muted opacity-70 cursor-not-allowed"
        >
          <StitchIcon name="notifications" className="h-5 w-5" />
        </button>

        {/* Authenticated Admin Account Menu */}
        <div ref={menuContainerRef} className="relative">
          <button
            ref={triggerButtonRef}
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Open account menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="flex items-center gap-2 rounded-md border border-transparent px-1.5 py-1 hover:bg-surface-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-accent-soft text-on-accent-soft type-label-md">
              {initials}
            </span>
            <div className="hidden xl:block text-left max-w-[150px]">
              <span className="block truncate type-label-md text-text-primary leading-tight">
                {displayName}
              </span>
              <span className="block truncate type-body-sm text-text-secondary leading-tight">
                {displayRole}
              </span>
            </div>
            <StitchIcon
              name="expand-more"
              className={`hidden sm:block h-4 w-4 text-text-muted transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Account menu"
              className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-surface shadow-floating z-50 overflow-hidden"
            >
              <div className="border-b border-border px-4 py-3 space-y-1.5">
                <p className="truncate type-label-lg text-text-primary">{displayName}</p>
                {displayEmail && (
                  <p className="truncate type-body-sm text-text-secondary">{displayEmail}</p>
                )}
                <div className="pt-0.5">
                  <Badge variant={admin?.isSuperadmin ? 'info' : 'neutral'}>
                    {displayRole}
                  </Badge>
                </div>
              </div>

              <div className="p-1.5 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavigate('/profile')}
                  className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left type-label-md text-text-primary hover:bg-surface-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="material-symbols-outlined text-[18px] text-text-muted" aria-hidden="true">
                    person
                  </span>
                  <span>My Profile</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavigate('/profile#change-password')}
                  className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left type-label-md text-text-primary hover:bg-surface-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="material-symbols-outlined text-[18px] text-text-muted" aria-hidden="true">
                    key
                  </span>
                  <span>Change Password</span>
                </button>
              </div>

              <div className="border-t border-border p-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left type-label-md text-danger hover:bg-danger-soft transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <StitchIcon name="logout" className="h-[18px] w-[18px]" />
                  <span>{loggingOut ? 'Logging out...' : 'Logout'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default AdminHeader;
