const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const validator = require('validator');
const Admin = require('../models/admin');
const Role = require('../models/role');
const {
  resolveEffectivePermissions,
  validatePermissionOverrides,
  findExceedingPermissions,
} = require('../utils/adminPermissions');
const { recordMandatoryAudit, recordTelemetryAudit } = require('../services/auditLogService');

const STRONG_PASSWORD_OPTIONS = {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
};

const sanitizeManagedAdmin = (admin) => ({
  id: admin._id,
  name: admin.name,
  email: admin.email,
  isSuperadmin: admin.isSuperadmin,
  isActive: admin.isActive,
  role: admin.role || null,
  permissionOverrides: admin.permissionOverrides || { grant: [], deny: [] },
  lastLoginAt: admin.lastLoginAt,
  createdBy: admin.createdBy,
  updatedBy: admin.updatedBy,
  createdAt: admin.createdAt,
  updatedAt: admin.updatedAt,
  __v: admin.__v ?? 0,
});

const guardTargetAdmin = async (targetId, actorAdmin) => {
  if (!mongoose.Types.ObjectId.isValid(targetId)) {
    return { errorStatus: 400, errorMessage: 'Invalid admin ID' };
  }

  if (String(targetId) === String(actorAdmin._id)) {
    return {
      errorStatus: 403,
      errorMessage: 'Admins cannot modify their own account through management APIs.',
    };
  }

  const target = await Admin.findById(targetId);
  if (!target) {
    return { errorStatus: 404, errorMessage: 'Admin account not found' };
  }

  if (target.isSuperadmin === true) {
    return {
      errorStatus: 403,
      errorMessage: 'Superadmin accounts cannot be modified, deactivated, deleted, or demoted.',
    };
  }

  return { target };
};

