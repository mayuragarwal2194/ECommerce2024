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

const categoryRoutes = require('../routes/categoryRoutes');
const productRoutes = require('../routes/productRoutes');

const makeQuery = (resultOrFn) => {
  const resolveVal = async () =>
    typeof resultOrFn === 'function' ? resultOrFn() : resultOrFn;
  const query = {
    sort: () => query,
    skip: () => query,
    limit: () => query,
    populate: () => query,
    lean: () => resolveVal(),
    distinct: async () => {
      const rows = await resolveVal();
      return Array.isArray(rows) ? rows.map((r) => r._id) : [];
    },
    then: (resolve, reject) => resolveVal().then(resolve, reject),
  };
  return query;
};

describe('Unified Category Architecture', () => {
  const categoryStore = new Map();
  const productStore = new Map();
  const adminStore = new Map();

  let server;
  let baseUrl;
  let adminToken;
  let readOnlyToken;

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
    ProdCount: Product.countDocuments,
    ProdExists: Product.exists,
    AdminSecret: process.env.ADMIN_JWT_SECRET,
  };

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-unified-cat';

    const superAdminId = new mongoose.Types.ObjectId();
    adminStore.set(String(superAdminId), {
      _id: superAdminId,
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
      name: 'Viewer',
      email: 'viewer@marwar.test',
      isSuperadmin: false,
      isActive: true,
      tokenVersion: 0,
      role: { name: 'Viewer', isActive: true, permissions: ['categories.view'] },
      permissionOverrides: { grant: [], deny: [] },
    });

    adminToken = jwt.sign(
      { admin: { id: String(superAdminId), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );
    readOnlyToken = jwt.sign(
      { admin: { id: String(viewerId), tokenVersion: 0 }, tokenType: 'admin' },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

    Admin.findById = (id) => ({
      populate: async () => adminStore.get(String(id)) || null,
    });

    Category.find = (filter = {}) =>
      makeQuery(() => {
        let items = Array.from(categoryStore.values());
        if (filter.isActive !== undefined) {
          items = items.filter((c) => c.isActive === filter.isActive);
        }
        if (filter.parent !== undefined) {
          items = items.filter((c) => String(c.parent || '') === String(filter.parent || ''));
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
          return { ...cat };
        }
        return null;
      });

    Category.findById = (id) =>
      makeQuery(() => {
        const found = categoryStore.get(String(id));
        if (!found) return null;
        return new Category(found);
      });

    Category.findByIdAndDelete = async (id) => {
      const found = categoryStore.get(String(id)) || null;
      categoryStore.delete(String(id));
      return found;
    };

    Category.exists = async (filter = {}) => {
      if (filter._id) return categoryStore.has(String(filter._id)) ? { _id: filter._id } : null;
      if (filter.parent !== undefined) {
        for (const cat of categoryStore.values()) {
          if (String(cat.parent || '') === String(filter.parent || '')) return { _id: cat._id };
        }
      }
      return null;
    };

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

    Product.countDocuments = async (filter = {}) => {
      const list = await Product.find(filter);
      return list.length;
    };

    Product.exists = async (filter = {}) => {
      if (filter.category) {
        for (const prod of productStore.values()) {
          if (String(prod.category) === String(filter.category)) return { _id: prod._id };
        }
      }
      return null;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/v1/categories', categoryRoutes);
    app.use('/products', productRoutes);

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
    Product.countDocuments = orig.ProdCount;
    Product.exists = orig.ProdExists;
    process.env.ADMIN_JWT_SECRET = orig.AdminSecret;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    categoryStore.clear();
    productStore.clear();
  });

  it('defines Category schema with parent:null default and Product ref to Category', () => {
    const doc = new Category({ name: 'Apparel', slug: 'apparel' });
    assert.equal(doc.parent, null);
    assert.equal(doc.level, 0);
    assert.equal(doc.isActive, true);
    assert.equal(Product.schema.path('category').options.ref, 'Category');
  });

  it('supports arbitrary-depth category creation, slug uniqueness, and parent validation', async () => {
    // Reject unauthenticated or unauthorized creation
    const unauthRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Women' }),
    });
    assert.equal(unauthRes.status, 401);

    const forbidRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${readOnlyToken}` },
      body: JSON.stringify({ name: 'Women' }),
    });
    assert.equal(forbidRes.status, 403);

    // Level 0 root
    const r0 = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Women' }),
    });
    assert.equal(r0.status, 201);
    const c0 = await r0.json();
    assert.equal(c0.slug, 'women');
    assert.equal(c0.level, 0);
    assert.equal(c0.ancestors.length, 0);

    // Duplicate slug rejected
    const dup = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Women' }),
    });
    assert.equal(dup.status, 409);

    // Missing parent rejected
    const badParent = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Ethnic', parent: new mongoose.Types.ObjectId().toString() }),
    });
    assert.equal(badParent.status, 400);

    // Level 1 -> Level 2 -> Level 3 (4 levels total)
    const r1 = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Ethnic Wear', parent: c0._id }),
    });
    const c1 = await r1.json();
    assert.equal(c1.level, 1);

    const r2 = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Kurtas', parent: c1._id }),
    });
    const c2 = await r2.json();
    assert.equal(c2.level, 2);

    const r3 = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Festive Kurtas', parent: c2._id }),
    });
    const c3 = await r3.json();
    assert.equal(c3.level, 3);
    assert.deepEqual(c3.ancestors, [c0._id, c1._id, c2._id]);
    assert.equal(c3.path, `${c0._id}/${c1._id}/${c2._id}/${c3._id}`);
  });

  it('prevents circular parent relationships and cascades hierarchy updates on move', async () => {
    const rootId = new mongoose.Types.ObjectId();
    const otherRootId = new mongoose.Types.ObjectId();
    const childId = new mongoose.Types.ObjectId();
    const grandId = new mongoose.Types.ObjectId();

    categoryStore.set(String(rootId), { _id: rootId, name: 'Root', slug: 'root', parent: null, ancestors: [], level: 0, path: String(rootId), isActive: true });
    categoryStore.set(String(otherRootId), { _id: otherRootId, name: 'Other', slug: 'other', parent: null, ancestors: [], level: 0, path: String(otherRootId), isActive: true });
    categoryStore.set(String(childId), { _id: childId, name: 'Child', slug: 'child', parent: rootId, ancestors: [rootId], level: 1, path: `${rootId}/${childId}`, isActive: true });
    categoryStore.set(String(grandId), { _id: grandId, name: 'Grand', slug: 'grand', parent: childId, ancestors: [rootId, childId], level: 2, path: `${rootId}/${childId}/${grandId}`, isActive: true });

    // Self-parenting blocked
    const selfRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ parent: String(rootId) }),
    });
    assert.equal(selfRes.status, 400);

    // Moving root under its own grandchild blocked
    const cycleRes = await fetch(`${baseUrl}/api/v1/categories/${rootId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ parent: String(grandId) }),
    });
    assert.equal(cycleRes.status, 400);

    // Move child under otherRoot -> grand's ancestors/level/path must cascade
    const moveRes = await fetch(`${baseUrl}/api/v1/categories/${childId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ parent: String(otherRootId) }),
    });
    assert.equal(moveRes.status, 200);
    const updatedGrand = categoryStore.get(String(grandId));
    assert.equal(updatedGrand.level, 2);
    assert.deepEqual(updatedGrand.ancestors.map(String), [String(otherRootId), String(childId)]);
    assert.equal(updatedGrand.path, `${otherRootId}/${childId}/${grandId}`);
  });

  it('blocks deletion when category has children or products, and serves descendant-inclusive product queries', async () => {
    const rootId = new mongoose.Types.ObjectId();
    const leafId = new mongoose.Types.ObjectId();
    const prodId = new mongoose.Types.ObjectId();

    categoryStore.set(String(rootId), { _id: rootId, name: 'Men', slug: 'men', parent: null, ancestors: [], level: 0, path: String(rootId), isActive: true });
    categoryStore.set(String(leafId), { _id: leafId, name: 'Shirts', slug: 'shirts', parent: rootId, ancestors: [rootId], level: 1, path: `${rootId}/${leafId}`, isActive: true });
    productStore.set(String(prodId), { _id: prodId, id: 1, itemName: 'Linen Shirt', newPrice: 99, category: leafId });

    const delRoot = await fetch(`${baseUrl}/api/v1/categories/${rootId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRoot.status, 409);

    const delLeaf = await fetch(`${baseUrl}/api/v1/categories/${leafId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delLeaf.status, 409);

    // Unified descendant-inclusive product listing by slug and ID
    const bySlugRes = await fetch(`${baseUrl}/products/by-category/men`);
    assert.equal(bySlugRes.status, 200);
    const bySlugBody = await bySlugRes.json();
    assert.equal(bySlugBody.total, 1);
    assert.equal(String(bySlugBody.products[0]._id), String(prodId));

    const byIdRes = await fetch(`${baseUrl}/products/by-category/${rootId}`);
    assert.equal(byIdRes.status, 200);
    const byIdBody = await byIdRes.json();
    assert.equal(byIdBody.total, 1);

    const missingCatRes = await fetch(`${baseUrl}/products/by-category/nonexistent-category`);
    assert.equal(missingCatRes.status, 404);
  });

  it('supports removeImage flag, enforces activeOnly/inactive 404 guards, and cleans up failed uploads', async () => {
    const catId = new mongoose.Types.ObjectId();
    const inactiveId = new mongoose.Types.ObjectId();
    const prodId = new mongoose.Types.ObjectId();

    categoryStore.set(String(catId), {
      _id: catId,
      name: 'Active Cat',
      slug: 'active-cat',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(catId),
      image: 'uploads/categories/old.png',
      isActive: true,
    });
    categoryStore.set(String(inactiveId), {
      _id: inactiveId,
      name: 'Hidden Cat',
      slug: 'hidden-cat',
      parent: null,
      ancestors: [],
      level: 0,
      path: String(inactiveId),
      isActive: false,
    });
    productStore.set(String(prodId), { _id: prodId, id: 99, itemName: 'Hidden Item', newPrice: 10, category: inactiveId });

    // removeImage clears saved image
    const remRes = await fetch(`${baseUrl}/api/v1/categories/${catId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ removeImage: 'true' }),
    });
    assert.equal(remRes.status, 200);
    assert.equal(categoryStore.get(String(catId)).image, '');

    // Inactive category: authorized admin lookup succeeds, unauthenticated / activeOnly=true / public product listing return 404
    const unauthHiddenGet = await fetch(`${baseUrl}/api/v1/categories/hidden-cat`);
    assert.equal(unauthHiddenGet.status, 404);

    const adminGet = await fetch(`${baseUrl}/api/v1/categories/hidden-cat`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminGet.status, 200);

    const publicGet = await fetch(`${baseUrl}/api/v1/categories/hidden-cat?activeOnly=true`);
    assert.equal(publicGet.status, 404);

    const publicProds = await fetch(`${baseUrl}/products/by-category/hidden-cat`);
    assert.equal(publicProds.status, 404);

    // Inactive root category must return 404 on unified public product endpoint by ID,
    // even if an active child category exists beneath it
    const activeChildUnderInactiveId = new mongoose.Types.ObjectId();
    categoryStore.set(String(activeChildUnderInactiveId), {
      _id: activeChildUnderInactiveId,
      name: 'Child Under Hidden',
      slug: 'child-under-hidden',
      parent: inactiveId,
      ancestors: [inactiveId],
      level: 1,
      path: `${inactiveId}/${activeChildUnderInactiveId}`,
      isActive: true,
    });
    const childProdId = new mongoose.Types.ObjectId();
    productStore.set(String(childProdId), {
      _id: childProdId,
      id: 100,
      itemName: 'Nested Under Inactive',
      newPrice: 20,
      category: activeChildUnderInactiveId,
    });

    const inactiveByIdProds = await fetch(`${baseUrl}/products/by-category/${inactiveId}`);
    assert.equal(inactiveByIdProds.status, 404);

    // Failed upload cleanup removes temp file on 409 duplicate slug
    const { createCategory } = require('../controllers/categoryController');
    const tempDir = path.join(__dirname, '..', 'uploads', 'categories');
    fs.mkdirSync(tempDir, { recursive: true });
    const tempFilePath = path.join(tempDir, `test-cleanup-${Date.now()}.txt`);
    fs.writeFileSync(tempFilePath, 'temp');

    let statusCode = 200;
    const mockReq = {
      body: { name: 'Active Cat', slug: 'active-cat' },
      files: [{ fieldname: 'image', path: path.relative(path.join(__dirname, '..'), tempFilePath) }],
    };
    const mockRes = {
      status(code) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    };
    await createCategory(mockReq, mockRes);
    assert.equal(statusCode, 409);
    assert.equal(fs.existsSync(tempFilePath), false);
  });

  it('filters inactive ancestors on activeOnly category detail and cleans up invalid product category uploads', async () => {
    const { getCategoryByIdOrSlug } = require('../controllers/categoryController');
    const { addProduct } = require('../controllers/productController');

    const prevFindOne = Category.findOne;
    const prevFind = Category.find;
    try {
      const catId = new mongoose.Types.ObjectId();
      const inactiveAncId = new mongoose.Types.ObjectId();
      const activeAncId = new mongoose.Types.ObjectId();

      const makeDetailQuery = (doc) => {
        const q = {
          populate: () => q,
          sort: () => q,
          lean: async () => doc,
        };
        return q;
      };

      Category.findOne = () =>
        makeDetailQuery({
          _id: catId,
          name: 'Leaf',
          slug: 'leaf',
          isActive: true,
          ancestors: [
            { _id: inactiveAncId, name: 'Inactive Root', slug: 'inactive-root', level: 0, isActive: false },
            { _id: activeAncId, name: 'Active Mid', slug: 'active-mid', level: 1, isActive: true },
          ],
        });
      Category.find = () => makeDetailQuery([]);

      let publicPayload = null;
      await getCategoryByIdOrSlug(
        { params: { idOrSlug: 'leaf' }, query: { activeOnly: 'true' } },
        {
          status() {
            return this;
          },
          json(body) {
            publicPayload = body;
            return this;
          },
        }
      );
      assert.equal(publicPayload.ancestors.length, 1);
      assert.equal(publicPayload.ancestors[0].slug, 'active-mid');

      let adminPayload = null;
      await getCategoryByIdOrSlug(
        {
          params: { idOrSlug: 'leaf' },
          query: {},
          headers: { authorization: `Bearer ${adminToken}` },
        },
        {
          status() {
            return this;
          },
          json(body) {
            adminPayload = body;
            return this;
          },
        }
      );
      assert.equal(adminPayload.ancestors.length, 2);
    } finally {
      Category.findOne = prevFindOne;
      Category.find = prevFind;
    }

    const featuredDir = path.join(__dirname, '..', 'uploads', 'featured');
    fs.mkdirSync(featuredDir, { recursive: true });
    const tempFilename = `test-prod-cleanup-${Date.now()}.txt`;
    const tempFeaturedPath = path.join(featuredDir, tempFilename);
    fs.writeFileSync(tempFeaturedPath, 'temp');

    let prodStatus = 200;
    let prodBody = null;
    const prevProdFindOne = Product.findOne;
    try {
      Product.findOne = async () => null;
      await addProduct(
        {
          body: { id: 999999, itemName: 'Test Item', category: 'invalid-category-id' },
          files: [{ fieldname: 'featuredImage', filename: tempFilename }],
        },
        {
          status(code) {
            prodStatus = code;
            return this;
          },
          json(body) {
            prodBody = body;
            return this;
          },
        }
      );
    } finally {
      Product.findOne = prevProdFindOne;
      if (fs.existsSync(tempFeaturedPath)) {
        fs.unlinkSync(tempFeaturedPath);
      }
    }
    assert.equal(prodStatus, 400);
    assert.equal(prodBody.message, 'Invalid category');
    assert.equal(fs.existsSync(tempFeaturedPath), false);
  });
});
