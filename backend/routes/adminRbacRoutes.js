const express = require('express');
const {
  adminAuthMiddleware,
  requirePermission,
  requireSuperadmin,
} = require('../middleware/adminAuthMiddleware');
const { PERMISSION_GROUPS } = require('../config/permissions');
const { hasPermission } = require('../utils/adminPermissions');
const {
  listRoles,
  getRoleById,
  createRole,
  updateRole,
  updateRoleStatus,
  deleteRole,
} = require('../controllers/adminRoleController');
const {
  listAdmins,
  getAdminById,
  createAdmin,
  updateAdmin,
  updateAdminStatus,
  assignAdminRole,
  updateAdminPermissions,
  resetStaffPassword,
  deleteAdmin,
} = require('../controllers/adminManagementController');

const roleRouter = express.Router();
roleRouter.use(adminAuthMiddleware);
roleRouter.get('/', requirePermission('roles.view'), listRoles);
roleRouter.get('/:id', requirePermission('roles.view'), getRoleById);
roleRouter.post('/', requirePermission('roles.create'), createRole);
roleRouter.patch('/:id', requirePermission('roles.manage'), updateRole);
roleRouter.patch('/:id/status', requirePermission('roles.manage'), updateRoleStatus);
roleRouter.delete('/:id', requirePermission('roles.manage'), deleteRole);

const accountRouter = express.Router();
accountRouter.use(adminAuthMiddleware);
accountRouter.get('/', requirePermission('admins.view'), listAdmins);
accountRouter.get('/:id', requirePermission('admins.view'), getAdminById);
accountRouter.post('/', requirePermission('admins.create'), createAdmin);
accountRouter.patch('/:id', requirePermission('admins.manage'), updateAdmin);
accountRouter.patch('/:id/status', requirePermission('admins.manage'), updateAdminStatus);
accountRouter.patch('/:id/role', requirePermission('admins.manage'), assignAdminRole);
accountRouter.patch('/:id/permissions', requirePermission('admins.manage'), updateAdminPermissions);
accountRouter.patch('/:id/password', requireSuperadmin, resetStaffPassword);
accountRouter.delete('/:id', requireSuperadmin, deleteAdmin);

const permissionRouter = express.Router();
permissionRouter.get('/', adminAuthMiddleware, (req, res) => {
  if (req.admin.isSuperadmin === true) {
    return res.status(200).json({ groups: PERMISSION_GROUPS });
  }

  const canSeeAdmins =
    hasPermission(req.admin, 'admins.view') ||
    hasPermission(req.admin, 'admins.create') ||
    hasPermission(req.admin, 'admins.manage');
  const canSeeRoles =
    hasPermission(req.admin, 'roles.view') ||
    hasPermission(req.admin, 'roles.create') ||
    hasPermission(req.admin, 'roles.manage');
  const canSeeAuditLogs = hasPermission(req.admin, 'auditLogs.view');

  const groups = PERMISSION_GROUPS.filter((g) => {
    if (g.group === 'admins' && !canSeeAdmins) return false;
    if (g.group === 'roles' && !canSeeRoles) return false;
    if (g.group === 'auditLogs' && !canSeeAuditLogs) return false;
    return true;
  });

  return res.status(200).json({ groups });
});

module.exports = {
  roleRouter,
  accountRouter,
  permissionRouter,
};
