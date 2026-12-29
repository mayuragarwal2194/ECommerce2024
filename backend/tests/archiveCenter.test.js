const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const AuditLog = require('../models/auditLog');
const Category = require('../models/category');
const Product = require('../models/product');
const NavigationMenuItem = require('../models/navigationMenuItem');

const adminArchiveRoutes = require('../routes/archiveRoutes');
const categoryRoutes = require('../routes/categoryRoutes');

const makeQuery = (resultOrFn, storeMap, adminMap) => {
  let populateFields = [];
  let sortSpec = null;
  let skipN = 0;
  let limitN = 0;

  const exec = async () => {
    let rows = typeof resultOrFn === 'function' ? await resultOrFn() : resultOrFn;
    if (!Array.isArray(rows)) return rows;

    if (sortSpec) {
      rows = [...rows].sort((a, b) => {
        const at = a.archivedAt ? new Date(a.archivedAt).getTime() : 0;
        const bt = b.archivedAt ? new Date(b.archivedAt).getTime() : 0;
        if (bt !== at) return bt - at;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    }

    if (skipN > 0) rows = rows.slice(skipN);
    if (limitN > 0) rows = rows.slice(0, limitN);

    return rows.map((row) => {
      const copy = { ...row };
      if (populateFields.includes('ancestors') && Array.isArray(copy.ancestors)) {
        copy.ancestors = copy.ancestors.map((aid) => {
          const found = storeMap.get(String(aid));
          return found ? { ...found } : aid;
        });
      }
      if (populateFields.includes('archivedBy') && copy.archivedBy && adminMap.has(String(copy.archivedBy))) {
        const adm = adminMap.get(String(copy.archivedBy));
        copy.archivedBy = { _id: adm._id, name: adm.name };
      }
      return copy;
    });
  };

  const query = {
    populate: (field) => {
      populateFields.push(field);
      return query;
    },
    select: () => query,
    sort: (spec) => {
      sortSpec = spec;
      return query;
    },
    skip: (n) => {
      skipN = n;
      return query;
    },
    limit: (n) => {
      limitN = n;
      return query;
    },
    session: () => query,
    lean: () => exec(),
    then: (res, rej) => exec().then(res, rej),
  };
  return query;
};

describe('Global Archive Center API & Category Adapter Integration', () => {
  const categoryStore = new Map();
  const adminStore = new Map();
  const auditLogs = [];

  let server;
  let baseUrl;
  let superToken;
  let viewerOnlyToken;
  let editorToken;
  let noArchivePermToken;
  let inactiveAdminToken;
  let superAdminId;

  const orig = {
    AdminFindById: Admin.findById,
    AuditCreate: AuditLog.create,
    CatFind: Category.find,
    CatFindOne: Category.findOne,
    CatFindById: Category.findById,
    CatCount: Category.countDocuments,
    CatBulkWrite: Category.bulkWrite,
    ProdCount: Product.countDocuments,
    NavCount: NavigationMenuItem.countDocuments,
    AdminSecret: process.env.ADMIN_JWT_SECRET,
  };

  const matchesCategoryFilter = (cat, filter = {}) => {
    if (!filter || Object.keys(filter).length === 0) return true;
    if (filter.deletedAt === null && cat.deletedAt) return false;
    if (filter.ancestors !== undefined) {
      if (!(cat.ancestors || []).map(String).includes(String(filter.ancestors))) return false;
    }
    if (Array.isArray(filter.$and)) {
      return filter.$and.every((sub) => matchesCategoryFilter(cat, sub));
    }
    if (Array.isArray(filter.$or)) {
      const matched = filter.$or.some((clause) => {
        if (clause.status === 'archived') {
          return cat.status === 'archived';
        }
        if (clause.status && clause.status.$exists === false && clause.isActive === false) {
          return cat.status === undefined && cat.isActive === false;
        }
        if (clause.status === null && clause.isActive === false) {
          return cat.status === null && cat.isActive === false;
        }
        if (clause.name instanceof RegExp) return clause.name.test(cat.name || '');
        if (clause.slug instanceof RegExp) return clause.slug.test(cat.slug || '');
        return false;
      });
      if (!matched) return false;
    }
    return true;
  };

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-archive-center-secret';

    const makeAdmin = (name, perms, opts = {}) => {
      const id = new mongoose.Types.ObjectId();
      adminStore.set(String(id), {
        _id: id,
        name,
        email: `${name.toLowerCase().replace(/\s+/g, '')}@marwar.test`,
        isSuperadmin: Boolean(opts.isSuperadmin),
        isActive: opts.isActive !== false,
        tokenVersion: opts.tokenVersion ?? 0,
        role: opts.isSuperadmin ? null : { name, isActive: true, permissions: perms },
        permissionOverrides: { grant: [], deny: [] },
      });
      return {
        id,
        token: jwt.sign(
          { admin: { id: String(id), tokenVersion: opts.tokenVersion ?? 0 }, tokenType: 'admin' },
          process.env.ADMIN_JWT_SECRET,
          { expiresIn: '1h' }
        ),
      };
    };

    ({ id: superAdminId, token: superToken } = makeAdmin('Super Archiver', [], { isSuperadmin: true }));
    ({ token: viewerOnlyToken } = makeAdmin('Cat Viewer', ['categories.view']));
    ({ token: editorToken } = makeAdmin('Cat Editor', ['categories.view', 'categories.update', 'categories.delete']));
    ({ token: noArchivePermToken } = makeAdmin('Product Only', ['products.view']));
    ({ token: inactiveAdminToken } = makeAdmin('Disabled Admin', ['categories.view'], { isActive: false }));

    Admin.findById = (id) => ({
      populate: async () => adminStore.get(String(id)) || null,
    });

    AuditLog.create = async (entry) => {
      const doc = { _id: new mongoose.Types.ObjectId(), createdAt: new Date(), ...entry };
      auditLogs.push(doc);
      return doc;
    };

    Category.find = (filter = {}) =>
      makeQuery(
        () =>
          Array.from(categoryStore.values())
            .filter((cat) => matchesCategoryFilter(cat, filter))
            .map((cat) => ({ ...cat })),
        categoryStore,
        adminStore
      );

    Category.countDocuments = async (filter = {}) =>
      Array.from(categoryStore.values()).filter((cat) => matchesCategoryFilter(cat, filter)).length;

    Category.findOne = (filter = {}) => {
      const resolve = async () => {
        for (const cat of categoryStore.values()) {
          if (filter._id?.$ne && String(cat._id) === String(filter._id.$ne)) continue;
          if (filter.slug && cat.slug !== filter.slug) continue;
          return { ...cat };
        }
        return null;
      };
      const q = { lean: resolve, session: () => q, then: (r, j) => resolve().then(r, j) };
      return q;
    };

    Category.findById = (id) => {
      const resolve = async () => {
        const found = categoryStore.get(String(id));
        return found ? { ...found } : null;
      };
      const q = {
        populate: () => q,
        select: () => q,
        session: () => q,
        lean: resolve,
        then: (r, j) => resolve().then(r, j),
      };
      return q;
    };

    Category.bulkWrite = async (ops = []) => {
      for (const op of ops) {
        if (op.updateOne) {
          const id = String(op.updateOne.filter._id);
          const existing = categoryStore.get(id) || {};
          categoryStore.set(id, { ...existing, ...op.updateOne.update.$set });
        }
      }
      return { ok: 1 };
    };

    Product.countDocuments = async () => 0;
    NavigationMenuItem.countDocuments = async () => 0;

    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin/archive', adminArchiveRoutes);
    app.use('/api/v1/categories', categoryRoutes);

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
    Category.find = orig.CatFind;
    Category.findOne = orig.CatFindOne;
    Category.findById = orig.CatFindById;
    Category.countDocuments = orig.CatCount;
    Category.bulkWrite = orig.CatBulkWrite;
    Product.countDocuments = orig.ProdCount;
    NavigationMenuItem.countDocuments = orig.NavCount;
    process.env.ADMIN_JWT_SECRET = orig.AdminSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    categoryStore.clear();
    auditLogs.length = 0;
  });

  const seedArchiveScenario = () => {
    const activeRootId = new mongoose.Types.ObjectId();
    const archRootId = new mongoose.Types.ObjectId();
    const archChildId = new mongoose.Types.ObjectId();
    const trashedId = new mongoose.Types.ObjectId();
    const legacyArchId = new mongoose.Types.ObjectId();
    const tsArch1 = new Date('2026-12-28T10:00:00.000Z');
    const tsArch2 = new Date('2026-12-27T08:00:00.000Z');

    categoryStore.set(String(activeRootId), {
      _id: activeRootId,
      name: 'Men',
      slug: 'men',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(activeRootId),
      isActive: true,
      status: 'active',
    });

    categoryStore.set(String(archRootId), {
      _id: archRootId,
      name: 'Winter Apparel',
      slug: 'winter-apparel',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(archRootId),
      isActive: false,
      status: 'archived',
      archivedAt: tsArch1,
      archivedBy: superAdminId,
      deletedAt: null,
    });

    categoryStore.set(String(archChildId), {
      _id: archChildId,
      name: 'Thermal Jackets',
      slug: 'thermal-jackets',
      parent: archRootId,
      ancestors: [archRootId],
      level: 1,
      path: `${archRootId}/${archChildId}`,
      isActive: false,
      status: 'archived',
      archivedAt: tsArch2,
      archivedBy: null,
      deletedAt: null,
    });

    categoryStore.set(String(trashedId), {
      _id: trashedId,
      name: 'Old Trashed Cat',
      slug: 'old-trashed-cat',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(trashedId),
      isActive: false,
      status: 'trashed',
      archivedAt: tsArch2,
      deletedAt: new Date(),
    });

    categoryStore.set(String(legacyArchId), {
      _id: legacyArchId,
      name: 'Legacy Hidden',
      slug: 'legacy-hidden',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(legacyArchId),
      isActive: false,
      deletedAt: null,
    });

    return { activeRootId, archRootId, archChildId, trashedId, legacyArchId, tsArch1 };
  };

  it('enforces authentication and RBAC on Archive Center listing and restore routes', async () => {
    const { archRootId } = seedArchiveScenario();

    assert.equal((await fetch(`${baseUrl}/api/v1/admin/archive`)).status, 401);
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: 'Bearer bad.jwt.token' },
      })).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: `Bearer ${inactiveAdminToken}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: `Bearer ${noArchivePermToken}` },
      })).status,
      403
    );

    const viewerRes = await fetch(`${baseUrl}/api/v1/admin/archive`, {
      headers: { Authorization: `Bearer ${viewerOnlyToken}` },
    });
    assert.equal(viewerRes.status, 200);
    const viewerBody = await viewerRes.json();
    assert.equal(viewerBody.items.every((item) => item.canRestore === false), true);

    // Viewer lacks categories.update -> restore denied cleanly
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive/categories/${archRootId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerOnlyToken}` },
        body: JSON.stringify({}),
      })).status,
      403
    );
  });

  it('lists strictly archived categories with preserved metadata, search, pagination, and rejects invalid queries', async () => {
    const { activeRootId, archRootId, archChildId, trashedId, legacyArchId, tsArch1 } = seedArchiveScenario();

    const res = await fetch(`${baseUrl}/api/v1/admin/archive`, {
      headers: { Authorization: `Bearer ${editorToken}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.deepEqual(body.modules, [{ type: 'categories', label: 'Categories', count: 3 }]);
    assert.equal(body.activeModule, 'categories');
    assert.equal(body.pagination.total, 3);

    const ids = body.items.map((i) => i._id);
    assert.equal(ids.includes(String(archRootId)), true);
    assert.equal(ids.includes(String(archChildId)), true);
    assert.equal(ids.includes(String(legacyArchId)), true);
    assert.equal(ids.includes(String(activeRootId)), false);
    assert.equal(ids.includes(String(trashedId)), false);

    // Preserved timestamp and safe actor display name without email/secret leakage
    const winterItem = body.items.find((i) => i._id === String(archRootId));
    assert.equal(new Date(winterItem.archivedAt).toISOString(), tsArch1.toISOString());
    assert.equal(winterItem.archivedByName, 'Super Archiver');
    assert.equal(JSON.stringify(winterItem).includes('@marwar.test'), false);
    assert.equal(winterItem.canRestore, true);

    // Missing archivedBy falls back safely; missing archivedAt is not regenerated
    const legacyItem = body.items.find((i) => i._id === String(legacyArchId));
    assert.equal(legacyItem.archivedByName, 'System');
    assert.equal(legacyItem.archivedAt, null);

    // Child hierarchy context & archived parent status
    const childItem = body.items.find((i) => i._id === String(archChildId));
    assert.equal(childItem.metadata.hierarchyPath, 'Winter Apparel');
    assert.equal(childItem.metadata.parentStatus, 'archived');

    // Search
    const searchRes = await (
      await fetch(`${baseUrl}/api/v1/admin/archive?search=thermal`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })
    ).json();
    assert.equal(searchRes.items.length, 1);
    assert.equal(searchRes.items[0]._id, String(archChildId));

    // Pagination
    const page2 = await (
      await fetch(`${baseUrl}/api/v1/admin/archive?page=2&limit=2`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })
    ).json();
    assert.equal(page2.items.length, 1);
    assert.equal(page2.pagination.totalPages, 2);

    // Invalid query rejections
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive?module=products`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })).status,
      400
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive?page=0`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })).status,
      400
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive?limit=250`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })).status,
      400
    );
  });

  it('synchronizes bidirectionally with Category Manager, enforces Category restore validation, and excludes trashed records', async () => {
    const { activeRootId, archRootId, archChildId } = seedArchiveScenario();

    // 1. Archive -> Trash via Category Manager immediately removes item from Archive Center
    await fetch(`${baseUrl}/api/v1/categories/${archRootId}/trash`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
    });
    const afterTrash = await (
      await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })
    ).json();
    assert.equal(afterTrash.items.some((i) => i._id === String(archRootId)), false);
    assert.equal(afterTrash.items.some((i) => i._id === String(archChildId)), false);

    // Restore archRoot + archChild back to active via Category Manager, then archive activeRootId fresh
    await fetch(`${baseUrl}/api/v1/categories/${archRootId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({ restoreDescendants: true }),
    });
    await fetch(`${baseUrl}/api/v1/categories/${activeRootId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
    });

    // Category Manager Archive -> immediately visible in Archive Center
    const afterCatArchive = await (
      await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })
    ).json();
    assert.equal(afterCatArchive.items.some((i) => i._id === String(activeRootId)), true);

    // 2. Restore failure: block child restore while parent is archived (no state change, no success audit log)
    categoryStore.get(String(archRootId)).status = 'archived';
    categoryStore.get(String(archRootId)).isActive = false;
    categoryStore.get(String(archChildId)).status = 'archived';
    categoryStore.get(String(archChildId)).isActive = false;

    const auditCountBeforeFail = auditLogs.length;
    const blockedRestore = await fetch(
      `${baseUrl}/api/v1/admin/archive/categories/${archChildId}/restore`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
        body: JSON.stringify({}),
      }
    );
    assert.equal(blockedRestore.status, 409);
    assert.equal(categoryStore.get(String(archChildId)).status, 'archived');
    const successRestoresAfterFail = auditLogs
      .slice(auditCountBeforeFail)
      .filter((l) => l.action === 'category.restored' && l.outcome === 'success');
    assert.equal(successRestoresAfterFail.length, 0);

    // 3. Valid Restore via Archive Center delegates to Category restore & records single real Category audit log
    const okRestore = await fetch(
      `${baseUrl}/api/v1/admin/archive/categories/${archRootId}/restore`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
        body: JSON.stringify({ restoreDescendants: true }),
      }
    );
    assert.equal(okRestore.status, 200);
    assert.equal(categoryStore.get(String(archRootId)).status, 'active');
    assert.equal(categoryStore.get(String(archChildId)).status, 'active');

    const restoreLogs = auditLogs.filter(
      (l) => l.action === 'category.restored' && l.entityType === 'Category' && l.entityId === String(archRootId) && l.outcome === 'success'
    );
    assert.equal(restoreLogs.length, 2); // 1 earlier Category Manager restore + 1 Archive Center restore (1 per call, no duplicate!)

    // Restored items disappeared from Archive Center immediately
    const afterRestoreList = await (
      await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })
    ).json();
    assert.equal(afterRestoreList.items.some((i) => i._id === String(archRootId)), false);
    assert.equal(afterRestoreList.items.some((i) => i._id === String(archChildId)), false);

    // 4. Category Manager Restore -> disappears from Archive Center automatically
    await fetch(`${baseUrl}/api/v1/categories/${activeRootId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({}),
    });
    const afterCatMgrRestore = await (
      await fetch(`${baseUrl}/api/v1/admin/archive`, {
        headers: { Authorization: `Bearer ${editorToken}` },
      })
    ).json();
    assert.equal(afterCatMgrRestore.items.some((i) => i._id === String(activeRootId)), false);

    // Missing category ID returns 404 cleanly
    const missingId = new mongoose.Types.ObjectId();
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/archive/categories/${missingId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
        body: JSON.stringify({}),
      })).status,
      404
    );
  });
});
