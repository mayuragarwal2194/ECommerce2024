/* eslint-disable react/prop-types */
import accountTreeSvg from './account-tree.svg?raw';
import addBoxSvg from './add-box.svg?raw';
import addSvg from './add.svg?raw';
import adminPanelSettingsSvg from './admin-panel-settings.svg?raw';
import calendarTodaySvg from './calendar-today.svg?raw';
import categorySvg from './category.svg?raw';
import chevronRightSvg from './chevron-right.svg?raw';
import darkModeSvg from './dark-mode.svg?raw';
import deleteSvg from './delete.svg?raw';
import downloadSvg from './download.svg?raw';
import editSvg from './edit.svg?raw';
import eyeSvg from './eye.svg?raw';
import dashboardAddProductSvg from './dashboard-add-product.svg?raw';
import dashboardCategoryTreeSvg from './dashboard-category-tree.svg?raw';
import dashboardFulfillOrdersSvg from './dashboard-fulfill-orders.svg?raw';
import dashboardRolesAccessSvg from './dashboard-roles-access.svg?raw';
import dashboardSvg from './dashboard.svg?raw';
import dashboardTotalCustomersSvg from './dashboard-total-customers.svg?raw';
import dashboardTotalOrdersSvg from './dashboard-total-orders.svg?raw';
import dashboardTotalProductsSvg from './dashboard-total-products.svg?raw';
import dashboardTotalRevenueSvg from './dashboard-total-revenue.svg?raw';
import desktopWindowsSvg from './desktop-windows.svg?raw';
import dockToRightSvg from './dock-to-right.svg?raw';
import expandMoreSvg from './expand-more.svg?raw';
import groupSvg from './group.svg?raw';
import inventory2Svg from './inventory-2.svg?raw';
import lightModeSvg from './light-mode.svg?raw';
import localShippingSvg from './local-shipping.svg?raw';
import logoutSvg from './logout.svg?raw';
import notificationsSvg from './notifications.svg?raw';
import paymentsSvg from './payments.svg?raw';
import searchSvg from './search.svg?raw';
import settingsSvg from './settings.svg?raw';
import shoppingBagSvg from './shopping-bag.svg?raw';
import shoppingCartSvg from './shopping-cart.svg?raw';
import sidebarCategoriesSvg from './sidebar-categories.svg?raw';
import sidebarCustomersSvg from './sidebar-customers.svg?raw';
import sidebarDashboardSvg from './sidebar-dashboard.svg?raw';
import sidebarInventorySvg from './sidebar-inventory.svg?raw';
import sidebarMinimiseSvg from './sidebar-minimise.svg?raw';
import sidebarOrdersSvg from './sidebar-orders.svg?raw';
import sidebarProductsSvg from './sidebar-products.svg?raw';
import sidebarReviewsSvg from './sidebar-reviews.svg?raw';
import sidebarSettingsSvg from './sidebar-settings.svg?raw';
import starSvg from './star.svg?raw';
import warehouseSvg from './warehouse.svg?raw';

const RAW_ICONS = {
  'account-tree': accountTreeSvg,
  'add-box': addBoxSvg,
  add: addSvg,
  'admin-panel-settings': adminPanelSettingsSvg,
  'calendar-today': calendarTodaySvg,
  category: categorySvg,
  'chevron-right': chevronRightSvg,
  'dark-mode': darkModeSvg,
  delete: deleteSvg,
  download: downloadSvg,
  edit: editSvg,
  eye: eyeSvg,
  dashboard: dashboardSvg,
  'dashboard-add-product': dashboardAddProductSvg,
  'dashboard-category-tree': dashboardCategoryTreeSvg,
  'dashboard-fulfill-orders': dashboardFulfillOrdersSvg,
  'dashboard-roles-access': dashboardRolesAccessSvg,
  'dashboard-total-customers': dashboardTotalCustomersSvg,
  'dashboard-total-orders': dashboardTotalOrdersSvg,
  'dashboard-total-products': dashboardTotalProductsSvg,
  'dashboard-total-revenue': dashboardTotalRevenueSvg,
  'desktop-windows': desktopWindowsSvg,
  'dock-to-right': dockToRightSvg,
  'expand-more': expandMoreSvg,
  group: groupSvg,
  'inventory-2': inventory2Svg,
  'light-mode': lightModeSvg,
  'local-shipping': localShippingSvg,
  logout: logoutSvg,
  notifications: notificationsSvg,
  payments: paymentsSvg,
  search: searchSvg,
  settings: settingsSvg,
  'shopping-bag': shoppingBagSvg,
  'shopping-cart': shoppingCartSvg,
  'sidebar-categories': sidebarCategoriesSvg,
  'sidebar-customers': sidebarCustomersSvg,
  'sidebar-dashboard': sidebarDashboardSvg,
  'sidebar-inventory': sidebarInventorySvg,
  'sidebar-minimise': sidebarMinimiseSvg,
  'sidebar-orders': sidebarOrdersSvg,
  'sidebar-products': sidebarProductsSvg,
  'sidebar-reviews': sidebarReviewsSvg,
  'sidebar-settings': sidebarSettingsSvg,
  star: starSvg,
  warehouse: warehouseSvg,
};

const normalizeSvg = (raw) =>
  raw
    .replace(/width="\d+"\s*height="\d+"/i, 'width="100%" height="100%"')
    .replace(/fill="#(?:1B1D2A|5B6176|B91C1C|C7C9D6|B99ACD|4A325D)"/gi, 'fill="currentColor"');

const StitchIcon = ({ name, className = 'h-5 w-5', ...props }) => {
  const raw = RAW_ICONS[name];
  if (!raw) return null;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      dangerouslySetInnerHTML={{ __html: normalizeSvg(raw) }}
      {...props}
    />
  );
};

export default StitchIcon;
