const express = require('express');
const router = express.Router();
const { 
  addProduct, 
  getAllProducts, 
  getProductById, 
  deleteProduct, 
  updateProduct,
  getProductsByTopCategory,
  getProductsByParentCategory,
  getProductsByChildCategory
} = require('../controllers/productController');
const { uploadMiddleware,handleMulterError } = require('../config/multerConfig');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

router.post('/add', adminAuthMiddleware, requirePermission('products.create'), auditAdminMutation('product.created', 'Product'), uploadMiddleware, handleMulterError, addProduct);
router.get('/', getAllProducts);
router.get('/:_id', getProductById);
router.delete('/:id', adminAuthMiddleware, requirePermission('products.delete'), auditAdminMutation('product.deleted', 'Product'), deleteProduct);
router.put('/:_id', adminAuthMiddleware, requirePermission('products.update'), auditAdminMutation('product.updated', 'Product'), uploadMiddleware, handleMulterError, updateProduct);

// New route to get products by category
router.get('/category/:categoryId', getProductsByTopCategory);
router.get('/parentcat/:categoryId', getProductsByParentCategory);
router.get('/childcat/:categoryId', getProductsByChildCategory);

module.exports = router;