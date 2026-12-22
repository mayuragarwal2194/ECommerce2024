const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const Role = require('../models/role');
const { PERMISSION_KEYS } = require('../config/permissions');
const { hasPermission, resolveEffectivePermissions } = require('../utils/adminPermissions');
const { authMiddleware: customerAuthMiddleware } = require('../middleware/authMiddleware');
const adminAuthRoutes = require('../routes/adminAuthRoutes');
const { roleRouter, accountRouter } = require('../routes/adminRbacRoutes');

describe('QA Security Matrix & Adversarial Edge Cases', () => {
  const admins = new Map();
  const roles = new Map();
  let server;
  let baseUrl;

  const origAdminFindById = Admin.findById;
  const origAdminFindOne = Admin.findOne;
  const origAdminFind = Admin.find;
  const origAdminCreate = Admin.create;
  const origAdminExists = Admin.exists;
  const origRoleFindById = Role.findById;
  const origRoleFindOne = Role.findOne;
  const origRoleCreate = Role.create;
  const origRoleExists = Role.exists;

  const origAdminSecret = process.env.ADMIN_JWT_SECRET;
  const origCustomerSecret = process.env.JWT_SECRET;

  const wrapAdmin = (raw, includePassword = false) => {
    const doc = {
      ...raw,
      permissionOverrides: {
        grant: [...(raw.permissionOverrides?.grant || [])],
        deny: [...(raw.permissionOverrides?.deny || [])],
      },
      save: async () => {
        const current = admins.get(String(doc._id)) || {};
        admins.set(String(doc._id), { ...current, ...doc });
        return doc;
      },
    };
    if (!includePassword) delete doc.password;
    return doc;
  };

  const signAdminJwt = (adminDoc, overrides = {}) =>
    jwt.sign(
      {
        admin: {
          id: String(adminDoc._id),
          tokenVersion: adminDoc.tokenVersion,
        },
        tokenType: 'admin',
        ...overrides,
      },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'qa-admin-jwt-secret-value';
    process.env.JWT_SECRET = 'qa-customer-jwt-secret-value';

    Admin.findById = (id) => {
      const resolveDoc = (includePassword = false) => {
        const raw = admins.get(String(id));
        if (!raw) return null;
        const doc = wrapAdmin(raw, includePassword);
        if (raw.role && roles.has(String(raw.role))) {
          doc.role = { ...roles.get(String(raw.role)) };
        }
        return doc;
      };
      return {
        select: async (fields) => resolveDoc(String(fields).includes('+password')),
        populate: async () => resolveDoc(false),
        then: (res, rej) => Promise.resolve(resolveDoc(false)).then(res, rej),
      };
    };

    Admin.findOne = (query = {}) => {
      const resolveDoc = (includePassword = false) => {
        for (const raw of admins.values()) {
          if (query.email !== undefined && raw.email !== query.email) continue;
          return wrapAdmin(raw, includePassword);
        }
        return null;
      };
      return {
        select: async (fields) => resolveDoc(String(fields).includes('+password')),
        then: (res, rej) => Promise.resolve(resolveDoc(false)).then(res, rej),
      };
    };

    Admin.find = () => ({
      populate: async () =>
        Array.from(admins.values()).map((raw) => {
          const doc = wrapAdmin(raw, false);
          if (raw.role && roles.has(String(raw.role))) {
            doc.role = { ...roles.get(String(raw.role)) };
          }
          return doc;
        }),
    });

    Admin.create = async (data) => {
      const _id = new mongoose.Types.ObjectId();
      const doc = { _id, __v: 0, tokenVersion: 0, createdAt: new Date(), updatedAt: new Date(), ...data };
      admins.set(String(_id), doc);
      return wrapAdmin(doc, false);
    };

    Admin.exists = async () => null;
    Role.findById = async (id) => roles.get(String(id)) || null;
    Role.findOne = async (query = {}) => {
      for (const raw of roles.values()) {
        if (query.normalizedName !== undefined && raw.normalizedName !== query.normalizedName) continue;
        return raw;
      }
      return null;
    };
    Role.create = async (data) => {
      const _id = new mongoose.Types.ObjectId();
      const doc = { _id, __v: 0, createdAt: new Date(), updatedAt: new Date(), ...data };
      roles.set(String(_id), doc);
      return doc;
    };
    Role.exists = async () => null;

    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin/auth', adminAuthRoutes);
    app.use('/api/v1/admin/roles', roleRouter);
    app.use('/api/v1/admin/accounts', accountRouter);
    app.get('/api/v1/customer-check', customerAuthMiddleware, (req, res) => {
      res.status(200).json({ userId: req.user?.id });
    });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    Admin.findById = origAdminFindById;
    Admin.findOne = origAdminFindOne;
    Admin.find = origAdminFind;
    Admin.create = origAdminCreate;
    Admin.exists = origAdminExists;
    Role.findById = origRoleFindById;
    Role.findOne = origRoleFindOne;
    Role.create = origRoleCreate;
    Role.exists = origRoleExists;

    if (origAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = origAdminSecret;

    if (origCustomerSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = origCustomerSecret;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    admins.clear();
    roles.clear();
  });

  it('evaluates every single one of the 25 catalog permissions across all precedence states', () => {
    assert.equal(PERMISSION_KEYS.length, 25);

    for (const key of PERMISSION_KEYS) {
      // Missing / inactive admin -> deny
      assert.equal(hasPermission(null, key), false);
      assert.equal(hasPermission({ isActive: false, isSuperadmin: true }, key), false);

      // Superadmin -> allow
      assert.equal(hasPermission({ isActive: true, isSuperadmin: true }, key), true);

      // Explicit deny overrides active role & grant
      assert.equal(
        hasPermission(
          {
            isActive: true,
            isSuperadmin: false,
            role: { isActive: true, permissions: [key] },
            permissionOverrides: { grant: [key], deny: [key] },
          },
          key
        ),
        false
      );

      // Explicit grant allows even with no role
      assert.equal(
        hasPermission(
          {
            isActive: true,
            isSuperadmin: false,
            role: null,
            permissionOverrides: { grant: [key], deny: [] },
          },
          key
        ),
        true
      );

      // Active role allows
      assert.equal(
        hasPermission(
          {
            isActive: true,
            isSuperadmin: false,
            role: { isActive: true, permissions: [key] },
            permissionOverrides: { grant: [], deny: [] },
          },
          key
        ),
        true
      );

      // Inactive role denies
      assert.equal(
        hasPermission(
          {
            isActive: true,
            isSuperadmin: false,
            role: { isActive: false, permissions: [key] },
            permissionOverrides: { grant: [], deny: [] },
          },
          key
        ),
        false
      );

      // Default deny with no role & no overrides
      assert.equal(
        hasPermission(
          {
            isActive: true,
            isSuperadmin: false,
            role: null,
            permissionOverrides: { grant: [], deny: [] },
          },
          key
        ),
        false
      );
    }

    // Unknown and prototype-pollution keys always deny (even for Superadmin)
    for (const badKey of ['__proto__', 'constructor', 'toString', 'orders.delete', '', null, 123]) {
      assert.equal(hasPermission({ isActive: true, isSuperadmin: true }, badKey), false);
    }

    assert.deepEqual(
      resolveEffectivePermissions({ isActive: true, isSuperadmin: true }),
      [...PERMISSION_KEYS]
    );
  });

  it('rejects Admin JWT on customer-only endpoint and wrong tokenType on Admin endpoint', async () => {
    const id = new mongoose.Types.ObjectId();
    const superDoc = {
      _id: id,
      name: 'Super',
      email: 'super@qa.test',
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(id), superDoc);

    const adminToken = signAdminJwt(superDoc);
    const wrongTypeToken = signAdminJwt(superDoc, { tokenType: 'customer' });

    // Admin JWT rejected by customer authMiddleware -> 401
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/customer-check`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      ).status,
      401
    );

    // Wrong tokenType rejected by adminAuthMiddleware -> 401
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
          headers: { Authorization: `Bearer ${wrongTypeToken}` },
        })
      ).status,
      401
    );
  });

  it('blocks NoSQL operator injection, scalar type confusion, and malformed ObjectIds safely', async () => {
    const superId = new mongoose.Types.ObjectId();
    const hash = await bcrypt.hash('QaSuper!123', 10);
    const superDoc = {
      _id: superId,
      name: 'QA Super',
      email: 'qasuper@qa.test',
      password: hash,
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(superId), superDoc);
    const token = signAdminJwt(superDoc);

    // NoSQL injection in login
    const nosqlLogin = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { $ne: '' }, password: { $ne: '' } }),
    });
    assert.equal(nosqlLogin.status, 400);

    // Type confusion in createRole
    const badRolePayloads = [
      { name: { $ne: '' }, permissions: [] },
      { name: ['ArrayName'], permissions: [] },
      { name: 'Valid Name', description: { $gt: '' }, permissions: [] },
      { name: 'Valid Name', isActive: 'true', permissions: [] },
      { name: 'Valid Name', permissions: ['__proto__', 'constructor'] },
      { name: 'Valid Name', permissions: 'products.view' },
    ];
    for (const body of badRolePayloads) {
      const res = await fetch(`${baseUrl}/api/v1/admin/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(body)}`);
    }

    // Malformed ObjectIds across role & account routes
    const malformedRoutes = [
      ['GET', '/api/v1/admin/roles/not-an-object-id'],
      ['PATCH', '/api/v1/admin/roles/not-an-object-id'],
      ['DELETE', '/api/v1/admin/roles/not-an-object-id'],
      ['GET', '/api/v1/admin/accounts/not-an-object-id'],
      ['PATCH', '/api/v1/admin/accounts/not-an-object-id'],
      ['PATCH', '/api/v1/admin/accounts/not-an-object-id/status'],
      ['PATCH', '/api/v1/admin/accounts/not-an-object-id/role'],
      ['PATCH', '/api/v1/admin/accounts/not-an-object-id/permissions'],
      ['PATCH', '/api/v1/admin/accounts/not-an-object-id/password'],
      ['DELETE', '/api/v1/admin/accounts/not-an-object-id'],
    ];
    for (const [method, endpoint] of malformedRoutes) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: method === 'PATCH' ? JSON.stringify({}) : undefined,
      });
      assert.equal(res.status, 400, `${method} ${endpoint} should reject malformed ID with 400`);
    }
  });

  it('never leaks password hashes, tokenVersion, or JWT secrets in Admin API responses', async () => {
    const superId = new mongoose.Types.ObjectId();
    const hash = await bcrypt.hash('QaSuper!123', 10);
    const superDoc = {
      _id: superId,
      name: 'QA Super',
      email: 'qasuper@qa.test',
      password: hash,
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 3,
      __v: 0,
    };
    admins.set(String(superId), superDoc);

    const loginRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'qasuper@qa.test', password: 'QaSuper!123' }),
    });
    assert.equal(loginRes.status, 200);
    const loginText = await loginRes.text();
    const { token } = JSON.parse(loginText);

    const checkEndpoints = [
      ['GET', '/api/v1/admin/auth/me'],
      ['GET', '/api/v1/admin/accounts'],
      ['GET', `/api/v1/admin/accounts/${superId}`],
    ];

    const bodies = [loginText];
    for (const [method, endpoint] of checkEndpoints) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 200);
      bodies.push(await res.text());
    }

    for (const text of bodies) {
      assert.equal(text.includes(hash), false, 'Response leaked bcrypt hash');
      assert.equal(text.includes('"tokenVersion"'), false, 'Response leaked tokenVersion');
      assert.equal(text.includes(process.env.ADMIN_JWT_SECRET), false, 'Response leaked JWT secret');
      assert.equal(text.includes('"password"'), false, 'Response leaked password key');
    }
  });
});
