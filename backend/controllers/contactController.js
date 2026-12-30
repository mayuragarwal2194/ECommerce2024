const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const validator = require('validator');
const rateLimit = require('express-rate-limit');
const Contact = require('../models/contact'); // Import the model

const MAX_USERNAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_MESSAGE_LENGTH = 5000;
const MAX_ADMIN_NOTES_LENGTH = 2000;
const DEFAULT_ADMIN_LIMIT = 15;
const MAX_ADMIN_LIMIT = 100;
const VALID_CONTACT_STATUSES = new Set(['new', 'in_progress', 'resolved']);
const ALLOWED_PATCH_FIELDS = new Set(['status', 'adminNotes']);

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasControlChars = (value, { allowNewlinesAndTabs = false } = {}) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (allowNewlinesAndTabs && (code === 0x09 || code === 0x0a || code === 0x0d)) {
      continue;
    }
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
};

const isValidEmailAddress = (value) => {
  if (typeof value !== 'string' || hasControlChars(value)) {
    return false;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_EMAIL_LENGTH || /[<>;,"'()\\]/.test(trimmed)) {
    return false;
  }
  return validator.isEmail(trimmed, {
    allow_display_name: false,
    allow_utf8_local_part: false,
    require_tld: true,
  });
};

exports.contactFormLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: {
    message: 'Too many contact form submissions from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Controller function to handle contact form submission
const sendContactForm = async (req, res) => {
  const { username, email, message } = req.body || {};

  if (typeof username !== 'string' || typeof email !== 'string' || typeof message !== 'string') {
    return res.status(400).json({ message: 'Valid username, email, and message strings are required.' });
  }

  if (
    hasControlChars(username) ||
    hasControlChars(email) ||
    hasControlChars(message, { allowNewlinesAndTabs: true })
  ) {
    return res.status(400).json({ message: 'Input contains invalid control characters.' });
  }

  const cleanUsername = username.trim();
  const cleanEmail = email.trim();
  const cleanMessage = message.trim();

  if (cleanUsername.length < 3 || cleanUsername.length > MAX_USERNAME_LENGTH) {
    return res.status(400).json({ message: 'Username must be between 3 and 100 characters.' });
  }

  if (!isValidEmailAddress(cleanEmail)) {
    return res.status(400).json({ message: 'Please provide a valid email address.' });
  }

  if (cleanMessage.length === 0 || cleanMessage.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ message: 'Message must be between 1 and 5000 characters.' });
  }

  const trustedSender = typeof process.env.GMAIL_USER === 'string' ? process.env.GMAIL_USER.trim() : '';
  const mailPass = typeof process.env.GMAIL_PASS === 'string' ? process.env.GMAIL_PASS.trim() : '';
  if (!isValidEmailAddress(trustedSender) || !mailPass) {
    console.error('Contact email service is not properly configured.');
    return res.status(503).send('Email service unavailable');
  }

  // Set up Nodemailer transporter
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: trustedSender, // Your Gmail account
      pass: mailPass, // Your Gmail app password
    },
  });

  // Define the email options for the site owner
  const siteOwnerMailOptions = {
    from: trustedSender, // trusted configured sender address
    replyTo: cleanEmail, // validated user email
    to: trustedSender, // receiver email (your own Gmail account)
    subject: `Contact Form Submission from ${cleanUsername}`,
    text: `
      Username: ${cleanUsername}
      Email: ${cleanEmail}

      Message:
      ${cleanMessage}
    `,
  };

  // Define the email options for the user
  const userMailOptions = {
    from: trustedSender, // trusted sender address
    to: cleanEmail, // validated user email address
    subject: `We received your message, ${cleanUsername}!`,
    text: `
      Hi ${cleanUsername},

      Thank you for reaching out! We have received your message and will get back to you shortly.

      Your Message:
      ${cleanMessage}

      Regards,
      ${process.env.COMPANY_NAME || 'Marwar Shop'}
    `,
  };

  try {
    // Save to the database first so inquiry is never lost
    const newContact = new Contact({
      username: cleanUsername,
      email: cleanEmail,
      message: cleanMessage,
    });
    await newContact.save();
  } catch (error) {
    console.error('Error saving contact form:', error?.name || 'Error', error?.code || '');
    return res.status(500).send('Error processing contact form');
  }

  // Send the email to the site owner (non-fatal after DB persistence)
  try {
    await transporter.sendMail(siteOwnerMailOptions);
  } catch (error) {
    console.error('Error sending contact owner notification:', error?.name || 'Error', error?.code || '');
  }

  // Send a confirmation email to the user (non-fatal after DB persistence)
  try {
    await transporter.sendMail(userMailOptions);
  } catch (error) {
    console.error('Error sending contact confirmation email:', error?.name || 'Error', error?.code || '');
  }

  return res.status(200).send('Message sent successfully');
};

const formatAdminContact = (doc, { includeMessage = false } = {}) => {
  const plain = typeof doc?.toObject === 'function' ? doc.toObject() : doc;
  const formatted = {
    _id: plain._id,
    username: plain.username,
    email: plain.email,
    status: VALID_CONTACT_STATUSES.has(plain.status) ? plain.status : 'new',
    submittedAt: plain.submittedAt,
    updatedAt: plain.updatedAt || plain.submittedAt,
  };
  if (includeMessage) {
    formatted.message = plain.message;
    formatted.adminNotes = typeof plain.adminNotes === 'string' ? plain.adminNotes : '';
  }
  return formatted;
};

