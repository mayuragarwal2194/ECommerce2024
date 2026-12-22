const express = require('express');
const router = express.Router();
const { uploadNone } = require('../config/multerConfig');

const {
  addTopCategory,
  getTopById,
  updateTopCategory,
  deleteTopCategory,
  getParentCategoriesByTopId,
  getTopCategoriesWithParentsAndChildren
} = require('../controllers/topCategoryController');

const { uploadMiddleware,handleMulterError } = require('../config/multerConfig');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

router.post('/', adminAuthMiddleware, requirePermission('categories.create'), auditAdminMutation('top_category.created', 'Category'), uploadMiddleware, handleMulterError, addTopCategory);
router.put('/:id', adminAuthMiddleware, requirePermission('categories.update'), auditAdminMutation('top_category.updated', 'Category'), uploadMiddleware, handleMulterError, updateTopCategory);
router.get('/', getTopCategoriesWithParentsAndChildren);
router.get('/:id', getTopById);
router.delete('/:id', adminAuthMiddleware, requirePermission('categories.delete'), auditAdminMutation('top_category.deleted', 'Category'), deleteTopCategory);

// New route to get child categories by parent category ID
router.get('/:id/children', getParentCategoriesByTopId);


module.exports = router;
