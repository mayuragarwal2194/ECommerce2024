const express = require('express');
const router = express.Router();
const { getAllSizes, getSizeById, addSize } = require('../controllers/sizeController');
const { uploadNone } = require('../config/multerConfig');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');


router.post('/', adminAuthMiddleware, requirePermission('sizes.manage'), auditAdminMutation('size.created', 'Size'), uploadNone, addSize);
router.get('/', getAllSizes);
router.get('/:id', getSizeById);

module.exports = router;
