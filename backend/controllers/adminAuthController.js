const Admin = require('../models/admin');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const validator = require('validator');
const rateLimit = require('express-rate-limit');
const { validationResult, body } = require('express-validator');
const { resolveEffectivePermissions } = require('../utils/adminPermissions');
const { recordMandatoryAudit, recordTelemetryAudit } = require('../services/auditLogService');

const STRONG_PASSWORD_OPTIONS = {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
};

const sanitizeAdmin = (admin) => ({
  id: admin._id,
  name: admin.name,
  email: admin.email,
  isSuperadmin: admin.isSuperadmin,
  isActive: admin.isActive,
  role: admin.role,
  lastLoginAt: admin.lastLoginAt,
  createdAt: admin.createdAt,
  updatedAt: admin.updatedAt,
});

const signAdminToken = (admin) => {
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!secret) {
    throw new Error('ADMIN_JWT_SECRET is not configured');
  }

  const payload = {
    admin: {
      id: admin._id.toString(),
      tokenVersion: admin.tokenVersion,
    },
    tokenType: 'admin',
  };

  return jwt.sign(payload, secret, {
    expiresIn: process.env.ADMIN_JWT_EXPIRES_IN || '8h',
  });
};

exports.adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: {
    message: 'Too many login attempts from this IP, please try again after 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

exports.validateAdminLogin = [
  body('email').trim().isEmail().withMessage('Please include a valid email'),
  body('password')
    .isString()
    .notEmpty({ ignore_whitespace: true })
    .withMessage('Password is required'),
];

exports.loginAdmin = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const email = String(req.body.email).trim().toLowerCase();
    const { password } = req.body;

    const admin = await Admin.findOne({ email }).select('+password');
    if (
      !admin ||
      typeof password !== 'string' ||
      password.trim().length === 0 ||
      typeof admin.password !== 'string' ||
      admin.password.trim().length === 0
    ) {
      await recordTelemetryAudit({
        req,
        actor: admin || null,
        actorEmail: email,
        action: 'admin.login.failed',
        entityType: 'Admin',
        entityId: admin?._id || null,
        outcome: 'failure',
        metadata: { reason: admin ? 'invalid_password_format' : 'account_not_found' },
      });
      return res.status(400).json({ message: 'Invalid Credentials' });
    }

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      await recordTelemetryAudit({
        req,
        actor: admin,
        action: 'admin.login.failed',
        entityType: 'Admin',
        entityId: admin._id,
        outcome: 'failure',
        metadata: { reason: 'invalid_password' },
      });
      return res.status(400).json({ message: 'Invalid Credentials' });
    }

    if (!admin.isActive) {
      await recordTelemetryAudit({
        req,
        actor: admin,
        action: 'admin.login.failed',
        entityType: 'Admin',
        entityId: admin._id,
        outcome: 'failure',
        metadata: { reason: 'account_deactivated' },
      });
      return res.status(403).json({ message: 'Admin account is deactivated' });
    }

    admin.lastLoginAt = new Date();
    await admin.save();

    const token = signAdminToken(admin);

    await recordTelemetryAudit({
      req,
      actor: admin,
      action: 'admin.login.success',
      entityType: 'Admin',
      entityId: admin._id,
      outcome: 'success',
    });

    return res.status(200).json({
      token,
      admin: sanitizeAdmin(admin),
    });
  } catch (err) {
    console.error('Admin login error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.getMe = async (req, res) => {
  try {
    const effectivePermissions = Array.isArray(req.adminPermissions)
      ? req.adminPermissions
      : resolveEffectivePermissions(req.admin);

    return res.status(200).json({
      admin: sanitizeAdmin(req.admin),
      effectivePermissions,
    });
  } catch (err) {
    console.error('Admin getMe error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.logoutAdmin = async (req, res) => {
  try {
    await Admin.findByIdAndUpdate(req.admin._id, {
      $inc: { tokenVersion: 1 },
    });

    await recordTelemetryAudit({
      req,
      actor: req.admin,
      action: 'admin.logout',
      entityType: 'Admin',
      entityId: req.admin._id,
      outcome: 'success',
    });

    return res.status(200).json({ message: 'Logged out successfully' });
  } catch (err) {
    console.error('Admin logout error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.validateChangePassword = [
  body('currentPassword')
    .isString()
    .notEmpty({ ignore_whitespace: true })
    .withMessage('Current password is required'),
  body('newPassword')
    .isString()
    .notEmpty({ ignore_whitespace: true })
    .withMessage('New password is required'),
];

exports.changeAdminPassword = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { currentPassword, newPassword } = req.body;

    const admin = await Admin.findById(req.admin._id).select('+password');
    if (!admin) {
      return res.status(404).json({ message: 'Admin account not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    if (!validator.isStrongPassword(newPassword, STRONG_PASSWORD_OPTIONS)) {
      return res.status(400).json({
        message:
          'Password is not strong enough. It should be at least 8 characters long, and contain at least 1 lowercase letter, 1 uppercase letter, 1 number, and 1 special character.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const updatedAdmin = await Admin.findOneAndUpdate(
      { _id: admin._id, tokenVersion: req.admin.tokenVersion },
      {
        $set: {
          password: hashedPassword,
          updatedBy: admin._id,
        },
        $inc: { tokenVersion: 1 },
      },
      { new: true }
    );

    if (!updatedAdmin) {
      return res.status(409).json({
        message: 'Session changed concurrently. Please log in again.',
      });
    }

    const token = signAdminToken(updatedAdmin);

    await recordMandatoryAudit({
      req,
      actor: updatedAdmin,
      action: 'admin.password.changed',
      entityType: 'Admin',
      entityId: updatedAdmin._id,
      outcome: 'success',
      changedFields: ['password', 'tokenVersion'],
    });

    return res.status(200).json({
      message: 'Password updated successfully',
      token,
      admin: sanitizeAdmin(updatedAdmin),
    });
  } catch (err) {
    console.error('Admin changePassword error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};
