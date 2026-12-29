const fs = require('node:fs');
const path = require('node:path');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const Category = require('../models/category');
const Product = require('../models/product');
const NavigationMenu = require('../models/navigationMenu');
const NavigationMenuItem = require('../models/navigationMenuItem');
const CmsPage = require('../models/cmsPage');

const categoryRoutes = require('../routes/categoryRoutes');
const productRoutes = require('../routes/productRoutes');
const navigationRoutes = require('../routes/navigationRoutes');

const makeQuery = (resultOrFn, docTransform) => {
  const resolveVal = async () => {
    const val = typeof resultOrFn === 'function' ? resultOrFn() : resultOrFn;
    return docTransform ? docTransform(val) : val;
  };
  const query = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    select: () => query,
    populate: () => query,
    session: () => query,
    lean: () => resolveVal(),
    distinct: async () => {
      const rows = await resolveVal();
      return Array.isArray(rows) ? rows.map((r) => r._id) : [];
    },
    then: (resolve, reject) => resolveVal().then(resolve, reject),
  };
  return query;
};

describe('Category Lifecycle: Archive, Trash, Restore, Permanent Delete & Dependencies', () => {
  const categoryStore = new Map();
  const productStore = new Map();
  const menuStore = new Map();
  const navItemStore = new Map();
  const adminStore = new Map();

  let server;
  let baseUrl;
  let superToken;
  let editorToken;
  let deleterToken;
  let viewerToken;

  const orig = {
    AdminFindById: Admin.findById,
    CatFind: Category.find,
    CatFindOne: Category.findOne,
    CatFindById: Category.findById,
    CatFindByIdAndDelete: Category.findByIdAndDelete,
    CatExists: Category.exists,
    CatSave: Category.prototype.save,
    CatBulkWrite: Category.bulkWrite,
    ProdFind: Product.find,
    ProdFindOne: Product.findOne,
    ProdCount: Product.countDocuments,
    ProdExists: Product.exists,
    MenuFindOne: NavigationMenu.findOne,
    NavFind: NavigationMenuItem.find,
    NavExists: NavigationMenuItem.exists,
    NavCount: NavigationMenuItem.countDocuments,
    NavSave: NavigationMenuItem.prototype.save,
    PageFind: CmsPage.find,
    AdminSecret: process.env.ADMIN_JWT_SECRET,
  };

  const makeCategoryDoc = (plain) => {
    const doc = new Category(plain);
    doc.isNew = false;
    return doc;
  };

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-lifecycle';

    const makeAdmin = (id, name, perms, isSuperadmin = false) => {
      adminStore.set(String(id), {
        _id: id,
        name,
        email: `${name.toLowerCase()}@marwar.test`,
        isSuperadmin,
        isActive: true,
        tokenVersion: 0,
        role: isSuperadmin ? null : { name, isActive: true, permissions: perms },
        permissionOverrides: { grant: [], deny: [] },
      });
      return jwt.sign(
        { admin: { id: String(id), tokenVersion: 0 }, tokenType: 'admin' },
        process.env.ADMIN_JWT_SECRET,
        { expiresIn: '1h' }
      );
    };

    superToken = makeAdmin(new mongoose.Types.ObjectId(), 'Super', [], true);
    editorToken = makeAdmin(new mongoose.Types.ObjectId(), 'Editor', ['categories.view', 'categories.create', 'categories.update', 'navigation.manage']);
    deleterToken = makeAdmin(new mongoose.Types.ObjectId(), 'Deleter', ['categories.view', 'categories.delete']);
    viewerToken = makeAdmin(new mongoose.Types.ObjectId(), 'Viewer', ['categories.view']);

    Admin.findById = (id) => ({
      populate: async () => adminStore.get(String(id)) || null,
    });

    Category.find = (filter = {}) =>
      makeQuery(() => {
        let items = Array.from(categoryStore.values());
        if (filter.status && typeof filter.status === 'string') {
          items = items.filter((c) => (c.status || (c.isActive === false ? 'archived' : 'active')) === filter.status);
        }
        if (filter.isActive !== undefined) {
          items = items.filter((c) => c.isActive === filter.isActive);
        }
        if (filter.parent !== undefined) {
          if (filter.parent && typeof filter.parent === 'object' && Array.isArray(filter.parent.$in)) {
            const pSet = new Set(filter.parent.$in.map(String));
            items = items.filter((c) => c.parent && pSet.has(String(c.parent)));
          } else {
            items = items.filter((c) => String(c.parent || '') === String(filter.parent || ''));
          }
        }
        if (filter.ancestors !== undefined) {
          const target = String(filter.ancestors);
          items = items.filter((c) => (c.ancestors || []).map(String).includes(target));
        }
        if (filter.$or) {
          items = items.filter((c) =>
            filter.$or.some((cond) => {
              if (cond._id) return String(c._id) === String(cond._id);
              if (cond.ancestors) return (c.ancestors || []).map(String).includes(String(cond.ancestors));
              return false;
            })
          );
        }
        return items.map((c) => ({ ...c }));
      });

    Category.findOne = (filter = {}) =>
      makeQuery(() => {
        for (const cat of categoryStore.values()) {
          if (filter._id && typeof filter._id === 'object' && filter._id.$ne) {
            if (String(cat._id) === String(filter._id.$ne)) continue;
          } else if (filter._id && String(cat._id) !== String(filter._id)) {
            continue;
          }
          if (filter.slug && cat.slug !== filter.slug) continue;
          if (filter.isActive !== undefined && cat.isActive !== filter.isActive) continue;
          if (filter.status?.$nin && filter.status.$nin.includes(cat.status || 'active')) continue;

          const copy = { ...cat };
          // Populate ancestors & deletedBy when objects exist in stores
          if (Array.isArray(copy.ancestors)) {
            copy.ancestors = copy.ancestors.map((aid) => {
              const found = categoryStore.get(String(aid));
              return found ? { ...found } : aid;
            });
          }
          if (copy.deletedBy && adminStore.has(String(copy.deletedBy))) {
            const adm = adminStore.get(String(copy.deletedBy));
            copy.deletedBy = { _id: adm._id, name: adm.name, email: adm.email };
          }
          return copy;
        }
        return null;
      });

    Category.findById = (id) =>
      makeQuery(() => {
        const found = categoryStore.get(String(id));
        if (!found) return null;
        return makeCategoryDoc({
          ...found,
          parent: found.parent,
        });
      }, (val) => {
        // If populate was requested on plain objects in getCategoryImpact, resolve parent as object if available
        if (val && typeof val.toObject === 'function') {
          const obj = val.toObject();
          if (obj.parent && categoryStore.has(String(obj.parent))) {
            val._populatedParent = { ...categoryStore.get(String(obj.parent)) };
          }
        }
        return val;
      });

    // Preserve clean lean support with optional parent populate in findById
    Category.findById = (id) => {
      let populateParent = false;
      const resolveDoc = async (asLean) => {
        const found = categoryStore.get(String(id));
        if (!found) return null;
        if (!asLean) return makeCategoryDoc({ ...found });
        const copy = { ...found };
        if (populateParent && copy.parent && categoryStore.has(String(copy.parent))) {
          copy.parent = { ...categoryStore.get(String(copy.parent)) };
        }
        return copy;
      };
      const q = {
        populate: (field) => {
          if (field === 'parent') populateParent = true;
          return q;
        },
        select: () => q,
        session: () => q,
        lean: () => resolveDoc(true),
        then: (res, rej) => resolveDoc(false).then(res, rej),
      };
      return q;
    };

    Category.findByIdAndDelete = (id) =>
      makeQuery(() => {
        const found = categoryStore.get(String(id)) || null;
        categoryStore.delete(String(id));
        return found;
      });

    Category.exists = (filter = {}) =>
      makeQuery(() => {
        if (filter._id) return categoryStore.has(String(filter._id)) ? { _id: filter._id } : null;
        if (filter.parent !== undefined) {
          for (const cat of categoryStore.values()) {
            if (String(cat.parent || '') === String(filter.parent || '')) return { _id: cat._id };
          }
        }
        return null;
      });

    Category.prototype.save = async function saveStub() {
      const plain = this.toObject();
      categoryStore.set(String(plain._id), plain);
      return plain;
    };

    Category.bulkWrite = async (ops = []) => {
      for (const op of ops) {
        if (op.insertOne) {
          const doc = op.insertOne.document;
          categoryStore.set(String(doc._id), { ...doc });
        } else if (op.updateOne) {
          const id = String(op.updateOne.filter._id);
          const existing = categoryStore.get(id) || {};
          categoryStore.set(id, { ...existing, ...op.updateOne.update.$set });
        }
      }
      return { ok: 1 };
    };

    Product.find = (filter = {}) =>
      makeQuery(() => {
        let items = Array.from(productStore.values());
        if (filter.category?.$in) {
          const set = new Set(filter.category.$in.map(String));
          items = items.filter((p) => set.has(String(p.category)));
        } else if (filter.category) {
          items = items.filter((p) => String(p.category) === String(filter.category));
        }
        return items.map((p) => ({ ...p }));
      });

    Product.findOne = async () => null;

    Product.countDocuments = (filter = {}) =>
      makeQuery(() => {
        let items = Array.from(productStore.values());
        if (filter.category?.$in) {
          const set = new Set(filter.category.$in.map(String));
          items = items.filter((p) => set.has(String(p.category)));
        } else if (filter.category) {
          items = items.filter((p) => String(p.category) === String(filter.category));
        }
        return items.length;
      });

    Product.exists = (filter = {}) =>
      makeQuery(() => {
        for (const prod of productStore.values()) {
          if (filter.category && String(prod.category) === String(filter.category)) {
            return { _id: prod._id };
          }
        }
        return null;
      });

    NavigationMenu.findOne = (filter = {}) =>
      makeQuery(() => {
        for (const m of menuStore.values()) {
          if (filter.location && m.location !== filter.location) continue;
          if (filter.isActive !== undefined && m.isActive !== filter.isActive) continue;
          return { ...m };
        }
        return null;
      });

    NavigationMenuItem.find = (filter = {}) =>
      makeQuery(() => {
        let items = Array.from(navItemStore.values());
        if (filter.menu) items = items.filter((i) => String(i.menu) === String(filter.menu));
        if (filter.isActive !== undefined) items = items.filter((i) => i.isActive === filter.isActive);
        return items.map((i) => ({ ...i }));
      });

    const matchNavFilter = (item, filter = {}) => {
      if (filter.linkType && item.linkType !== filter.linkType) return false;
      if (filter.referenceId?.$in) {
        const set = new Set(filter.referenceId.$in.map(String));
        return set.has(String(item.referenceId));
      }
      if (filter.referenceId !== undefined) {
        return String(item.referenceId) === String(filter.referenceId);
      }
      return true;
    };

    NavigationMenuItem.exists = (filter = {}) =>
      makeQuery(() => {
        for (const it of navItemStore.values()) {
          if (matchNavFilter(it, filter)) return { _id: it._id };
        }
        return null;
      });

    NavigationMenuItem.countDocuments = (filter = {}) =>
      makeQuery(() => Array.from(navItemStore.values()).filter((it) => matchNavFilter(it, filter)).length);

    NavigationMenuItem.prototype.save = async function saveNavStub() {
      const plain = this.toObject();
      navItemStore.set(String(plain._id), plain);
      return plain;
    };

    CmsPage.find = () => makeQuery(() => []);

    const app = express();
    app.use(express.json());
    app.use('/api/v1/categories', categoryRoutes);
    app.use('/products', productRoutes);
    app.use('/api/v1/navigation', navigationRoutes.publicNavigationRoutes);
    app.use('/api/v1/admin/navigation', navigationRoutes.adminNavigationRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    Admin.findById = orig.AdminFindById;
    Category.find = orig.CatFind;
    Category.findOne = orig.CatFindOne;
    Category.findById = orig.CatFindById;
    Category.findByIdAndDelete = orig.CatFindByIdAndDelete;
    Category.exists = orig.CatExists;
    Category.prototype.save = orig.CatSave;
    Category.bulkWrite = orig.CatBulkWrite;
    Product.find = orig.ProdFind;
    Product.findOne = orig.ProdFindOne;
    Product.countDocuments = orig.ProdCount;
    Product.exists = orig.ProdExists;
    NavigationMenu.findOne = orig.MenuFindOne;
    NavigationMenuItem.find = orig.NavFind;
    NavigationMenuItem.exists = orig.NavExists;
    NavigationMenuItem.countDocuments = orig.NavCount;
    NavigationMenuItem.prototype.save = orig.NavSave;
    CmsPage.find = orig.PageFind;
    process.env.ADMIN_JWT_SECRET = orig.AdminSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    categoryStore.clear();
    productStore.clear();
    menuStore.clear();
    navItemStore.clear();
  });

  const seedTree = () => {
    const rootId = new mongoose.Types.ObjectId();
    const midId = new mongoose.Types.ObjectId();
    const leafId = new mongoose.Types.ObjectId();
    const prodId = new mongoose.Types.ObjectId();
    const menuId = new mongoose.Types.ObjectId();
    const navId = new mongoose.Types.ObjectId();

    categoryStore.set(String(rootId), {
      _id: rootId,
      name: 'Men',
      slug: 'men',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(rootId),
      isActive: true,
      status: 'active',
    });
    categoryStore.set(String(midId), {
      _id: midId,
      name: 'Sportswear',
      slug: 'sportswear',
      parent: rootId,
      ancestors: [rootId],
      level: 1,
      path: `${rootId}/${midId}`,
      isActive: true,
      status: 'active',
    });
    categoryStore.set(String(leafId), {
      _id: leafId,
      name: 'Sports Tshirts',
      slug: 'sports-tshirts',
      parent: midId,
      ancestors: [rootId, midId],
      level: 2,
      path: `${rootId}/${midId}/${leafId}`,
      isActive: true,
      status: 'active',
    });
    productStore.set(String(prodId), {
      _id: prodId,
      id: 101,
      itemName: 'Pro Runner Tee',
      newPrice: 999,
      category: leafId,
    });
    menuStore.set(String(menuId), {
      _id: menuId,
      name: 'Header Menu',
      location: 'header',
      isActive: true,
    });
    navItemStore.set(String(navId), {
      _id: navId,
      menu: menuId,
      parent: null,
      label: 'Sports Tees',
      linkType: 'category',
      referenceId: leafId,
      sortOrder: 1,
      isActive: true,
    });

    return { rootId, midId, leafId, prodId, menuId, navId };
  };

  it('archives and restores category subtree atomically while hiding from storefront & preserving products/nav', async () => {
    const { rootId, midId, leafId, prodId, navId } = seedTree();

    // Viewer cannot archive -> 403
    const forbidArchive = await fetch(`${baseUrl}/api/v1/categories/${rootId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(forbidArchive.status, 403);

    // Editor archives root -> cascades to mid and leaf, preserves products & nav
    const archRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
    });
    assert.equal(archRes.status, 200);
    const archBody = await archRes.json();
    assert.equal(archBody.affectedDescendantsCount, 2);
    assert.equal(archBody.preservedProductsCount, 1);
    assert.equal(archBody.navigationRefsCount, 1);

    assert.equal(categoryStore.get(String(rootId)).status, 'archived');
    assert.equal(categoryStore.get(String(midId)).status, 'archived');
    assert.equal(categoryStore.get(String(leafId)).status, 'archived');
    assert.ok(productStore.has(String(prodId)));
    assert.ok(navItemStore.has(String(navId)));

    // Public endpoints exclude archived category, products-by-category, and public navigation
    assert.equal((await (await fetch(`${baseUrl}/api/v1/categories?activeOnly=true`)).json()).length, 0);
    assert.equal((await fetch(`${baseUrl}/api/v1/categories/men?activeOnly=true`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/products/by-category/men`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/products/by-category/${leafId}`)).status, 404);
    const navRes = await (await fetch(`${baseUrl}/api/v1/navigation/header`)).json();
    assert.equal(navRes.items.length, 0);

    // Double archive rejected -> 409
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${rootId}/archive`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${editorToken}` },
      })).status,
      409
    );

    // Restoring child while parent is archived must fail -> 409
    const childRestoreFail = await fetch(`${baseUrl}/api/v1/categories/${midId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(childRestoreFail.status, 409);

    // Restoring root without restoreDescendants restores root ONLY; descendants remain archived
    const rootRestoreRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({ restoreDescendants: false }),
    });
    assert.equal(rootRestoreRes.status, 200);
    assert.equal(categoryStore.get(String(rootId)).status, 'active');
    assert.equal(categoryStore.get(String(midId)).status, 'archived');

    // Now archive root again and restore with restoreDescendants: true
    await fetch(`${baseUrl}/api/v1/categories/${rootId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorToken}` },
    });
    const fullRestoreRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
      body: JSON.stringify({ restoreDescendants: true }),
    });
    assert.equal(fullRestoreRes.status, 200);
    const fullRestoreBody = await fullRestoreRes.json();
    assert.equal(fullRestoreBody.restoredDescendantsCount, 2);
    assert.equal(categoryStore.get(String(leafId)).status, 'active');

    // Storefront products & nav are visible again after restore
    const prodRes = await fetch(`${baseUrl}/products/by-category/men`);
    assert.equal(prodRes.status, 200);
    assert.equal((await prodRes.json()).total, 1);
    const navRestored = await (await fetch(`${baseUrl}/api/v1/navigation/header`)).json();
    assert.equal(navRestored.items.length, 1);
  });

  it('moves subtree to Trash atomically, guards edits/links/assignments, supports restore, and requires elevation + dependency clearance for permanent delete', async () => {
    const { rootId, midId, leafId, prodId, menuId, navId } = seedTree();

    // Editor (no categories.delete) cannot trash -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${rootId}/trash`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${editorToken}` },
      })).status,
      403
    );

    // Deleter moves root -> entire subtree moves to Trash; product & nav items stay intact
    const trashRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}/trash`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${deleterToken}` },
    });
    assert.equal(trashRes.status, 200);
    assert.equal((await trashRes.json()).affectedDescendantsCount, 2);
    assert.equal(categoryStore.get(String(rootId)).status, 'trashed');
    assert.equal(categoryStore.get(String(leafId)).status, 'trashed');
    assert.ok(productStore.has(String(prodId)));

    // Excluded from normal Admin list and public APIs
    assert.equal((await (await fetch(`${baseUrl}/api/v1/categories`)).json()).length, 0);

    // Listed in Admin Trash endpoint with dependency counts
    const trashListRes = await fetch(`${baseUrl}/api/v1/categories/trash`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(trashListRes.status, 200);
    const trashList = await trashListRes.json();
    assert.equal(trashList.length, 3);
    const leafTrashRow = trashList.find((c) => String(c._id) === String(leafId));
    assert.equal(leafTrashRow.productCount, 1);
    assert.equal(leafTrashRow.navigationCount, 1);
    assert.equal(leafTrashRow.canPermanentDelete, false);

    // Cannot edit, archive, create child under, or link navigation to trashed category
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${rootId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
        body: JSON.stringify({ name: 'Renamed' }),
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${rootId}/archive`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${editorToken}` },
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
        body: JSON.stringify({ name: 'Sub', parent: String(rootId) }),
      })).status,
      409
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/admin/navigation/menus/${menuId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${editorToken}` },
        body: JSON.stringify({ label: 'Nav Leaf', linkType: 'category', referenceId: String(leafId) }),
      })).status,
      400
    );

    // Deleter WITHOUT categories.permanent_delete cannot permanently delete -> 403
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${leafId}/permanent`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deleterToken}` },
        body: JSON.stringify({ confirmName: 'Sports Tshirts' }),
      })).status,
      403
    );

    // Superadmin fails permanent delete without matching confirmName -> 400
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${leafId}/permanent`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ confirmName: 'Wrong Name' }),
      })).status,
      400
    );

    // Superadmin blocked by product reference -> 409
    const prodBlock = await fetch(`${baseUrl}/api/v1/categories/${leafId}/permanent`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ confirmName: 'Sports Tshirts' }),
    });
    assert.equal(prodBlock.status, 409);

    // Remove product ref -> now blocked by navigation link -> 409
    productStore.delete(String(prodId));
    const navBlock = await fetch(`${baseUrl}/api/v1/categories/${leafId}/permanent`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ confirmName: 'Sports Tshirts' }),
    });
    assert.equal(navBlock.status, 409);

    // Also parent (midId) blocked by child category -> 409
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${midId}/permanent`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ confirmName: 'Sportswear' }),
      })).status,
      409
    );

    // Remove nav reference -> impact shows canPermanentDelete: true -> permanent delete succeeds
    navItemStore.delete(String(navId));
    const impact = await (
      await fetch(`${baseUrl}/api/v1/categories/${leafId}/impact`, {
        headers: { Authorization: `Bearer ${superToken}` },
      })
    ).json();
    assert.equal(impact.canPermanentDelete, true);

    // Create dummy local image file to verify image deleted only after DB removal
    const tempDir = path.join(__dirname, '..', 'uploads', 'categories');
    fs.mkdirSync(tempDir, { recursive: true });
    const imgPath = path.join(tempDir, `perm-del-${Date.now()}.txt`);
    fs.writeFileSync(imgPath, 'test-image');
    categoryStore.get(String(leafId)).image = path.relative(path.join(__dirname, '..'), imgPath);

    const permRes = await fetch(`${baseUrl}/api/v1/categories/${leafId}/permanent`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ confirmName: 'Sports Tshirts' }),
    });
    assert.equal(permRes.status, 200);
    assert.equal(categoryStore.has(String(leafId)), false);
    assert.equal(fs.existsSync(imgPath), false);

    // Restore parent root & mid back to active
    const restoreParentRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ restoreDescendants: true }),
    });
    assert.equal(restoreParentRes.status, 200);
    assert.equal(categoryStore.get(String(rootId)).status, 'active');
    assert.equal(categoryStore.get(String(midId)).status, 'active');

    // Non-trashed active mid cannot be permanently deleted via /permanent -> 409
    assert.equal(
      (await fetch(`${baseUrl}/api/v1/categories/${midId}/permanent`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ confirmName: 'Sportswear' }),
      })).status,
      409
    );
  });

  it('prevents partial subtree corruption on bulkWrite error and rejects trashed category in product creation', async () => {
    const { rootId, leafId } = seedTree();

    const origBulk = Category.bulkWrite;
    Category.bulkWrite = async () => {
      throw new Error('Simulated write error');
    };
    try {
      const failTrash = await fetch(`${baseUrl}/api/v1/categories/${rootId}/trash`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}` },
      });
      assert.equal(failTrash.status, 500);
      // Subtree remains intact active
      assert.equal(categoryStore.get(String(rootId)).status, 'active');
      assert.equal(categoryStore.get(String(leafId)).status, 'active');
    } finally {
      Category.bulkWrite = origBulk;
    }

    // Now trash leaf and verify addProduct rejects trashed category
    await fetch(`${baseUrl}/api/v1/categories/${leafId}/trash`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superToken}` },
    });

    const addProdRes = await fetch(`${baseUrl}/products/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ id: 500, itemName: 'Invalid Cat Product', category: String(leafId) }),
    });
    assert.equal(addProdRes.status, 400);
    const addProdBody = await addProdRes.json();
    assert.match(addProdBody.message, /trashed/i);
  });

  it('blocks legacy DELETE bypass on active/archived categories, protects trashed detail unauthenticated, and preserves independent descendant states on restore', async () => {
    const { rootId, midId, leafId } = seedTree();

    // 1. Legacy DELETE on active category must fail (409) even with confirmName
    const delActive = await fetch(`${baseUrl}/api/v1/categories/${leafId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ confirmName: 'Sports Tshirts' }),
    });
    assert.equal(delActive.status, 409);

    // 2. Independently trash leafId at earlier timestamp T1, then archive root+mid at T2
    await fetch(`${baseUrl}/api/v1/categories/${leafId}/trash`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    categoryStore.get(String(leafId)).deletedAt = new Date(Date.now() - 60000);

    // Unauthenticated GET /:idOrSlug must NOT return a trashed category (404)
    const unauthTrashed = await fetch(`${baseUrl}/api/v1/categories/sports-tshirts`);
    assert.equal(unauthTrashed.status, 404);

    // Legacy DELETE on trashed category without confirmName fails (400), with wrong user fails (403)
    const legacyNoConfirm = await fetch(`${baseUrl}/api/v1/categories/${leafId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(legacyNoConfirm.status, 400);

    // Archive root -> archives mid, leaves leaf trashed
    await fetch(`${baseUrl}/api/v1/categories/${rootId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.equal(categoryStore.get(String(midId)).status, 'archived');
    assert.equal(categoryStore.get(String(leafId)).status, 'trashed');

    // Restore root with restoreDescendants: true -> mid restores, leaf MUST stay trashed!
    const archRestoreRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ restoreDescendants: true }),
    });
    assert.equal(archRestoreRes.status, 200);
    assert.equal(categoryStore.get(String(midId)).status, 'active');
    assert.equal(categoryStore.get(String(leafId)).status, 'trashed');

    // Now also test same-state batch preservation: trash mid at T2 (>2s later than leaf's T1), restore mid with restoreDescendants -> leaf stays trashed!
    await fetch(`${baseUrl}/api/v1/categories/${midId}/trash`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const restoreMidRes = await fetch(`${baseUrl}/api/v1/categories/${midId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ restoreDescendants: true }),
    });
    assert.equal(restoreMidRes.status, 200);
    assert.equal(categoryStore.get(String(midId)).status, 'active');
    assert.equal(categoryStore.get(String(leafId)).status, 'trashed');

    // Missing parent detection in impact & restore
    const orphanId = new mongoose.Types.ObjectId();
    const deletedParentId = new mongoose.Types.ObjectId();
    categoryStore.set(String(orphanId), {
      _id: orphanId,
      name: 'Orphan Leaf',
      slug: 'orphan-leaf',
      parent: deletedParentId,
      ancestors: [deletedParentId],
      level: 1,
      path: `${deletedParentId}/${orphanId}`,
      isActive: false,
      status: 'trashed',
      deletedAt: new Date(),
    });
    const orphanImpact = await (
      await fetch(`${baseUrl}/api/v1/categories/${orphanId}/impact`, {
        headers: { Authorization: `Bearer ${superToken}` },
      })
    ).json();
    assert.equal(orphanImpact.category.hasParent, true);
    assert.equal(orphanImpact.category.parentStatus, 'missing');

    const orphanRestore = await fetch(`${baseUrl}/api/v1/categories/${orphanId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(orphanRestore.status, 409);

    // Legacy category doc (no explicit `status` field) stays compatible on GET /categories
    const legacyId = new mongoose.Types.ObjectId();
    categoryStore.set(String(legacyId), {
      _id: legacyId,
      name: 'Legacy Active',
      slug: 'legacy-active',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(legacyId),
      isActive: true,
    });
    const publicList = await (await fetch(`${baseUrl}/api/v1/categories?activeOnly=true`)).json();
    const foundLegacy = publicList.find((c) => String(c._id) === String(legacyId));
    assert.ok(foundLegacy);
    assert.equal(foundLegacy.status, 'active');
  });

  it('enforces max lengths, normalizes underscores in slugs, and hides archived categories from unauthenticated list calls', async () => {
    const { rootId, leafId } = seedTree();

    // DEF-02: Underscore & mixed-case slug normalization
    const slugRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'QA_E2E_20261229 Test!' }),
    });
    assert.equal(slugRes.status, 201);
    const createdSlugCat = await slugRes.json();
    assert.equal(createdSlugCat.slug, 'qa-e2e-20261229-test');

    // DEF-01: Oversized name (>120) or slug (>140) rejected with 400 on create & update
    const longNameRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'A'.repeat(121), slug: 'short-slug' }),
    });
    assert.equal(longNameRes.status, 400);

    const longSlugRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'Valid Name', slug: 'a'.repeat(141) }),
    });
    assert.equal(longSlugRes.status, 400);

    const longUpdateRes = await fetch(`${baseUrl}/api/v1/categories/${leafId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ name: 'B'.repeat(121) }),
    });
    assert.equal(longUpdateRes.status, 400);

    // DEF-04: Archive leaf & trash mid, then test strict public visibility on both list & detail routes
    await fetch(`${baseUrl}/api/v1/categories/${leafId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    categoryStore.get(String(leafId)).archivedBy = new mongoose.Types.ObjectId();

    const unauthAll = await (await fetch(`${baseUrl}/api/v1/categories`)).json();
    assert.equal(unauthAll.some((c) => String(c._id) === String(leafId)), false);
    assert.equal(unauthAll.some((c) => String(c._id) === String(rootId)), true);
    const publicRoot = unauthAll.find((c) => String(c._id) === String(rootId));
    assert.equal('archivedAt' in publicRoot, false);
    assert.equal('archivedBy' in publicRoot, false);
    assert.equal('deletedAt' in publicRoot, false);
    assert.equal('deletedBy' in publicRoot, false);

    // Unauthenticated bypass attempts on list and detail endpoints
    assert.equal(
      (await (await fetch(`${baseUrl}/api/v1/categories?activeOnly=false`)).json()).some(
        (c) => String(c._id) === String(leafId)
      ),
      false
    );
    const unauthArchivedQuery = await (
      await fetch(`${baseUrl}/api/v1/categories?status=archived`)
    ).json();
    assert.equal(unauthArchivedQuery.some((c) => String(c._id) === String(leafId)), false);
    assert.equal(
      (await (await fetch(`${baseUrl}/api/v1/categories?status=trashed`)).json()).length,
      0
    );

    // Detail endpoint GET /api/v1/categories/:idOrSlug by ID and slug must reject archived/trashed publicly
    assert.equal((await fetch(`${baseUrl}/api/v1/categories/${leafId}`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/v1/categories/sports-tshirts`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/v1/categories/sports-tshirts?activeOnly=false`)).status, 404);

    // Forged/invalid, expired, wrong tokenVersion, inactive admin, and missing-permission tokens must fail closed (404 / excluded)
    const expiredToken = jwt.sign(
      { admin: { id: String(Array.from(adminStore.keys())[0]), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: -10 }
    );
    const wrongVersionToken = jwt.sign(
      { admin: { id: String(Array.from(adminStore.keys())[0]), tokenVersion: 99 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );
    const inactiveAdminId = new mongoose.Types.ObjectId();
    adminStore.set(String(inactiveAdminId), {
      _id: inactiveAdminId,
      name: 'Inactive',
      email: 'inactive@marwar.test',
      isSuperadmin: true,
      isActive: false,
      tokenVersion: 0,
      role: null,
    });
    const inactiveAdminToken = jwt.sign(
      { admin: { id: String(inactiveAdminId), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );
    const noViewAdminId = new mongoose.Types.ObjectId();
    adminStore.set(String(noViewAdminId), {
      _id: noViewAdminId,
      name: 'NoCatView',
      email: 'noview@marwar.test',
      isSuperadmin: false,
      isActive: true,
      tokenVersion: 0,
      role: { name: 'Other', isActive: true, permissions: ['products.view'] },
      permissionOverrides: { grant: [], deny: [] },
    });
    const noViewToken = jwt.sign(
      { admin: { id: String(noViewAdminId), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    for (const badToken of ['invalid.jwt.token', expiredToken, wrongVersionToken, inactiveAdminToken, noViewToken]) {
      const listRes = await (
        await fetch(`${baseUrl}/api/v1/categories`, {
          headers: { Authorization: `Bearer ${badToken}` },
        })
      ).json();
      assert.equal(listRes.some((c) => String(c._id) === String(leafId)), false);
      assert.equal(
        (await fetch(`${baseUrl}/api/v1/categories/${leafId}`, {
          headers: { Authorization: `Bearer ${badToken}` },
        })).status,
        404
      );
    }

    // Active root public detail strips admin lifecycle metadata and excludes archived children
    const publicRootDetail = await (
      await fetch(`${baseUrl}/api/v1/categories/men`)
    ).json();
    assert.equal('archivedAt' in publicRootDetail, false);
    assert.equal(
      publicRootDetail.children.some((c) => String(c._id) === String(leafId)),
      false
    );

    // Authorized Admin with categories.view can inspect archived category via list and detail
    const adminAll = await (
      await fetch(`${baseUrl}/api/v1/categories`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      })
    ).json();
    assert.equal(adminAll.some((c) => String(c._id) === String(leafId)), true);

    const adminDetail = await fetch(`${baseUrl}/api/v1/categories/${leafId}`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(adminDetail.status, 200);

    const adminArchivedOnly = await (
      await fetch(`${baseUrl}/api/v1/categories?status=archived`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      })
    ).json();
    assert.equal(adminArchivedOnly.length, 1);
    assert.equal(String(adminArchivedOnly[0]._id), String(leafId));
  });
});