// Admin: GET /api/v1/admin/contacts
const getAdminContacts = async (req, res) => {
  try {
    const rawPage = req.query.page !== undefined ? Number(req.query.page) : 1;
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : DEFAULT_ADMIN_LIMIT;

    if (!Number.isInteger(rawPage) || rawPage < 1) {
      return res.status(400).json({ message: 'page must be a positive integer.' });
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_ADMIN_LIMIT) {
      return res.status(400).json({
        message: `limit must be an integer between 1 and ${MAX_ADMIN_LIMIT}.`,
      });
    }

    const filter = {};
    if (req.query.status !== undefined && String(req.query.status).trim() !== '' && String(req.query.status).trim() !== 'all') {
      const status = String(req.query.status).trim();
      if (!VALID_CONTACT_STATUSES.has(status)) {
        return res.status(400).json({
          message: `Invalid status. Allowed: ${Array.from(VALID_CONTACT_STATUSES).join(', ')}.`,
        });
      }
      if (status === 'new') {
        filter.$or = [{ status: 'new' }, { status: null }, { status: { $exists: false } }];
      } else {
        filter.status = status;
      }
    }

    if (req.query.search !== undefined && String(req.query.search).trim() !== '') {
      const q = String(req.query.search).trim();
      if (q.length > 100) {
        return res.status(400).json({ message: 'search must be 100 characters or fewer.' });
      }
      const regex = new RegExp(escapeRegex(q), 'i');
      const searchCondition = [{ username: regex }, { email: regex }];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchCondition }];
        delete filter.$or;
      } else {
        filter.$or = searchCondition;
      }
    }

    const skip = (rawPage - 1) * rawLimit;
    const [docs, total] = await Promise.all([
      Contact.find(filter)
        .select('_id username email status submittedAt updatedAt')
        .sort({ submittedAt: -1, _id: -1 })
        .skip(skip)
        .limit(rawLimit)
        .lean(),
      Contact.countDocuments(filter),
    ]);

    return res.status(200).json({
      contacts: docs.map((doc) => formatAdminContact(doc)),
      pagination: {
        page: rawPage,
        limit: rawLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / rawLimit)),
      },
    });
  } catch (error) {
    console.error('Error fetching admin contacts:', error?.name || 'Error', error?.code || '');
    return res.status(500).json({ message: 'Failed to fetch contact submissions.' });
  }
};

// Admin: GET /api/v1/admin/contacts/:id
const getAdminContactById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid contact ID.' });
    }

    const contact = await Contact.findById(id).lean();
    if (!contact) {
      return res.status(404).json({ message: 'Contact submission not found.' });
    }

    return res.status(200).json({ contact: formatAdminContact(contact, { includeMessage: true }) });
  } catch (error) {
    console.error('Error fetching contact detail:', error?.name || 'Error', error?.code || '');
    return res.status(500).json({ message: 'Failed to fetch contact submission.' });
  }
};

// Admin: PATCH /api/v1/admin/contacts/:id
const updateAdminContact = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid contact ID.' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Invalid request body.' });
    }

    const keys = Object.keys(body);
    if (keys.length === 0) {
      return res.status(400).json({ message: 'At least one of status or adminNotes is required.' });
    }

    const unsupported = keys.filter((key) => !ALLOWED_PATCH_FIELDS.has(key));
    if (unsupported.length > 0) {
      return res.status(400).json({
        message: `Unsupported field(s): ${unsupported.join(', ')}`,
      });
    }

    const updates = {};
    const changedFields = [];

    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !VALID_CONTACT_STATUSES.has(body.status)) {
        return res.status(400).json({
          message: `Invalid status. Allowed: ${Array.from(VALID_CONTACT_STATUSES).join(', ')}.`,
        });
      }
      updates.status = body.status;
      changedFields.push('status');
    }

    if (body.adminNotes !== undefined) {
      if (typeof body.adminNotes !== 'string') {
        return res.status(400).json({ message: 'adminNotes must be a string.' });
      }
      const trimmedNotes = body.adminNotes.trim();
      if (trimmedNotes.length > MAX_ADMIN_NOTES_LENGTH) {
        return res.status(400).json({
          message: `adminNotes must be ${MAX_ADMIN_NOTES_LENGTH} characters or fewer.`,
        });
      }
      updates.adminNotes = trimmedNotes;
      changedFields.push('adminNotes');
    }

    updates.updatedAt = new Date();

    const updated = await Contact.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ message: 'Contact submission not found.' });
    }

    res.locals.auditEntityId = updated._id;
    res.locals.auditMetadata = { changedFields };

    return res.status(200).json({
      contact: formatAdminContact(updated, { includeMessage: true }),
    });
  } catch (error) {
    console.error('Error updating contact submission:', error?.name || 'Error', error?.code || '');
    return res.status(500).json({ message: 'Failed to update contact submission.' });
  }
};

// Admin: DELETE /api/v1/admin/contacts/:id
const deleteAdminContact = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid contact ID.' });
    }

    const deleted = await Contact.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ message: 'Contact submission not found.' });
    }

    res.locals.auditEntityId = deleted._id || id;
    return res.status(200).json({ message: 'Contact submission deleted successfully.' });
  } catch (error) {
    console.error('Error deleting contact submission:', error?.name || 'Error', error?.code || '');
    return res.status(500).json({ message: 'Failed to delete contact submission.' });
  }
};

exports.sendContactForm = sendContactForm;
exports.getAdminContacts = getAdminContacts;
exports.getAdminContactById = getAdminContactById;
exports.updateAdminContact = updateAdminContact;
exports.deleteAdminContact = deleteAdminContact;
