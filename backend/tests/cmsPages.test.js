const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const AuditLog = require('../models/auditLog');
const CmsPage = require('../models/cmsPage');
const Category = require('../models/category');
const NavigationMenu = require('../models/navigationMenu');
const NavigationMenuItem = require('../models/navigationMenuItem');
const { publicCmsPageRoutes, adminCmsPageRoutes } = require('../routes/cmsPageRoutes');
const { publicNavigationRoutes, adminNavigationRoutes } = require('../routes/navigationRoutes');

const makeQuery = (resultOrFn) => {
  const resolveVal = async () =>
    typeof resultOrFn === 'function' ? resultOrFn() : resultOrFn;
  const query = {
    sort: () => query,
    lean: () => resolveVal(),
    then: (resolve, reject) => resolveVal().then(resolve, reject),
  };
  return query;
};

describe('Phase 4.1: CMS Pages & Navigation Page Resolution', () => {
  const adminStore = new Map();
  const pageStore = new Map();
  const menuStore = new Map();
  const itemStore = new Map();
  const auditLogs = [];

  let server;
  let baseUrl;
  let superToken;
  let viewerToken;

  const orig = {
    AdminFindById: Admin.findById,
    AuditCreate: AuditLog.create,
    PageFind: CmsPage.find,
    PageFindOne: CmsPage.findOne,
    PageFindById: CmsPage.findById,
    PageFindByIdAndDelete: CmsPage.findByIdAndDelete,
    PageSave: CmsPage.prototype.save,
    CatFind: Category.find,
    MenuFindOne: NavigationMenu.findOne,
    MenuFindById: NavigationMenu.findById,
    ItemFind: NavigationMenuItem.find,
    ItemFindById: NavigationMenuItem.findById,
    ItemSave: NavigationMenuItem.prototype.save,
    AdminSecret: process.env.ADMIN_JWT_SECRET,
  };

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-cms-pages';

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
      name: 'PageViewer',
      email: 'pageviewer@marwar.test',
      isSuperadmin: false,
      isActive: true,
      tokenVersion: 0,
      role: { name: 'PageViewer', isActive: true, permissions: ['pages.view'] },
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

    CmsPage.find = (filter = {}) =>
      makeQuery(() => {
        let rows = Array.from(pageStore.values());
        if (filter.status) rows = rows.filter((p) => p.status === filter.status);
        return rows.map((p) => ({ ...p }));
      });

    CmsPage.findOne = (filter = {}) =>
      makeQuery(() => {
        for (const p of pageStore.values()) {
          if (filter._id?.$ne && String(p._id) === String(filter._id.$ne)) continue;
          if (filter.slug && p.slug !== filter.slug) continue;
          if (filter.status && p.status !== filter.status) continue;
          return { ...p };
        }
        return null;
      });

    CmsPage.findById = (id) =>
      makeQuery(() => {
        const found = pageStore.get(String(id));
        return found ? new CmsPage(found) : null;
      });

    CmsPage.findByIdAndDelete = async (id) => {
      const found = pageStore.get(String(id)) || null;
      pageStore.delete(String(id));
      return found;
    };

    CmsPage.prototype.save = async function savePage() {
      const plain = this.toObject();
      pageStore.set(String(plain._id), plain);
      return plain;
    };

    Category.find = () => makeQuery(() => []);

    NavigationMenu.findOne = (filter = {}) =>
      makeQuery(() => {
        for (const m of menuStore.values()) {
          if (filter.location && m.location !== filter.location) continue;
          if (filter.isActive !== undefined && m.isActive !== filter.isActive) continue;
          return { ...m };
        }
        return null;
      });

    NavigationMenu.findById = (id) =>
      makeQuery(() => {
        const found = menuStore.get(String(id));
        return found ? { ...found } : null;
      });

    NavigationMenuItem.find = (filter = {}) =>
      makeQuery(() => {
        let items = Array.from(itemStore.values());
        if (filter.menu) items = items.filter((it) => String(it.menu) === String(filter.menu));
        if (filter.isActive !== undefined) items = items.filter((it) => it.isActive === filter.isActive);
        return items.map((it) => ({ ...it }));
      });

    NavigationMenuItem.findById = (id) =>
      makeQuery(() => {
        const found = itemStore.get(String(id));
        return found ? new NavigationMenuItem(found) : null;
      });

    NavigationMenuItem.prototype.save = async function saveItem() {
      const plain = this.toObject();
      itemStore.set(String(plain._id), plain);
      return plain;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/v1/pages', publicCmsPageRoutes);
    app.use('/api/v1/admin/pages', adminCmsPageRoutes);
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
    CmsPage.find = orig.PageFind;
    CmsPage.findOne = orig.PageFindOne;
    CmsPage.findById = orig.PageFindById;
    CmsPage.findByIdAndDelete = orig.PageFindByIdAndDelete;
    CmsPage.prototype.save = orig.PageSave;
    Category.find = orig.CatFind;
    NavigationMenu.findOne = orig.MenuFindOne;
    NavigationMenu.findById = orig.MenuFindById;
    NavigationMenuItem.find = orig.ItemFind;
    NavigationMenuItem.findById = orig.ItemFindById;
    NavigationMenuItem.prototype.save = orig.ItemSave;
    process.env.ADMIN_JWT_SECRET = orig.AdminSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    pageStore.clear();
    menuStore.clear();
    itemStore.clear();
    auditLogs.length = 0;
  });

  it('enforces RBAC, validation, slug normalization/uniqueness, status lifecycle, and audit logs', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/admin/pages`);
    assert.equal(unauth.status, 401);

    const viewOk = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(viewOk.status, 200);

    const forbidCreate = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({ title: 'About Us' }),
    });
    assert.equal(forbidCreate.status, 403);

    // Missing/short title rejected
    const badTitle = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ title: 'A' }),
    });
    assert.equal(badTitle.status, 400);

    // Create draft page with normalized slug
    const createRes = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        title: 'About Us',
        slug: 'About Us!!',
        content: '# Our Story\nCrafted in Marwar.',
        seo: { title: 'About Marwar Shop', description: 'Heritage craft' },
      }),
    });
    assert.equal(createRes.status, 201);
    const draftPage = await createRes.json();
    assert.equal(draftPage.slug, 'about-us');
    assert.equal(draftPage.status, 'draft');
    assert.equal(draftPage.publishedAt, null);

    // Duplicate slug rejected with 409
    const dupSlug = await fetch(`${baseUrl}/api/v1/admin/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ title: 'About Duplicate', slug: 'about-us' }),
    });
    assert.equal(dupSlug.status, 409);

    // Draft page hidden from public API
    const publicDraft = await fetch(`${baseUrl}/api/v1/pages/about-us`);
    assert.equal(publicDraft.status, 404);

    // Publish via status endpoint sets publishedAt
    const pubRes = await fetch(`${baseUrl}/api/v1/admin/pages/${draftPage._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ status: 'published' }),
    });
    assert.equal(pubRes.status, 200);
    const published = await pubRes.json();
    assert.equal(published.status, 'published');
    assert.ok(published.publishedAt);
    const firstPublishedAt = published.publishedAt;

    // Unrelated edit does NOT reset publishedAt
    const editRes = await fetch(`${baseUrl}/api/v1/admin/pages/${draftPage._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ content: '# Updated Story' }),
    });
    assert.equal(editRes.status, 200);
    const edited = await editRes.json();
    assert.equal(edited.publishedAt, firstPublishedAt);

    // Public API returns published page with safe fields
    const publicOk = await fetch(`${baseUrl}/api/v1/pages/about-us`);
    assert.equal(publicOk.status, 200);
    const publicBody = await publicOk.json();
    assert.equal(publicBody.title, 'About Us');
    assert.equal(publicBody.status, undefined);

    // Archive hides from public API
    const archRes = await fetch(`${baseUrl}/api/v1/admin/pages/${draftPage._id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ status: 'archived' }),
    });
    assert.equal(archRes.status, 200);
    const publicArchived = await fetch(`${baseUrl}/api/v1/pages/about-us`);
    assert.equal(publicArchived.status, 404);

    // Delete page
    const delRes = await fetch(`${baseUrl}/api/v1/admin/pages/${draftPage._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(delRes.status, 200);

    await new Promise((r) => setTimeout(r, 20));
    assert.ok(auditLogs.some((l) => l.action === 'cms_page.created'));
    assert.ok(auditLogs.some((l) => l.action === 'cms_page.status_updated'));
    assert.ok(auditLogs.some((l) => l.action === 'cms_page.deleted'));
  });

  it('validates Navigation page targets and omits draft/archived/missing pages in public tree', async () => {
    const menuId = new mongoose.Types.ObjectId();
    menuStore.set(String(menuId), { _id: menuId, name: 'Header', location: 'header', isActive: true });

    const pubPageId = new mongoose.Types.ObjectId();
    const draftPageId = new mongoose.Types.ObjectId();
    pageStore.set(String(pubPageId), { _id: pubPageId, title: 'FAQ', slug: 'faq', status: 'published' });
    pageStore.set(String(draftPageId), { _id: draftPageId, title: 'Draft', slug: 'draft', status: 'draft' });

    // Draft page cannot be linked
    const draftLink = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Draft Link', linkType: 'page', referenceId: String(draftPageId) }),
    });
    assert.equal(draftLink.status, 400);

    // Missing page cannot be linked
    const missingLink = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        label: 'Missing Link',
        linkType: 'page',
        referenceId: new mongoose.Types.ObjectId().toString(),
      }),
    });
    assert.equal(missingLink.status, 400);

    // Published page links cleanly
    const okLink = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'FAQ', linkType: 'page', referenceId: String(pubPageId), sortOrder: 0 }),
    });
    assert.equal(okLink.status, 201);

    // Add a custom URL item to verify existing link types still work
    const urlLink = await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ label: 'Shop', linkType: 'customUrl', url: '/shop', sortOrder: 1 }),
    });
    assert.equal(urlLink.status, 201);

    // Public menu resolves /pages/faq
    const navRes1 = await fetch(`${baseUrl}/api/v1/navigation/header`);
    assert.equal(navRes1.status, 200);
    const navBody1 = await navRes1.json();
    assert.equal(navBody1.items.length, 2);
    assert.equal(navBody1.items[0].resolvedUrl, '/pages/faq');
    assert.equal(navBody1.items[1].resolvedUrl, '/shop');

    // If FAQ page is later archived, public menu omits it automatically
    pageStore.get(String(pubPageId)).status = 'archived';
    const navRes2 = await fetch(`${baseUrl}/api/v1/navigation/header`);
    const navBody2 = await navRes2.json();
    assert.equal(navBody2.items.length, 1);
    assert.equal(navBody2.items[0].label, 'Shop');
  });
});
