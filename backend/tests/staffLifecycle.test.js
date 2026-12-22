const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const Role = require('../models/role');
const adminAuthRoutes = require('../routes/adminAuthRoutes');
const { accountRouter } = require('../routes/adminRbacRoutes');

describe('Phase 4B: Staff Account Lifecycle (Password Reset & Safe Deletion)', () => {
  const admins = new Map();
  const roles = new Map();
  let server;
  let baseUrl;

  const origAdminFindById = Admin.findById;
  const origAdminFindOne = Admin.findOne;
  const origAdminFind = Admin.find;
  const origAdminFindOneAndUpdate = Admin.findOneAndUpdate;
  const origAdminFindOneAndDelete = Admin.findOneAndDelete;
  const origAdminExists = Admin.exists;
  const origRoleExists = Role.exists;

  const origAdminSecret = process.env.ADMIN_JWT_SECRET;
  const origCustomerSecret = process.env.JWT_SECRET;

  const wrapAdmin = (data, includePassword = false) => {
    const doc = {
      ...data,
      permissionOverrides: {
        grant: [...(data.permissionOverrides?.grant || [])],
        deny: [...(data.permissionOverrides?.deny || [])],
      },
      save: async () => {
        const current = admins.get(String(doc._id)) || {};
        admins.set(String(doc._id), {
          ...current,
          ...doc,
          password: doc.password !== undefined ? doc.password : current.password,
          updatedAt: new Date(),
        });
        return doc;
      },
    };
    if (!includePassword) {
      delete doc.password;
    }
    return doc;
  };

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

  const signCustomerJwt = () =>
    jwt.sign({ user: { id: new mongoose.Types.ObjectId().toString() } }, process.env.JWT_SECRET, {
      expiresIn: '1h',
    });

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-lifecycle';
    process.env.JWT_SECRET = 'test-customer-secret-lifecycle';

    Admin.findById = (id) => {
      const makeResult = (includePassword = false) => {
        const raw = admins.get(String(id));
        if (!raw) return null;
        const wrapped = wrapAdmin(raw, includePassword);
        if (raw.role && roles.has(String(raw.role))) {
          wrapped.role = { ...roles.get(String(raw.role)) };
        }
        return wrapped;
      };
      return {
        select: async (fields) => makeResult(String(fields).includes('+password')),
        populate: async () => makeResult(false),
        then: (resolve, reject) => Promise.resolve(makeResult(false)).then(resolve, reject),
      };
    };

    Admin.findOne = (query = {}) => {
      const exec = (includePassword = false) => {
        for (const raw of admins.values()) {
          if (query.email !== undefined && raw.email !== query.email) continue;
          return wrapAdmin(raw, includePassword);
        }
        return null;
      };
      return {
        select: async (fields) => exec(String(fields).includes('+password')),
        then: (resolve, reject) => Promise.resolve(exec(false)).then(resolve, reject),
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

    Admin.findOneAndUpdate = async (filter, update) => {
      const raw = admins.get(String(filter._id));
      if (!raw) return null;
      if (filter.isSuperadmin?.$ne === true && raw.isSuperadmin === true) return null;
      if (filter.__v !== undefined && raw.__v !== filter.__v) return null;
      if (filter.tokenVersion !== undefined && raw.tokenVersion !== filter.tokenVersion) return null;

      const next = { ...raw, ...(update.$set || {}) };
      if (update.$inc) {
        for (const [key, delta] of Object.entries(update.$inc)) {
          next[key] = (next[key] || 0) + delta;
        }
      }
      next.updatedAt = new Date();
      admins.set(String(next._id), next);
      return wrapAdmin(next, false);
    };

    Admin.findOneAndDelete = async (filter) => {
      const raw = admins.get(String(filter._id));
      if (!raw) return null;
      if (filter.isSuperadmin?.$ne === true && raw.isSuperadmin === true) return null;
      admins.delete(String(filter._id));
      return wrapAdmin(raw, false);
    };

    Admin.exists = async (query = {}) => {
      for (const raw of admins.values()) {
        if (query._id?.$ne && String(raw._id) === String(query._id.$ne)) continue;
        if (Array.isArray(query.$or)) {
          const matched = query.$or.some((clause) => {
            if (clause.createdBy !== undefined) return String(raw.createdBy) === String(clause.createdBy);
            if (clause.updatedBy !== undefined) return String(raw.updatedBy) === String(clause.updatedBy);
            return false;
          });
          if (matched) return { _id: raw._id };
        }
      }
      return null;
    };

    Role.exists = async (query = {}) => {
      for (const raw of roles.values()) {
        if (Array.isArray(query.$or)) {
          const matched = query.$or.some((clause) => {
            if (clause.createdBy !== undefined) return String(raw.createdBy) === String(clause.createdBy);
            if (clause.updatedBy !== undefined) return String(raw.updatedBy) === String(clause.updatedBy);
            return false;
          });
          if (matched) return { _id: raw._id };
        }
      }
      return null;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin/auth', adminAuthRoutes);
    app.use('/api/v1/admin/accounts', accountRouter);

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
    Admin.findOneAndUpdate = origAdminFindOneAndUpdate;
    Admin.findOneAndDelete = origAdminFindOneAndDelete;
    Admin.exists = origAdminExists;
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

  const seedActorSet = async () => {
    const superHash = await bcrypt.hash('SuperPass!123', 10);
    const staffHash = await bcrypt.hash('OldStaff!123', 10);
    const otherSuperHash = await bcrypt.hash('OtherSuper!123', 10);

    const delegateRoleId = new mongoose.Types.ObjectId();
    roles.set(String(delegateRoleId), {
      _id: delegateRoleId,
      name: 'Delegated Staff Manager',
      permissions: ['admins.view', 'admins.create', 'admins.manage'],
      isActive: true,
    });

    const superId = new mongoose.Types.ObjectId();
    const superDoc = {
      _id: superId,
      name: 'Main Superadmin',
      email: 'super@marwar.test',
      password: superHash,
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(superId), superDoc);

    const otherSuperId = new mongoose.Types.ObjectId();
    const otherSuperDoc = {
      _id: otherSuperId,
      name: 'Second Superadmin',
      email: 'super2@marwar.test',
      password: otherSuperHash,
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(otherSuperId), otherSuperDoc);

    const delegateId = new mongoose.Types.ObjectId();
    const delegateDoc = {
      _id: delegateId,
      name: 'Delegated Manager',
      email: 'delegate@marwar.test',
      password: staffHash,
      isSuperadmin: false,
      role: delegateRoleId,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(delegateId), delegateDoc);

    const targetId = new mongoose.Types.ObjectId();
    const targetDoc = {
      _id: targetId,
      name: 'Target Staff',
      email: 'target@marwar.test',
      password: staffHash,
      isSuperadmin: false,
      role: null,
      isActive: true,
      tokenVersion: 0,
      __v: 0,
    };
    admins.set(String(targetId), targetDoc);

    return { superDoc, otherSuperDoc, delegateDoc, targetDoc };
  };

  it('enforces Superadmin-only staff password reset, invalidates sessions, and protects self/Superadmin', async () => {
    const { superDoc, otherSuperDoc, delegateDoc, targetDoc } = await seedActorSet();
    const superToken = signAdminJwt(superDoc);
    const delegateToken = signAdminJwt(delegateDoc);
    const targetOldToken = signAdminJwt(targetDoc);

    // Unauthenticated -> 401
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}/password`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ newPassword: 'NewStaff!123', __v: 0 }),
        })
      ).status,
      401
    );

    // Customer JWT -> 401
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${signCustomerJwt()}`,
          },
          body: JSON.stringify({ newPassword: 'NewStaff!123', __v: 0 }),
        })
      ).status,
      401
    );

    // Delegated Admin with admins.manage -> 403 (Superadmin-only)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${delegateToken}`,
          },
          body: JSON.stringify({ newPassword: 'NewStaff!123', __v: 0 }),
        })
      ).status,
      403
    );

    // Weak password -> 400
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${superToken}`,
          },
          body: JSON.stringify({ newPassword: 'weak', __v: 0 }),
        })
      ).status,
      400
    );

    // Nonexistent target -> 404
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${new mongoose.Types.ObjectId()}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${superToken}`,
          },
          body: JSON.stringify({ newPassword: 'NewStaff!123', __v: 0 }),
        })
      ).status,
      404
    );

    // Self-reset and protected Superadmin target -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${superDoc._id}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${superToken}`,
          },
          body: JSON.stringify({ newPassword: 'NewStaff!123', __v: 0 }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${otherSuperDoc._id}/password`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${superToken}`,
          },
          body: JSON.stringify({ newPassword: 'NewStaff!123', __v: 0 }),
        })
      ).status,
      403
    );

    // Superadmin resets target staff password -> 200
    const resetRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}/password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superToken}`,
      },
      body: JSON.stringify({
        newPassword: 'NewStaff!456',
        __v: 0,
        isSuperadmin: true,
        name: 'Tampered',
      }),
    });
    assert.equal(resetRes.status, 200);
    const resetBody = await resetRes.json();
    assert.equal(resetBody.admin.password, undefined);
    assert.equal(resetBody.admin.tokenVersion, undefined);
    assert.equal(resetBody.admin.name, 'Target Staff');
    assert.equal(resetBody.admin.isSuperadmin, false);

    // Target's old token is invalidated -> 401
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
          headers: { Authorization: `Bearer ${targetOldToken}` },
        })
      ).status,
      401
    );

    // Target's old password no longer authenticates -> 400
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'target@marwar.test', password: 'OldStaff!123' }),
        })
      ).status,
      400
    );

    // Target's new password authenticates -> 200
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'target@marwar.test', password: 'NewStaff!456' }),
        })
      ).status,
      200
    );
  });

  it('enforces safe staff deletion, blocks audit-referenced accounts, self/Superadmin, and invalidates deleted account', async () => {
    const { superDoc, otherSuperDoc, delegateDoc, targetDoc } = await seedActorSet();
    const superToken = signAdminJwt(superDoc);
    const delegateToken = signAdminJwt(delegateDoc);
    const targetToken = signAdminJwt(targetDoc);

    // Unauthenticated -> 401
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}`, { method: 'DELETE' })).status,
      401
    );

    // Delegated Admin -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${delegateToken}` },
        })
      ).status,
      403
    );

    // Self-delete & Superadmin delete -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${superDoc._id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${otherSuperDoc._id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      403
    );

    // Missing target -> 404
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${new mongoose.Types.ObjectId()}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      404
    );

    // Account with audit reference in Role.createdBy -> 409
    const referencedRoleId = new mongoose.Types.ObjectId();
    roles.set(String(referencedRoleId), {
      _id: referencedRoleId,
      name: 'Audited Role',
      permissions: ['products.view'],
      isActive: true,
      createdBy: delegateDoc._id,
    });
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/accounts/${delegateDoc._id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${superToken}` },
        })
      ).status,
      409
    );

    // Eligible unreferenced staff account -> 200
    const deleteRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${targetDoc._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(deleteRes.status, 200);

    // Deleted account cannot authenticate or use prior token
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
          headers: { Authorization: `Bearer ${targetToken}` },
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'target@marwar.test', password: 'OldStaff!123' }),
        })
      ).status,
      400
    );
  });
});
