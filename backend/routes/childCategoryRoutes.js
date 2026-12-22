const express = require('express');
const ChildCategory = require('../models/childCategory');
const ParentCategory = require('../models/parentCategory');
const router = express.Router();
const { uploadMiddleware,handleMulterError } = require('../config/multerConfig'); // Import the multer configuration
const { getAllChildCategories, getChildById, deleteChildCategory, addChildCategory, updateChildCategory } = require('../controllers/childCategoryController');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

router.post('/', adminAuthMiddleware, requirePermission('categories.create'), auditAdminMutation('child_category.created', 'Category'), uploadMiddleware, handleMulterError, addChildCategory);
router.put('/:id', adminAuthMiddleware, requirePermission('categories.update'), auditAdminMutation('child_category.updated', 'Category'), uploadMiddleware, handleMulterError, updateChildCategory);
router.get('/', getAllChildCategories);
router.get('/:id', getChildById);
router.delete('/:id', adminAuthMiddleware, requirePermission('categories.delete'), auditAdminMutation('child_category.deleted', 'Category'), deleteChildCategory);


module.exports = router;