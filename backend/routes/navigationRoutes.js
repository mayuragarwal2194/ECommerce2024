const express = require('express');
const {
  getPublicMenuByLocation,
  getAdminMenus,
  createMenu,
  updateMenu,
  deleteMenu,
  getMenuItems,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  reorderMenuItems,
} = require('../controllers/navigationController');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

const publicRouter = express.Router();
publicRouter.get('/:location', getPublicMenuByLocation);

const adminRouter = express.Router();
adminRouter.use(adminAuthMiddleware);

adminRouter.get('/menus', requirePermission('navigation.view'), getAdminMenus);
adminRouter.post(
  '/menus',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_menu.created', 'NavigationMenu'),
  createMenu
);
adminRouter.put(
  '/menus/:id',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_menu.updated', 'NavigationMenu'),
  updateMenu
);
adminRouter.delete(
  '/menus/:id',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_menu.deleted', 'NavigationMenu'),
  deleteMenu
);

adminRouter.get('/menus/:menuId/items', requirePermission('navigation.view'), getMenuItems);
adminRouter.post(
  '/menus/:menuId/items',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_item.created', 'NavigationMenuItem'),
  createMenuItem
);
adminRouter.put(
  '/items/:itemId',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_item.updated', 'NavigationMenuItem'),
  updateMenuItem
);
adminRouter.delete(
  '/items/:itemId',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_item.deleted', 'NavigationMenuItem'),
  deleteMenuItem
);
adminRouter.patch(
  '/menus/:id/reorder',
  requirePermission('navigation.manage'),
  auditAdminMutation('navigation_menu.reordered', 'NavigationMenu'),
  reorderMenuItems
);

module.exports = {
  publicNavigationRoutes: publicRouter,
  adminNavigationRoutes: adminRouter,
};
