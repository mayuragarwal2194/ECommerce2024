const express = require('express');
const router = express.Router();
const { adminAuthMiddleware } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');
const { getArchiveModule, hasAnyModulePermission } = require('../services/archiveRegistry');
const { listArchiveItems, restoreArchiveItem } = require('../controllers/archiveController');

const resolveRestoreAuditAndGuard = (req, res, next) => {
  const mod = getArchiveModule(req.params.entityType);
  if (!mod) {
    return res.status(400).json({ message: 'Unsupported archive entity type.' });
  }
  if (!hasAnyModulePermission(req.admin, mod.restorePermissions)) {
    return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
  }
  const auditMiddleware = auditAdminMutation(mod.auditRestore.action, mod.auditRestore.entityType);
  return auditMiddleware(req, res, next);
};

router.get('/', adminAuthMiddleware, listArchiveItems);
router.post('/:entityType/:id/restore', adminAuthMiddleware, resolveRestoreAuditAndGuard, restoreArchiveItem);

module.exports = router;
