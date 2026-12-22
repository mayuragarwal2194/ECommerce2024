const mongoose = require('mongoose');
const Role = require('../models/role');
const Admin = require('../models/admin');
const { validatePermissionList, findExceedingPermissions } = require('../utils/adminPermissions');
const { recordMandatoryAudit, recordTelemetryAudit } = require('../services/auditLogService');

exports.listRoles = async (req, res) => {
  try {
    const roles = await Role.find({}).sort({ createdAt: -1 });
    return res.status(200).json({ roles });
  } catch (err) {
    console.error('List roles error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.getRoleById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid role ID' });
    }

    const role = await Role.findById(id);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    return res.status(200).json({ role });
  } catch (err) {
    console.error('Get role error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.createRole = async (req, res) => {
  try {
    if (req.body.createdBy !== undefined || req.body.updatedBy !== undefined) {
      return res.status(400).json({ message: 'Audit fields cannot be set by clients.' });
    }

    const { name, description = '', permissions = [], isActive = true } = req.body;

    if (typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({ message: 'Role name is required.' });
    }

    if (typeof description !== 'string') {
      return res.status(400).json({ message: 'Role description must be a string.' });
    }

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean.' });
    }

    const permCheck = validatePermissionList(permissions);
    if (!permCheck.valid) {
      return res.status(400).json({ message: permCheck.message });
    }

    if (findExceedingPermissions(req.admin, permCheck.permissions).length > 0) {
      await recordTelemetryAudit({
        req,
        action: 'role.escalation_blocked',
        entityType: 'Role',
        outcome: 'failure',
        metadata: { operation: 'create' },
      });
      return res.status(403).json({
        message: 'Forbidden: cannot grant permissions beyond your own authority.',
      });
    }

    const trimmedName = name.trim();
    const normalizedName = trimmedName.toLowerCase();

    const existing = await Role.findOne({ normalizedName });
    if (existing) {
      return res.status(409).json({ message: 'A role with this name already exists.' });
    }

    const role = await Role.create({
      name: trimmedName,
      normalizedName,
      description: description.trim(),
      permissions: permCheck.permissions,
      isActive,
      createdBy: req.admin._id,
      updatedBy: req.admin._id,
    });

    await recordMandatoryAudit({
      req,
      action: 'role.created',
      entityType: 'Role',
      entityId: role._id,
      outcome: 'success',
      changedFields: ['name', 'description', 'permissions', 'isActive'],
      after: role,
    });

    return res.status(201).json({ role });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'A role with this name already exists.' });
    }
    console.error('Create role error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.updateRole = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid role ID' });
    }

    if (req.body.createdBy !== undefined || req.body.updatedBy !== undefined) {
      return res.status(400).json({ message: 'Audit fields cannot be set by clients.' });
    }

    const role = await Role.findById(id);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (findExceedingPermissions(req.admin, role.permissions).length > 0) {
      return res.status(403).json({
        message: 'Forbidden: cannot modify a role with permissions beyond your own authority.',
      });
    }

    const updates = { updatedBy: req.admin._id };

    if (req.body.name !== undefined) {
      if (typeof req.body.name !== 'string' || req.body.name.trim().length === 0) {
        return res.status(400).json({ message: 'Role name must be a non-empty string.' });
      }
      const trimmedName = req.body.name.trim();
      const normalizedName = trimmedName.toLowerCase();

      const duplicate = await Role.findOne({ normalizedName, _id: { $ne: id } });
      if (duplicate) {
        return res.status(409).json({ message: 'A role with this name already exists.' });
      }

      updates.name = trimmedName;
      updates.normalizedName = normalizedName;
    }

    if (req.body.description !== undefined) {
      if (typeof req.body.description !== 'string') {
        return res.status(400).json({ message: 'Role description must be a string.' });
      }
      updates.description = req.body.description.trim();
    }

    if (req.body.permissions !== undefined) {
      const permCheck = validatePermissionList(req.body.permissions);
      if (!permCheck.valid) {
        return res.status(400).json({ message: permCheck.message });
      }
      if (findExceedingPermissions(req.admin, permCheck.permissions).length > 0) {
        await recordTelemetryAudit({
          req,
          action: 'role.escalation_blocked',
          entityType: 'Role',
          entityId: role._id,
          outcome: 'failure',
          metadata: { operation: 'update' },
        });
        return res.status(403).json({
          message: 'Forbidden: cannot grant permissions beyond your own authority.',
        });
      }
      updates.permissions = permCheck.permissions;
    }

    const expectedVersion =
      typeof req.body.__v === 'number' ? req.body.__v : role.__v;

    const updatedRole = await Role.findOneAndUpdate(
      { _id: id, __v: expectedVersion },
      { $set: updates, $inc: { __v: 1 } },
      { new: true, runValidators: true }
    );

    if (!updatedRole) {
      return res.status(409).json({
        message: 'Role was modified concurrently. Please refresh and try again.',
      });
    }

    const changedFields = Object.keys(updates).filter((k) => k !== 'updatedBy');
    await recordMandatoryAudit({
      req,
      action: 'role.updated',
      entityType: 'Role',
      entityId: updatedRole._id,
      outcome: 'success',
      changedFields,
      before: role,
      after: updatedRole,
    });

    return res.status(200).json({ role: updatedRole });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'A role with this name already exists.' });
    }
    console.error('Update role error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

const parseRequiredVersion = (rawVersion) => {
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 0) {
    return null;
  }
  return rawVersion;
};

