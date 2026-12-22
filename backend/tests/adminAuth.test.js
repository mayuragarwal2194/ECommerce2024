const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const adminAuthRoutes = require('../routes/adminAuthRoutes');
const { adminAuthMiddleware } = require('../middleware/adminAuthMiddleware');
const { authMiddleware: customerAuthMiddleware } = require('../middleware/authMiddleware');

/**
 * In-memory Admin store that mimics Mongoose queries (including select('+password'))
 * so tests run in complete isolation without touching any real database.
 */
const createInMemoryAdminStore = () => {
  const records = new Map();

  const makeDoc = (data, includePassword = false) => {
    const plain = {
      _id: data._id,
      name: data.name,
      email: data.email,
      isSuperadmin: data.isSuperadmin ?? false,
      role: data.role ?? null,
      permissionOverrides: data.permissionOverrides ?? { grant: [], deny: [] },
      isActive: data.isActive ?? true,
      tokenVersion: data.tokenVersion ?? 0,
      lastLoginAt: data.lastLoginAt ?? null,
      createdBy: data.createdBy ?? null,
      updatedBy: data.updatedBy ?? null,
      createdAt: data.createdAt ?? new Date(),
      updatedAt: data.updatedAt ?? new Date(),
    };
    if (includePassword) {
      plain.password = data.password;
    }

    plain.save = async () => {
      const existing = records.get(String(plain._id)) || {};
      const updated = {
        ...existing,
        ...plain,
        password: plain.password !== undefined ? plain.password : existing.password,
        updatedAt: new Date(),
      };
      delete updated.save;
      records.set(String(plain._id), updated);
      return plain;
    };

    return plain;
  };

  return {
    records,
    clear: () => records.clear(),
    insert: (data) => {
      const id = data._id || new mongoose.Types.ObjectId();
      const normalizedEmail = String(data.email).trim().toLowerCase();
      const doc = {
        _id: id,
        name: String(data.name).trim(),
        email: normalizedEmail,
        password: data.password,
        isSuperadmin: data.isSuperadmin ?? false,
        role: data.role ?? null,
        permissionOverrides: data.permissionOverrides ?? { grant: [], deny: [] },
        isActive: data.isActive ?? true,
        tokenVersion: data.tokenVersion ?? 0,
        lastLoginAt: data.lastLoginAt ?? null,
        createdBy: data.createdBy ?? null,
        updatedBy: data.updatedBy ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      records.set(String(id), doc);
      return doc;
    },
    findOne: (query) => {
      let includePassword = false;
      const exec = async () => {
        for (const doc of records.values()) {
          if (query.email !== undefined && doc.email !== query.email) continue;
          if (query.isSuperadmin !== undefined && doc.isSuperadmin !== query.isSuperadmin) continue;
          return makeDoc(doc, includePassword);
        }
        return null;
      };
      const thenable = {
        select: (fields) => {
          if (typeof fields === 'string' && fields.includes('+password')) {
            includePassword = true;
          }
          return thenable;
        },
        then: (resolve, reject) => exec().then(resolve, reject),
      };
      return thenable;
    },
    findById: (id) => {
      let includePassword = false;
      const exec = async () => {
        const doc = records.get(String(id));
        return doc ? makeDoc(doc, includePassword) : null;
      };
      const thenable = {
        select: (fields) => {
          if (typeof fields === 'string' && fields.includes('+password')) {
            includePassword = true;
          }
          return thenable;
        },
        then: (resolve, reject) => exec().then(resolve, reject),
      };
      return thenable;
    },
    findByIdAndUpdate: async (id, update) => {
      const doc = records.get(String(id));
      if (!doc) return null;
      if (update.$inc) {
        for (const [key, val] of Object.entries(update.$inc)) {
          doc[key] = (doc[key] || 0) + val;
        }
      }
      doc.updatedAt = new Date();
      records.set(String(id), doc);
      return makeDoc(doc, false);
    },
    findOneAndUpdate: async (filter, update) => {
      const doc = records.get(String(filter._id));
      if (!doc) return null;
      if (filter.tokenVersion !== undefined && doc.tokenVersion !== filter.tokenVersion) {
        return null;
      }
      if (update.$set) {
        Object.assign(doc, update.$set);
      }
      if (update.$inc) {
        for (const [key, val] of Object.entries(update.$inc)) {
          doc[key] = (doc[key] || 0) + val;
        }
      }
      doc.updatedAt = new Date();
      records.set(String(doc._id), doc);
      return makeDoc(doc, false);
    },
  };
};

describe('Admin Model Schema', () => {
  it('uses the admins collection and enforces expected defaults and select:false on password', () => {
    assert.equal(Admin.collection.collectionName, 'admins');
    assert.equal(Admin.schema.path('password').options.select, false);

    const admin = new Admin({
      name: '  Alice Admin  ',
      email: '  ALICE@EXAMPLE.COM  ',
      password: 'hashed-password',
    });

    assert.equal(admin.name, 'Alice Admin');
    assert.equal(admin.email, 'alice@example.com');
    assert.equal(admin.isSuperadmin, false);
    assert.equal(admin.role, null);
    assert.deepEqual(admin.permissionOverrides.grant, []);
    assert.deepEqual(admin.permissionOverrides.deny, []);
    assert.equal(admin.isActive, true);
    assert.equal(admin.tokenVersion, 0);
    assert.equal(admin.lastLoginAt, null);
    assert.equal(admin.createdBy, null);
    assert.equal(admin.updatedBy, null);
    assert.equal(admin.validateSync(), undefined);

    // Ensure default Admin.find() projection excludes password when converted without select('+password')
    const invalid = new Admin({});
    const err = invalid.validateSync();
    assert.ok(err.errors.name);
    assert.ok(err.errors.email);
    assert.ok(err.errors.password);
  });
});

describe('Admin Authentication & Middleware', () => {
  const store = createInMemoryAdminStore();
  const origFindOne = Admin.findOne;
  const origFindById = Admin.findById;
  const origFindByIdAndUpdate = Admin.findByIdAndUpdate;
  const origFindOneAndUpdate = Admin.findOneAndUpdate;
  const origAdminSecret = process.env.ADMIN_JWT_SECRET;
  const origCustomerSecret = process.env.JWT_SECRET;

  let server;
  let baseUrl;

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-jwt-secret-must-be-different';
    process.env.JWT_SECRET = 'test-customer-jwt-secret';

    Admin.findOne = store.findOne;
    Admin.findById = store.findById;
    Admin.findByIdAndUpdate = store.findByIdAndUpdate;
    Admin.findOneAndUpdate = store.findOneAndUpdate;

    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin/auth', adminAuthRoutes);
    app.get('/api/v1/customer/protected', customerAuthMiddleware, (req, res) => {
      res.status(200).json({ ok: true, user: req.user });
    });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    Admin.findOne = origFindOne;
    Admin.findById = origFindById;
    Admin.findByIdAndUpdate = origFindByIdAndUpdate;
    Admin.findOneAndUpdate = origFindOneAndUpdate;
    process.env.ADMIN_JWT_SECRET = origAdminSecret;
    process.env.JWT_SECRET = origCustomerSecret;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    store.clear();
  });

  const seedTestAdmin = async (overrides = {}) => {
    const rawPassword = overrides.rawPassword || 'StrongPass!123';
    const hashedPassword = await bcrypt.hash(rawPassword, 10);
    return store.insert({
      name: 'Test Admin',
      email: 'admin@marwar.test',
      password: hashedPassword,
      isSuperadmin: false,
      isActive: true,
      tokenVersion: 0,
      ...overrides,
    });
  };

  it('logs in with valid credentials, normalizes email, updates lastLoginAt, and uses ADMIN_JWT_SECRET', async () => {
    const seeded = await seedTestAdmin();

    const res = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '  ADMIN@MARWAR.TEST ', password: 'StrongPass!123' }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.token);
    assert.equal(body.admin.email, 'admin@marwar.test');
    assert.equal(body.admin.password, undefined);
    assert.ok(body.admin.lastLoginAt);

    // Must verify with ADMIN_JWT_SECRET and fail with customer JWT_SECRET
    const decoded = jwt.verify(body.token, process.env.ADMIN_JWT_SECRET);
    assert.equal(decoded.tokenType, 'admin');
    assert.equal(decoded.admin.id, String(seeded._id));
    assert.equal(decoded.admin.tokenVersion, 0);
    assert.throws(() => jwt.verify(body.token, process.env.JWT_SECRET));
  });

  it('rejects invalid password, missing credentials, and inactive admin on login', async () => {
    await seedTestAdmin();

    const wrongPass = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@marwar.test', password: 'WrongPassword!1' }),
    });
    assert.equal(wrongPass.status, 400);

    const missingCreds = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@marwar.test' }),
    });
    assert.equal(missingCreds.status, 400);

    await seedTestAdmin({ email: 'inactive@marwar.test', isActive: false });
    const inactiveRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'inactive@marwar.test', password: 'StrongPass!123' }),
    });
    assert.equal(inactiveRes.status, 403);
  });

  it('middleware enforces token validity, tokenType, customer token isolation, active status, tokenVersion, and DB existence', async () => {
    const admin = await seedTestAdmin();
    const validToken = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Valid token -> 200
    const okRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.admin.email, 'admin@marwar.test');
    assert.equal(okBody.admin.password, undefined);

    // Admin token rejected on customer route
    const adminOnCustomer = await fetch(`${baseUrl}/api/v1/customer/protected`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    assert.equal(adminOnCustomer.status, 401);

    // Missing token -> 401
    const noTokenRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`);
    assert.equal(noTokenRes.status, 401);

    // Invalid token -> 401
    const badTokenRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: 'Bearer not-a-jwt' },
    });
    assert.equal(badTokenRes.status, 401);

    // Customer JWT -> 401
    const customerToken = jwt.sign({ user: { id: String(admin._id) } }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const customerOnAdmin = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(customerOnAdmin.status, 401);

    // Wrong tokenType signed with ADMIN_JWT_SECRET -> 401
    const wrongTypeToken = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 0 }, tokenType: 'user' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );
    const wrongTypeRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${wrongTypeToken}` },
    });
    assert.equal(wrongTypeRes.status, 401);

    // Outdated tokenVersion -> 401
    const staleToken = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 99 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );
    const staleRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${staleToken}` },
    });
    assert.equal(staleRes.status, 401);

    // Inactive admin -> 403
    store.records.get(String(admin._id)).isActive = false;
    const inactiveRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    assert.equal(inactiveRes.status, 403);

    // Missing admin -> 401
    store.records.delete(String(admin._id));
    const missingRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    assert.equal(missingRes.status, 401);
  });

  it('logout increments tokenVersion and invalidates old token', async () => {
    await seedTestAdmin();

    const loginRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@marwar.test', password: 'StrongPass!123' }),
    });
    const { token } = await loginRes.json();

    const logoutRes = await fetch(`${baseUrl}/api/v1/admin/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(afterLogoutMe.status, 401);
  });

  it('change-password verifies current password, returns fresh token, and invalidates old token', async () => {
    await seedTestAdmin();

    const loginRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@marwar.test', password: 'StrongPass!123' }),
    });
    const { token: oldToken } = await loginRes.json();

    // Incorrect current password -> 400
    const badCurrent = await fetch(`${baseUrl}/api/v1/admin/auth/change-password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oldToken}`,
      },
      body: JSON.stringify({ currentPassword: 'Wrong!Password1', newPassword: 'NewStrong!456' }),
    });
    assert.equal(badCurrent.status, 400);

    // Valid password change -> 200 with new token
    const changeRes = await fetch(`${baseUrl}/api/v1/admin/auth/change-password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oldToken}`,
      },
      body: JSON.stringify({ currentPassword: 'StrongPass!123', newPassword: 'NewStrong!456' }),
    });
    assert.equal(changeRes.status, 200);
    const changeBody = await changeRes.json();
    assert.ok(changeBody.token);
    assert.notEqual(changeBody.token, oldToken);
    assert.equal(changeBody.admin.password, undefined);

    // Old token fails
    const oldTokenMe = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    assert.equal(oldTokenMe.status, 401);

    // New token works
    const newTokenMe = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${changeBody.token}` },
    });
    assert.equal(newTokenMe.status, 200);

    // Verify new token carries incremented tokenVersion
    const decodedNew = jwt.verify(changeBody.token, process.env.ADMIN_JWT_SECRET);
    assert.equal(decodedNew.admin.tokenVersion, 1);
  });

  it('rejects expired Admin JWT with HTTP 401', async () => {
    const admin = await seedTestAdmin();
    const expiredToken = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: -10 }
    );

    const res = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(res.status, 401);
  });

  it('rejects weak newPassword on change-password with HTTP 400', async () => {
    const admin = await seedTestAdmin();
    const token = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    const res = await fetch(`${baseUrl}/api/v1/admin/auth/change-password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword: 'StrongPass!123', newPassword: 'weak' }),
    });
    assert.equal(res.status, 400);
  });

  it('handles missing ADMIN_JWT_SECRET safely without crashing or issuing tokens', async () => {
    const admin = await seedTestAdmin();
    const token = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    const savedSecret = process.env.ADMIN_JWT_SECRET;
    delete process.env.ADMIN_JWT_SECRET;

    try {
      const meRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(meRes.status, 500);

      const loginRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@marwar.test', password: 'StrongPass!123' }),
      });
      assert.equal(loginRes.status, 500);
      const loginBody = await loginRes.json();
      assert.equal(loginBody.token, undefined);
    } finally {
      process.env.ADMIN_JWT_SECRET = savedSecret;
    }
  });

  it('returns HTTP 409 without issuing a token on concurrent password change / tokenVersion conflict', async () => {
    const admin = await seedTestAdmin();
    const token = jwt.sign(
      { admin: { id: String(admin._id), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    const prevFindOneAndUpdate = Admin.findOneAndUpdate;
    Admin.findOneAndUpdate = async (filter, update, options) => {
      // Simulate another concurrent logout/password-change incrementing tokenVersion before update
      store.records.get(String(admin._id)).tokenVersion = 1;
      return prevFindOneAndUpdate(filter, update, options);
    };

    try {
      const res = await fetch(`${baseUrl}/api/v1/admin/auth/change-password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword: 'StrongPass!123', newPassword: 'NewStrong!456' }),
      });

      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.token, undefined);
    } finally {
      Admin.findOneAndUpdate = prevFindOneAndUpdate;
    }
  });

  it('returns HTTP 429 after exceeding login rate limit', async () => {
    await seedTestAdmin();

    let hitRateLimit = false;
    for (let i = 0; i < 15; i += 1) {
      const res = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@marwar.test', password: 'WrongPassword!1' }),
      });
      if (res.status === 429) {
        hitRateLimit = true;
        break;
      }
    }

    assert.equal(hitRateLimit, true);
  });
});
