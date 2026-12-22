const express = require('express');
const { addShippingRule, updateShippingRule, deleteShippingRule, calculateShippingCharges } = require('../controllers/shippingController');
const { uploadNone } = require('../config/multerConfig');
const { authMiddleware } = require('../middleware/authMiddleware');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');
const router = express.Router();

// Route to dynamically add a shipping rule
router.post('/', adminAuthMiddleware, requirePermission('shipping.manage'), auditAdminMutation('shipping_rule.created', 'ShippingRule'), uploadNone, addShippingRule);
router.put('/:id', adminAuthMiddleware, requirePermission('shipping.manage'), auditAdminMutation('shipping_rule.updated', 'ShippingRule'), uploadNone, updateShippingRule);
router.delete('/:id', adminAuthMiddleware, requirePermission('shipping.manage'), auditAdminMutation('shipping_rule.deleted', 'ShippingRule'), deleteShippingRule);
router.post('/calculate-shipping', authMiddleware ,calculateShippingCharges);
module.exports = router;