exports.updateRoleStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid role ID' });
    }

    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean.' });
    }

    const expectedVersion = parseRequiredVersion(req.body.__v);
    if (expectedVersion === null) {
      return res.status(400).json({ message: 'Valid non-negative integer __v is required.' });
    }

    const existingRole = await Role.findById(id);
    if (!existingRole) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (findExceedingPermissions(req.admin, existingRole.permissions).length > 0) {
      return res.status(403).json({
        message: 'Forbidden: cannot change status of a role with permissions beyond your own authority.',
      });
    }

    const updatedRole = await Role.findOneAndUpdate(
      { _id: id, __v: expectedVersion },
      { $set: { isActive, updatedBy: req.admin._id }, $inc: { __v: 1 } },
      { new: true }
    );

    if (!updatedRole) {
      return res.status(409).json({
        message: 'Role was modified concurrently. Please refresh and try again.',
      });
    }

    const assignedAdminsAffected = isActive === false
      ? Boolean(await Admin.exists({ role: id }))
      : false;

    await recordMandatoryAudit({
      req,
      action: 'role.status_changed',
      entityType: 'Role',
      entityId: updatedRole._id,
      outcome: 'success',
      changedFields: ['isActive'],
      before: existingRole,
      after: updatedRole,
      metadata: { assignedAdminsAffected },
    });

    return res.status(200).json({
      message: isActive
        ? 'Role activated successfully.'
        : 'Role deactivated. Assigned admins will immediately lose permissions granted by this role.',
      assignedAdminsAffected,
      role: updatedRole,
    });
  } catch (err) {
    console.error('Update role status error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.deleteRole = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid role ID' });
    }

    const existingRole = await Role.findById(id);
    if (!existingRole) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (findExceedingPermissions(req.admin, existingRole.permissions).length > 0) {
      return res.status(403).json({
        message: 'Forbidden: cannot delete a role with permissions beyond your own authority.',
      });
    }

    const assigned = await Admin.exists({ role: id });
    if (assigned) {
      return res.status(409).json({
        message: 'Cannot delete role because it is assigned to one or more admin accounts.',
      });
    }

    const deleted = await Role.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ message: 'Role not found' });
    }

    // Compensating check for standalone MongoDB deployments without multi-document transactions
    const assignedConcurrently = await Admin.exists({ role: id });
    if (assignedConcurrently) {
      try {
        await Role.create({
          _id: deleted._id,
          name: deleted.name,
          normalizedName: deleted.normalizedName,
          description: deleted.description,
          permissions: deleted.permissions,
          isActive: deleted.isActive,
          createdBy: deleted.createdBy,
          updatedBy: deleted.updatedBy,
        });
      } catch (restoreErr) {
        console.error('Failed to restore concurrently assigned role:', restoreErr.message);
      }

      return res.status(409).json({
        message: 'Cannot delete role because it was concurrently assigned to an admin account.',
      });
    }

    await recordMandatoryAudit({
      req,
      action: 'role.deleted',
      entityType: 'Role',
      entityId: deleted._id,
      outcome: 'success',
      before: deleted,
    });

    return res.status(200).json({ message: 'Role deleted successfully' });
  } catch (err) {
    console.error('Delete role error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};
