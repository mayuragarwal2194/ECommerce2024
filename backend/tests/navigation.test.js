const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const AuditLog = require('../models/auditLog');
const Category = require('../models/category');
const CmsPage = require('../models/cmsPage');
const NavigationMenu = require('../models/navigationMenu');
const NavigationMenuItem = require('../models/navigationMenuItem');
const { publicNavigationRoutes, adminNavigationRoutes } = require('../routes/navigationRoutes');

const makeQuery = (resultOrFn, onQueryMeta = null) => {
  const meta = { select: null, limit: null };
  const resolveVal = async () => {
    if (onQueryMeta) onQueryMeta({ ...meta });
    return typeof resultOrFn === 'function' ? resultOrFn(meta) : resultOrFn;
  };
  const query = {
    sort: () => query,
    select: (fields) => {
      meta.select = fields;
      return query;
    },
    limit: (count) => {
      meta.limit = count;
      return query;
    },
    lean: () => resolveVal(),
    then: (resolve, reject) => resolveVal().then(resolve, reject),
  };
  return query;
};

describe('Navigation Manager API & Validation', () => {
  const adminStore = new Map();
  const menuStore = new Map();
  const itemStore = new Map();
  const categoryStore = new Map();
  const auditLogs = [];
  const bulkWriteCalls = [];
  const queryCalls = [];

  let server;
  let baseUrl;
  let superToken;
  let viewerToken;

  const orig = {
    AdminFindById: Admin.findById,
    AuditCreate: AuditLog.create,
    CatFind: Category.find,
    CatFindById: Category.findById,
    PageFind: CmsPage.find,
    MenuFind: NavigationMenu.find,
    MenuFindOne: NavigationMenu.findOne,
    MenuFindById: NavigationMenu.findById,
    MenuFindByIdAndDelete: NavigationMenu.findByIdAndDelete,
    MenuSave: NavigationMenu.prototype.save,
    ItemFind: NavigationMenuItem.find,
    ItemFindById: NavigationMenuItem.findById,
    ItemFindByIdAndDelete: NavigationMenuItem.findByIdAndDelete,
    ItemDeleteMany: NavigationMenuItem.deleteMany,
    ItemCount: NavigationMenuItem.countDocuments,
    ItemExists: NavigationMenuItem.exists,
    ItemBulkWrite: NavigationMenuItem.bulkWrite,
    ItemSave: NavigationMenuItem.prototype.save,
    AdminSecret: process.env.ADMIN_JWT_SECRET,
  };

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-nav';

    const superId = new mongoose.Types.ObjectId();
    adminStore.set(String(superId), {
      _id: superId,
      name: 'Superadmin',
      email: 'super@marwar.test',
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
      role: null,
    });

    const viewerId = new mongoose.Types.ObjectId();
    adminStore.set(String(viewerId), {
      _id: viewerId,
      name: 'NavViewer',
      email: 'navviewer@marwar.test',
      isSuperadmin: false,
      isActive: true,
      tokenVersion: 0,
      role: { name: 'NavViewer', isActive: true, permissions: ['navigation.view'] },
      permissionOverrides: { grant: [], deny: [] },
    });

    superToken = jwt.sign(
      { admin: { id: String(superId), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );
    viewerToken = jwt.sign(
      { admin: { id: String(viewerId), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    Admin.findById = (id) => ({
      populate: async () => adminStore.get(String(id)) || null,
    });

    AuditLog.create = async (entry) => {
      auditLogs.push(entry);
      return entry;
    };

    Category.find = (filter = {}) =>
      makeQuery(
        () => {
          let items = Array.from(categoryStore.values());
          if (filter.isActive !== undefined) {
            items = items.filter((c) => c.isActive === filter.isActive);
          }
          return items.map((c) => ({ ...c }));
        },
        (meta) => queryCalls.push({ model: 'Category', ...meta })
      );

    Category.findById = (id) =>
      makeQuery(() => {
        const found = categoryStore.get(String(id));
        return found ? { ...found } : null;
      });

    CmsPage.find = () => makeQuery(() => []);

    NavigationMenu.find = () =>
      makeQuery(() => Array.from(menuStore.values()).map((m) => ({ ...m })));

    NavigationMenu.findOne = (filter = {}) =>
      makeQuery(() => {
        for (const m of menuStore.values()) {
          if (filter._id?.$ne && String(m._id) === String(filter._id.$ne)) continue;
          if (filter.location && m.location !== filter.location) continue;
          if (filter.isActive !== undefined && m.isActive !== filter.isActive) continue;
          return { ...m };
        }
        return null;
      });

    NavigationMenu.findById = (id) =>
      makeQuery(() => {
        const found = menuStore.get(String(id));
        return found ? new NavigationMenu(found) : null;
      });

    NavigationMenu.findByIdAndDelete = async (id) => {
      const found = menuStore.get(String(id)) || null;
      menuStore.delete(String(id));
      return found;
    };

    NavigationMenu.prototype.save = async function saveMenu() {
      const plain = this.toObject();
      menuStore.set(String(plain._id), plain);
      return plain;
    };

    NavigationMenuItem.find = (filter = {}) =>
      makeQuery(
        () => {
          let items = Array.from(itemStore.values());
          if (filter.menu) items = items.filter((it) => String(it.menu) === String(filter.menu));
          if (filter.isActive !== undefined) items = items.filter((it) => it.isActive === filter.isActive);
          return items.map((it) => ({ ...it }));
        },
        (meta) => queryCalls.push({ model: 'NavigationMenuItem', ...meta })
      );

    NavigationMenuItem.findById = (id) =>
      makeQuery(() => {
        const found = itemStore.get(String(id));
        return found ? new NavigationMenuItem(found) : null;
      });

    NavigationMenuItem.findByIdAndDelete = async (id) => {
      const found = itemStore.get(String(id)) || null;
      itemStore.delete(String(id));
      return found;
    };

    NavigationMenuItem.deleteMany = async (filter = {}) => {
      if (filter._id?.$in) {
        filter._id.$in.forEach((id) => itemStore.delete(String(id)));
      } else if (filter.menu) {
        for (const [k, v] of itemStore.entries()) {
          if (String(v.menu) === String(filter.menu)) itemStore.delete(k);
        }
      }
      return { ok: 1 };
    };

    NavigationMenuItem.countDocuments = async (filter = {}) =>
      Array.from(itemStore.values()).filter((it) => !filter.menu || String(it.menu) === String(filter.menu)).length;

    NavigationMenuItem.exists = async (filter = {}) => {
      for (const it of itemStore.values()) {
        if (filter.menu && String(it.menu) === String(filter.menu)) return { _id: it._id };
        if (filter.parent && String(it.parent || '') === String(filter.parent)) return { _id: it._id };
      }
      return null;
    };

    NavigationMenuItem.bulkWrite = async (ops = []) => {
      bulkWriteCalls.push(ops);
      ops.forEach((op) => {
        if (op.updateOne) {
          const idStr = String(op.updateOne.filter._id);
          const existing = itemStore.get(idStr);
          if (existing && op.updateOne.update?.$set) {
            itemStore.set(idStr, { ...existing, ...op.updateOne.update.$set });
          }
        }
      });
      return { modifiedCount: ops.length };
    };

    NavigationMenuItem.prototype.save = async function saveItem() {
      const plain = this.toObject();
      itemStore.set(String(plain._id), plain);
      return plain;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/v1/navigation', publicNavigationRoutes);
    app.use('/api/v1/admin/navigation', adminNavigationRoutes);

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
    Category.findById = orig.CatFindById;
    CmsPage.find = orig.PageFind;
    NavigationMenu.find = orig.MenuFind;
    NavigationMenu.findOne = orig.MenuFindOne;
    NavigationMenu.findById = orig.MenuFindById;
    NavigationMenu.findByIdAndDelete = orig.MenuFindByIdAndDelete;
    NavigationMenu.prototype.save = orig.MenuSave;
    NavigationMenuItem.find = orig.ItemFind;
    NavigationMenuItem.findById = orig.ItemFindById;
    NavigationMenuItem.findByIdAndDelete = orig.ItemFindByIdAndDelete;
    NavigationMenuItem.deleteMany = orig.ItemDeleteMany;
    NavigationMenuItem.countDocuments = orig.ItemCount;
    NavigationMenuItem.exists = orig.ItemExists;
    NavigationMenuItem.bulkWrite = orig.ItemBulkWrite;
    NavigationMenuItem.prototype.save = orig.ItemSave;
    process.env.ADMIN_JWT_SECRET = orig.AdminSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    menuStore.clear();
    itemStore.clear();
    categoryStore.clear();
    auditLogs.length = 0;
    bulkWriteCalls.length = 0;
    queryCalls.length = 0;
  });

  it('enforces RBAC and records audit logs on menu and item mutations', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/admin/navigation/menus`);
    assert.equal(unauth.status, 401);

    const viewOk = await fetch(`${baseUrl}/api/v1/admin/navigation/menus`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(viewOk.status, 200);

    const forbidCreate = await fetch(`${baseUrl}/api/v1/admin/navigation/menus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({ name: 'Header', location: 'header' }),
    });
    assert.equal(forbidCreate.status, 403);

    const createOk = await fetch(`${baseUrl}/api/v1/admin/navigation/menus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'Header', location: 'header' }),
    });
    assert.equal(createOk.status, 201);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'navigation_menu.created');
  });

  it('validates link targets, blocks unsafe URLs, and prevents circular menu nesting', async () => {
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });

    // Unsafe URL rejected
    const badUrl = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Bad', linkType: 'customUrl', url: 'javascript:alert(1)' }),
    });
    assert.equal(badUrl.status, 400);

    // Non-existent category rejected
    const badCat = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        label: 'Missing Cat',
        linkType: 'category',
        referenceId: new mongoose.Types.ObjectId().toString(),
      }),
    });
    assert.equal(badCat.status, 400);

    // Create parent & child items
    const pRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Shop', linkType: 'page', url: '/shop', sortOrder: 1 }),
    });
    const parentItem = await pRes.json();

    const cRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        label: 'Contact',
        linkType: 'page',
        url: '/contact',
        parent: parentItem._id,
        sortOrder: 0,
      }),
    });
    const childItem = await cRes.json();

    // Circular nesting: setting parentItem.parent = childItem._id must fail with 400
    const cycleRes = await fetch(`${baseUrl}/api/v1/admin/navigation/items/${parentItem._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ parent: childItem._id }),
    });
    assert.equal(cycleRes.status, 400);
  });

  it('builds ordered public menu tree, expands active category children, and hides inactive items', async () => {
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Main Header', location: 'header', isActive: true });

    const menId = new mongoose.Types.ObjectId();
    const shirtsId = new mongoose.Types.ObjectId();
    const hiddenCatId = new mongoose.Types.ObjectId();

    categoryStore.set(String(menId), { _id: menId, name: 'men', slug: 'men', parent: null, level: 0, sortOrder: 0, isActive: true });
    categoryStore.set(String(shirtsId), { _id: shirtsId, name: 'shirts', slug: 'shirts', parent: menId, level: 1, sortOrder: 0, isActive: true });
    categoryStore.set(String(hiddenCatId), { _id: hiddenCatId, name: 'hidden', slug: 'hidden', parent: menId, level: 1, sortOrder: 1, isActive: false });

    const item1 = new mongoose.Types.ObjectId();
    const item2 = new mongoose.Types.ObjectId();
    const itemInactive = new mongoose.Types.ObjectId();

    itemStore.set(String(item1), {
      _id: item1,
      menu: menuId,
      parent: null,
      label: 'Shop',
      linkType: 'page',
      url: '/shop',
      sortOrder: 2,
      isActive: true,
    });
    itemStore.set(String(item2), {
      _id: item2,
      menu: menuId,
      parent: null,
      label: 'Men',
      linkType: 'category',
      referenceId: menId,
      sortOrder: 1,
      isActive: true,
      displaySettings: { isMegaMenu: true, includeCategoryChildren: true, maxDepth: 2 },
    });
    itemStore.set(String(itemInactive), {
      _id: itemInactive,
      menu: menuId,
      parent: null,
      label: 'Draft Link',
      linkType: 'customUrl',
      url: '/draft',
      sortOrder: 0,
      isActive: false,
    });

    const res = await fetch(`${baseUrl}/api/v1/navigation/header`);
    assert.equal(res.status, 200);
    const body = await res.json();

    // Only active items returned, ordered by sortOrder (Men=1, Shop=2)
    assert.equal(body.items.length, 2);
    assert.equal(body.items[0].label, 'Men');
    assert.equal(body.items[0].resolvedUrl, '/c/men');
    // Only active category child expanded
    assert.equal(body.items[0].children.length, 1);
    assert.equal(body.items[0].children[0].resolvedUrl, '/c/shirts');
    assert.equal(body.items[1].label, 'Shop');

    // Inactive menu returns 404
    const missingRes = await fetch(`${baseUrl}/api/v1/navigation/footer`);
    assert.equal(missingRes.status, 404);
  });

  it('batch reorders root and nested siblings, normalizes sortOrder, skips unchanged updates, and logs single audit event', async () => {
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });

    const rootA = new mongoose.Types.ObjectId();
    const rootB = new mongoose.Types.ObjectId();
    const rootC = new mongoose.Types.ObjectId();
    const child1 = new mongoose.Types.ObjectId();
    const child2 = new mongoose.Types.ObjectId();

    itemStore.set(String(rootA), { _id: rootA, menu: menuId, parent: null, label: 'A', linkType: 'customUrl', url: '/a', sortOrder: -5, isActive: true });
    itemStore.set(String(rootB), { _id: rootB, menu: menuId, parent: null, label: 'B', linkType: 'customUrl', url: '/b', sortOrder: 10, isActive: true });
    itemStore.set(String(rootC), { _id: rootC, menu: menuId, parent: null, label: 'C', linkType: 'customUrl', url: '/c', sortOrder: 10, isActive: true });
    itemStore.set(String(child1), { _id: child1, menu: menuId, parent: rootA, label: 'C1', linkType: 'customUrl', url: '/c1', sortOrder: 4, isActive: true });
    itemStore.set(String(child2), { _id: child2, menu: menuId, parent: rootA, label: 'C2', linkType: 'customUrl', url: '/c2', sortOrder: 4, isActive: true });

    // Reorder roots: [rootC, rootA, rootB] -> sortOrders become 1, 2, 3
    const rootRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        parentId: null,
        orderedItemIds: [String(rootC), String(rootA), String(rootB)],
      }),
    });
    assert.equal(rootRes.status, 200);
    const rootBody = await rootRes.json();
    assert.equal(rootBody.updatedCount, 3);
    assert.equal(itemStore.get(String(rootC)).sortOrder, 1);
    assert.equal(itemStore.get(String(rootA)).sortOrder, 2);
    assert.equal(itemStore.get(String(rootB)).sortOrder, 3);
    assert.equal(bulkWriteCalls.length, 1);

    await new Promise((r) => setTimeout(r, 20));
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'navigation_menu.reordered');
    assert.equal(auditLogs[0].entityType, 'NavigationMenu');
    assert.equal(auditLogs[0].entityId, String(menuId));

    // Re-submitting identical order causes 0 unnecessary bulkWrite calls
    const unchangedRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        parentId: null,
        orderedItemIds: [String(rootC), String(rootA), String(rootB)],
      }),
    });
    assert.equal(unchangedRes.status, 200);
    const unchangedBody = await unchangedRes.json();
    assert.equal(unchangedBody.updatedCount, 0);
    assert.equal(bulkWriteCalls.length, 1);

    // Reorder nested siblings under rootA: [child2, child1] -> 1, 2
    const nestedRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        parentId: String(rootA),
        orderedItemIds: [String(child2), String(child1)],
      }),
    });
    assert.equal(nestedRes.status, 200);
    const nestedBody = await nestedRes.json();
    assert.equal(nestedBody.updatedCount, 2);
    assert.equal(itemStore.get(String(child2)).sortOrder, 1);
    assert.equal(itemStore.get(String(child1)).sortOrder, 2);

    // Empty sibling group under child2
    const emptyRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ parentId: String(child2), orderedItemIds: [] }),
    });
    assert.equal(emptyRes.status, 200);
    const emptyBody = await emptyRes.json();
    assert.equal(emptyBody.updatedCount, 0);
  });

  it('validates auth, RBAC, IDs, cross-menu/parent items, and stale sibling conflicts on batch reorder', async () => {
    const menuId = new mongoose.Types.ObjectId();
    const otherMenuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });
    menuStore.set(String(otherMenuId), { _id: otherMenuId, name: 'Footer', location: 'footer', isActive: true });

    const root1 = new mongoose.Types.ObjectId();
    const root2 = new mongoose.Types.ObjectId();
    const child1 = new mongoose.Types.ObjectId();
    const otherMenuItem = new mongoose.Types.ObjectId();

    itemStore.set(String(root1), { _id: root1, menu: menuId, parent: null, label: 'R1', linkType: 'customUrl', url: '/1', sortOrder: 1, isActive: true });
    itemStore.set(String(root2), { _id: root2, menu: menuId, parent: null, label: 'R2', linkType: 'customUrl', url: '/2', sortOrder: 2, isActive: true });
    itemStore.set(String(child1), { _id: child1, menu: menuId, parent: root1, label: 'C1', linkType: 'customUrl', url: '/c1', sortOrder: 1, isActive: true });
    itemStore.set(String(otherMenuItem), { _id: otherMenuItem, menu: otherMenuId, parent: null, label: 'Other', linkType: 'customUrl', url: '/o', sortOrder: 1, isActive: true });

    // 401 unauthenticated
    const unauth = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentId: null, orderedItemIds: [String(root2), String(root1)] }),
    });
    assert.equal(unauth.status, 401);

    // 403 RBAC viewer denied
    const forbid = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({ parentId: null, orderedItemIds: [String(root2), String(root1)] }),
    });
    assert.equal(forbid.status, 403);

    const patchReorder = (targetMenuId, payload) =>
      fetch(`${baseUrl}/api/v1/admin/navigation/menus/${targetMenuId}/reorder`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify(payload),
      });

    // Invalid menu ID
    assert.equal((await patchReorder('not-an-id', { parentId: null, orderedItemIds: [] })).status, 400);

    // Missing menu
    assert.equal((await patchReorder(new mongoose.Types.ObjectId(), { parentId: null, orderedItemIds: [] })).status, 404);

    // Invalid parent ID format & cross-menu parent
    assert.equal((await patchReorder(menuId, { parentId: 'bad-parent', orderedItemIds: [] })).status, 400);
    assert.equal((await patchReorder(menuId, { parentId: String(otherMenuItem), orderedItemIds: [] })).status, 400);

    // Malformed / duplicate item IDs
    assert.equal((await patchReorder(menuId, { parentId: null, orderedItemIds: ['bad-id'] })).status, 400);
    assert.equal((await patchReorder(menuId, { parentId: null, orderedItemIds: [String(root1), String(root1)] })).status, 400);

    // Cross-parent item rejected with 400
    assert.equal((await patchReorder(menuId, { parentId: null, orderedItemIds: [String(root1), String(child1)] })).status, 400);

    // Cross-menu item rejected with 400
    assert.equal((await patchReorder(menuId, { parentId: null, orderedItemIds: [String(root1), String(otherMenuItem)] })).status, 400);

    // Missing sibling IDs (incomplete / stale sibling set) -> 409
    assert.equal((await patchReorder(menuId, { parentId: null, orderedItemIds: [String(root1)] })).status, 409);

    // Extra unrelated / deleted ID alongside existing -> 409
    assert.equal(
      (await patchReorder(menuId, { parentId: null, orderedItemIds: [String(root1), String(root2), new mongoose.Types.ObjectId().toString()] })).status,
      409
    );

    // Simulated concurrent change: another root item added before request completes -> 409
    const root3 = new mongoose.Types.ObjectId();
    itemStore.set(String(root3), { _id: root3, menu: menuId, parent: null, label: 'R3', linkType: 'customUrl', url: '/3', sortOrder: 3, isActive: true });
    assert.equal((await patchReorder(menuId, { parentId: null, orderedItemIds: [String(root2), String(root1)] })).status, 409);
  });

  it('rejects protocol-relative, backslash, control-char, and unsafe URLs while allowing safe routes', async () => {
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });

    const invalidUrls = [
      '//evil.example/phish',
      '///evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'java\tscript:alert(1)',
      'vbscript:msgbox(1)',
      'data:text/html,<script>alert(1)</script>',
      'https://user:pass@evil.example',
      'https:evil.example',
      'https://',
      '   ',
    ];

    for (const badUrl of invalidUrls) {
      const res = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ label: 'Test', linkType: 'customUrl', url: badUrl }),
      });
      assert.equal(res.status, 400, `Expected 400 for URL: ${JSON.stringify(badUrl)}`);
    }

    const validUrls = [
      '/',
      '/shop',
      '/c/men?sort=asc',
      '#',
      '#top-section',
      'https://marwar.example/about',
      'http://localhost:3000/pages/faq',
    ];

    for (const goodUrl of validUrls) {
      const res = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ label: 'Valid', linkType: 'customUrl', url: goodUrl }),
      });
      assert.equal(res.status, 201, `Expected 201 for URL: ${JSON.stringify(goodUrl)}`);
    }
  });

  it('rejects null, empty, and non-numeric sortOrder on create/update while preserving omitted & valid values', async () => {
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });

    const invalidOrders = [null, '', '   ', 'abc', true, {}];
    for (const badOrder of invalidOrders) {
      const createBad = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ label: 'Bad Order', linkType: 'customUrl', url: '/ok', sortOrder: badOrder }),
      });
      assert.equal(createBad.status, 400, `Expected create 400 for sortOrder=${JSON.stringify(badOrder)}`);
    }

    // Omitted sortOrder defaults to 0
    const createdOmittedRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Default Order', linkType: 'customUrl', url: '/default' }),
    });
    assert.equal(createdOmittedRes.status, 201);
    const createdOmitted = await createdOmittedRes.json();
    assert.equal(createdOmitted.sortOrder, 0);

    // Valid numeric string accepted on create
    const createdStrRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'String Order', linkType: 'customUrl', url: '/str', sortOrder: '7' }),
    });
    assert.equal(createdStrRes.status, 201);
    const createdStr = await createdStrRes.json();
    assert.equal(createdStr.sortOrder, 7);

    // Invalid sortOrder rejected on PUT and preserves previous sortOrder
    for (const badOrder of invalidOrders) {
      const putBad = await fetch(`${baseUrl}/api/v1/admin/navigation/items/${createdStr._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ sortOrder: badOrder }),
      });
      assert.equal(putBad.status, 400, `Expected update 400 for sortOrder=${JSON.stringify(badOrder)}`);
    }
    assert.equal(itemStore.get(String(createdStr._id)).sortOrder, 7);

    // Omitting sortOrder on PUT preserves existing value
    const putOmitted = await fetch(`${baseUrl}/api/v1/admin/navigation/items/${createdStr._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Renamed' }),
    });
    assert.equal(putOmitted.status, 200);
    assert.equal(itemStore.get(String(createdStr._id)).sortOrder, 7);
  });

  it('records accurate entityId and metadata in audit logs across menu and item mutations', async () => {
    const createMenuRes = await fetch(`${baseUrl}/api/v1/admin/navigation/menus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'Header', location: 'header' }),
    });
    const createdMenu = await createMenuRes.json();

    const item1Res = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${createdMenu._id}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Shop', linkType: 'customUrl', url: '/shop', sortOrder: 1 }),
    });
    const item1 = await item1Res.json();

    const item2Res = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${createdMenu._id}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Blog', linkType: 'customUrl', url: '/blog', sortOrder: 2 }),
    });
    const item2 = await item2Res.json();

    await fetch(`${baseUrl}/api/v1/admin/navigation/items/${item1._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'All Shop' }),
    });

    await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${createdMenu._id}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ parentId: null, orderedItemIds: [String(item2._id), String(item1._id)] }),
    });

    await fetch(`${baseUrl}/api/v1/admin/navigation/items/${item2._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });

    await new Promise((r) => setTimeout(r, 25));

    const menuCreateLog = auditLogs.find((l) => l.action === 'navigation_menu.created');
    const itemCreateLogs = auditLogs.filter((l) => l.action === 'navigation_item.created');
    const itemUpdateLog = auditLogs.find((l) => l.action === 'navigation_item.updated');
    const reorderLog = auditLogs.find((l) => l.action === 'navigation_menu.reordered');
    const itemDeleteLog = auditLogs.find((l) => l.action === 'navigation_item.deleted');

    assert.equal(menuCreateLog.entityId, String(createdMenu._id));
    assert.equal(itemCreateLogs[0].entityId, String(item1._id));
    assert.equal(itemCreateLogs[1].entityId, String(item2._id));
    assert.equal(itemUpdateLog.entityId, String(item1._id));
    assert.equal(reorderLog.entityId, String(createdMenu._id));
    assert.equal(reorderLog.metadata.updatedCount, 2);
    assert.equal(reorderLog.metadata.parentId, null);
    assert.equal(itemDeleteLog.entityId, String(item2._id));
  });

  it('prevents infinite recursion in buildCategorySubtree, bounds public queries, and sanitizes 500 errors', async () => {
    const { buildCategorySubtree } = require('../controllers/navigationController')._helpers;

    // Circular category graph A <-> B plus deep chain must terminate safely and enforce max depth <= 4
    const catA = new mongoose.Types.ObjectId();
    const catB = new mongoose.Types.ObjectId();
    const circularCats = [
      { _id: catA, name: 'A', slug: 'a', parent: catB, sortOrder: 1 },
      { _id: catB, name: 'B', slug: 'b', parent: catA, sortOrder: 1 },
    ];
    const cyclicTree = buildCategorySubtree(catA, circularCats, 99);
    assert.equal(cyclicTree.length, 1);
    assert.equal(cyclicTree[0].children.length, 0);

    // Excessive depth chain (6 levels) is capped cleanly at MAX_CATEGORY_SUBTREE_DEPTH (4)
    const deepRoot = new mongoose.Types.ObjectId();
    const deepIds = Array.from({ length: 6 }, () => new mongoose.Types.ObjectId());
    const deepCats = deepIds.map((id, idx) => ({
      _id: id,
      name: `L${idx + 1}`,
      slug: `l-${idx + 1}`,
      parent: idx === 0 ? deepRoot : deepIds[idx - 1],
      sortOrder: 1,
    }));
    const deepTree = buildCategorySubtree(deepRoot, deepCats, 99);
    let nodeCursor = deepTree[0];
    let observedDepth = 0;
    while (nodeCursor) {
      observedDepth += 1;
      nodeCursor = nodeCursor.children?.[0] || null;
    }
    assert.equal(observedDepth, 4);

    // Public route applies .select() and .limit()
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });
    const itemId = new mongoose.Types.ObjectId();
    itemStore.set(String(itemId), {
      _id: itemId,
      menu: menuId,
      parent: null,
      label: 'Shop',
      linkType: 'customUrl',
      url: '/shop',
      sortOrder: 1,
      isActive: true,
    });

    const okRes = await fetch(`${baseUrl}/api/v1/navigation/header`);
    assert.equal(okRes.status, 200);
    const navCall = queryCalls.find((q) => q.model === 'NavigationMenuItem');
    assert.ok(navCall?.select, 'Expected field projection on public NavigationMenuItem query');
    assert.equal(navCall?.limit, 500);

    // Error sanitization: simulate internal DB exception
    const savedMenuFindOne = NavigationMenu.findOne;
    const savedConsoleError = console.error;
    console.error = () => {};
    NavigationMenu.findOne = () => {
      throw new Error('ECONNREFUSED secret_internal_host:27017');
    };
    try {
      const errRes = await fetch(`${baseUrl}/api/v1/navigation/header`);
      assert.equal(errRes.status, 500);
      const errBody = await errRes.json();
      assert.equal(errBody.message, 'Failed to load navigation menu.');
      assert.equal(errBody.error, undefined);
      assert.ok(!JSON.stringify(errBody).includes('secret_internal_host'));
    } finally {
      NavigationMenu.findOne = savedMenuFindOne;
      console.error = savedConsoleError;
    }
  });
});
