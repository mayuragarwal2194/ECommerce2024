const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const Product = require('../models/product');
const TopCategory = require('../models/topCategory');
const ParentCategory = require('../models/parentCategory');
const ChildCategory = require('../models/childCategory');
const Size = require('../models/size');

const productRoutes = require('../routes/productRoutes');
const topCategoryRoutes = require('../routes/topCategoryRoutes');
const parentCategoryRoutes = require('../routes/parentCategoryRoutes');
const childCategoryRoutes = require('../routes/childCategoryRoutes');
const couponRoutes = require('../routes/couponRoutes');
const shippingRoutes = require('../routes/shippingRoutes');
const sizeRoutes = require('../routes/sizeRoutes');

const { PERMISSION_KEYS } = require('../config/permissions');

describe('Route Protection & Permission Enforcement', () => {
  const admins = new Map();
  let server;
  let baseUrl;

  const origAdminFindById = Admin.findById;
  const origProductFind = Product.find;
  const origTopFind = TopCategory.find;
  const origParentFind = ParentCategory.find;
  const origChildFind = ChildCategory.find;
  const origSizeFind = Size.find;
  const origSizeFindOne = Size.findOne;
  const origSizeSave = Size.prototype.save;

  const origAdminSecret = process.env.ADMIN_JWT_SECRET;
  const origCustomerSecret = process.env.JWT_SECRET;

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
    jwt.sign(
      {
        user: { id: new mongoose.Types.ObjectId().toString() },
      },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-route-protection';
    process.env.JWT_SECRET = 'test-customer-secret-route-protection';

    Admin.findById = (id) => ({
      populate: async () => admins.get(String(id)) || null,
    });

    Product.find = () => ({
      populate: () => ({
        populate: async () => [],
      }),
    });
    TopCategory.find = () => ({
      populate: () => ({
        exec: async () => [],
      }),
    });
    ParentCategory.find = () => ({
      populate: () => ({
        populate: async () => [],
      }),
    });
    ChildCategory.find = () => ({
      populate: () => ({
        populate: async () => [],
      }),
    });
    Size.find = async () => [];
    Size.findOne = async () => null;
    Size.prototype.save = async function saveStub() {
      return this;
    };

    const app = express();
    app.use(express.json());
    app.use('/products', productRoutes);
    app.use('/api/v1/topcategories', topCategoryRoutes);
    app.use('/api/v1/parentcategories', parentCategoryRoutes);
    app.use('/api/v1/childcategories', childCategoryRoutes);
    app.use('/api/v1/coupon', couponRoutes);
    app.use('/api/v1/shipping', shippingRoutes);
    app.use('/api/v1/size', sizeRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    Admin.findById = origAdminFindById;
    Product.find = origProductFind;
    TopCategory.find = origTopFind;
    ParentCategory.find = origParentFind;
    ChildCategory.find = origChildFind;
    Size.find = origSizeFind;
    Size.findOne = origSizeFindOne;
    Size.prototype.save = origSizeSave;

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
  });

  it('includes all expected permission keys in the catalog', () => {
    const expected = [
      'products.view',
      'products.create',
      'products.update',
      'products.delete',
      'categories.view',
      'categories.create',
      'categories.update',
      'categories.delete',
      'coupons.view',
      'coupons.manage',
      'shipping.view',
      'shipping.manage',
      'sizes.view',
      'sizes.manage',
      'reviews.view',
      'reviews.approve',
      'reviews.reject',
      'reviews.delete',
      'admins.view',
      'admins.create',
      'admins.manage',
      'roles.view',
      'roles.create',
      'roles.manage',
    ];

    for (const key of expected) {
      assert.ok(PERMISSION_KEYS.includes(key), `Missing permission key: ${key}`);
    }
  });

  it('rejects unauthenticated requests (no token) with 401 on all protected mutation routes', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const endpoints = [
      ['POST', '/products/add'],
      ['PUT', `/products/${fakeId}`],
      ['DELETE', `/products/${fakeId}`],
      ['POST', '/api/v1/topcategories'],
      ['PUT', `/api/v1/topcategories/${fakeId}`],
      ['DELETE', `/api/v1/topcategories/${fakeId}`],
      ['POST', '/api/v1/parentcategories'],
      ['PUT', `/api/v1/parentcategories/${fakeId}`],
      ['DELETE', `/api/v1/parentcategories/${fakeId}`],
      ['POST', '/api/v1/childcategories'],
      ['PUT', `/api/v1/childcategories/${fakeId}`],
      ['DELETE', `/api/v1/childcategories/${fakeId}`],
      ['POST', '/api/v1/coupon'],
      ['PUT', `/api/v1/coupon/${fakeId}`],
      ['DELETE', `/api/v1/coupon/${fakeId}`],
      ['POST', '/api/v1/shipping'],
      ['PUT', `/api/v1/shipping/${fakeId}`],
      ['DELETE', `/api/v1/shipping/${fakeId}`],
      ['POST', '/api/v1/size'],
    ];

    for (const [method, endpoint] of endpoints) {
      const res = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.equal(res.status, 401, `${method} ${endpoint} should return 401 without token`);
    }
  });

  it('rejects customer JWT tokens on Admin-protected endpoints with 401', async () => {
    const customerToken = signCustomerJwt();
    const fakeId = new mongoose.Types.ObjectId().toString();
    const endpoints = [
      ['POST', '/products/add'],
      ['POST', '/api/v1/topcategories'],
      ['POST', '/api/v1/coupon'],
      ['POST', '/api/v1/shipping'],
      ['POST', '/api/v1/size'],
      ['DELETE', `/products/${fakeId}`],
    ];

    for (const [method, endpoint] of endpoints) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      assert.equal(res.status, 401, `${method} ${endpoint} must reject customer JWT`);
    }
  });

  it('rejects invalid and revoked (stale tokenVersion) Admin tokens with 401', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const adminDoc = {
      _id: adminId,
      isActive: true,
      isSuperadmin: false,
      tokenVersion: 2,
      role: { isActive: true, permissions: ['sizes.manage'] },
      permissionOverrides: { grant: [], deny: [] },
    };
    admins.set(String(adminId), adminDoc);

    const staleToken = signAdminJwt({ _id: adminId, tokenVersion: 1 });
    const staleRes = await fetch(`${baseUrl}/api/v1/size`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${staleToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sizeName: 'XL', description: 'Extra Large' }),
    });
    assert.equal(staleRes.status, 401);

    const invalidRes = await fetch(`${baseUrl}/api/v1/size`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer invalid.jwt.token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sizeName: 'XL', description: 'Extra Large' }),
    });
    assert.equal(invalidRes.status, 401);
  });

  it('returns 403 when authenticated Admin lacks the required permission', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const adminDoc = {
      _id: adminId,
      isActive: true,
      isSuperadmin: false,
      tokenVersion: 0,
      role: { isActive: true, permissions: ['products.view'] },
      permissionOverrides: { grant: [], deny: [] },
    };
    admins.set(String(adminId), adminDoc);
    const token = signAdminJwt(adminDoc);

    const endpoints = [
      ['POST', '/products/add'],
      ['PUT', `/products/${new mongoose.Types.ObjectId()}`],
      ['DELETE', `/products/${new mongoose.Types.ObjectId()}`],
      ['POST', '/api/v1/topcategories'],
      ['POST', '/api/v1/coupon'],
      ['POST', '/api/v1/shipping'],
      ['POST', '/api/v1/size'],
    ];

    for (const [method, endpoint] of endpoints) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 403, `${method} ${endpoint} should return 403 without permission`);
    }
  });

  it('allows authenticated Admin with required permission to reach the controller', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const adminDoc = {
      _id: adminId,
      isActive: true,
      isSuperadmin: false,
      tokenVersion: 0,
      role: { isActive: true, permissions: ['sizes.manage'] },
      permissionOverrides: { grant: [], deny: [] },
    };
    admins.set(String(adminId), adminDoc);
    const token = signAdminJwt(adminDoc);

    const res = await fetch(`${baseUrl}/api/v1/size`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sizeName: 'XXL', description: 'Double XL' }),
    });
    assert.equal(res.status, 201);
  });

  it('keeps public storefront GET routes accessible without authentication', async () => {
    const publicGets = [
      '/products',
      '/api/v1/topcategories',
      '/api/v1/parentcategories',
      '/api/v1/childcategories',
      '/api/v1/size',
    ];

    for (const endpoint of publicGets) {
      const res = await fetch(`${baseUrl}${endpoint}`);
      assert.equal(res.status, 200, `GET ${endpoint} should remain publicly accessible`);
    }
  });

  it('rejects unauthorized upload requests before Multer writes any file to disk', async () => {
    const uploadDir = path.resolve(__dirname, '..', 'uploads', 'featured');
    const beforeFiles = fs.existsSync(uploadDir) ? new Set(fs.readdirSync(uploadDir)) : new Set();

    const adminId = new mongoose.Types.ObjectId();
    const adminDoc = {
      _id: adminId,
      isActive: true,
      isSuperadmin: false,
      tokenVersion: 0,
      role: { isActive: true, permissions: ['products.view'] },
      permissionOverrides: { grant: [], deny: [] },
    };
    admins.set(String(adminId), adminDoc);
    const forbiddenToken = signAdminJwt(adminDoc);

    const form = new FormData();
    form.append('name', 'Unauthorized Product');
    form.append(
      'featuredImage',
      new Blob([Buffer.from('fake-image-bytes')], { type: 'image/png' }),
      'unauthorized-test.png'
    );

    const unauthRes = await fetch(`${baseUrl}/products/add`, {
      method: 'POST',
      body: form,
    });
    assert.equal(unauthRes.status, 401);

    const forbiddenRes = await fetch(`${baseUrl}/products/add`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${forbiddenToken}` },
      body: form,
    });
    assert.equal(forbiddenRes.status, 403);

    const afterFiles = fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir) : [];
    const newlyCreated = afterFiles.filter((file) => !beforeFiles.has(file));
    assert.deepEqual(newlyCreated, [], 'No file should be written to disk for unauthorized uploads');
  });
});
