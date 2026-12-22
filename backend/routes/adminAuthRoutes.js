const express = require('express');
const router = express.Router();
const {
  adminLoginLimiter,
  validateAdminLogin,
  loginAdmin,
  getMe,
  logoutAdmin,
  validateChangePassword,
  changeAdminPassword,
} = require('../controllers/adminAuthController');
const { adminAuthMiddleware } = require('../middleware/adminAuthMiddleware');

// Admin login
router.post('/login', adminLoginLimiter, validateAdminLogin, loginAdmin);

// Get current authenticated admin
router.get('/me', adminAuthMiddleware, getMe);

// Admin logout (invalidates existing tokens)
router.post('/logout', adminAuthMiddleware, logoutAdmin);

// Change authenticated admin password
router.patch('/change-password', adminAuthMiddleware, validateChangePassword, changeAdminPassword);

module.exports = router;
