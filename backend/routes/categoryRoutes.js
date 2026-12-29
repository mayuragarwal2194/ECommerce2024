const express = require('express');
const router = express.Router();
const {
  getCategories,
  getTrashedCategories,
  getCategoryImpact,
  getCategoryByIdOrSlug,
  createCategory,
  updateCategory,
  archiveCategory,
  trashCategory,
  restoreCategory,
  permanentDeleteCategory,
  deleteCategory,
} = require('../controllers/categoryController');
const { uploadMiddleware, handleMulterError } = require('../config/multerConfig');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');
const { hasPermission } = require('../utils/adminPermissions');

const requireRestorePermission = (req, res, next) => {
  if (!req.admin) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  if (
    !hasPermission(req.admin, 'categories.update') &&
    !hasPermission(req.admin, 'categories.delete')
  ) {
    return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
  }
  return next();
};

router.get('/', getCategories);
router.get('/trash', adminAuthMiddleware, requirePermission('categories.view'), getTrashedCategories);
router.get('/:id/impact', adminAuthMiddleware, requirePermission('categories.view'), getCategoryImpact);
router.get('/:idOrSlug', getCategoryByIdOrSlug);

router.post(
  '/',
  adminAuthMiddleware,
  requirePermission('categories.create'),
  auditAdminMutation('category.created', 'Category'),
  uploadMiddleware,
  handleMulterError,
  createCategory
);

router.put(
  '/:id',
  adminAuthMiddleware,
  requirePermission('categories.update'),
  auditAdminMutation('category.updated', 'Category'),
  uploadMiddleware,
  handleMulterError,
  updateCategory
);

router.post(
  '/:id/archive',
  adminAuthMiddleware,
  requirePermission('categories.update'),
  auditAdminMutation('category.archived', 'Category'),
  archiveCategory
);

router.post(
  '/:id/trash',
  adminAuthMiddleware,
  requirePermission('categories.delete'),
  auditAdminMutation('category.trashed', 'Category'),
  trashCategory
);

router.post(
  '/:id/restore',
  adminAuthMiddleware,
  requireRestorePermission,
  auditAdminMutation('category.restored', 'Category'),
  restoreCategory
);

router.delete(
  '/:id/permanent',
  adminAuthMiddleware,
  requirePermission('categories.permanent_delete'),
  auditAdminMutation('category.permanently_deleted', 'Category'),
  permanentDeleteCategory
);

router.delete(
  '/:id',
  adminAuthMiddleware,
  requirePermission('categories.delete'),
  auditAdminMutation('category.deleted', 'Category'),
  deleteCategory
);

module.exports = router;
