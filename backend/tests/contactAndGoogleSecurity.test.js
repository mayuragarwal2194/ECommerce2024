const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const { OAuth2Client } = require('google-auth-library');

const Contact = require('../models/contact');
const User = require('../models/user');
const { contactFormLimiter } = require('../controllers/contactController');
const contactRoutes = require('../routes/contactRoutes');
const googleRoutes = require('../routes/googleRoutes');

describe('Phase 3C: Contact API Hardening & Google OAuth Logging Security', () => {
  const savedContacts = [];
  const sentEmails = [];
  const userStore = new Map();

  let server;
  let baseUrl;

  const orig = {
    createTransport: nodemailer.createTransport,
    contactSave: Contact.prototype.save,
    userFindOne: User.findOne,
    userSave: User.prototype.save,
    verifyIdToken: OAuth2Client.prototype.verifyIdToken,
    gmailUser: process.env.GMAIL_USER,
    gmailPass: process.env.GMAIL_PASS,
    companyName: process.env.COMPANY_NAME,
    jwtSecret: process.env.JWT_SECRET,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
  };

  before(async () => {
    process.env.GMAIL_USER = 'trusted-owner@marwarshop.test';
    process.env.GMAIL_PASS = 'test-app-pass';
    process.env.COMPANY_NAME = 'Marwar Shop';
    process.env.JWT_SECRET = 'test-customer-jwt-secret-3c';
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';

    nodemailer.createTransport = (transportConfig) => ({
      sendMail: async (mailOptions) => {
        sentEmails.push({ transportConfig, mailOptions });
        return { accepted: [mailOptions.to] };
      },
    });

    Contact.prototype.save = async function saveContactStub() {
      const plain = this.toObject();
      savedContacts.push(plain);
      return plain;
    };

    User.findOne = async (query = {}) => {
      if (query.email) {
        return userStore.get(String(query.email)) || null;
      }
      return null;
    };

    User.prototype.save = async function saveUserStub() {
      const plain = this.toObject();
      if (!plain._id) plain._id = new mongoose.Types.ObjectId();
      userStore.set(String(plain.email), plain);
      return plain;
    };

    OAuth2Client.prototype.verifyIdToken = async ({ idToken }) => ({
      getPayload: () => ({
        aud: process.env.GOOGLE_CLIENT_ID,
        email: 'oauth.pii@example.com',
        name: 'Sensitive OAuth User',
        sub: 'google-sub-secret-999',
        picture: 'https://lh3.googleusercontent.com/secret-avatar.png',
        rawTokenEcho: idToken,
      }),
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v1/contact', contactRoutes);
    app.use('/api/v1/auth', googleRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    nodemailer.createTransport = orig.createTransport;
    Contact.prototype.save = orig.contactSave;
    User.findOne = orig.userFindOne;
    User.prototype.save = orig.userSave;
    OAuth2Client.prototype.verifyIdToken = orig.verifyIdToken;
    process.env.GMAIL_USER = orig.gmailUser;
    process.env.GMAIL_PASS = orig.gmailPass;
    process.env.COMPANY_NAME = orig.companyName;
    process.env.JWT_SECRET = orig.jwtSecret;
    process.env.GOOGLE_CLIENT_ID = orig.googleClientId;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    savedContacts.length = 0;
    sentEmails.length = 0;
    userStore.clear();
    process.env.GMAIL_USER = 'trusted-owner@marwarshop.test';
    process.env.GMAIL_PASS = 'test-app-pass';
    contactFormLimiter.resetKey('::ffff:127.0.0.1');
    contactFormLimiter.resetKey('127.0.0.1');
    contactFormLimiter.resetKey('::1');
  });

  it('accepts valid contact submission, uses trusted from + validated replyTo, and preserves response contract', async () => {
    const res = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: '  Riya Sharma  ',
        email: '  riya.sharma@example.com  ',
        message: 'Hello,\nCould you check my order status?',
      }),
    });

    assert.equal(res.status, 200);
    const bodyText = await res.text();
    assert.equal(bodyText, 'Message sent successfully');

    assert.equal(savedContacts.length, 1);
    assert.equal(savedContacts[0].username, 'Riya Sharma');
    assert.equal(savedContacts[0].email, 'riya.sharma@example.com');

    assert.equal(sentEmails.length, 2);
    const [ownerMail, confirmationMail] = sentEmails;
    assert.equal(ownerMail.mailOptions.from, 'trusted-owner@marwarshop.test');
    assert.equal(ownerMail.mailOptions.to, 'trusted-owner@marwarshop.test');
    assert.equal(ownerMail.mailOptions.replyTo, 'riya.sharma@example.com');
    assert.equal(ownerMail.mailOptions.subject, 'Contact Form Submission from Riya Sharma');

    assert.equal(confirmationMail.mailOptions.from, 'trusted-owner@marwarshop.test');
    assert.equal(confirmationMail.mailOptions.to, 'riya.sharma@example.com');
  });

  it('rejects invalid emails, CR/LF header injection, oversized values, and non-string payloads without sending mail', async () => {
    const invalidPayloads = [
      { username: 'Riya', email: 'not-an-email', message: 'Hi there' },
      { username: 'Riya', email: 'Riya <attacker@evil.com>', message: 'Hi there' },
      { username: 'Riya', email: 'riya@example.com\r\nBcc: evil@attacker.com', message: 'Hi' },
      { username: 'Riya\r\nBcc: evil@attacker.com', email: 'riya@example.com', message: 'Hi' },
      { username: 'Riya', email: `${'a'.repeat(245)}@example.com`, message: 'Hi' },
      { username: 'Riya', email: 'riya@example.com', message: 'x'.repeat(5001) },
      { username: 'Riya', email: { $ne: '' }, message: 'Hi' },
    ];

    for (const payload of invalidPayloads) {
      const res = await fetch(`${baseUrl}/api/v1/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload).slice(0, 80)}`);
    }

    assert.equal(savedContacts.length, 0);
    assert.equal(sentEmails.length, 0);
  });

  it('rejects missing or malformed GMAIL_USER / GMAIL_PASS mail configuration before saving or sending', async () => {
    process.env.GMAIL_USER = 'invalid-sender';
    const badUserRes = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Riya', email: 'riya@example.com', message: 'Hi' }),
    });
    assert.equal(badUserRes.status, 503);

    process.env.GMAIL_USER = 'trusted-owner@marwarshop.test';
    process.env.GMAIL_PASS = '';
    const noPassRes = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Riya', email: 'riya@example.com', message: 'Hi' }),
    });
    assert.equal(noPassRes.status, 503);

    assert.equal(savedContacts.length, 0);
    assert.equal(sentEmails.length, 0);
  });

  it('does not log raw Google ID tokens or decoded user PII in success or error logs', async () => {
    const capturedLogs = [];
    const origLog = console.log;
    const origInfo = console.info;
    const origWarn = console.warn;
    const origError = console.error;

    console.log = (...args) => capturedLogs.push(args.map(String).join(' '));
    console.info = (...args) => capturedLogs.push(args.map(String).join(' '));
    console.warn = (...args) => capturedLogs.push(args.map(String).join(' '));
    console.error = (...args) => capturedLogs.push(args.map(String).join(' '));

    const savedVerify = OAuth2Client.prototype.verifyIdToken;

    try {
      const secretGoogleToken = 'secret-google-id-token-value-12345';

      const signupRes = await fetch(`${baseUrl}/api/v1/auth/google-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: secretGoogleToken }),
      });
      assert.equal(signupRes.status, 201);
      const signupBody = await signupRes.json();
      assert.ok(signupBody.token);

      const loginRes = await fetch(`${baseUrl}/api/v1/auth/google-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: secretGoogleToken }),
      });
      assert.equal(loginRes.status, 200);
      const loginBody = await loginRes.json();
      assert.ok(loginBody.token);

      // Missing/non-string token returns 400 safely
      const missingTokenRes = await fetch(`${baseUrl}/api/v1/auth/google-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: { $ne: '' } }),
      });
      assert.equal(missingTokenRes.status, 400);

      // Simulated upstream exception containing PII/token must not leak into error logs
      OAuth2Client.prototype.verifyIdToken = async () => {
        const err = new Error(
          `OAuth failure for ${secretGoogleToken} user oauth.pii@example.com`
        );
        err.code = 'OAUTH_FAIL';
        throw err;
      };
      const errSignupRes = await fetch(`${baseUrl}/api/v1/auth/google-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: secretGoogleToken }),
      });
      assert.equal(errSignupRes.status, 500);
      const errLoginRes = await fetch(`${baseUrl}/api/v1/auth/google-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: secretGoogleToken }),
      });
      assert.equal(errLoginRes.status, 500);

      const combinedLogs = capturedLogs.join('\n');
      assert.equal(combinedLogs.includes(secretGoogleToken), false);
      assert.equal(combinedLogs.includes('oauth.pii@example.com'), false);
      assert.equal(combinedLogs.includes('Sensitive OAuth User'), false);
      assert.equal(combinedLogs.includes('google-sub-secret-999'), false);
      assert.equal(combinedLogs.includes('secret-avatar.png'), false);
      assert.equal(combinedLogs.includes('OAUTH_FAIL'), true);
    } finally {
      OAuth2Client.prototype.verifyIdToken = savedVerify;
      console.log = origLog;
      console.info = origInfo;
      console.warn = origWarn;
      console.error = origError;
    }
  });

  it('deterministically enforces rate limiting (10 requests per 15m) independent of prior tests', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await fetch(`${baseUrl}/api/v1/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Riya', email: 'bad-email', message: 'ping' }),
      });
      assert.equal(res.status, 400, `Request #${i + 1} should reach validation before limit`);
    }

    const blockedRes = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Riya', email: 'bad-email', message: 'ping' }),
    });
    assert.equal(blockedRes.status, 429);
  });

  it('returns 500 and sends no emails when database save fails', async () => {
    const prevSave = Contact.prototype.save;
    Contact.prototype.save = async () => {
      throw new Error('DB_WRITE_FAILED');
    };

    try {
      const res = await fetch(`${baseUrl}/api/v1/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'Riya Sharma',
          email: 'riya@example.com',
          message: 'Order inquiry',
        }),
      });
      assert.equal(res.status, 500);
      assert.equal(await res.text(), 'Error processing contact form');
      assert.equal(savedContacts.length, 0);
      assert.equal(sentEmails.length, 0);
    } finally {
      Contact.prototype.save = prevSave;
    }
  });

  it('still returns 200 and preserves saved inquiry if owner notification email fails', async () => {
    const prevCreateTransport = nodemailer.createTransport;
    nodemailer.createTransport = (transportConfig) => ({
      sendMail: async (mailOptions) => {
        if (mailOptions.to === 'trusted-owner@marwarshop.test') {
          const err = new Error('SMTP owner failure');
          err.code = 'ESMTP_OWNER';
          throw err;
        }
        sentEmails.push({ transportConfig, mailOptions });
        return { accepted: [mailOptions.to] };
      },
    });

    try {
      const res = await fetch(`${baseUrl}/api/v1/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'Riya Sharma',
          email: 'riya@example.com',
          message: 'Order inquiry',
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(await res.text(), 'Message sent successfully');
      assert.equal(savedContacts.length, 1);
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].mailOptions.to, 'riya@example.com');
    } finally {
      nodemailer.createTransport = prevCreateTransport;
    }
  });

  it('still returns 200 and preserves saved inquiry if customer confirmation email fails', async () => {
    const prevCreateTransport = nodemailer.createTransport;
    nodemailer.createTransport = (transportConfig) => ({
      sendMail: async (mailOptions) => {
        if (mailOptions.to === 'riya@example.com') {
          const err = new Error('SMTP confirmation failure');
          err.code = 'ESMTP_USER';
          throw err;
        }
        sentEmails.push({ transportConfig, mailOptions });
        return { accepted: [mailOptions.to] };
      },
    });

    try {
      const res = await fetch(`${baseUrl}/api/v1/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'Riya Sharma',
          email: 'riya@example.com',
          message: 'Order inquiry',
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(await res.text(), 'Message sent successfully');
      assert.equal(savedContacts.length, 1);
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].mailOptions.to, 'trusted-owner@marwarshop.test');
    } finally {
      nodemailer.createTransport = prevCreateTransport;
    }
  });
});
