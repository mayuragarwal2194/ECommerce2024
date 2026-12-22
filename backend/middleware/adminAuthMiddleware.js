const jwt = require('jsonwebtoken');
const Admin = require('../models/admin');
const { isValidPermission } = require('../config/permissions');
const { hasPermission, resolveEffectivePermissions } = require('../utils/adminPermissions');

/**
 * Middleware to verify an Admin JWT and load the live Admin account + role.
 */
exports.adminAuthMiddleware = async (req, res, next) => {
  const authHeader = req.header('Authorization');
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.split(' ')[1]
    : null;

  if (!token) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }

  const secret = process.env.ADMIN_JWT_SECRET;
  if (!secret) {
    return res.status(500).json({ message: 'Admin authentication is not configured' });
  }

  try {
    const decoded = jwt.verify(token, secret);

    if (
      !decoded ||
      decoded.tokenType !== 'admin' ||
      !decoded.admin ||
      !decoded.admin.id ||
      typeof decoded.admin.tokenVersion !== 'number'
    ) {
      return res.status(401).json({ message: 'Token is not valid' });
    }

    const query = Admin.findById(decoded.admin.id);
    const admin = typeof query?.populate === 'function'
      ? await query.populate('role')
      : await query;

    if (!admin) {
      return res.status(401).json({ message: 'Admin account not found' });
    }

    if (!admin.isActive) {
      return res.status(403).json({ message: 'Admin account is deactivated' });
    }

    if (admin.tokenVersion !== decoded.admin.tokenVersion) {
      return res.status(401).json({ message: 'Token has been invalidated' });
    }

    req.admin = admin;
    req.adminPermissions = resolveEffectivePermissions(admin);
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Token is not valid' });
  }
};

/**
 * Require the authenticated Admin to be a protected Superadmin.
 */
exports.requireSuperadmin = (req, res, next) => {
  if (!req.admin) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (!req.admin.isActive) {
    return res.status(403).json({ message: 'Admin account is deactivated' });
  }

  if (req.admin.isSuperadmin !== true) {
    return res.status(403).json({ message: 'Superadmin access required' });
  }

  return next();
};

/**
 * Require the authenticated Admin to hold a valid catalog permission.
 */
exports.requirePermission = (permissionKey) => (req, res, next) => {
  if (!req.admin) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (!isValidPermission(permissionKey)) {
    return res.status(403).json({ message: 'Forbidden: unknown permission' });
  }

  if (!hasPermission(req.admin, permissionKey)) {
    return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
  }

  return next();
};
