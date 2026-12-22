const express = require('express');
const router = express.Router();
const {
  getAllParentCategories,
  getParentById,
  addParentCategory,
  updateParentCategory,
  deleteParentCategory,
  getChildCategoriesByParentId
} = require('../controllers/parentCategoryController');
const { uploadMiddleware,handleMulterError } = require('../config/multerConfig');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

router.post('/', adminAuthMiddleware, requirePermission('categories.create'), auditAdminMutation('parent_category.created', 'Category'), uploadMiddleware, handleMulterError, addParentCategory);
router.put('/:id', adminAuthMiddleware, requirePermission('categories.update'), auditAdminMutation('parent_category.updated', 'Category'), uploadMiddleware, handleMulterError, updateParentCategory);
router.get('/', getAllParentCategories);
router.get('/:id', getParentById);
router.delete('/:id', adminAuthMiddleware, requirePermission('categories.delete'), auditAdminMutation('parent_category.deleted', 'Category'), deleteParentCategory);

// New route to get child categories by parent category ID
router.get('/:id/children', getChildCategoriesByParentId);

module.exports = router;