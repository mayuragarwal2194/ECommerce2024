const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const AuditLog = require('../models/auditLog');
const Contact = require('../models/contact');
const contactRoutes = require('../routes/contactRoutes');

const makeQuery = (resultOrFn) => {
  let skipCount = 0;
  let limitCount = null;
  let selectFields = null;

  const resolveVal = async () => {
    let val = typeof resultOrFn === 'function' ? resultOrFn() : resultOrFn;
    if (Array.isArray(val)) {
      if (skipCount > 0) val = val.slice(skipCount);
      if (limitCount !== null) val = val.slice(0, limitCount);
      if (selectFields) {
        const fields = selectFields.split(/\s+/).filter(Boolean);
        val = val.map((item) => {
          const picked = {};
          for (const f of fields) {
            if (item[f] !== undefined) picked[f] = item[f];
          }
          return picked;
        });
      }
    }
    return val;
  };

  const query = {
    select: (fields) => {
      selectFields = fields;
      return query;
    },
    sort: () => query,
    skip: (n) => {
      skipCount = n;
      return query;
    },
    limit: (n) => {
      limitCount = n;
      return query;
    },
    populate: () => query,
    lean: () => resolveVal(),
    then: (resolve, reject) => resolveVal().then(resolve, reject),
  };
  return query;
};

const matchesFilter = (doc, filter = {}) => {
  if (filter.$and) {
    return filter.$and.every((sub) => matchesFilter(doc, sub));
  }
  if (filter.$or) {
    return filter.$or.some((sub) => matchesFilter(doc, sub));
  }
  for (const [key, cond] of Object.entries(filter)) {
    if (cond && typeof cond === 'object' && cond.$exists === false) {
      if (doc[key] !== undefined) return false;
      continue;
    }
    if (cond instanceof RegExp) {
      if (!cond.test(String(doc[key] || ''))) return false;
      continue;
    }
    if (doc[key] !== cond) return false;
  }
  return true;
};

