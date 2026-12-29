const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const Role = require('../models/role');
const AuditLog = require('../models/auditLog');
const Product = require('../models/product');
const Category = require('../models/category');
const Coupon = require('../models/coupon');
const ShippingRule = require('../models/shippingRule');
const Size = require('../models/size');
const { PERMISSION_KEYS } = require('../config/permissions');
const {
  sanitizeAuditSnapshot,
  recordMandatoryAudit,
  recordTelemetryAudit,
} = require('../services/auditLogService');
const adminAuthRoutes = require('../routes/adminAuthRoutes');
const { roleRouter, accountRouter } = require('../routes/adminRbacRoutes');
const adminAuditLogRoutes = require('../routes/adminAuditLogRoutes');
const productRoutes = require('../routes/productRoutes');
const categoryRoutes = require('../routes/categoryRoutes');
const couponRoutes = require('../routes/couponRoutes');
const shippingRoutes = require('../routes/shippingRoutes');
const sizeRoutes = require('../routes/sizeRoutes');

describe('Admin Audit Logs (Model, Privacy, RBAC, Query & Lifecycle Integration)', () => {
  const admins = new Map();
  const roles = new Map();
  const auditLogs = [];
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
  const origRoleFindByIdAndDelete = Role.findByIdAndDelete;
  const origAuditCreate = AuditLog.create;
  const origAuditFind = AuditLog.find;
  const origAuditFindById = AuditLog.findById;
  const origAuditCountDocuments = AuditLog.countDocuments;

  const origAdminSecret = process.env.ADMIN_JWT_SECRET;

  const signAdminJwt = (adminDoc) =>
    jwt.sign(
      {
        admin: {
          id: String(adminDoc._id),
          tokenVersion: adminDoc.tokenVersion,
        },
        tokenType: 'admin',
      },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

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

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'audit-log-test-secret';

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

    Admin.find = () => ({ populate: async () => [] });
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
    Role.findByIdAndDelete = async (id) => {
      const existing = roles.get(String(id)) || null;
      if (existing) roles.delete(String(id));
      return existing;
    };

    const matchesAuditFilter = (doc, filter = {}) => {
      if (filter.actorId && String(doc.actorId) !== String(filter.actorId)) return false;
      if (filter.action && doc.action !== filter.action) return false;
      if (filter.entityType && doc.entityType !== filter.entityType) return false;
      if (filter.outcome && doc.outcome !== filter.outcome) return false;
      if (filter.createdAt) {
        const ts = new Date(doc.createdAt).getTime();
        if (filter.createdAt.$gte && ts < new Date(filter.createdAt.$gte).getTime()) return false;
        if (filter.createdAt.$lte && ts > new Date(filter.createdAt.$lte).getTime()) return false;
      }
      if (Array.isArray(filter.$or)) {
        const matched = filter.$or.some((clause) => {
          const [key, regex] = Object.entries(clause)[0];
          return regex.test(String(doc[key] || ''));
        });
        if (!matched) return false;
      }
      return true;
    };

    AuditLog.create = async (data) => {
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        ...data,
      };
      auditLogs.push(doc);
      return doc;
    };

    AuditLog.find = (filter = {}) => {
      let sortSpec = { createdAt: -1 };
      let skipCount = 0;
      let limitCount = 20;

      const chain = {
        sort: (spec) => {
          sortSpec = spec;
          return chain;
        },
        skip: (n) => {
          skipCount = n;
          return chain;
        },
        limit: async (n) => {
          limitCount = n;
          const [sortField, sortDir] = Object.entries(sortSpec)[0] || ['createdAt', -1];
          const filtered = auditLogs.filter((d) => matchesAuditFilter(d, filter));
          filtered.sort((a, b) => {
            const av = sortField === 'createdAt' ? new Date(a.createdAt).getTime() : String(a[sortField] || '');
            const bv = sortField === 'createdAt' ? new Date(b.createdAt).getTime() : String(b[sortField] || '');
            if (av < bv) return -1 * sortDir;
            if (av > bv) return 1 * sortDir;
            return 0;
          });
          return filtered.slice(skipCount, skipCount + limitCount);
        },
      };
      return chain;
    };

    AuditLog.countDocuments = async (filter = {}) =>
      auditLogs.filter((d) => matchesAuditFilter(d, filter)).length;

    AuditLog.findById = async (id) =>
      auditLogs.find((d) => String(d._id) === String(id)) || null;

    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.requestId = 'req-audit-test-123';
      next();
    });
    app.use('/api/v1/admin/auth', adminAuthRoutes);
    app.use('/api/v1/admin/roles', roleRouter);
    app.use('/api/v1/admin/accounts', accountRouter);
    app.use('/api/v1/admin/audit-logs', adminAuditLogRoutes);
    app.use('/products', productRoutes);
    app.use('/api/v1/categories', categoryRoutes);
    app.use('/api/v1/coupon', couponRoutes);
    app.use('/api/v1/shipping', shippingRoutes);
    app.use('/api/v1/size', sizeRoutes);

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
    Role.findByIdAndDelete = origRoleFindByIdAndDelete;
    AuditLog.create = origAuditCreate;
    AuditLog.find = origAuditFind;
    AuditLog.findById = origAuditFindById;
    AuditLog.countDocuments = origAuditCountDocuments;

    if (origAdminSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = origAdminSecret;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    admins.clear();
    roles.clear();
    auditLogs.length = 0;
  });

  it('registers auditLogs.view permission and defines expected AuditLog schema indexes', () => {
    assert.ok(PERMISSION_KEYS.includes('auditLogs.view'));
    const indexes = AuditLog.schema.indexes();
    assert.ok(indexes.length >= 5, 'Expected targeted AuditLog indexes');
    assert.equal(AuditLog.collection.collectionName, 'audit_logs');
  });

  it('redacts sensitive fields and allowlists snapshot fields', () => {
    const adminSnapshot = sanitizeAuditSnapshot('Admin', {
      _id: '507f1f77bcf86cd799439011',
      name: 'Staff User',
      email: 'staff@marwar.test',
      password: '$2b$10$hashedpassword',
      tokenVersion: 4,
      isSuperadmin: false,
      isActive: true,
      secretToken: 'raw-jwt',
    });

    assert.equal(adminSnapshot.name, 'Staff User');
    assert.equal(adminSnapshot.password, undefined);
    assert.equal(adminSnapshot.tokenVersion, undefined);
    assert.equal(adminSnapshot.secretToken, undefined);

    const genericRedacted = sanitizeAuditSnapshot('Custom', {
      note: 'safe',
      password: 'plain',
      apiKey: 'secret-key',
      nested: { refreshToken: 'abc' },
    });
    assert.equal(genericRedacted.note, 'safe');
    assert.equal(genericRedacted.password, '[REDACTED]');
    assert.equal(genericRedacted.apiKey, '[REDACTED]');
    assert.equal(genericRedacted.nested.refreshToken, '[REDACTED]');
  });

  it('distinguishes mandatory audit failures from best-effort telemetry failures', async () => {
    const savedCreate = AuditLog.create;
    AuditLog.create = async () => {
      throw new Error('DB write failed');
    };

    try {
      await assert.rejects(
        () =>
          recordMandatoryAudit({
            action: 'role.created',
            entityType: 'Role',
            outcome: 'success',
          }),
        /DB write failed/
      );

      const telemetryResult = await recordTelemetryAudit({
        action: 'admin.login.failed',
        entityType: 'Admin',
        outcome: 'failure',
      });
      assert.equal(telemetryResult, null);
    } finally {
      AuditLog.create = savedCreate;
    }
  });

  it('records login success/failure, role creation, and blocks unauthorized/mutation access to audit logs', async () => {
    const superHash = await bcrypt.hash('SuperPass!123', 10);
    const superId = new mongoose.Types.ObjectId();
    const superDoc = {
      _id: superId,
      name: 'Super User',
      email: 'super@audit.test',
      password: superHash,
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(superId), superDoc);

    const noAuditRoleId = new mongoose.Types.ObjectId();
    roles.set(String(noAuditRoleId), {
      _id: noAuditRoleId,
      name: 'Catalog Only',
      permissions: ['products.view'],
      isActive: true,
    });
    const noAuditStaffId = new mongoose.Types.ObjectId();
    const noAuditStaff = {
      _id: noAuditStaffId,
      name: 'Catalog Staff',
      email: 'cat@audit.test',
      isSuperadmin: false,
      role: noAuditRoleId,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(noAuditStaffId), noAuditStaff);

    const auditViewerRoleId = new mongoose.Types.ObjectId();
    roles.set(String(auditViewerRoleId), {
      _id: auditViewerRoleId,
      name: 'Auditor',
      permissions: ['auditLogs.view'],
      isActive: true,
    });
    const auditorId = new mongoose.Types.ObjectId();
    const auditorDoc = {
      _id: auditorId,
      name: 'Auditor Staff',
      email: 'auditor@audit.test',
      isSuperadmin: false,
      role: auditViewerRoleId,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(auditorId), auditorDoc);

    // 1. Failed login records telemetry without leaking password
    const badLogin = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@audit.test', password: 'WrongPassword!1' }),
    });
    assert.equal(badLogin.status, 400);

    // 2. Successful login records telemetry
    const goodLogin = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@audit.test', password: 'SuperPass!123' }),
    });
    assert.equal(goodLogin.status, 200);
    const { token: superToken } = await goodLogin.json();

    // 3. Create Role records mandatory audit event
    const createRoleRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        name: 'Support Role',
        description: 'Support team',
        permissions: ['reviews.view'],
      }),
    });
    assert.equal(createRoleRes.status, 201);

    // 4. Unauthenticated -> 401; Staff without auditLogs.view -> 403
    assert.equal((await fetch(`${baseUrl}/api/v1/admin/audit-logs`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
          headers: { Authorization: `Bearer ${signAdminJwt(noAuditStaff)}` },
        })
      ).status,
      403
    );

    // 5. Staff with auditLogs.view & Superadmin -> 200
    const auditorRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${signAdminJwt(auditorDoc)}` },
    });
    assert.equal(auditorRes.status, 200);
    const auditorBody = await auditorRes.json();
    assert.equal(auditorBody.logs.length, 3);
    assert.equal(auditorBody.pagination.total, 3);
    assert.equal(
      JSON.stringify(auditorBody).includes('WrongPassword!1') ||
        JSON.stringify(auditorBody).includes('SuperPass!123'),
      false
    );

    // 6. Filtering, sorting, pagination & validation
    const filteredRes = await fetch(
      `${baseUrl}/api/v1/admin/audit-logs?action=role.created&outcome=success&page=1&limit=10`,
      { headers: { Authorization: `Bearer ${superToken}` } }
    );
    assert.equal(filteredRes.status, 200);
    const filteredBody = await filteredRes.json();
    assert.equal(filteredBody.logs.length, 1);
    assert.equal(filteredBody.logs[0].requestId, 'req-audit-test-123');

    // Single-event details + malformed ID + missing ID
    const detailRes = await fetch(
      `${baseUrl}/api/v1/admin/audit-logs/${filteredBody.logs[0]._id}`,
      { headers: { Authorization: `Bearer ${superToken}` } }
    );
    assert.equal(detailRes.status, 200);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/audit-logs/bad-id`, {
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/audit-logs/${new mongoose.Types.ObjectId()}`, {
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      404
    );

    // Reject unsupported sortBy, limit > 100, invalid outcome
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/audit-logs?sortBy=password`, {
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/audit-logs?limit=500`, {
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/audit-logs?outcome=unknown`, {
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      400
    );

    // 7. No mutation endpoints exposed on /api/v1/admin/audit-logs
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      const mutRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ action: 'tampered' }),
      });
      assert.equal(mutRes.status, 404);
    }
  });

  it('enforces delegated authority ceiling on auditLogs.view', async () => {
    const roleManagerId = new mongoose.Types.ObjectId();
    roles.set(String(roleManagerId), {
      _id: roleManagerId,
      name: 'Delegated Role Mgr',
      permissions: ['roles.view', 'roles.create', 'roles.manage', 'products.view'],
      isActive: true,
    });
    const managerId = new mongoose.Types.ObjectId();
    const managerDoc = {
      _id: managerId,
      name: 'Manager Without Audit',
      email: 'mgr@audit.test',
      isSuperadmin: false,
      role: roleManagerId,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(managerId), managerDoc);

    const res = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${signAdminJwt(managerDoc)}`,
      },
      body: JSON.stringify({
        name: 'Escalated Auditor Role',
        permissions: ['products.view', 'auditLogs.view'],
      }),
    });
    assert.equal(res.status, 403);
  });

  it('records telemetry audit events for Product, Category, Coupon, Shipping Rule, and Size mutations', async () => {
    const superId = new mongoose.Types.ObjectId();
    const superDoc = {
      _id: superId,
      name: 'Catalog Auditor',
      email: 'catalog@audit.test',
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(superId), superDoc);
    const superToken = signAdminJwt(superDoc);

    const origProductFindById = Product.findById;
    const origProductDelete = Product.findByIdAndDelete;
    const origCategoryFindById = Category.findById;
    const origCategoryExists = Category.exists;
    const origProductExists = Product.exists;
    const origCategoryDelete = Category.findByIdAndDelete;
    const origCouponDelete = Coupon.findByIdAndDelete;
    const origShippingDelete = ShippingRule.findByIdAndDelete;
    const origSizeFindOne = Size.findOne;
    const origSizeSave = Size.prototype.save;

    const targetId = new mongoose.Types.ObjectId().toString();

    try {
      Product.findById = async () => ({
        _id: targetId,
        featuredImage: null,
        galleryImages: [],
        variants: [],
      });
      Product.findByIdAndDelete = async () => ({
        _id: targetId,
        featuredImage: null,
        galleryImages: [],
        variants: [],
      });
      Category.findById = () => ({ lean: async () => ({ _id: targetId, name: 'Audit Category', status: 'trashed', image: '' }) });
      Category.exists = async () => null;
      Product.exists = async () => null;
      Category.findByIdAndDelete = async () => ({ _id: targetId, image: '' });
      Coupon.findByIdAndDelete = async () => ({ _id: targetId });
      ShippingRule.findByIdAndDelete = async () => ({ _id: targetId });
      Size.findOne = async () => null;
      Size.prototype.save = async function saveStub() {
        return this;
      };

      const calls = [
        ['DELETE', `/products/${targetId}`, 'product.deleted', 'Product', targetId],
        ['DELETE', `/api/v1/categories/${targetId}`, 'category.deleted', 'Category', targetId, { confirmName: 'Audit Category' }],
        ['DELETE', `/api/v1/coupon/${targetId}`, 'coupon.deleted', 'Coupon', targetId],
        ['DELETE', `/api/v1/shipping/${targetId}`, 'shipping_rule.deleted', 'ShippingRule', targetId],
        ['POST', '/api/v1/size', 'size.created', 'Size', null, { sizeName: 'M', description: 'Medium' }],
      ];

      for (const [method, endpoint, expectedAction, expectedEntity, expectedId, body] of calls) {
        const res = await fetch(`${baseUrl}${endpoint}`, {
          method,
          headers: {
            Authorization: `Bearer ${superToken}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        assert.ok(
          res.status >= 200 && res.status < 300,
          `${method} ${endpoint} returned ${res.status}`
        );

        const match = auditLogs.find((log) => log.action === expectedAction);
        assert.ok(match, `Expected audit log for ${expectedAction}`);
        assert.equal(String(match.actorId), String(superId));
        assert.equal(match.actorEmail, 'catalog@audit.test');
        assert.equal(match.entityType, expectedEntity);
        assert.equal(match.entityId, expectedId);
        assert.equal(match.outcome, 'success');
        assert.equal(match.severity, 'telemetry');
      }
    } finally {
      Product.findById = origProductFindById;
      Product.findByIdAndDelete = origProductDelete;
      Category.findById = origCategoryFindById;
      Category.exists = origCategoryExists;
      Product.exists = origProductExists;
      Category.findByIdAndDelete = origCategoryDelete;
      Coupon.findByIdAndDelete = origCouponDelete;
      ShippingRule.findByIdAndDelete = origShippingDelete;
      Size.findOne = origSizeFindOne;
      Size.prototype.save = origSizeSave;
    }
  });
});
