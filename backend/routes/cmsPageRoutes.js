const express = require('express');
const {
  getPublicPageBySlug,
  getAdminPages,
  getAdminPageById,
  createPage,
  updatePage,
  updatePageStatus,
  deletePage,
} = require('../controllers/cmsPageController');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

const publicRouter = express.Router();
publicRouter.get('/:slug', getPublicPageBySlug);

const adminRouter = express.Router();
adminRouter.use(adminAuthMiddleware);

adminRouter.get('/', requirePermission('pages.view'), getAdminPages);
adminRouter.get('/:id', requirePermission('pages.view'), getAdminPageById);
adminRouter.post(
  '/',
  requirePermission('pages.manage'),
  auditAdminMutation('cms_page.created', 'CmsPage'),
  createPage
);
adminRouter.put(
  '/:id',
  requirePermission('pages.manage'),
  auditAdminMutation('cms_page.updated', 'CmsPage'),
  updatePage
);
adminRouter.patch(
  '/:id/status',
  requirePermission('pages.manage'),
  auditAdminMutation('cms_page.status_updated', 'CmsPage'),
  updatePageStatus
);
adminRouter.delete(
  '/:id',
  requirePermission('pages.manage'),
  auditAdminMutation('cms_page.deleted', 'CmsPage'),
  deletePage
);

module.exports = {
  publicCmsPageRoutes: publicRouter,
  adminCmsPageRoutes: adminRouter,
};