describe('Phase 2: Admin Contact Management API & RBAC', () => {
  const adminStore = new Map();
  const contactStore = new Map();
  const auditLogs = [];

  let server;
  let baseUrl;
  let managerToken;
  let viewerToken;
  let noPermToken;

  const orig = {
    AdminFindById: Admin.findById,
    AuditCreate: AuditLog.create,
    ContactFind: Contact.find,
    ContactCount: Contact.countDocuments,
    ContactFindById: Contact.findById,
    ContactFindByIdAndUpdate: Contact.findByIdAndUpdate,
    ContactFindByIdAndDelete: Contact.findByIdAndDelete,
    AdminSecret: process.env.ADMIN_JWT_SECRET,
  };

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-contacts';

    const makeAdmin = (id, perms) => ({
      _id: id,
      name: 'Admin User',
      email: `${id}@marwar.test`,
      isSuperadmin: false,
      isActive: true,
      tokenVersion: 0,
      role: { _id: new mongoose.Types.ObjectId(), name: 'Staff', isActive: true, permissions: perms },
    });

    const managerId = new mongoose.Types.ObjectId();
    const viewerId = new mongoose.Types.ObjectId();
    const noPermId = new mongoose.Types.ObjectId();

    adminStore.set(String(managerId), makeAdmin(managerId, ['contacts.view', 'contacts.manage']));
    adminStore.set(String(viewerId), makeAdmin(viewerId, ['contacts.view']));
    adminStore.set(String(noPermId), makeAdmin(noPermId, ['products.view']));

    const sign = (id) =>
      jwt.sign({ tokenType: 'admin', admin: { id: String(id), tokenVersion: 0 } }, process.env.ADMIN_JWT_SECRET);

    managerToken = sign(managerId);
    viewerToken = sign(viewerId);
    noPermToken = sign(noPermId);

    Admin.findById = (id) => makeQuery(() => adminStore.get(String(id)) || null);
    AuditLog.create = async (payload) => {
      auditLogs.push(payload);
      return payload;
    };

    Contact.find = (filter = {}) =>
      makeQuery(() =>
        Array.from(contactStore.values())
          .filter((doc) => matchesFilter(doc, filter))
          .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
      );

    Contact.countDocuments = async (filter = {}) =>
      Array.from(contactStore.values()).filter((doc) => matchesFilter(doc, filter)).length;

    Contact.findById = (id) => makeQuery(() => contactStore.get(String(id)) || null);

    Contact.findByIdAndUpdate = (id, updateObj) =>
      makeQuery(() => {
        const existing = contactStore.get(String(id));
        if (!existing) return null;
        const updated = { ...existing, ...(updateObj?.$set || {}) };
        contactStore.set(String(id), updated);
        return updated;
      });

    Contact.findByIdAndDelete = (id) =>
      makeQuery(() => {
        const existing = contactStore.get(String(id));
        if (!existing) return null;
        contactStore.delete(String(id));
        return existing;
      });

    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin/contacts', contactRoutes.adminContactRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    Admin.findById = orig.AdminFindById;
    AuditLog.create = orig.AuditCreate;
    Contact.find = orig.ContactFind;
    Contact.countDocuments = orig.ContactCount;
    Contact.findById = orig.ContactFindById;
    Contact.findByIdAndUpdate = orig.ContactFindByIdAndUpdate;
    Contact.findByIdAndDelete = orig.ContactFindByIdAndDelete;
    process.env.ADMIN_JWT_SECRET = orig.AdminSecret;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    contactStore.clear();
    auditLogs.length = 0;

    const id1 = new mongoose.Types.ObjectId();
    const id2 = new mongoose.Types.ObjectId();
    const id3 = new mongoose.Types.ObjectId();

    contactStore.set(String(id1), {
      _id: id1,
      username: 'Riya Sharma',
      email: 'riya@example.com',
      message: 'Where is my order?',
      submittedAt: new Date('2026-12-03T10:00:00Z'),
      // legacy record without status/adminNotes
    });
    contactStore.set(String(id2), {
      _id: id2,
      username: 'Aarav Mehta',
      email: 'aarav@example.com',
      message: 'Bulk order inquiry',
      status: 'in_progress',
      adminNotes: 'Checking stock',
      submittedAt: new Date('2026-12-02T10:00:00Z'),
      updatedAt: new Date('2026-12-02T12:00:00Z'),
    });
    contactStore.set(String(id3), {
      _id: id3,
      username: 'Neha Verma',
      email: 'neha@example.com',
      message: 'Refund received, thanks!',
      status: 'resolved',
      adminNotes: 'Closed',
      submittedAt: new Date('2026-12-01T10:00:00Z'),
      updatedAt: new Date('2026-12-01T15:00:00Z'),
    });
  });

  it('requires admin authentication and enforces RBAC permissions', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/admin/contacts`);
    assert.equal(unauth.status, 401);

    const noPerm = await fetch(`${baseUrl}/api/v1/admin/contacts`, {
      headers: { Authorization: `Bearer ${noPermToken}` },
    });
    assert.equal(noPerm.status, 403);

    const viewerList = await fetch(`${baseUrl}/api/v1/admin/contacts`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(viewerList.status, 200);

    const firstId = Array.from(contactStore.keys())[0];
    const viewerPatch = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ status: 'resolved' }),
    });
    assert.equal(viewerPatch.status, 403);

    const viewerDelete = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(viewerDelete.status, 403);
  });

  it('lists contacts with pagination, search, and status filtering, and rejects invalid queries', async () => {
    const page1 = await fetch(`${baseUrl}/api/v1/admin/contacts?page=1&limit=2`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(page1.status, 200);
    const page1Body = await page1.json();
    assert.equal(page1Body.contacts.length, 2);
    assert.equal(page1Body.pagination.total, 3);
    assert.equal(page1Body.pagination.totalPages, 2);
    assert.equal(page1Body.contacts[0].status, 'new');

    const searchRes = await fetch(`${baseUrl}/api/v1/admin/contacts?search=aarav`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(searchRes.status, 200);
    const searchBody = await searchRes.json();
    assert.equal(searchBody.contacts.length, 1);
    assert.equal(searchBody.contacts[0].email, 'aarav@example.com');

    const filterNew = await fetch(`${baseUrl}/api/v1/admin/contacts?status=new`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(filterNew.status, 200);
    const filterNewBody = await filterNew.json();
    assert.equal(filterNewBody.contacts.length, 1);
    assert.equal(filterNewBody.contacts[0].username, 'Riya Sharma');

    // Legacy record with explicit status: null should also be included in status=new
    const nullId = new mongoose.Types.ObjectId();
    contactStore.set(String(nullId), {
      _id: nullId,
      username: 'Null Status User',
      email: 'nullstatus@example.com',
      message: 'Legacy null status',
      status: null,
      submittedAt: new Date('2026-12-04T10:00:00Z'),
    });

    const filterNewWithNull = await fetch(`${baseUrl}/api/v1/admin/contacts?status=new`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(filterNewWithNull.status, 200);
    const filterNewWithNullBody = await filterNewWithNull.json();
    assert.equal(filterNewWithNullBody.contacts.length, 2);
    assert.ok(filterNewWithNullBody.contacts.some((c) => c.username === 'Null Status User' && c.status === 'new'));

    const badPage = await fetch(`${baseUrl}/api/v1/admin/contacts?page=0`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(badPage.status, 400);

    const badLimit = await fetch(`${baseUrl}/api/v1/admin/contacts?limit=200`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(badLimit.status, 400);

    const badStatus = await fetch(`${baseUrl}/api/v1/admin/contacts?status=invalid`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(badStatus.status, 400);
  });

  it('retrieves contact details and validates MongoDB IDs', async () => {
    const badId = await fetch(`${baseUrl}/api/v1/admin/contacts/not-an-id`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(badId.status, 400);

    const missingId = new mongoose.Types.ObjectId();
    const notFound = await fetch(`${baseUrl}/api/v1/admin/contacts/${missingId}`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(notFound.status, 404);

    const firstId = Array.from(contactStore.keys())[0];
    const detailRes = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.contact.message, 'Where is my order?');
    assert.equal(detailBody.contact.status, 'new');
    assert.equal(detailBody.contact.adminNotes, '');
  });

  it('updates status and adminNotes, rejects unsupported fields/invalid status, and logs audit events', async () => {
    const firstId = Array.from(contactStore.keys())[0];

    const unsupportedRes = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ username: 'Hacker' }),
    });
    assert.equal(unsupportedRes.status, 400);

    const badStatusRes = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ status: 'archived' }),
    });
    assert.equal(badStatusRes.status, 400);

    const updateRes = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ status: 'in_progress', adminNotes: 'Called customer' }),
    });
    assert.equal(updateRes.status, 200);
    const updateBody = await updateRes.json();
    assert.equal(updateBody.contact.status, 'in_progress');
    assert.equal(updateBody.contact.adminNotes, 'Called customer');

    await new Promise((r) => setTimeout(r, 20));
    assert.ok(auditLogs.some((l) => l.action === 'contact.updated' && l.entityType === 'Contact'));
  });

  it('deletes contact submission and records audit log', async () => {
    const firstId = Array.from(contactStore.keys())[0];

    const delRes = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(delRes.status, 200);
    assert.equal(contactStore.has(firstId), false);

    const missingAfter = await fetch(`${baseUrl}/api/v1/admin/contacts/${firstId}`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(missingAfter.status, 404);

    await new Promise((r) => setTimeout(r, 20));
    assert.ok(auditLogs.some((l) => l.action === 'contact.deleted' && l.entityType === 'Contact'));
  });
});
