const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_key';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_secret';

const Admin = require('../models/admin');
const Coupon = require('../models/coupon');
const DeliveryInfo = require('../models/delivery');
const Cart = require('../models/cart');
const Product = require('../models/product');
const Order = require('../models/order');
const razorpayInstance = require('../utils/razorpayInstance');

const couponRoutes = require('../routes/couponRoutes');
const deliveryRoutes = require('../routes/deliveryRoutes');
const paymentRoutes = require('../routes/paymentRoutes');

describe('Production Security Hardening (Coupons, Delivery IDOR, Checkout)', () => {
  let server;
  let baseUrl;
  const admins = new Map();
  const coupons = new Map();
  const addresses = new Map();
  const carts = new Map();
  const products = new Map();
  const orders = new Map();

  let origAdminFindById;
  let origCouponFind;
  let origCouponFindOne;
  let origDeliveryFindOne;
  let origCartFindOne;
  let origProductFindById;
  let origOrderCreate;
  let origOrdersCreate;

  const customerAId = new mongoose.Types.ObjectId().toString();
  const customerBId = new mongoose.Types.ObjectId().toString();
  const addrAId = new mongoose.Types.ObjectId().toString();
  const addrBId = new mongoose.Types.ObjectId().toString();

  const signCustomerJwt = (userId) =>
    jwt.sign({ user: { id: userId } }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const signAdminJwt = (adminDoc) =>
    jwt.sign(
      {
        tokenType: 'admin',
        admin: {
          id: String(adminDoc._id),
          tokenVersion: adminDoc.tokenVersion ?? 0,
        },
      },
      process.env.ADMIN_JWT_SECRET,
      { expiresIn: '1h' }
    );

  before(async () => {
    process.env.ADMIN_JWT_SECRET = 'test-admin-secret-prod-sec';
    process.env.JWT_SECRET = 'test-customer-secret-prod-sec';

    origAdminFindById = Admin.findById;
    origCouponFind = Coupon.find;
    origCouponFindOne = Coupon.findOne;
    origDeliveryFindOne = DeliveryInfo.findOne;
    origCartFindOne = Cart.findOne;
    origProductFindById = Product.findById;
    origOrderCreate = Order.create;
    origOrdersCreate = razorpayInstance.orders.create;

    Admin.findById = (id) => ({
      populate: async () => admins.get(String(id)) || null,
    });

    Coupon.find = async (query = {}) => {
      const list = Array.from(coupons.values());
      if (query.isActive !== undefined) {
        return list.filter((c) => c.isActive === query.isActive);
      }
      return list;
    };

    Coupon.findOne = async (query = {}) => {
      if (query.code) {
        return coupons.get(query.code) || null;
      }
      return null;
    };

    DeliveryInfo.findOne = async (query = {}) => {
      const doc = addresses.get(String(query._id));
      if (!doc) return null;
      if (query.user && String(doc.user) !== String(query.user)) {
        return null;
      }
      return doc;
    };

    Cart.findOne = async (query = {}) => carts.get(String(query.userId)) || null;
    Product.findById = async (id) => products.get(String(id)) || null;
    Order.create = async (doc) => {
      const saved = { _id: new mongoose.Types.ObjectId(), ...doc };
      orders.set(saved.razorpayOrderId, saved);
      return saved;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/v1/coupon', couponRoutes);
    app.use('/api/v1/delivery-info', deliveryRoutes);
    app.use('/api/v1/payment', paymentRoutes);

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
    Coupon.find = origCouponFind;
    Coupon.findOne = origCouponFindOne;
    DeliveryInfo.findOne = origDeliveryFindOne;
    Cart.findOne = origCartFindOne;
    Product.findById = origProductFindById;
    Order.create = origOrderCreate;
    razorpayInstance.orders.create = origOrdersCreate;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    admins.clear();
    coupons.clear();
    addresses.clear();
    carts.clear();
    products.clear();
    orders.clear();

    const viewerAdminId = new mongoose.Types.ObjectId();
    admins.set(String(viewerAdminId), {
      _id: viewerAdminId,
      name: 'Coupon Viewer',
      email: 'viewer@test.local',
      isActive: true,
      isSuperadmin: false,
      tokenVersion: 0,
      role: {
        _id: new mongoose.Types.ObjectId(),
        name: 'Coupon Viewer',
        isActive: true,
        permissions: ['coupons.view'],
      },
      permissionOverrides: { grant: [], deny: [] },
    });

    const unprivilegedAdminId = new mongoose.Types.ObjectId();
    admins.set(String(unprivilegedAdminId), {
      _id: unprivilegedAdminId,
      name: 'No Coupon Perm',
      email: 'noperms@test.local',
      isActive: true,
      isSuperadmin: false,
      tokenVersion: 0,
      role: {
        _id: new mongoose.Types.ObjectId(),
        name: 'Product Viewer',
        isActive: true,
        permissions: ['products.view'],
      },
      permissionOverrides: { grant: [], deny: [] },
    });

    coupons.set('SAVE20', {
      code: 'SAVE20',
      discountType: 'percentage',
      discountValue: 20,
      minimumOrderValue: 500,
      maximumDiscountValue: 300,
      expiresAt: new Date(Date.now() + 86400000),
      isActive: true,
    });

    addresses.set(addrAId, {
      _id: addrAId,
      user: customerAId,
      fullName: 'Customer A',
      mobileNumber: '9999999991',
      addressLine1: '101 A Street',
      addressLine2: 'Sector A',
      pinCode: '302001',
      townCity: 'Jaipur',
      state: 'Rajasthan',
      country: 'India',
    });

    addresses.set(addrBId, {
      _id: addrBId,
      user: customerBId,
      fullName: 'Customer B',
      mobileNumber: '9999999992',
      addressLine1: '202 B Street',
      addressLine2: 'Sector B',
      pinCode: '342001',
      townCity: 'Jodhpur',
      state: 'Rajasthan',
      country: 'India',
    });
  });

  it('restricts GET /api/v1/coupon to Admins with coupons.view while keeping POST /verify working', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/v1/coupon`);
    assert.equal(unauthRes.status, 401);

    const customerRes = await fetch(`${baseUrl}/api/v1/coupon`, {
      headers: { Authorization: `Bearer ${signCustomerJwt(customerAId)}` },
    });
    assert.equal(customerRes.status, 401);

    const adminList = Array.from(admins.values());
    const unprivilegedToken = signAdminJwt(adminList[1]);
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/coupon`, {
      headers: { Authorization: `Bearer ${unprivilegedToken}` },
    });
    assert.equal(forbiddenRes.status, 403);

    const viewerToken = signAdminJwt(adminList[0]);
    const okRes = await fetch(`${baseUrl}/api/v1/coupon`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.data.length, 1);
    assert.equal(okBody.data[0].code, 'SAVE20');

    const verifyRes = await fetch(`${baseUrl}/api/v1/coupon/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'SAVE20', orderTotal: 1000 }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.data.code, 'SAVE20');
  });

  it('prevents Delivery Information IDOR on GET /api/v1/delivery-info/:addressId', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/v1/delivery-info/${addrAId}`);
    assert.equal(unauthRes.status, 401);

    const tokenA = signCustomerJwt(customerAId);

    const invalidIdRes = await fetch(`${baseUrl}/api/v1/delivery-info/not-a-valid-objectid`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(invalidIdRes.status, 400);

    const idorRes = await fetch(`${baseUrl}/api/v1/delivery-info/${addrBId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(idorRes.status, 404);

    const ownerRes = await fetch(`${baseUrl}/api/v1/delivery-info/${addrAId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(ownerRes.status, 200);
    const ownerBody = await ownerRes.json();
    assert.equal(ownerBody.fullName, 'Customer A');
  });

  it('requires customer auth and computes authoritative server-side cart total on /api/v1/payment/checkout', async () => {
    const unauthCheckout = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 100 }),
    });
    assert.equal(unauthCheckout.status, 401);

    const unauthVerify = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthVerify.status, 401);

    const tokenA = signCustomerJwt(customerAId);

    const emptyCartRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ amount: 100 }),
    });
    assert.equal(emptyCartRes.status, 400);

    const productId = new mongoose.Types.ObjectId().toString();
    const variantId = new mongoose.Types.ObjectId().toString();
    const sizeId = new mongoose.Types.ObjectId().toString();
    products.set(productId, {
      _id: productId,
      newPrice: 1000,
      stockStatus: 'In Stock',
      variants: [
        {
          _id: variantId,
          newPrice: 1000,
          sizeStock: new Map([[sizeId, 5]]),
        },
      ],
    });
    coupons.set('SAVE20', {
      code: 'SAVE20',
      discountType: 'percentage',
      discountValue: 20,
      minimumOrderValue: 0,
      isActive: true,
      expiresAt: new Date(Date.now() + 86400000),
    });
    carts.set(customerAId, {
      _id: new mongoose.Types.ObjectId(),
      userId: customerAId,
      items: [{ productId, variantId, size: sizeId, newPrice: 1, quantity: 1 }],
      totalPrice: 1,
      coupon: { code: 'SAVE20', discountAmount: 200 },
      finalTotal: 1,
    });

    let capturedAmount = null;
    razorpayInstance.orders.create = async (options) => {
      capturedAmount = options.amount;
      return { id: 'order_test_123', amount: options.amount, currency: options.currency };
    };

    // Client attempts to tamper amount to 100 paise (Rs 1) instead of Rs 800 (80000 paise)
    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ amount: 100 }),
    });
    assert.equal(checkoutRes.status, 200);
    const checkoutBody = await checkoutRes.json();
    assert.equal(capturedAmount, 80000);
    assert.equal(checkoutBody.order.amount, 80000);
  });
});
