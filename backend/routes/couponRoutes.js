const express = require('express');
const { addCoupon, deleteCoupon, editCoupon, verifyCoupon, verifyCouponLimiter, applyDiscount, getAllCoupons, removeCoupon } = require('../controllers/couponController');
const { uploadNone } = require('../config/multerConfig');
const { authMiddleware } = require('../middleware/authMiddleware');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');
const router = express.Router();

// Route for adding a coupon (protected for admin only)
router.post('/', adminAuthMiddleware, requirePermission('coupons.manage'), auditAdminMutation('coupon.created', 'Coupon'), uploadNone, addCoupon);
router.delete('/:id', adminAuthMiddleware, requirePermission('coupons.manage'), auditAdminMutation('coupon.deleted', 'Coupon'), deleteCoupon);
router.put('/:id', adminAuthMiddleware, requirePermission('coupons.manage'), auditAdminMutation('coupon.updated', 'Coupon'), uploadNone, editCoupon);
router.get('/', adminAuthMiddleware, requirePermission('coupons.view'), getAllCoupons);

// Verify coupon route
router.post('/verify', verifyCouponLimiter, uploadNone, verifyCoupon);

// Apply discount route
router.post('/apply', uploadNone, authMiddleware, applyDiscount);

router.post('/remove', uploadNone, authMiddleware, removeCoupon);

module.exports = router;