exports.listAdmins = async (req, res) => {
  try {
    const query = Admin.find({});
    const admins = typeof query.populate === 'function'
      ? await query.populate('role')
      : await query;

    return res.status(200).json({
      admins: admins.map(sanitizeManagedAdmin),
    });
  } catch (err) {
    console.error('List admins error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.getAdminById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid admin ID' });
    }

    const query = Admin.findById(id);
    const admin = typeof query?.populate === 'function'
      ? await query.populate('role')
      : await query;

    if (!admin) {
      return res.status(404).json({ message: 'Admin account not found' });
    }

    return res.status(200).json({
      admin: sanitizeManagedAdmin(admin),
      effectivePermissions: resolveEffectivePermissions(admin),
    });
  } catch (err) {
    console.error('Get admin error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.createAdmin = async (req, res) => {
  try {
    if (req.body.isSuperadmin !== undefined) {
      await recordTelemetryAudit({
        req,
        action: 'staff.escalation_blocked',
        entityType: 'Admin',
        outcome: 'failure',
        metadata: { reason: 'superadmin_creation_attempt' },
      });
      return res.status(403).json({ message: 'Cannot create or assign Superadmin via API.' });
    }

    if (req.body.createdBy !== undefined || req.body.updatedBy !== undefined) {
      return res.status(400).json({ message: 'Audit fields cannot be set by clients.' });
    }

    const { name, email, password, roleId = null, permissionOverrides } = req.body;

    if (typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({ message: 'Admin name is required.' });
    }

    if (typeof email !== 'string' || !validator.isEmail(email.trim())) {
      return res.status(400).json({ message: 'A valid email is required.' });
    }

    if (
      typeof password !== 'string' ||
      !validator.isStrongPassword(password, STRONG_PASSWORD_OPTIONS)
    ) {
      return res.status(400).json({
        message:
          'Password is not strong enough. It should be at least 8 characters long, and contain at least 1 lowercase letter, 1 uppercase letter, 1 number, and 1 special character.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await Admin.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'An admin with this email already exists.' });
    }

    let resolvedRoleId = null;
    if (roleId !== null && roleId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(roleId)) {
        return res.status(400).json({ message: 'Invalid role ID' });
      }
      const role = await Role.findById(roleId);
      if (!role) {
        return res.status(404).json({ message: 'Assigned role not found' });
      }
      if (!role.isActive) {
        return res.status(400).json({ message: 'Cannot assign an inactive role.' });
      }
      if (findExceedingPermissions(req.admin, role.permissions).length > 0) {
        return res.status(403).json({
          message: 'Forbidden: cannot assign a role with permissions beyond your own authority.',
        });
      }
      resolvedRoleId = role._id;
    }

    let resolvedOverrides = { grant: [], deny: [] };
    if (permissionOverrides !== undefined) {
      const overrideCheck = validatePermissionOverrides(permissionOverrides);
      if (!overrideCheck.valid) {
        return res.status(400).json({ message: overrideCheck.message });
      }
      if (findExceedingPermissions(req.admin, overrideCheck.overrides.grant).length > 0) {
        return res.status(403).json({
          message: 'Forbidden: cannot grant permission overrides beyond your own authority.',
        });
      }
      resolvedOverrides = overrideCheck.overrides;
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const created = await Admin.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      isSuperadmin: false,
      role: resolvedRoleId,
      permissionOverrides: resolvedOverrides,
      isActive: true,
      createdBy: req.admin._id,
      updatedBy: req.admin._id,
    });

    await recordMandatoryAudit({
      req,
      action: 'staff.created',
      entityType: 'Admin',
      entityId: created._id,
      outcome: 'success',
      changedFields: ['name', 'email', 'role', 'permissionOverrides', 'isActive'],
      after: created,
    });

    return res.status(201).json({ admin: sanitizeManagedAdmin(created) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An admin with this email already exists.' });
    }
    console.error('Create admin error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.updateAdmin = async (req, res) => {
  try {
    const guard = await guardTargetAdmin(req.params.id, req.admin);
    if (guard.errorStatus) {
      return res.status(guard.errorStatus).json({ message: guard.errorMessage });
    }
    const { target } = guard;

    const forbiddenFields = [
      'isSuperadmin',
      'tokenVersion',
      'createdBy',
      'updatedBy',
      'password',
      'role',
      'permissionOverrides',
      'isActive',
    ];
    const attemptedForbidden = forbiddenFields.filter((f) => req.body[f] !== undefined);
    if (attemptedForbidden.length > 0) {
      return res.status(400).json({
        message: `Field(s) cannot be modified through this endpoint: ${attemptedForbidden.join(', ')}`,
      });
    }

    const updates = { updatedBy: req.admin._id };

    if (req.body.name !== undefined) {
      if (typeof req.body.name !== 'string' || req.body.name.trim().length === 0) {
        return res.status(400).json({ message: 'Admin name must be a non-empty string.' });
      }
      updates.name = req.body.name.trim();
    }

    if (req.body.email !== undefined) {
      if (typeof req.body.email !== 'string' || !validator.isEmail(req.body.email.trim())) {
        return res.status(400).json({ message: 'A valid email is required.' });
      }
      const normalizedEmail = req.body.email.trim().toLowerCase();
      const duplicate = await Admin.findOne({ email: normalizedEmail, _id: { $ne: target._id } });
      if (duplicate) {
        return res.status(409).json({ message: 'An admin with this email already exists.' });
      }
      updates.email = normalizedEmail;
    }

    const expectedVersion =
      typeof req.body.__v === 'number' ? req.body.__v : target.__v;

    const updated = await Admin.findOneAndUpdate(
      { _id: target._id, isSuperadmin: { $ne: true }, __v: expectedVersion },
      { $set: updates, $inc: { __v: 1 } },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        message: 'Admin account was modified concurrently. Please refresh and try again.',
      });
    }

    await recordMandatoryAudit({
      req,
      action: 'staff.updated',
      entityType: 'Admin',
      entityId: updated._id,
      outcome: 'success',
      changedFields: Object.keys(updates).filter((k) => k !== 'updatedBy'),
      before: target,
      after: updated,
    });

    return res.status(200).json({ admin: sanitizeManagedAdmin(updated) });
  } catch (err) {
    console.error('Update admin error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.updateAdminStatus = async (req, res) => {
  try {
    const guard = await guardTargetAdmin(req.params.id, req.admin);
    if (guard.errorStatus) {
      return res.status(guard.errorStatus).json({ message: guard.errorMessage });
    }
    const { target } = guard;

    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean.' });
    }

    const expectedVersion = req.body.__v;
    if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
      return res.status(400).json({ message: 'Valid non-negative integer __v is required.' });
    }

    const incUpdate = isActive === false ? { tokenVersion: 1, __v: 1 } : { __v: 1 };

    const updated = await Admin.findOneAndUpdate(
      { _id: target._id, isSuperadmin: { $ne: true }, __v: expectedVersion },
      { $set: { isActive, updatedBy: req.admin._id }, $inc: incUpdate },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        message: 'Admin account was modified concurrently. Please refresh and try again.',
      });
    }

    await recordMandatoryAudit({
      req,
      action: 'staff.status_changed',
      entityType: 'Admin',
      entityId: updated._id,
      outcome: 'success',
      changedFields: ['isActive'],
      before: target,
      after: updated,
    });

    return res.status(200).json({ admin: sanitizeManagedAdmin(updated) });
  } catch (err) {
    console.error('Update admin status error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.assignAdminRole = async (req, res) => {
  try {
    const guard = await guardTargetAdmin(req.params.id, req.admin);
    if (guard.errorStatus) {
      return res.status(guard.errorStatus).json({ message: guard.errorMessage });
    }
    const { target } = guard;

    const rawRoleId = req.body.roleId !== undefined ? req.body.roleId : req.body.role;
    if (rawRoleId === undefined) {
      return res.status(400).json({ message: 'roleId is required (pass null to unassign).' });
    }

    const expectedVersion = req.body.__v;
    if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
      return res.status(400).json({ message: 'Valid non-negative integer __v is required.' });
    }

    let nextRoleId = null;
    if (rawRoleId !== null) {
      if (!mongoose.Types.ObjectId.isValid(rawRoleId)) {
        return res.status(400).json({ message: 'Invalid role ID' });
      }
      const role = await Role.findById(rawRoleId);
      if (!role) {
        return res.status(404).json({ message: 'Role not found' });
      }
      if (!role.isActive) {
        return res.status(400).json({ message: 'Cannot assign an inactive role.' });
      }
      if (findExceedingPermissions(req.admin, role.permissions).length > 0) {
        return res.status(403).json({
          message: 'Forbidden: cannot assign a role with permissions beyond your own authority.',
        });
      }
      nextRoleId = role._id;
    }

    const query = Admin.findOneAndUpdate(
      { _id: target._id, isSuperadmin: { $ne: true }, __v: expectedVersion },
      { $set: { role: nextRoleId, updatedBy: req.admin._id }, $inc: { __v: 1 } },
      { new: true }
    );

    const updated = typeof query?.populate === 'function'
      ? await query.populate('role')
      : await query;

    if (!updated) {
      return res.status(409).json({
        message: 'Admin account could not be updated due to a conflict.',
      });
    }

    await recordMandatoryAudit({
      req,
      action: 'staff.role_assigned',
      entityType: 'Admin',
      entityId: updated._id,
      outcome: 'success',
      changedFields: ['role'],
      before: target,
      after: updated,
    });

    return res.status(200).json({
      admin: sanitizeManagedAdmin(updated),
      effectivePermissions: resolveEffectivePermissions(updated),
    });
  } catch (err) {
    console.error('Assign admin role error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.updateAdminPermissions = async (req, res) => {
  try {
    const guard = await guardTargetAdmin(req.params.id, req.admin);
    if (guard.errorStatus) {
      return res.status(guard.errorStatus).json({ message: guard.errorMessage });
    }
    const { target } = guard;

    const expectedVersion = req.body.__v;
    if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
      return res.status(400).json({ message: 'Valid non-negative integer __v is required.' });
    }

    const overrideCheck = validatePermissionOverrides(req.body.permissionOverrides);
    if (!overrideCheck.valid) {
      return res.status(400).json({ message: overrideCheck.message });
    }

    if (findExceedingPermissions(req.admin, overrideCheck.overrides.grant).length > 0) {
      return res.status(403).json({
        message: 'Forbidden: cannot grant permission overrides beyond your own authority.',
      });
    }

    const query = Admin.findOneAndUpdate(
      { _id: target._id, isSuperadmin: { $ne: true }, __v: expectedVersion },
      {
        $set: {
          permissionOverrides: overrideCheck.overrides,
          updatedBy: req.admin._id,
        },
        $inc: { __v: 1 },
      },
      { new: true }
    );

    const updated = typeof query?.populate === 'function'
      ? await query.populate('role')
      : await query;

    if (!updated) {
      return res.status(409).json({
        message: 'Admin account could not be updated due to a conflict.',
      });
    }

    await recordMandatoryAudit({
      req,
      action: 'staff.permissions_updated',
      entityType: 'Admin',
      entityId: updated._id,
      outcome: 'success',
      changedFields: ['permissionOverrides'],
      before: target,
      after: updated,
    });

    return res.status(200).json({
      admin: sanitizeManagedAdmin(updated),
      effectivePermissions: resolveEffectivePermissions(updated),
    });
  } catch (err) {
    console.error('Update admin permissions error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.resetStaffPassword = async (req, res) => {
  try {
    const guard = await guardTargetAdmin(req.params.id, req.admin);
    if (guard.errorStatus) {
      return res.status(guard.errorStatus).json({ message: guard.errorMessage });
    }
    const { target } = guard;

    const { newPassword } = req.body;
    if (
      typeof newPassword !== 'string' ||
      !validator.isStrongPassword(newPassword, STRONG_PASSWORD_OPTIONS)
    ) {
      return res.status(400).json({
        message:
          'Password is not strong enough. It should be at least 8 characters long, and contain at least 1 lowercase letter, 1 uppercase letter, 1 number, and 1 special character.',
      });
    }

    const expectedVersion = req.body.__v;
    if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
      return res.status(400).json({ message: 'Valid non-negative integer __v is required.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const updated = await Admin.findOneAndUpdate(
      { _id: target._id, isSuperadmin: { $ne: true }, __v: expectedVersion },
      {
        $set: {
          password: hashedPassword,
          updatedBy: req.admin._id,
        },
        $inc: { tokenVersion: 1, __v: 1 },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        message: 'Admin account was modified concurrently. Please refresh and try again.',
      });
    }

    await recordMandatoryAudit({
      req,
      action: 'staff.password_reset',
      entityType: 'Admin',
      entityId: updated._id,
      outcome: 'success',
      changedFields: ['password', 'tokenVersion'],
    });

    return res.status(200).json({
      message: 'Staff password reset successfully.',
      admin: sanitizeManagedAdmin(updated),
    });
  } catch (err) {
    console.error('Reset staff password error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.deleteAdmin = async (req, res) => {
  try {
    const guard = await guardTargetAdmin(req.params.id, req.admin);
    if (guard.errorStatus) {
      return res.status(guard.errorStatus).json({ message: guard.errorMessage });
    }
    const { target } = guard;

    const [referencedInRoles, referencedInAdmins] = await Promise.all([
      Role.exists({ $or: [{ createdBy: target._id }, { updatedBy: target._id }] }),
      Admin.exists({
        $or: [{ createdBy: target._id }, { updatedBy: target._id }],
        _id: { $ne: target._id },
      }),
    ]);

    if (referencedInRoles || referencedInAdmins) {
      return res.status(409).json({
        message:
          'Cannot delete staff account because it is referenced in role or admin audit history. Deactivate the account instead.',
      });
    }

    const deleted = await Admin.findOneAndDelete({
      _id: target._id,
      isSuperadmin: { $ne: true },
    });

    if (!deleted) {
      return res.status(404).json({ message: 'Admin account not found' });
    }

    await recordMandatoryAudit({
      req,
      action: 'staff.deleted',
      entityType: 'Admin',
      entityId: deleted._id,
      outcome: 'success',
      before: deleted,
    });

    return res.status(200).json({ message: 'Staff account deleted successfully.' });
  } catch (err) {
    console.error('Delete admin error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};
