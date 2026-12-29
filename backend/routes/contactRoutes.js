const express = require('express');
const router = express.Router();
const { sendContactForm, contactFormLimiter } = require('../controllers/contactController');

// Define the route for contact form submission
router.post('/', contactFormLimiter, sendContactForm);

module.exports = router;
