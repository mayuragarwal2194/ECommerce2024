const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const Role = require('../models/role');
const { PERMISSION_KEYS } = require('../config/permissions');
const {
  hasPermission,
  resolveEffectivePermissions,
  validatePermissionOverrides,
} = require('../utils/adminPermissions');
const {
  adminAuthMiddleware,
  requireSuperadmin,
  requirePermission,
} = require('../middleware/adminAuthMiddleware');
const {
  roleRouter,
  accountRouter,
  permissionRouter,
} = require('../routes/adminRbacRoutes');
const adminAuthRoutes = require('../routes/adminAuthRoutes');

/**
 * Isolated in-memory stores for Admin and Role with Mongoose-like
 * populate('role'), sort(), exists(), findOneAndUpdate(), etc.
 */
const createInMemoryRbacStores = () => {
  const admins = new Map();
  const roles = new Map();

  const wrapRole = (data) => ({
    ...data,
    permissions: [...(data.permissions || [])],
  });

  const wrapAdmin = (data, populateRole = false) => {
    const plain = {
      ...data,
      permissionOverrides: {
        grant: [...(data.permissionOverrides?.grant || [])],
        deny: [...(data.permissionOverrides?.deny || [])],
      },
    };
    if (populateRole && plain.role) {
      const roleDoc = roles.get(String(plain.role));
      plain.role = roleDoc ? wrapRole(roleDoc) : null;
    }
    return plain;
  };

  const makeAdminQuery = (execFn) => {
    let shouldPopulate = false;
    const thenable = {
      populate: (field) => {
        if (field === 'role') shouldPopulate = true;
        return thenable;
      },
      select: () => thenable,
      then: (resolve, reject) => execFn(shouldPopulate).then(resolve, reject),
    };
    return thenable;
  };

  const makeAdminListQuery = (execFn) => {
    let shouldPopulate = false;
    const thenable = {
      populate: (field) => {
        if (field === 'role') shouldPopulate = true;
        return thenable;
      },
      then: (resolve, reject) => execFn(shouldPopulate).then(resolve, reject),
    };
    return thenable;
  };

  return {
    admins,
    roles,
    clear: () => {
      admins.clear();
      roles.clear();
    },
    insertAdmin: (data) => {
      const _id = data._id || new mongoose.Types.ObjectId();
      const doc = {
        _id,
        name: String(data.name).trim(),
        email: String(data.email).trim().toLowerCase(),
        password: data.password,
        isSuperadmin: data.isSuperadmin ?? false,
        role: data.role ?? null,
        permissionOverrides: {
          grant: [...(data.permissionOverrides?.grant || [])],
          deny: [...(data.permissionOverrides?.deny || [])],
        },
        isActive: data.isActive ?? true,
        tokenVersion: data.tokenVersion ?? 0,
        lastLoginAt: data.lastLoginAt ?? null,
        createdBy: data.createdBy ?? null,
        updatedBy: data.updatedBy ?? null,
        __v: data.__v ?? 0,
        createdAt: data.createdAt ?? new Date(),
        updatedAt: data.updatedAt ?? new Date(),
      };
      admins.set(String(_id), doc);
      return doc;
    },
    insertRole: (data) => {
      const _id = data._id || new mongoose.Types.ObjectId();
      const name = String(data.name).trim();
      const doc = {
        _id,
        name,
        normalizedName: data.normalizedName || name.toLowerCase(),
        description: data.description || '',
        permissions: Array.from(new Set(data.permissions || [])),
        isActive: data.isActive ?? true,
        createdBy: data.createdBy ?? null,
        updatedBy: data.updatedBy ?? null,
        __v: data.__v ?? 0,
        createdAt: data.createdAt ?? new Date(),
        updatedAt: data.updatedAt ?? new Date(),
      };
      roles.set(String(_id), doc);
      return doc;
    },
    adminMethods: {
      find: () =>
        makeAdminListQuery(async (populateRole) =>
          Array.from(admins.values()).map((d) => wrapAdmin(d, populateRole))
        ),
      findById: (id) =>
        makeAdminQuery(async (populateRole) => {
          const doc = admins.get(String(id));
          return doc ? wrapAdmin(doc, populateRole) : null;
        }),
      findOne: (filter) =>
        makeAdminQuery(async (populateRole) => {
          for (const doc of admins.values()) {
            if (filter.email !== undefined && doc.email !== filter.email) continue;
            if (filter._id?.$ne !== undefined && String(doc._id) === String(filter._id.$ne)) continue;
            return wrapAdmin(doc, populateRole);
          }
          return null;
        }),
      create: async (data) => {
        const doc = {
          _id: new mongoose.Types.ObjectId(),
          name: data.name,
          email: data.email,
          password: data.password,
          isSuperadmin: data.isSuperadmin ?? false,
          role: data.role ?? null,
          permissionOverrides: {
            grant: [...(data.permissionOverrides?.grant || [])],
            deny: [...(data.permissionOverrides?.deny || [])],
          },
          isActive: data.isActive ?? true,
          tokenVersion: 0,
          lastLoginAt: null,
          createdBy: data.createdBy ?? null,
          updatedBy: data.updatedBy ?? null,
          __v: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        admins.set(String(doc._id), doc);
        return wrapAdmin(doc, false);
      },
      findOneAndUpdate: (filter, update) =>
        makeAdminQuery(async (populateRole) => {
          const doc = admins.get(String(filter._id));
          if (!doc) return null;
          if (filter.isSuperadmin?.$ne === true && doc.isSuperadmin === true) return null;
          if (filter.__v !== undefined && doc.__v !== filter.__v) return null;
          if (update.$set) {
            Object.assign(doc, update.$set);
          }
          if (update.$inc) {
            for (const [k, v] of Object.entries(update.$inc)) {
              doc[k] = (doc[k] || 0) + v;
            }
          }
          doc.updatedAt = new Date();
          admins.set(String(doc._id), doc);
          return wrapAdmin(doc, populateRole);
        }),
      exists: async (filter) => {
        for (const doc of admins.values()) {
          if (filter.role !== undefined && String(doc.role) === String(filter.role)) {
            return { _id: doc._id };
          }
        }
        return null;
      },
    },
    roleMethods: {
      find: () => ({
        sort: async () => Array.from(roles.values()).map(wrapRole),
      }),
      findById: async (id) => {
        const doc = roles.get(String(id));
        return doc ? wrapRole(doc) : null;
      },
      findOne: async (filter) => {
        for (const doc of roles.values()) {
          if (filter.normalizedName !== undefined && doc.normalizedName !== filter.normalizedName) {
            continue;
          }
          if (filter._id?.$ne !== undefined && String(doc._id) === String(filter._id.$ne)) {
            continue;
          }
          return wrapRole(doc);
        }
        return null;
      },
      create: async (data) => {
        const roleDoc = new Role(data);
        const err = roleDoc.validateSync();
        if (err) throw err;
        const stored = {
          _id: roleDoc._id,
          name: roleDoc.name,
          normalizedName: roleDoc.normalizedName,
          description: roleDoc.description,
          permissions: [...roleDoc.permissions],
          isActive: roleDoc.isActive,
          createdBy: roleDoc.createdBy,
          updatedBy: roleDoc.updatedBy,
          __v: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        roles.set(String(stored._id), stored);
        return wrapRole(stored);
      },
      findOneAndUpdate: async (filter, update) => {
        const doc = roles.get(String(filter._id));
        if (!doc) return null;
        if (filter.__v !== undefined && doc.__v !== filter.__v) return null;
        if (update.$set) {
          Object.assign(doc, update.$set);
        }
        if (update.$inc) {
          for (const [k, v] of Object.entries(update.$inc)) {
            doc[k] = (doc[k] || 0) + v;
          }
        }
        doc.updatedAt = new Date();
        roles.set(String(doc._id), doc);
        return wrapRole(doc);
      },
      findByIdAndDelete: async (id) => {
        const doc = roles.get(String(id));
        if (!doc) return null;
        roles.delete(String(id));
        return wrapRole(doc);
      },
    },
  };
};

describe('Permission Resolution Engine & Role Model', () => {
  it('enforces exact precedence: inactive/missing -> Superadmin -> Deny -> Grant -> Active Role -> Default Deny', () => {
    assert.equal(hasPermission(null, 'reviews.view'), false);
    assert.deepEqual(resolveEffectivePermissions(null), []);

    assert.equal(
      hasPermission({ isActive: false, isSuperadmin: true }, 'reviews.view'),
      false
    );

    const superadmin = { isActive: true, isSuperadmin: true };
    assert.deepEqual(resolveEffectivePermissions(superadmin), [...PERMISSION_KEYS]);
    assert.equal(hasPermission(superadmin, 'unknown.perm'), false);

    const adminWithOverrides = {
      isActive: true,
      isSuperadmin: false,
      role: {
        isActive: true,
        permissions: ['reviews.view', 'reviews.approve'],
      },
      permissionOverrides: {
        grant: ['reviews.reject', 'reviews.approve'],
        deny: ['reviews.approve'],
      },
    };

    // Deny overrides both Grant and Role
    assert.equal(hasPermission(adminWithOverrides, 'reviews.approve'), false);
    // Grant overrides missing Role permission
    assert.equal(hasPermission(adminWithOverrides, 'reviews.reject'), true);
    // Active Role grants assigned permission
    assert.equal(hasPermission(adminWithOverrides, 'reviews.view'), true);
    // Default deny
    assert.equal(hasPermission(adminWithOverrides, 'reviews.delete'), false);
    // Unknown permission rejected
    assert.equal(hasPermission(adminWithOverrides, 'not.a.permission'), false);

    // Inactive role grants nothing
    const inactiveRoleAdmin = {
      isActive: true,
      isSuperadmin: false,
      role: { isActive: false, permissions: ['reviews.view'] },
      permissionOverrides: { grant: [], deny: [] },
    };
    assert.equal(hasPermission(inactiveRoleAdmin, 'reviews.view'), false);

    // Missing role grants nothing
    const noRoleAdmin = {
      isActive: true,
      isSuperadmin: false,
      role: null,
      permissionOverrides: { grant: [], deny: [] },
    };
    assert.equal(hasPermission(noRoleAdmin, 'reviews.view'), false);
  });

  it('validates permissionOverrides and rejects unknown or overlapping keys', () => {
    assert.equal(validatePermissionOverrides({ grant: ['unknown.key'], deny: [] }).valid, false);
    assert.equal(
      validatePermissionOverrides({ grant: ['reviews.view'], deny: ['reviews.view'] }).valid,
      false
    );
    const ok = validatePermissionOverrides({
      grant: ['reviews.view', 'reviews.view'],
      deny: ['reviews.delete'],
    });
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.overrides, {
      grant: ['reviews.view'],
      deny: ['reviews.delete'],
    });
  });

  it('Role schema normalizes name, deduplicates permissions, and rejects unknown permissions', () => {
    const validRole = new Role({
      name: '  Review Manager  ',
      permissions: ['reviews.view', 'reviews.view', 'reviews.approve'],
    });
    assert.equal(validRole.validateSync(), undefined);
    assert.equal(validRole.normalizedName, 'review manager');
    assert.deepEqual(validRole.permissions, ['reviews.view', 'reviews.approve']);

    const emptyRole = new Role({ name: 'Empty Role', permissions: [] });
    assert.equal(emptyRole.validateSync(), undefined);

    const badRole = new Role({ name: 'Bad Role', permissions: ['invented.perm'] });
    const err = badRole.validateSync();
    assert.ok(err.errors.permissions);
  });
});

describe('RBAC Role, Admin Management, Middleware & Permission Catalog APIs', () => {
  const stores = createInMemoryRbacStores();
  const origAdminSecret = process.env.ADMIN_JWT_SECRET;
  const origAdminMethods = {
    find: Admin.find,
    findById: Admin.findById,
    findOne: Admin.findOne,
    create: Admin.create,
    findOneAndUpdate: Admin.findOneAndUpdate,
    exists: Admin.exists,
  };
  const origRoleMethods = {
    find: Role.find,
    findById: Role.findById,
    findOne: Role.findOne,
    create: Role.create,
    findOneAndUpdate: Role.findOneAndUpdate,
    findByIdAndDelete: Role.findByIdAndDelete,
  };

  let server;
  let baseUrl;

  const signTokenFor = (adminDoc) =>
    jwt.sign(
      { admin: { id: String(adminDoc._id), tokenVersion: adminDoc.tokenVersion }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-rbac-admin-secret';
    Object.assign(Admin, stores.adminMethods);
    Object.assign(Role, stores.roleMethods);

    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin/auth', adminAuthRoutes);
    app.use('/api/v1/admin/roles', roleRouter);
    app.use('/api/v1/admin/accounts', accountRouter);
    app.use('/api/v1/admin/permissions', permissionRouter);

    // Sample protected endpoints for middleware verification
    app.get(
      '/api/v1/admin/test-perm',
      adminAuthMiddleware,
      requirePermission('reviews.approve'),
      (req, res) => res.status(200).json({ ok: true })
    );
    app.get(
      '/api/v1/admin/test-unknown-perm',
      adminAuthMiddleware,
      requirePermission('not.real'),
      (req, res) => res.status(200).json({ ok: true })
    );
    app.get(
      '/api/v1/admin/test-super',
      adminAuthMiddleware,
      requireSuperadmin,
      (req, res) => res.status(200).json({ ok: true })
    );

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    Object.assign(Admin, origAdminMethods);
    Object.assign(Role, origRoleMethods);
    process.env.ADMIN_JWT_SECRET = origAdminSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    stores.clear();
  });

  it('enforces Role CRUD, normalized uniqueness, unknown permission rejection, and assigned-role delete protection', async () => {
    const superadmin = stores.insertAdmin({
      name: 'Super',
      email: 'super@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const ordinaryAdmin = stores.insertAdmin({
      name: 'Ordinary',
      email: 'ordinary@marwar.test',
      password: 'hash',
      isSuperadmin: false,
    });

    const superToken = signTokenFor(superadmin);
    const ordToken = signTokenFor(ordinaryAdmin);

    // Unauthenticated rejected -> 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/admin/roles`);
    assert.equal(unauthRes.status, 401);

    // Ordinary admin rejected -> 403
    const ordRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      headers: { Authorization: `Bearer ${ordToken}` },
    });
    assert.equal(ordRes.status, 403);

    // Unknown permission rejected -> 400
    const badPermRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'Bad Role', permissions: ['hack.system'] }),
    });
    assert.equal(badPermRes.status, 400);

    // Create role -> 201
    const createRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        name: 'Review Manager',
        description: 'Moderates reviews',
        permissions: ['reviews.view', 'reviews.approve'],
      }),
    });
    assert.equal(createRes.status, 201);
    const { role } = await createRes.json();
    assert.equal(role.normalizedName, 'review manager');

    // Duplicate normalized name rejected -> 409
    const dupRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: '  review manager ', permissions: [] }),
    });
    assert.equal(dupRes.status, 409);

    // Update role -> 200
    const updateRes = await fetch(`${baseUrl}/api/v1/admin/roles/${role._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ permissions: ['reviews.view', 'reviews.reject'] }),
    });
    assert.equal(updateRes.status, 200);
    const updatedBody = await updateRes.json();
    assert.deepEqual(updatedBody.role.permissions, ['reviews.view', 'reviews.reject']);

    // Deactivate role with current __v -> 200
    const deactivateRes = await fetch(`${baseUrl}/api/v1/admin/roles/${role._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false, __v: updatedBody.role.__v }),
    });
    assert.equal(deactivateRes.status, 200);
    const deactivateBody = await deactivateRes.json();
    assert.equal(deactivateBody.role.isActive, false);
    assert.equal(deactivateBody.assignedAdminsAffected, false);

    // Assign role to ordinary admin -> delete blocked with 409
    stores.admins.get(String(ordinaryAdmin._id)).role = role._id;
    const delBlockedRes = await fetch(`${baseUrl}/api/v1/admin/roles/${role._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(delBlockedRes.status, 409);

    // Unassign role -> delete succeeds with 200
    stores.admins.get(String(ordinaryAdmin._id)).role = null;
    const delOkRes = await fetch(`${baseUrl}/api/v1/admin/roles/${role._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(delOkRes.status, 200);
  });

  it('enforces Admin management, password hashing, overrides, self-lock, Superadmin protection, and live middleware resolution', async () => {
    const superadmin = stores.insertAdmin({
      name: 'Super',
      email: 'super@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const superToken = signTokenFor(superadmin);

    const activeRole = stores.insertRole({
      name: 'Moderator',
      permissions: ['reviews.view', 'reviews.approve'],
      isActive: true,
    });
    const inactiveRole = stores.insertRole({
      name: 'Inactive Role',
      permissions: ['reviews.view'],
      isActive: false,
    });

    // Reject creating Superadmin via API -> 403
    const createSuperAttempt = await fetch(`${baseUrl}/api/v1/admin/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        name: 'Fake Super',
        email: 'fake@marwar.test',
        password: 'StrongPass!123',
        isSuperadmin: true,
      }),
    });
    assert.equal(createSuperAttempt.status, 403);

    // Reject inactive role on creation -> 400
    const badRoleCreate = await fetch(`${baseUrl}/api/v1/admin/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        name: 'Mod 1',
        email: 'mod1@marwar.test',
        password: 'StrongPass!123',
        roleId: String(inactiveRole._id),
      }),
    });
    assert.equal(badRoleCreate.status, 400);

    // Create ordinary Admin -> 201, hashed password, no sensitive fields returned
    const createRes = await fetch(`${baseUrl}/api/v1/admin/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        name: 'Mod One',
        email: 'MOD1@MARWAR.TEST',
        password: 'StrongPass!123',
        roleId: String(activeRole._id),
      }),
    });
    assert.equal(createRes.status, 201);
    const { admin: createdAdmin } = await createRes.json();
    assert.equal(createdAdmin.email, 'mod1@marwar.test');
    assert.equal(createdAdmin.isSuperadmin, false);
    assert.equal(createdAdmin.password, undefined);
    assert.equal(createdAdmin.tokenVersion, undefined);

    const storedCreated = stores.admins.get(String(createdAdmin.id));
    assert.notEqual(storedCreated.password, 'StrongPass!123');
    assert.equal(await bcrypt.compare('StrongPass!123', storedCreated.password), true);

    // Duplicate email rejected -> 409
    const dupEmailRes = await fetch(`${baseUrl}/api/v1/admin/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        name: 'Mod Dup',
        email: 'mod1@marwar.test',
        password: 'StrongPass!123',
      }),
    });
    assert.equal(dupEmailRes.status, 409);

    const modToken = signTokenFor(storedCreated);

    // Ordinary admin cannot manage accounts -> 403
    const ordManageRes = await fetch(`${baseUrl}/api/v1/admin/accounts`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.equal(ordManageRes.status, 403);

    // Superadmin cannot modify self via management APIs -> 403
    const selfModifyRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(selfModifyRes.status, 403);

    // Another Superadmin cannot modify/deactivate a Superadmin -> 403
    const secondSuper = stores.insertAdmin({
      name: 'Super 2',
      email: 'super2@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const superTargetRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signTokenFor(secondSuper)}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(superTargetRes.status, 403);

    // Live middleware: Mod One currently has reviews.approve via activeRole -> 200
    const permOkRes = await fetch(`${baseUrl}/api/v1/admin/test-perm`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.equal(permOkRes.status, 200);

    // Unknown permission in middleware fails safely -> 403 (even for ordinary admin)
    const unknownPermRes = await fetch(`${baseUrl}/api/v1/admin/test-unknown-perm`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.equal(unknownPermRes.status, 403);

    // Superadmin bypasses ordinary permission check -> 200
    const superPermRes = await fetch(`${baseUrl}/api/v1/admin/test-perm`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(superPermRes.status, 200);

    // Reject overlapping grant & deny overrides -> 400
    const overlapRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdAdmin.id}/permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        permissionOverrides: { grant: ['reviews.approve'], deny: ['reviews.approve'] },
        __v: createdAdmin.__v,
      }),
    });
    assert.equal(overlapRes.status, 400);

    // Apply explicit DENY for reviews.approve -> takes effect immediately on next request
    const denyRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdAdmin.id}/permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        permissionOverrides: { grant: ['reviews.delete'], deny: ['reviews.approve'] },
        __v: createdAdmin.__v,
      }),
    });
    assert.equal(denyRes.status, 200);
    const denyBody = await denyRes.json();
    assert.equal(denyBody.effectivePermissions.includes('reviews.approve'), false);
    assert.equal(denyBody.effectivePermissions.includes('reviews.delete'), true);

    const permDeniedNow = await fetch(`${baseUrl}/api/v1/admin/test-perm`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.equal(permDeniedNow.status, 403);

    // Unassign role with null -> 200
    const unassignRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdAdmin.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ roleId: null, __v: denyBody.admin.__v }),
    });
    assert.equal(unassignRes.status, 200);
    const unassignBody = await unassignRes.json();
    assert.equal(unassignBody.admin.role, null);

    // Concurrent updateAdmin __v conflict -> 409
    const conflictRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdAdmin.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'Stale Update', __v: 999 }),
    });
    assert.equal(conflictRes.status, 409);

    // Deactivating ordinary admin increments tokenVersion and blocks existing token
    const deactivateRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdAdmin.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false, __v: unassignBody.admin.__v }),
    });
    assert.equal(deactivateRes.status, 200);
    const afterDeactivate = await fetch(`${baseUrl}/api/v1/admin/permissions`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.equal(afterDeactivate.status, 403);
  });

  it('exposes read-only permission catalog scoped appropriately for Superadmin vs ordinary Admin', async () => {
    const superadmin = stores.insertAdmin({
      name: 'Super',
      email: 'super@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const ordinaryAdmin = stores.insertAdmin({
      name: 'Ord',
      email: 'ord@marwar.test',
      password: 'hash',
      isSuperadmin: false,
    });

    const superRes = await fetch(`${baseUrl}/api/v1/admin/permissions`, {
      headers: { Authorization: `Bearer ${signTokenFor(superadmin)}` },
    });
    assert.equal(superRes.status, 200);
    const superBody = await superRes.json();
    assert.deepEqual(
      superBody.groups.map((g) => g.group),
      ['products', 'categories', 'navigation', 'pages', 'coupons', 'shipping', 'sizes', 'reviews', 'admins', 'roles', 'auditLogs', 'contacts']
    );

    const ordRes = await fetch(`${baseUrl}/api/v1/admin/permissions`, {
      headers: { Authorization: `Bearer ${signTokenFor(ordinaryAdmin)}` },
    });
    assert.equal(ordRes.status, 200);
    const ordBody = await ordRes.json();
    assert.deepEqual(
      ordBody.groups.map((g) => g.group),
      ['products', 'categories', 'navigation', 'pages', 'coupons', 'shipping', 'sizes', 'reviews', 'contacts']
    );

    // Catalog is not editable
    const editAttempt = await fetch(`${baseUrl}/api/v1/admin/permissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signTokenFor(superadmin)}` },
      body: JSON.stringify({ key: 'custom.perm' }),
    });
    assert.equal(editAttempt.status, 404);
  });

  it('enforces inactive assigned role denial, /auth/me effectivePermissions, self/Superadmin guards across sub-routes, forbidden update fields, and __v concurrency', async () => {
    const superadmin = stores.insertAdmin({
      name: 'Super 1',
      email: 'super1@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const secondSuper = stores.insertAdmin({
      name: 'Super 2',
      email: 'super2@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const role = stores.insertRole({
      name: 'Reviewer',
      permissions: ['reviews.view', 'reviews.approve'],
      isActive: true,
    });
    const targetAdmin = stores.insertAdmin({
      name: 'Target Admin',
      email: 'target@marwar.test',
      password: 'hash',
      isSuperadmin: false,
      role: role._id,
      permissionOverrides: { grant: ['reviews.delete'], deny: [] },
    });

    const superToken = signTokenFor(superadmin);
    const secondSuperToken = signTokenFor(secondSuper);
    const targetToken = signTokenFor(targetAdmin);

    // 1. /api/v1/admin/auth/me returns effectivePermissions
    const meRes = await fetch(`${baseUrl}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${targetToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.deepEqual(
      meBody.effectivePermissions.sort(),
      ['reviews.approve', 'reviews.delete', 'reviews.view'].sort()
    );

    // 2. Inactive assigned role causes requirePermission to return 403 immediately
    const beforeDeactivate = await fetch(`${baseUrl}/api/v1/admin/test-perm`, {
      headers: { Authorization: `Bearer ${targetToken}` },
    });
    assert.equal(beforeDeactivate.status, 200);

    const roleDeactivateRes = await fetch(`${baseUrl}/api/v1/admin/roles/${role._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false, __v: 0 }),
    });
    assert.equal(roleDeactivateRes.status, 200);
    const roleDeactivateBody = await roleDeactivateRes.json();
    assert.equal(roleDeactivateBody.assignedAdminsAffected, true);

    const afterRoleDeactivate = await fetch(`${baseUrl}/api/v1/admin/test-perm`, {
      headers: { Authorization: `Bearer ${targetToken}` },
    });
    assert.equal(afterRoleDeactivate.status, 403);

    // 3. updateRole returns 409 for stale __v
    const staleRoleUpdate = await fetch(`${baseUrl}/api/v1/admin/roles/${role._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ description: 'Stale', __v: 0 }),
    });
    assert.equal(staleRoleUpdate.status, 409);

    // 4. Self-modification through /role and /permissions returns 403
    const selfRoleRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ roleId: null, __v: 0 }),
    });
    assert.equal(selfRoleRes.status, 403);

    const selfPermsRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ permissionOverrides: { grant: [], deny: [] }, __v: 0 }),
    });
    assert.equal(selfPermsRes.status, 403);

    // 5. Superadmin-target modification through /role and /permissions returns 403
    const superTargetRoleRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondSuperToken}` },
      body: JSON.stringify({ roleId: null, __v: 0 }),
    });
    assert.equal(superTargetRoleRes.status, 403);

    const superTargetPermsRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondSuperToken}` },
      body: JSON.stringify({ permissionOverrides: { grant: [], deny: [] }, __v: 0 }),
    });
    assert.equal(superTargetPermsRes.status, 403);

    // 6. General Admin update explicitly rejects role, permissionOverrides, and isActive with 400
    for (const fieldPayload of [
      { role: null },
      { permissionOverrides: { grant: [], deny: [] } },
      { isActive: false },
    ]) {
      const forbiddenRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${targetAdmin._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify(fieldPayload),
      });
      assert.equal(forbiddenRes.status, 400);
    }

    // 7. Missing/invalid __v rejected with 400 on all 4 sub-resource PATCH endpoints
    const subResourceRequests = [
      { url: `${baseUrl}/api/v1/admin/roles/${role._id}/status`, baseBody: { isActive: true } },
      { url: `${baseUrl}/api/v1/admin/accounts/${targetAdmin._id}/status`, baseBody: { isActive: true } },
      { url: `${baseUrl}/api/v1/admin/accounts/${targetAdmin._id}/role`, baseBody: { roleId: null } },
      {
        url: `${baseUrl}/api/v1/admin/accounts/${targetAdmin._id}/permissions`,
        baseBody: { permissionOverrides: { grant: [], deny: [] } },
      },
    ];

    for (const reqSpec of subResourceRequests) {
      const missingV = await fetch(reqSpec.url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify(reqSpec.baseBody),
      });
      assert.equal(missingV.status, 400);

      const invalidV = await fetch(reqSpec.url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ ...reqSpec.baseBody, __v: -1 }),
      });
      assert.equal(invalidV.status, 400);

      // 8. Stale __v rejected with 409 on all 4 sub-resource PATCH endpoints
      const staleV = await fetch(reqSpec.url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ ...reqSpec.baseBody, __v: 999 }),
      });
      assert.equal(staleV.status, 409);
    }
  });

  it('enforces delegated Role Management permissions and blocks privilege escalation beyond actor authority', async () => {
    const viewOnlyRole = stores.insertRole({
      name: 'Role Viewer',
      permissions: ['roles.view'],
      isActive: true,
    });
    const delegatedRole = stores.insertRole({
      name: 'Delegated Role Manager',
      permissions: ['roles.view', 'roles.create', 'roles.manage', 'products.view', 'products.create'],
      isActive: true,
    });
    const highPrivRole = stores.insertRole({
      name: 'High Privilege Role',
      permissions: ['admins.manage', 'products.view'],
      isActive: true,
    });

    const viewerAdmin = stores.insertAdmin({
      name: 'Viewer',
      email: 'role-viewer@marwar.test',
      password: 'hash',
      role: viewOnlyRole._id,
    });
    const managerAdmin = stores.insertAdmin({
      name: 'Manager',
      email: 'role-manager@marwar.test',
      password: 'hash',
      role: delegatedRole._id,
    });

    const viewerToken = signTokenFor(viewerAdmin);
    const managerToken = signTokenFor(managerAdmin);

    // View-only admin can list & view, but cannot create/update/status/delete -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles/${delegatedRole._id}`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
        body: JSON.stringify({ name: 'Blocked', permissions: [] }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles/${delegatedRole._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
        body: JSON.stringify({ description: 'Blocked' }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles/${delegatedRole._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${viewerToken}` },
      })).status,
      403
    );

    // Delegated role manager cannot create a role with permissions they do not hold -> 403
    const escalateCreateRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        name: 'Escalated Role',
        permissions: ['products.view', 'admins.manage'],
      }),
    });
    assert.equal(escalateCreateRes.status, 403);

    // Delegated role manager CAN create, update, toggle status, and delete a role within their own authority
    const validCreateRes = await fetch(`${baseUrl}/api/v1/admin/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        name: 'Product Assistant',
        description: 'View products',
        permissions: ['products.view'],
      }),
    });
    assert.equal(validCreateRes.status, 201);
    const { role: createdRole } = await validCreateRes.json();

    // Cannot update that role to add an unheld permission -> 403
    const escalateUpdateRes = await fetch(`${baseUrl}/api/v1/admin/roles/${createdRole._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ permissions: ['products.view', 'admins.manage'], __v: createdRole.__v }),
    });
    assert.equal(escalateUpdateRes.status, 403);

    // Cannot modify, deactivate, or delete a higher-privilege role -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles/${highPrivRole._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ description: 'Tampered', __v: highPrivRole.__v }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles/${highPrivRole._id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ isActive: false, __v: highPrivRole.__v }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/roles/${highPrivRole._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${managerToken}` },
      })).status,
      403
    );

    // Valid update, status toggle, and delete succeed for the role within authority
    const validUpdateRes = await fetch(`${baseUrl}/api/v1/admin/roles/${createdRole._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ permissions: ['products.view', 'products.create'], __v: createdRole.__v }),
    });
    assert.equal(validUpdateRes.status, 200);
    const { role: updatedRole } = await validUpdateRes.json();

    const validStatusRes = await fetch(`${baseUrl}/api/v1/admin/roles/${updatedRole._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ isActive: false, __v: updatedRole.__v }),
    });
    assert.equal(validStatusRes.status, 200);

    const validDeleteRes = await fetch(`${baseUrl}/api/v1/admin/roles/${updatedRole._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(validDeleteRes.status, 200);
  });

  it('enforces delegated Staff Management permissions and blocks self/Superadmin/role escalation', async () => {
    const superadmin = stores.insertAdmin({
      name: 'Super',
      email: 'super@marwar.test',
      password: 'hash',
      isSuperadmin: true,
    });
    const staffViewerRole = stores.insertRole({
      name: 'Staff Viewer',
      permissions: ['admins.view'],
      isActive: true,
    });
    const staffManagerRole = stores.insertRole({
      name: 'Staff Manager',
      permissions: ['admins.view', 'admins.create', 'admins.manage', 'products.view'],
      isActive: true,
    });
    const allowedTargetRole = stores.insertRole({
      name: 'Catalog Viewer',
      permissions: ['products.view'],
      isActive: true,
    });
    const higherTargetRole = stores.insertRole({
      name: 'Catalog Creator',
      permissions: ['products.view', 'products.create'],
      isActive: true,
    });

    const viewerAdmin = stores.insertAdmin({
      name: 'Staff Viewer',
      email: 'staff-viewer@marwar.test',
      password: 'hash',
      role: staffViewerRole._id,
    });
    const managerAdmin = stores.insertAdmin({
      name: 'Staff Manager',
      email: 'staff-manager@marwar.test',
      password: 'hash',
      role: staffManagerRole._id,
    });

    const viewerToken = signTokenFor(viewerAdmin);
    const managerToken = signTokenFor(managerAdmin);

    // View-only staff admin can list/view, but cannot create or mutate -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${managerAdmin._id}`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
        body: JSON.stringify({
          name: 'Blocked',
          email: 'blocked@marwar.test',
          password: 'StrongPass!123',
        }),
      })).status,
      403
    );

    // Delegated staff manager cannot create Superadmin, assign higher role, or grant unheld overrides -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({
          name: 'Fake Super',
          email: 'fakesuper@marwar.test',
          password: 'StrongPass!123',
          isSuperadmin: true,
        }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({
          name: 'Escalated Staff',
          email: 'esc-staff@marwar.test',
          password: 'StrongPass!123',
          roleId: String(higherTargetRole._id),
        }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({
          name: 'Override Esc',
          email: 'ovr-esc@marwar.test',
          password: 'StrongPass!123',
          permissionOverrides: { grant: ['categories.delete'], deny: [] },
        }),
      })).status,
      403
    );

    // Delegated staff manager CAN create a staff account within their authority -> 201
    const createStaffRes = await fetch(`${baseUrl}/api/v1/admin/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        name: 'Delegate Target',
        email: 'target-del@marwar.test',
        password: 'StrongPass!123',
        roleId: String(allowedTargetRole._id),
      }),
    });
    assert.equal(createStaffRes.status, 201);
    const { admin: createdStaff } = await createStaffRes.json();
    assert.equal(createdStaff.password, undefined);

    // Cannot assign higher role or unheld override to target -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${createdStaff.id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ roleId: String(higherTargetRole._id), __v: createdStaff.__v }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${createdStaff.id}/permissions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({
          permissionOverrides: { grant: ['categories.delete'], deny: [] },
          __v: createdStaff.__v,
        }),
      })).status,
      403
    );

    // Cannot modify or deactivate Superadmin or self -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${superadmin._id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ isActive: false, __v: 0 }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${managerAdmin._id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ isActive: false, __v: 0 }),
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/accounts/${managerAdmin._id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ roleId: String(allowedTargetRole._id), __v: 0 }),
      })).status,
      403
    );

    // Can update target name and deactivate target -> 200
    const updateRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdStaff.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ name: 'Delegate Target Updated', __v: createdStaff.__v }),
    });
    assert.equal(updateRes.status, 200);
    const { admin: updatedStaff } = await updateRes.json();

    const deactivateRes = await fetch(`${baseUrl}/api/v1/admin/accounts/${createdStaff.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ isActive: false, __v: updatedStaff.__v }),
    });
    assert.equal(deactivateRes.status, 200);
  });
});
