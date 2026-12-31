/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import marwarShopLogo from '../../assets/branding/marwar-shop-logo.svg';
import StitchIcon from '../../assets/icons/StitchIcon';

const CATEGORY_SUB_ITEMS = [
  {
    to: '/categories',
    matchPrefixes: ['/categories'],
    label: 'All Categories',
  },
];

const UNAVAILABLE_NAV_ITEMS = [
  { label: 'Orders', icon: 'sidebar-orders' },
  { label: 'Customers', icon: 'sidebar-customers' },
  { label: 'Inventory', icon: 'sidebar-inventory' },
  { label: 'Reviews', icon: 'sidebar-reviews' },
];

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const getFocusableElements = (container) => {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
};

const matchesPrefixes = (pathname, prefixes) =>
  prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

const AdminSidebar = ({ isOpen = false, onClose, returnFocusRef }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { logout, hasPermission, hasAnyPermission } = useAdminAuth();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(true);
  const isAnyAccessControlActive = matchesPrefixes(pathname, ['/roles', '/staff', '/audit-logs']);
  const [accessControlExpanded, setAccessControlExpanded] = useState(isAnyAccessControlActive);
  const [openFlyout, setOpenFlyout] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const flyoutRef = useRef(null);
  const categoriesButtonRef = useRef(null);
  const accessControlButtonRef = useRef(null);

  useEffect(() => {
    if (isAnyAccessControlActive) {
      setAccessControlExpanded(true);
    }
  }, [isAnyAccessControlActive]);

  useEffect(() => {
    setOpenFlyout(null);
  }, [pathname, isCollapsed]);

  useEffect(() => {
    if (!openFlyout) return undefined;

    const handlePointerDown = (event) => {
      if (
        flyoutRef.current?.contains(event.target) ||
        categoriesButtonRef.current?.contains(event.target) ||
        accessControlButtonRef.current?.contains(event.target)
      ) {
        return;
      }
      setOpenFlyout(null);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        const triggerRef =
          openFlyout.key === 'categories' ? categoriesButtonRef : accessControlButtonRef;
        setOpenFlyout(null);
        triggerRef.current?.focus();
      }
    };

    const handleWindowChange = () => {
      setOpenFlyout(null);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleWindowChange);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleWindowChange);
    };
  }, [openFlyout]);

  const toggleFlyout = (key, buttonRef, itemCount) => {
    setOpenFlyout((prev) => {
      if (prev?.key === key) {
        return null;
      }
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const estimatedHeight = 44 + itemCount * 40 + 16;
      const maxTop = Math.max(12, window.innerHeight - estimatedHeight - 12);
      const top = Math.max(12, Math.min(rect.top, maxTop));
      const left = Math.min(rect.right + 10, Math.max(12, window.innerWidth - 236));
      return { key, top, left };
    });
  };

  const canAccessProducts = hasAnyPermission([
    'products.view',
    'products.create',
    'products.update',
    'products.delete',
  ]);
  const canAccessCategories = hasAnyPermission([
    'categories.view',
    'categories.create',
    'categories.update',
    'categories.delete',
  ]);
  const canAccessNavigation = hasAnyPermission(['navigation.view', 'navigation.manage']);
  const canAccessPages = hasAnyPermission(['pages.view', 'pages.manage']);
  const canAccessArchive = hasAnyPermission(['categories.view']);
  const canAccessContacts = hasAnyPermission(['contacts.view', 'contacts.manage']);
  const canAccessCoupons = hasAnyPermission(['coupons.view', 'coupons.manage']);
  const canAccessRoles = hasAnyPermission(['roles.view', 'roles.create', 'roles.manage']);
  const canAccessStaff = hasAnyPermission(['admins.view', 'admins.create', 'admins.manage']);
  const canAccessAuditLogs = hasPermission('auditLogs.view');
  const canAccessControl = canAccessRoles || canAccessStaff || canAccessAuditLogs;

  const accessControlSubItems = [
    ...(canAccessRoles ? [{ to: '/roles', matchPrefixes: ['/roles'], label: 'Role & Permissions' }] : []),
    ...(canAccessStaff ? [{ to: '/staff', matchPrefixes: ['/staff'], label: 'Staff Management' }] : []),
    ...(canAccessAuditLogs ? [{ to: '/audit-logs', matchPrefixes: ['/audit-logs'], label: 'Audit Logs' }] : []),
  ];

  const drawerRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const returnFocusRefRef = useRef(returnFocusRef);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    returnFocusRefRef.current = returnFocusRef;
  }, [returnFocusRef]);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (onCloseRef.current) {
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = getFocusableElements(drawerRef.current);
        if (focusable.length === 0) {
          e.preventDefault();
          drawerRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (!drawerRef.current.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }

        if (e.shiftKey) {
          if (active === first || active === drawerRef.current) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    if (closeButtonRef.current) {
      closeButtonRef.current.focus();
    } else if (drawerRef.current) {
      drawerRef.current.focus();
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const explicitTarget = returnFocusRefRef.current?.current;
      const restoreTarget = explicitTarget || previousFocusRef.current;
      if (
        restoreTarget &&
        restoreTarget.isConnected !== false &&
        typeof restoreTarget.focus === 'function'
      ) {
        restoreTarget.focus();
      }
    };
  }, [isOpen]);

  const isDashboardActive = pathname === '/';
  const isProductsActive = matchesPrefixes(pathname, ['/viewproduct', '/addproduct', '/edit']);
  const isNavigationActive = matchesPrefixes(pathname, ['/navigation']);
  const isPagesActive = matchesPrefixes(pathname, ['/pages']);
  const isContactsActive = matchesPrefixes(pathname, ['/contacts']);
  const isCouponsActive = matchesPrefixes(pathname, ['/coupons']);
  const isArchiveActive = matchesPrefixes(pathname, ['/archive']);
  const isAnyCategoryActive = CATEGORY_SUB_ITEMS.some((item) =>
    matchesPrefixes(pathname, item.matchPrefixes)
  );

  const handleNavClick = () => {
    if (isOpen && onClose) {
      onClose();
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      if (isOpen && onClose) {
        onClose();
      }
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const renderNavContent = (isDrawer) => {
    const collapsed = !isDrawer && isCollapsed;

    return (
      <div className="flex h-full flex-col justify-between text-sidebar-text">
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Brand Header */}
          <div
            className={`flex h-16 shrink-0 items-center border-b border-sidebar-border ${
              collapsed ? 'justify-center px-2' : 'justify-between px-4'
            }`}
          >
            <Link
              to="/"
              onClick={handleNavClick}
              aria-label="Marwar Shop Admin Home"
              className="flex items-center gap-3 min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent"
            >
              <img
                src={marwarShopLogo}
                alt="Marwar Shop"
                className="h-8 w-8 shrink-0 rounded-md border border-sidebar-border"
              />
              {!collapsed && (
                <div className="min-w-0 leading-tight">
                  <span className="block truncate type-title-sm text-sidebar-text">
                    Marwar Shop
                  </span>
                  <span className="block truncate type-label-sm text-sidebar-text-muted">
                    Admin Console
                  </span>
                </div>
              )}
            </Link>

            {isDrawer ? (
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            ) : (
              !collapsed && (
                <button
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  aria-label="Collapse sidebar"
                  aria-expanded={!isCollapsed}
                  className="hidden lg:inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sidebar-text-muted hover:bg-sidebar-hover hover:text-sidebar-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent"
                >
                  <StitchIcon name="sidebar-minimise" className="h-[16px] w-[16px]" />
                </button>
              )
            )}
          </div>

          {collapsed && !isDrawer && (
            <div className="flex justify-center border-b border-sidebar-border py-2">
              <button
                type="button"
                onClick={() => setIsCollapsed(false)}
                aria-label="Expand sidebar"
                aria-expanded={!isCollapsed}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sidebar-text-muted hover:bg-sidebar-hover hover:text-sidebar-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent"
              >
                <StitchIcon name="sidebar-minimise" className="h-[16px] w-[16px] rotate-180" />
              </button>
            </div>
          )}

          {/* Primary Navigation */}
          <nav aria-label="Main navigation" className="flex-1 overflow-y-auto p-3 flex flex-col gap-1">
            {/* Dashboard */}
            <Link
              to="/"
              onClick={handleNavClick}
              title={collapsed ? 'Dashboard' : undefined}
              aria-label={collapsed ? 'Dashboard' : undefined}
              aria-current={isDashboardActive ? 'page' : undefined}
              className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                collapsed ? 'justify-center px-2' : 'gap-3 px-3'
              } ${
                isDashboardActive
                  ? 'bg-sidebar-active font-semibold text-sidebar-text'
                  : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
              }`}
            >
              {isDashboardActive && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                  aria-hidden="true"
                />
              )}
              <StitchIcon
                name="sidebar-dashboard"
                className={`h-[18px] w-[18px] ${isDashboardActive ? 'text-sidebar-accent' : ''}`}
              />
              {!collapsed && <span className="truncate">Dashboard</span>}
            </Link>

            {/* Products */}
            {canAccessProducts && (
              <Link
                to="/viewproduct"
                onClick={handleNavClick}
                title={collapsed ? 'Products' : undefined}
                aria-label={collapsed ? 'Products' : undefined}
                aria-current={isProductsActive ? 'page' : undefined}
                className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  isProductsActive
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {isProductsActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="sidebar-products"
                  className={`h-[18px] w-[18px] ${isProductsActive ? 'text-sidebar-accent' : ''}`}
                />
                {!collapsed && <span className="truncate">Products</span>}
              </Link>
            )}

            {/* Categories (Expandable on expanded sidebar; click-triggered flyout when collapsed) */}
            {canAccessCategories && (collapsed ? (
              <button
                ref={categoriesButtonRef}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFlyout('categories', categoriesButtonRef, CATEGORY_SUB_ITEMS.length);
                }}
                title="Categories"
                aria-label="Categories"
                aria-haspopup="menu"
                aria-expanded={openFlyout?.key === 'categories'}
                className={`relative flex w-full items-center justify-center rounded-md px-2 py-2 type-label-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  isAnyCategoryActive || openFlyout?.key === 'categories'
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {(isAnyCategoryActive || openFlyout?.key === 'categories') && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="sidebar-categories"
                  className={`h-[18px] w-[18px] ${
                    isAnyCategoryActive || openFlyout?.key === 'categories'
                      ? 'text-sidebar-accent'
                      : ''
                  }`}
                />
              </button>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => setCategoriesExpanded((prev) => !prev)}
                  aria-expanded={categoriesExpanded}
                  className={`relative flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 type-label-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                    isAnyCategoryActive && !categoriesExpanded
                      ? 'bg-sidebar-active font-semibold text-sidebar-text'
                      : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                  }`}
                >
                  {isAnyCategoryActive && !categoriesExpanded && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                      aria-hidden="true"
                    />
                  )}
                  <span className="flex items-center gap-3 min-w-0">
                    <StitchIcon
                      name="sidebar-categories"
                      className={`h-[18px] w-[18px] ${isAnyCategoryActive ? 'text-sidebar-accent' : ''}`}
                    />
                    <span className="truncate">Categories</span>
                  </span>
                  <StitchIcon
                    name="expand-more"
                    className={`h-[18px] w-[18px] transition-transform duration-150 ${
                      categoriesExpanded ? '' : '-rotate-90'
                    }`}
                  />
                </button>

                {categoriesExpanded && (
                  <div className="mt-1 ml-8 pl-3 border-l border-sidebar-border flex flex-col gap-1">
                    {CATEGORY_SUB_ITEMS.map((sub) => {
                      const isSubActive = matchesPrefixes(pathname, sub.matchPrefixes);
                      return (
                        <Link
                          key={sub.to}
                          to={sub.to}
                          onClick={handleNavClick}
                          aria-current={isSubActive ? 'page' : undefined}
                          className={`rounded-md px-2.5 py-1.5 type-body-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                            isSubActive
                              ? 'bg-sidebar-active font-semibold text-sidebar-text'
                              : 'text-sidebar-text-muted hover:bg-sidebar-hover hover:text-sidebar-text'
                          }`}
                        >
                          {sub.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {/* Unavailable Stitch Sections (Disabled Preview) */}
            {canAccessNavigation && (
              <Link
                to="/navigation"
                onClick={handleNavClick}
                title={collapsed ? 'Navigation' : undefined}
                aria-label={collapsed ? 'Navigation' : undefined}
                aria-current={isNavigationActive ? 'page' : undefined}
                className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  isNavigationActive
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {isNavigationActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="account-tree"
                  className={`h-[18px] w-[18px] ${isNavigationActive ? 'text-sidebar-accent' : ''}`}
                />
                {!collapsed && <span className="truncate">Navigation</span>}
              </Link>
            )}

            {canAccessPages && (
              <Link
                to="/pages"
                onClick={handleNavClick}
                title={collapsed ? 'CMS Pages' : undefined}
                aria-label={collapsed ? 'CMS Pages' : undefined}
                aria-current={isPagesActive ? 'page' : undefined}
                className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  isPagesActive
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {isPagesActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="inventory-2"
                  className={`h-[18px] w-[18px] ${isPagesActive ? 'text-sidebar-accent' : ''}`}
                />
                {!collapsed && <span className="truncate">CMS Pages</span>}
              </Link>
            )}

            {canAccessContacts && (
              <Link
                to="/contacts"
                onClick={handleNavClick}
                title={collapsed ? 'Contact Messages' : undefined}
                aria-label={collapsed ? 'Contact Messages' : undefined}
                aria-current={isContactsActive ? 'page' : undefined}
                className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  isContactsActive
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {isContactsActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="notifications"
                  className={`h-[18px] w-[18px] ${isContactsActive ? 'text-sidebar-accent' : ''}`}
                />
                {!collapsed && <span className="truncate">Contact Messages</span>}
              </Link>
            )}

            {canAccessCoupons && (
              <Link
                to="/coupons"
                onClick={handleNavClick}
                title={collapsed ? 'Coupons' : undefined}
                aria-label={collapsed ? 'Coupons' : undefined}
                aria-current={isCouponsActive ? 'page' : undefined}
                className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  isCouponsActive
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {isCouponsActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="payments"
                  className={`h-[18px] w-[18px] ${isCouponsActive ? 'text-sidebar-accent' : ''}`}
                />
                {!collapsed && <span className="truncate">Coupons</span>}
              </Link>
            )}

            {canAccessArchive && (
              <Link
                to="/archive"
                onClick={handleNavClick}
                title={collapsed ? 'Archive Center' : undefined}
                aria-label={collapsed ? 'Archive Center' : undefined}
                aria-current={isArchiveActive ? 'page' : undefined}
                className={`relative flex items-center rounded-md py-2 type-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  isArchiveActive
                    ? 'bg-sidebar-active font-semibold text-sidebar-text'
                    : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                }`}
              >
                {isArchiveActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                    aria-hidden="true"
                  />
                )}
                <StitchIcon
                  name="warehouse"
                  className={`h-[18px] w-[18px] ${isArchiveActive ? 'text-sidebar-accent' : ''}`}
                />
                {!collapsed && <span className="truncate">Archive Center</span>}
              </Link>
            )}

            {UNAVAILABLE_NAV_ITEMS.map((item) => (
              <div
                key={item.label}
                aria-disabled="true"
                title={`${item.label} (Coming soon)`}
                className={`flex items-center rounded-md py-2 type-label-lg text-sidebar-text-muted opacity-55 cursor-not-allowed ${
                  collapsed ? 'justify-center px-2' : 'justify-between gap-3 px-3'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <StitchIcon name={item.icon} className="h-5 w-5" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && (
                  <span className="rounded-full bg-sidebar-active px-2 py-0.5 type-label-sm text-sidebar-text-muted">
                    Soon
                  </span>
                )}
              </div>
            ))}

            <div className="my-2 border-t border-sidebar-border" />

            {/* Access Control (Expandable on expanded sidebar; click-triggered flyout when collapsed) */}
            {canAccessControl &&
              (collapsed ? (
                <button
                  ref={accessControlButtonRef}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFlyout('accessControl', accessControlButtonRef, accessControlSubItems.length);
                  }}
                  title="Access Control"
                  aria-label="Access Control"
                  aria-haspopup="menu"
                  aria-expanded={openFlyout?.key === 'accessControl'}
                  className={`relative flex w-full items-center justify-center rounded-md px-2 py-2 type-label-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                    isAnyAccessControlActive || openFlyout?.key === 'accessControl'
                      ? 'bg-sidebar-active font-semibold text-sidebar-text'
                      : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                  }`}
                >
                  {(isAnyAccessControlActive || openFlyout?.key === 'accessControl') && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                      aria-hidden="true"
                    />
                  )}
                  <StitchIcon
                    name="admin-panel-settings"
                    className={`h-[18px] w-[18px] ${
                      isAnyAccessControlActive || openFlyout?.key === 'accessControl'
                        ? 'text-sidebar-accent'
                        : ''
                    }`}
                  />
                </button>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => setAccessControlExpanded((prev) => !prev)}
                    aria-expanded={accessControlExpanded}
                    className={`relative flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 type-label-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                      isAnyAccessControlActive && !accessControlExpanded
                        ? 'bg-sidebar-active font-semibold text-sidebar-text'
                        : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                    }`}
                  >
                    {isAnyAccessControlActive && !accessControlExpanded && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-sidebar-accent"
                        aria-hidden="true"
                      />
                    )}
                    <span className="flex items-center gap-3 min-w-0">
                      <StitchIcon
                        name="admin-panel-settings"
                        className={`h-[18px] w-[18px] ${
                          isAnyAccessControlActive ? 'text-sidebar-accent' : ''
                        }`}
                      />
                      <span className="truncate">Access Control</span>
                    </span>
                    <StitchIcon
                      name="expand-more"
                      className={`h-[18px] w-[18px] transition-transform duration-150 ${
                        accessControlExpanded ? '' : '-rotate-90'
                      }`}
                    />
                  </button>

                  {accessControlExpanded && (
                    <div className="mt-1 ml-8 pl-3 border-l border-sidebar-border flex flex-col gap-1">
                      {accessControlSubItems.map((sub) => {
                        const isSubActive = matchesPrefixes(pathname, sub.matchPrefixes);
                        return (
                          <Link
                            key={sub.to}
                            to={sub.to}
                            onClick={handleNavClick}
                            aria-current={isSubActive ? 'page' : undefined}
                            className={`rounded-md px-2.5 py-1.5 type-body-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                              isSubActive
                                ? 'bg-sidebar-active font-semibold text-sidebar-text'
                                : 'text-sidebar-text-muted hover:bg-sidebar-hover hover:text-sidebar-text'
                            }`}
                          >
                            {sub.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

            {/* Settings (Disabled Preview) */}
            <div
              aria-disabled="true"
              title="Settings (Coming soon)"
              className={`flex items-center rounded-md py-2 type-label-lg text-sidebar-text-muted opacity-55 cursor-not-allowed ${
                collapsed ? 'justify-center px-2' : 'justify-between gap-3 px-3'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <StitchIcon name="sidebar-settings" className="h-[18px] w-[18px]" />
                {!collapsed && <span className="truncate">Settings</span>}
              </span>
              {!collapsed && (
                <span className="rounded-full bg-sidebar-active px-2 py-0.5 type-label-sm text-sidebar-text-muted">
                  Soon
                </span>
              )}
            </div>
          </nav>
        </div>

        {/* Sidebar Footer / Logout */}
        <div className="border-t border-sidebar-border p-3 shrink-0">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-label="Logout"
            className={`flex w-full items-center rounded-md py-2 type-label-lg text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-3'
            }`}
          >
            <StitchIcon name="logout" className="h-5 w-5" />
            {!collapsed && <span>{loggingOut ? 'Logging out...' : 'Logout'}</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop static collapsible sidebar */}
      <aside
        className={`admin-shell-sidebar hidden lg:flex lg:shrink-0 lg:flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 motion-reduce:transition-none ${
          isCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* Collapsed Sidebar Floating Flyout Submenu (rendered outside overflow-y-auto nav) */}
      {isCollapsed && openFlyout && (
        <div
          ref={flyoutRef}
          role="menu"
          aria-label={
            openFlyout.key === 'categories' ? 'Categories submenu' : 'Access Control submenu'
          }
          style={{ top: `${openFlyout.top}px`, left: `${openFlyout.left}px` }}
          className="fixed z-50 hidden lg:block w-56 rounded-lg border border-sidebar-border bg-sidebar p-2 text-sidebar-text shadow-floating"
        >
          <div className="border-b border-sidebar-border px-2.5 pb-1.5 mb-1.5">
            <span className="type-label-sm text-sidebar-text-muted uppercase tracking-wider">
              {openFlyout.key === 'categories' ? 'Categories' : 'Access Control'}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {(openFlyout.key === 'categories' ? CATEGORY_SUB_ITEMS : accessControlSubItems).map(
              (sub) => {
                const isSubActive = matchesPrefixes(pathname, sub.matchPrefixes);
                return (
                  <Link
                    key={sub.to}
                    to={sub.to}
                    role="menuitem"
                    onClick={() => setOpenFlyout(null)}
                    aria-current={isSubActive ? 'page' : undefined}
                    className={`flex items-center justify-between rounded-md px-3 py-2 type-body-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent ${
                      isSubActive
                        ? 'bg-sidebar-active font-semibold text-sidebar-text'
                        : 'text-sidebar-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text'
                    }`}
                  >
                    <span className="truncate">{sub.label}</span>
                    {isSubActive && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-sidebar-accent"
                        aria-hidden="true"
                      />
                    )}
                  </Link>
                );
              }
            )}
          </div>
        </div>
      )}

      {/* Mobile / tablet slide-in drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-sidebar/60 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={onClose}
          />
          <aside
            ref={drawerRef}
            id="admin-sidebar-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            tabIndex={-1}
            className="admin-shell-sidebar relative z-10 flex w-64 max-w-[80vw] flex-col border-r border-sidebar-border bg-sidebar shadow-floating outline-none transition-transform duration-200 motion-reduce:transition-none"
          >
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

export default AdminSidebar;
