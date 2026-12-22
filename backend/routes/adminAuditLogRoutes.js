const express = require('express');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { listAuditLogs, getAuditLogById } = require('../controllers/adminAuditLogController');

const router = express.Router();

router.use(adminAuthMiddleware, requirePermission('auditLogs.view'));
router.get('/', listAuditLogs);
router.get('/:id', getAuditLogById);

module.exports = router;
