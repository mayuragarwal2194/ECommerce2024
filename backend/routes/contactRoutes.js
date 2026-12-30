const express = require('express');
const router = express.Router();
const {
  sendContactForm,
  contactFormLimiter,
  getAdminContacts,
  getAdminContactById,
  updateAdminContact,
  deleteAdminContact,
} = require('../controllers/contactController');
const { adminAuthMiddleware, requirePermission } = require('../middleware/adminAuthMiddleware');
const { auditAdminMutation } = require('../services/auditLogService');

// Define the public route for contact form submission
router.post('/', contactFormLimiter, sendContactForm);

// Protected Admin Contact Management routes
const adminContactRoutes = express.Router();
adminContactRoutes.use(adminAuthMiddleware);

adminContactRoutes.get('/', requirePermission('contacts.view'), getAdminContacts);
adminContactRoutes.get('/:id', requirePermission('contacts.view'), getAdminContactById);
adminContactRoutes.patch(
  '/:id',
  requirePermission('contacts.manage'),
  auditAdminMutation('contact.updated', 'Contact'),
  updateAdminContact
);
adminContactRoutes.delete(
  '/:id',
  requirePermission('contacts.manage'),
  auditAdminMutation('contact.deleted', 'Contact'),
  deleteAdminContact
);

router.adminContactRoutes = adminContactRoutes;

module.exports = router;
