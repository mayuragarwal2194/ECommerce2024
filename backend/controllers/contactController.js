const nodemailer = require('nodemailer');
const validator = require('validator');
const rateLimit = require('express-rate-limit');
const Contact = require('../models/contact'); // Import the model

const MAX_USERNAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_MESSAGE_LENGTH = 5000;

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
    // Save to the database
    const newContact = new Contact({
      username: cleanUsername,
      email: cleanEmail,
      message: cleanMessage,
    });
    await newContact.save();

    // Send the email to the site owner
    await transporter.sendMail(siteOwnerMailOptions);

    // Send a confirmation email to the user
    await transporter.sendMail(userMailOptions);

    res.status(200).send('Message sent successfully');
  } catch (error) {
    console.error('Error processing contact form:', error?.name || 'Error', error?.code || '');
    res.status(500).send('Error processing contact form');
  }
};

exports.sendContactForm = sendContactForm;
