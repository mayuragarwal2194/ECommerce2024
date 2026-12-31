const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const TEST_KEY_ID = 'rzp_test_coupon_p0';
const TEST_KEY_SECRET = 'rzp_test_coupon_p0_secret';
const TEST_JWT_SECRET = 'test-coupon-p0-jwt-secret';
const TEST_ADMIN_JWT_SECRET = 'test-coupon-p0-admin-jwt-secret';

process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.ADMIN_JWT_SECRET = TEST_ADMIN_JWT_SECRET;

const Admin = require('../models/admin');
const AuditLog = require('../models/auditLog');
const Role = require('../models/role');
const Cart = require('../models/cart');
const Coupon = require('../models/coupon');
const Product = require('../models/product');
const Size = require('../models/size');
const Order = require('../models/order');
const razorpayInstance = require('../utils/razorpayInstance');
const couponRoutes = require('../routes/couponRoutes');
const cartRoutes = require('../routes/cartRoutes');
const paymentRoutes = require('../routes/paymentRoutes');

const signCustomerJwt = (userId) =>
  jwt.sign({ user: { id: userId } }, TEST_JWT_SECRET, { expiresIn: '1h' });

const signAdminJwt = (adminDoc) =>
  jwt.sign(
    {
      tokenType: 'admin',
      admin: {
        id: String(adminDoc._id),
        roleId: String(adminDoc.role),
        isSuperadmin: true,
        tokenVersion: 0,
      },
    },
    TEST_ADMIN_JWT_SECRET,
    { expiresIn: '1h' }
  );

const signSignature = (orderId, paymentId) =>
  crypto.createHmac('sha256', TEST_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

describe('Coupon Module P0 Security, Financial Correctness & Integrity', () => {
  let server;
  let baseUrl;

  const admins = new Map();
  const roles = new Map();
  const coupons = new Map();
  const carts = new Map();
  const products = new Map();
  const sizes = new Map();
  const ordersByRzpId = new Map();

  let origAdminFindById;
  let origAuditLogCreate;
  let origRoleFindById;
  let origCouponFind;
  let origCouponFindOne;
  let origCouponFindById;
  let origCouponFindByIdAndDelete;
  let origCouponFindOneAndUpdate;
  let origCouponUpdateOne;
  let origCouponCountDocuments;
  let origCouponSave;
  let origCartFindOne;
  let origCartFindOneAndUpdate;
  let origProductFindById;
  let origProductFindOne;
  let origSizeFindOne;
  let origOrderCreate;
  let origOrderExists;
  let origOrderFind;
  let origOrderFindOne;
  let origOrderFindOneAndUpdate;
  let origOrderCountDocuments;
  let origOrdersCreate;
  let origPaymentsFetch;

  const adminId = new mongoose.Types.ObjectId().toString();
  const roleId = new mongoose.Types.ObjectId().toString();
  const customerAId = new mongoose.Types.ObjectId().toString();
  const customerBId = new mongoose.Types.ObjectId().toString();
  const productId = new mongoose.Types.ObjectId().toString();
  const variantId = new mongoose.Types.ObjectId().toString();
  const sizeId = new mongoose.Types.ObjectId().toString();

  const makeCartDoc = (data) => {
    const doc = {
      _id: new mongoose.Types.ObjectId(),
      coupon: null,
      totalPrice: 0,
      totalWeight: 0,
      finalTotal: 0,
      ...data,
      async save() {
        if (!Array.isArray(this.items) || this.items.length === 0) {
          this.coupon = null;
          this.totalPrice = 0;
          this.finalTotal = 0;
        } else {
          const total = Number(this.totalPrice) || 0;
          const discount = Math.max(0, Number(this.coupon?.discountAmount) || 0);
          this.finalTotal = Math.max(0, Number((total - discount).toFixed(2)));
        }
        carts.set(String(this.userId), this);
        return this;
      },
    };
    return doc;
  };

  const makeCouponDoc = (data) => {
    const id = data._id ? String(data._id) : new mongoose.Types.ObjectId().toString();
    const doc = {
      _id: id,
      usedCount: 0,
      minimumOrderValue: 0,
      maximumDiscountValue: null,
      usageLimit: null,
      perUserLimit: null,
      activeReservations: [],
      isActive: true,
      ...data,
      async save() {
        if (typeof this.code === 'string') {
          this.code = this.code.trim().toUpperCase();
        }
        coupons.set(String(this._id), this);
        return this;
      },
    };
    return doc;
  };

  const seedProduct = (price = 1000, stock = 10) => {
    const prod = {
      _id: productId,
      itemName: 'Test Kurta',
      newPrice: price,
      stockStatus: 'In Stock',
      variants: [
        {
          _id: variantId,
          newPrice: price,
          oldPrice: price + 200,
          attributes: { color: 'Blue', weight: 0.5 },
          sizeStock: new Map([[sizeId, stock]]),
        },
      ],
    };
    prod.variants.id = (vId) => prod.variants.find((v) => String(v._id) === String(vId)) || null;
    products.set(productId, prod);
    return prod;
  };

  before(async () => {
    origAdminFindById = Admin.findById;
    origAuditLogCreate = AuditLog.create;
    origRoleFindById = Role.findById;
    origCouponFind = Coupon.find;
    origCouponFindOne = Coupon.findOne;
    origCouponFindById = Coupon.findById;
    origCouponFindByIdAndDelete = Coupon.findByIdAndDelete;
    origCouponFindOneAndUpdate = Coupon.findOneAndUpdate;
    origCouponUpdateOne = Coupon.updateOne;
    origCouponCountDocuments = Coupon.countDocuments;
    origCouponSave = Coupon.prototype.save;
    origCartFindOne = Cart.findOne;
    origCartFindOneAndUpdate = Cart.findOneAndUpdate;
    origProductFindById = Product.findById;
    origProductFindOne = Product.findOne;
    origSizeFindOne = Size.findOne;
    origOrderCreate = Order.create;
    origOrderExists = Order.exists;
    origOrderFind = Order.find;
    origOrderFindOne = Order.findOne;
    origOrderFindOneAndUpdate = Order.findOneAndUpdate;
    origOrderCountDocuments = Order.countDocuments;
    origOrdersCreate = razorpayInstance.orders.create;
    origPaymentsFetch = razorpayInstance.payments.fetch;

    Admin.findById = () => ({
      populate: async () => admins.get(adminId) || null,
      select: async () => admins.get(adminId) || null,
    });
    AuditLog.create = async (doc) => doc;
    Role.findById = () => ({
      lean: async () => roles.get(roleId) || null,
    });

    Coupon.find = async (query = {}) => Array.from(coupons.values());
    Coupon.countDocuments = async () => coupons.size;
    Coupon.findOne = async (query = {}) => {
      for (const c of coupons.values()) {
        if (query.code && c.code === query.code) return c;
      }
      return null;
    };
    Coupon.findById = async (id) => coupons.get(String(id)) || null;
    Coupon.findByIdAndDelete = async (id) => {
      const existing = coupons.get(String(id)) || null;
      if (existing) coupons.delete(String(id));
      return existing;
    };
    Coupon.updateOne = async (filter = {}, update = {}) => {
      let target = null;
      for (const c of coupons.values()) {
        if (filter.code && c.code === filter.code) {
          target = c;
          break;
        }
      }
      if (!target) return { modifiedCount: 0 };
      if (update.$pull?.activeReservations?.expiresAt?.$lte) {
        const cutoff = new Date(update.$pull.activeReservations.expiresAt.$lte);
        target.activeReservations = (target.activeReservations || []).filter(
          (r) => new Date(r.expiresAt) > cutoff
        );
      }
      if (update.$pull?.activeReservations?.orderId?.$in) {
        const pullSet = new Set(update.$pull.activeReservations.orderId.$in.map(String));
        target.activeReservations = (target.activeReservations || []).filter(
          (r) => !pullSet.has(String(r.orderId))
        );
      }
      return { modifiedCount: 1 };
    };
    Coupon.findOneAndUpdate = async (filter = {}, update = {}) => {
      let target = null;
      for (const c of coupons.values()) {
        if (filter.code && c.code === filter.code) {
          target = c;
          break;
        }
      }
      if (!target) return null;
      target.activeReservations = target.activeReservations || [];

      if (filter.isActive !== undefined && target.isActive !== filter.isActive) return null;
      if (filter.$or && target.expiresAt && new Date(target.expiresAt) < new Date()) {
        return null;
      }
      if (filter['activeReservations.orderId']?.$ne !== undefined) {
        const neId = String(filter['activeReservations.orderId'].$ne);
        if (target.activeReservations.some((r) => String(r.orderId) === neId)) return null;
      } else if (filter['activeReservations.orderId'] !== undefined) {
        const reqId = String(filter['activeReservations.orderId']);
        if (!target.activeReservations.some((r) => String(r.orderId) === reqId)) return null;
      }
      if (filter.$expr) {
        if (target.usageLimit !== null && target.usageLimit !== undefined) {
          if ((target.usedCount || 0) + target.activeReservations.length >= target.usageLimit) {
            return null;
          }
        }
        if (target.perUserLimit !== null && target.perUserLimit !== undefined && update.$push?.activeReservations?.userId) {
          const uid = String(update.$push.activeReservations.userId);
          let paidForUser = 0;
          for (const o of ordersByRzpId.values()) {
            if (String(o.userId) === uid && o.couponCode === target.code && o.status === 'paid') {
              paidForUser += 1;
            }
          }
          const activeForUser = target.activeReservations.filter((r) => String(r.userId) === uid).length;
          if (paidForUser + activeForUser >= target.perUserLimit) {
            return null;
          }
        }
      }
      if (update.$pull?.activeReservations?.orderId !== undefined) {
        const pullId = String(update.$pull.activeReservations.orderId);
        target.activeReservations = target.activeReservations.filter(
          (r) => String(r.orderId) !== pullId
        );
      }
      if (update.$push?.activeReservations) {
        target.activeReservations.push(update.$push.activeReservations);
      }
      if (update.$inc && typeof update.$inc.usedCount === 'number') {
        target.usedCount = (target.usedCount || 0) + update.$inc.usedCount;
      }
      return target;
    };
    Coupon.prototype.save = async function saveStub() {
      const doc = makeCouponDoc({
        _id: this._id,
        code: this.code,
        discountType: this.discountType,
        discountValue: this.discountValue,
        minimumOrderValue: this.minimumOrderValue,
        maximumDiscountValue: this.maximumDiscountValue,
        usageLimit: this.usageLimit,
        usedCount: this.usedCount || 0,
        perUserLimit: this.perUserLimit,
        expiresAt: this.expiresAt,
        isActive: this.isActive,
      });
      return doc.save();
    };

    Cart.findOne = async (query = {}) => carts.get(String(query.userId)) || null;
    Cart.findOneAndUpdate = async (filter = {}, update = {}) => {
      const c = carts.get(String(filter.userId));
      if (!c) return null;
      if (filter['coupon.code'] && c.coupon?.code !== filter['coupon.code']) return null;
      if (update.$set && 'coupon' in update.$set) {
        c.coupon = update.$set.coupon;
      }
      return c;
    };

    Product.findById = async (id) => products.get(String(id)) || null;
    Product.findOne = async (query = {}) => products.get(String(query._id)) || null;
    Size.findOne = async () => null;

    Order.exists = async (query = {}) => {
      for (const o of ordersByRzpId.values()) {
        if (query.couponCode && o.couponCode === query.couponCode) return { _id: o._id };
      }
      return null;
    };
    Order.create = async (doc) => {
      const saved = { _id: new mongoose.Types.ObjectId(), status: 'created', ...doc };
      ordersByRzpId.set(saved.razorpayOrderId, saved);
      return saved;
    };
    Order.find = async (query = {}) => {
      const ids = query._id?.$in ? new Set(query._id.$in.map(String)) : null;
      const results = [];
      for (const o of ordersByRzpId.values()) {
        if (!ids || ids.has(String(o._id))) {
          results.push(o);
        }
      }
      return results;
    };
    Order.findOne = async (query = {}) => ordersByRzpId.get(query.razorpayOrderId) || null;
    Order.findOneAndUpdate = async (filter = {}, update = {}) => {
      const order = ordersByRzpId.get(filter.razorpayOrderId);
      if (!order) return null;
      if (filter.status && order.status !== filter.status) return null;
      if (filter.userId && String(order.userId) !== String(filter.userId)) return null;
      Object.assign(order, update.$set || {});
      return order;
    };
    Order.countDocuments = async (query = {}) => {
      let count = 0;
      for (const o of ordersByRzpId.values()) {
        if (
          (!query.userId || String(o.userId) === String(query.userId)) &&
          (!query.couponCode || o.couponCode === query.couponCode) &&
          (!query.status || o.status === query.status)
        ) {
          count += 1;
        }
      }
      return count;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/v1/coupon', couponRoutes);
    app.use('/api/v1/user', cartRoutes);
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
    AuditLog.create = origAuditLogCreate;
    Role.findById = origRoleFindById;
    Coupon.find = origCouponFind;
    Coupon.findOne = origCouponFindOne;
    Coupon.findById = origCouponFindById;
    Coupon.findByIdAndDelete = origCouponFindByIdAndDelete;
    Coupon.findOneAndUpdate = origCouponFindOneAndUpdate;
    Coupon.updateOne = origCouponUpdateOne;
    Coupon.countDocuments = origCouponCountDocuments;
    Coupon.prototype.save = origCouponSave;
    Cart.findOne = origCartFindOne;
    Cart.findOneAndUpdate = origCartFindOneAndUpdate;
    Product.findById = origProductFindById;
    Product.findOne = origProductFindOne;
    Size.findOne = origSizeFindOne;
    Order.create = origOrderCreate;
    Order.exists = origOrderExists;
    Order.find = origOrderFind;
    Order.findOne = origOrderFindOne;
    Order.findOneAndUpdate = origOrderFindOneAndUpdate;
    Order.countDocuments = origOrderCountDocuments;
    razorpayInstance.orders.create = origOrdersCreate;
    razorpayInstance.payments.fetch = origPaymentsFetch;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    admins.clear();
    roles.clear();
    coupons.clear();
    carts.clear();
    products.clear();
    sizes.clear();
    ordersByRzpId.clear();

    roles.set(roleId, { _id: roleId, name: 'Super', permissions: ['coupons.manage', 'coupons.view'] });
    admins.set(adminId, {
      _id: adminId,
      email: 'admin@marwar.test',
      role: roleId,
      isSuperadmin: true,
      isActive: true,
      tokenVersion: 0,
    });

    razorpayInstance.orders.create = async (options) => ({
      id: `order_${new mongoose.Types.ObjectId().toString()}`,
      amount: options.amount,
      currency: options.currency,
    });
    razorpayInstance.payments.fetch = async (paymentId) => {
      const order = Array.from(ordersByRzpId.values()).find((o) => o._lastPaymentId === paymentId)
        || Array.from(ordersByRzpId.values())[0];
      return {
        id: paymentId,
        order_id: order.razorpayOrderId,
        amount: order.amountPaise,
        currency: order.currency,
        status: 'captured',
      };
    };
  });

  describe('Coupon CRUD Validation & Normalization', () => {
    it('rejects invalid discountType, negative/zero discountValue, >100%, invalid expiry, negative minOrder, invalid maxDiscount', async () => {
      const token = signAdminJwt(admins.get(adminId));
      const future = new Date(Date.now() + 86400000).toISOString();
      const badPayloads = [
        { code: 'BADTYPE', discountType: 'bogus', discountValue: 10, expiresAt: future },
        { code: 'NEGVAL', discountType: 'fixed', discountValue: -50, expiresAt: future },
        { code: 'ZEROVAL', discountType: 'percentage', discountValue: 0, expiresAt: future },
        { code: 'OVER100', discountType: 'percentage', discountValue: 105, expiresAt: future },
        { code: 'BADEXP', discountType: 'fixed', discountValue: 50, expiresAt: 'not-a-date' },
        { code: 'PASTEXP', discountType: 'fixed', discountValue: 50, expiresAt: new Date(Date.now() - 1000).toISOString() },
        { code: 'NEGMIN', discountType: 'fixed', discountValue: 50, minimumOrderValue: -1, expiresAt: future },
        { code: 'BADMAX', discountType: 'percentage', discountValue: 10, maximumDiscountValue: 0, expiresAt: future },
      ];

      for (const payload of badPayloads) {
        const res = await fetch(`${baseUrl}/api/v1/coupon`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400, `Expected 400 for ${payload.code}`);
      }
    });

    it('normalizes codes, blocks case/whitespace duplicates, rejects malformed ObjectId, and supports updating min to 0 and clearing maxDiscountValue', async () => {
      const token = signAdminJwt(admins.get(adminId));
      const future = new Date(Date.now() + 86400000).toISOString();

      const createRes = await fetch(`${baseUrl}/api/v1/coupon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          code: '  save20  ',
          discountType: 'percentage',
          discountValue: 20,
          minimumOrderValue: 500,
          maximumDiscountValue: 150,
          expiresAt: future,
        }),
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.equal(created.data.code, 'SAVE20');

      // Case/whitespace duplicate
      const dupRes = await fetch(`${baseUrl}/api/v1/coupon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          code: 'Save20',
          discountType: 'percentage',
          discountValue: 10,
          expiresAt: future,
        }),
      });
      assert.equal(dupRes.status, 400);

      // Malformed ObjectId
      const badIdRes = await fetch(`${baseUrl}/api/v1/coupon/not-an-objectid`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ minimumOrderValue: 0 }),
      });
      assert.equal(badIdRes.status, 400);

      // Update minimumOrderValue to 0 and clear maximumDiscountValue to null
      const editRes = await fetch(`${baseUrl}/api/v1/coupon/${created.data._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ minimumOrderValue: 0, maximumDiscountValue: null }),
      });
      assert.equal(editRes.status, 200);
      const edited = await editRes.json();
      assert.equal(edited.data.minimumOrderValue, 0);
      assert.equal(edited.data.maximumDiscountValue, null);
    });
  });

  describe('Cart Mutations, Recalculation & Apply Validation', () => {
    it('rejects applying coupon to an empty cart and handles case-insensitive code', async () => {
      seedProduct(1000, 10);
      const c = makeCouponDoc({
        code: 'FLAT100',
        discountType: 'fixed',
        discountValue: 100,
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      carts.set(customerAId, makeCartDoc({ userId: customerAId, items: [], totalPrice: 0 }));
      const token = signCustomerJwt(customerAId);

      const emptyRes = await fetch(`${baseUrl}/api/v1/coupon/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: 'flat100' }),
      });
      assert.equal(emptyRes.status, 400);

      carts.set(
        customerAId,
        makeCartDoc({
          userId: customerAId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
        })
      );
      const okRes = await fetch(`${baseUrl}/api/v1/coupon/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: '  flat100 ' }),
      });
      assert.equal(okRes.status, 200);
      const body = await okRes.json();
      assert.equal(body.data.code, 'FLAT100');
      assert.equal(body.data.discountAmount, 100);
      assert.equal(body.data.finalTotal, 900);
      assert.equal(c.usedCount, 0); // not incremented on apply
    });

    it('recalculates percentage discount on quantity increase/decrease and clears coupon when below minimum or cart becomes empty', async () => {
      seedProduct(500, 10);
      const c = makeCouponDoc({
        code: 'PERC20',
        discountType: 'percentage',
        discountValue: 20,
        minimumOrderValue: 800,
        maximumDiscountValue: 250,
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      const cartDoc = makeCartDoc({
        userId: customerAId,
        items: [
          {
            productId: new mongoose.Types.ObjectId(productId),
            variantId: new mongoose.Types.ObjectId(variantId),
            size: new mongoose.Types.ObjectId(sizeId),
            color: 'Blue',
            quantity: 2,
            newPrice: 500,
            weight: 0.5,
          },
        ],
        totalPrice: 1000,
        coupon: { code: 'PERC20', discountAmount: 200 },
        finalTotal: 800,
      });
      cartDoc.items[0].productId.equals = (id) => String(cartDoc.items[0].productId) === String(id);
      cartDoc.items[0].variantId.equals = (id) => String(cartDoc.items[0].variantId) === String(id);
      carts.set(customerAId, cartDoc);

      const token = signCustomerJwt(customerAId);

      // Quantity increase to 3 -> subtotal 1500 -> 20% = 300 -> capped at 250 -> finalTotal 1250
      const incRes = await fetch(`${baseUrl}/api/v1/user/cart/quantity`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          cartId: String(cartDoc._id),
          productId,
          variantId,
          newQuantity: 3,
          selectedSize: sizeId,
          selectedColor: 'Blue',
        }),
      });
      assert.equal(incRes.status, 200);
      assert.equal(cartDoc.coupon.discountAmount, 250);
      assert.equal(cartDoc.finalTotal, 1250);

      // Quantity decrease to 1 -> subtotal 500 < minimumOrderValue 800 -> coupon cleared, finalTotal 500
      const decRes = await fetch(`${baseUrl}/api/v1/user/cart/quantity`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          cartId: String(cartDoc._id),
          productId,
          variantId,
          newQuantity: 1,
          selectedSize: sizeId,
          selectedColor: 'Blue',
        }),
      });
      assert.equal(decRes.status, 200);
      assert.equal(cartDoc.coupon, null);
      assert.equal(cartDoc.finalTotal, 500);

      // Item removal -> empty cart -> coupon null, finalTotal 0 (never negative)
      const remRes = await fetch(`${baseUrl}/api/v1/user/cart/remove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          productId,
          variantId,
          selectedSize: sizeId,
          selectedColor: 'Blue',
        }),
      });
      assert.equal(remRes.status, 200);
      assert.equal(cartDoc.coupon, null);
      assert.equal(cartDoc.finalTotal, 0);
    });
  });

  describe('Redemption Limits, Concurrency, Idempotency & Fail-Closed Checkout', () => {
    it('blocks checkout when applied coupon is inactive or expired, while allowing checkout without coupon and ignoring client amount', async () => {
      seedProduct(1000, 10);
      const c = makeCouponDoc({
        code: 'INACTIVE10',
        discountType: 'fixed',
        discountValue: 100,
        isActive: false,
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      carts.set(
        customerAId,
        makeCartDoc({
          userId: customerAId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
          coupon: { code: 'INACTIVE10', discountAmount: 100 },
        })
      );
      const token = signCustomerJwt(customerAId);

      const failRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: 100 }),
      });
      assert.equal(failRes.status, 400);

      // Checkout without coupon succeeds and ignores client-supplied amount
      carts.get(customerAId).coupon = null;
      const okRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: 100 }),
      });
      assert.equal(okRes.status, 200);
      const okBody = await okRes.json();
      assert.equal(okBody.order.amount, 100000);
    });

    it('tracks usage only on captured payment, handles duplicate callbacks idempotently, and enforces global & per-user limits under concurrency', async () => {
      seedProduct(1000, 10);
      const c = makeCouponDoc({
        code: 'LIMIT1',
        discountType: 'fixed',
        discountValue: 200,
        usageLimit: 1,
        perUserLimit: 1,
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      const tokenA = signCustomerJwt(customerAId);
      const tokenB = signCustomerJwt(customerBId);

      carts.set(
        customerAId,
        makeCartDoc({
          userId: customerAId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
          coupon: { code: 'LIMIT1', discountAmount: 200 },
        })
      );
      carts.set(
        customerBId,
        makeCartDoc({
          userId: customerBId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
          coupon: { code: 'LIMIT1', discountAmount: 200 },
        })
      );

      // Both users create orders before either pays
      const chkA = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      })).json();
      const chkB = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}` },
      })).json();

      // Failed/unverified payment does not increment usedCount
      assert.equal(c.usedCount, 0);

      // Concurrent payment verification for A and B when usageLimit is 1
      razorpayInstance.payments.fetch = async (paymentId) => {
        const orderId = paymentId === 'pay_A' ? chkA.order.id : chkB.order.id;
        return { id: paymentId, order_id: orderId, amount: 80000, currency: 'INR', status: 'captured' };
      };

      const [resA, resB] = await Promise.all([
        fetch(`${baseUrl}/api/v1/payment/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({
            razorpay_order_id: chkA.order.id,
            razorpay_payment_id: 'pay_A',
            razorpay_signature: signSignature(chkA.order.id, 'pay_A'),
          }),
        }),
        fetch(`${baseUrl}/api/v1/payment/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
          body: JSON.stringify({
            razorpay_order_id: chkB.order.id,
            razorpay_payment_id: 'pay_B',
            razorpay_signature: signSignature(chkB.order.id, 'pay_B'),
          }),
        }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      assert.deepEqual(statuses, [200, 409]);
      assert.equal(c.usedCount, 1);

      // Duplicate callback for winner (say A if A won) is idempotent and does not increment usedCount
      const winnerOrder = resA.status === 200 ? { id: chkA.order.id, payId: 'pay_A', token: tokenA } : { id: chkB.order.id, payId: 'pay_B', token: tokenB };
      const dupCallback = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${winnerOrder.token}` },
        body: JSON.stringify({
          razorpay_order_id: winnerOrder.id,
          razorpay_payment_id: winnerOrder.payId,
          razorpay_signature: signSignature(winnerOrder.id, winnerOrder.payId),
        }),
      });
      assert.equal(dupCallback.status, 200);
      assert.equal(c.usedCount, 1);

      // Per-user limit check when global limit is raised
      c.usageLimit = 5;
      const winnerId = resA.status === 200 ? customerAId : customerBId;
      const winnerToken = resA.status === 200 ? tokenA : tokenB;
      carts.get(winnerId).coupon = null;
      const reApplyRes = await fetch(`${baseUrl}/api/v1/coupon/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${winnerToken}` },
        body: JSON.stringify({ code: 'LIMIT1' }),
      });
      assert.equal(reApplyRes.status, 400);
      const reApplyBody = await reApplyRes.json();
      assert.match(reApplyBody.message, /usage limit/i);
    });

    it('handles simultaneous same-order callbacks with 200 idempotency, recovers expired reservations, and preserves counter on failed payment or order transition failure', async () => {
      seedProduct(1000, 10);
      const c = makeCouponDoc({
        code: 'RECOVER1',
        discountType: 'fixed',
        discountValue: 100,
        usageLimit: 1,
        activeReservations: [
          {
            orderId: new mongoose.Types.ObjectId(),
            expiresAt: new Date(Date.now() - 10 * 60 * 1000),
          },
        ],
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      const tokenA = signCustomerJwt(customerAId);
      carts.set(
        customerAId,
        makeCartDoc({
          userId: customerAId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
          coupon: { code: 'RECOVER1', discountAmount: 100 },
        })
      );

      const chk = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      })).json();

      // 1. Failed/uncaptured payment does not consume usage
      razorpayInstance.payments.fetch = async (paymentId) => ({
        id: paymentId,
        order_id: chk.order.id,
        amount: 90000,
        currency: 'INR',
        status: 'failed',
      });
      const failedVerify = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          razorpay_order_id: chk.order.id,
          razorpay_payment_id: 'pay_fail',
          razorpay_signature: signSignature(chk.order.id, 'pay_fail'),
        }),
      });
      assert.equal(failedVerify.status, 409);
      assert.equal(c.usedCount, 0);

      // 2. Order transition failure releases reservation and keeps usedCount at 0
      razorpayInstance.payments.fetch = async (paymentId) => ({
        id: paymentId,
        order_id: chk.order.id,
        amount: 90000,
        currency: 'INR',
        status: 'captured',
      });
      const savedOrderUpdate = Order.findOneAndUpdate;
      Order.findOneAndUpdate = async () => {
        throw new Error('Simulated DB outage during order update');
      };
      const errVerify = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          razorpay_order_id: chk.order.id,
          razorpay_payment_id: 'pay_ok',
          razorpay_signature: signSignature(chk.order.id, 'pay_ok'),
        }),
      });
      assert.equal(errVerify.status, 500);
      assert.equal(c.usedCount, 0);
      assert.equal(c.activeReservations.length, 0);
      Order.findOneAndUpdate = savedOrderUpdate;

      // 3. Two simultaneous callbacks for the SAME order when usageLimit is 1:
      // Expired reservation is purged, both callbacks return 200 (no unnecessary 409), and usedCount is 1.
      const [sim1, sim2] = await Promise.all([
        fetch(`${baseUrl}/api/v1/payment/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({
            razorpay_order_id: chk.order.id,
            razorpay_payment_id: 'pay_ok',
            razorpay_signature: signSignature(chk.order.id, 'pay_ok'),
          }),
        }),
        fetch(`${baseUrl}/api/v1/payment/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({
            razorpay_order_id: chk.order.id,
            razorpay_payment_id: 'pay_ok',
            razorpay_signature: signSignature(chk.order.id, 'pay_ok'),
          }),
        }),
      ]);
      assert.equal(sim1.status, 200);
      assert.equal(sim2.status, 200);
      assert.equal(c.usedCount, 1);
      assert.equal(c.activeReservations.length, 0);
    });

    it('reconciles a paid order with an expired reservation without losing redemption count', async () => {
      seedProduct(1000, 10);
      const crashedPaidOrderId = new mongoose.Types.ObjectId();
      const crashedRzpOrderId = 'order_crashed_paid_1';
      ordersByRzpId.set(crashedRzpOrderId, {
        _id: crashedPaidOrderId,
        userId: customerAId,
        couponCode: 'PAIDEXP1',
        amountPaise: 90000,
        currency: 'INR',
        razorpayOrderId: crashedRzpOrderId,
        razorpayPaymentId: 'pay_crashed_1',
        status: 'paid',
      });

      const c = makeCouponDoc({
        code: 'PAIDEXP1',
        discountType: 'fixed',
        discountValue: 100,
        usageLimit: 1,
        usedCount: 0,
        // Paid order's reservation expired after a crash before finalization
        activeReservations: [
          {
            orderId: crashedPaidOrderId,
            userId: new mongoose.Types.ObjectId(customerAId),
            expiresAt: new Date(Date.now() - 5 * 60 * 1000),
          },
        ],
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      // Customer B attempts to verify a new order for the same coupon
      const tokenB = signCustomerJwt(customerBId);
      carts.set(
        customerBId,
        makeCartDoc({
          userId: customerBId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
          coupon: { code: 'PAIDEXP1', discountAmount: 100 },
        })
      );
      const orderBId = 'order_b_new_1';
      ordersByRzpId.set(orderBId, {
        _id: new mongoose.Types.ObjectId(),
        userId: customerBId,
        couponCode: 'PAIDEXP1',
        amountPaise: 90000,
        currency: 'INR',
        razorpayOrderId: orderBId,
        status: 'created',
      });
      razorpayInstance.payments.fetch = async () => ({
        id: 'pay_b_new_1',
        order_id: orderBId,
        amount: 90000,
        currency: 'INR',
        status: 'captured',
      });

      const resB = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({
          razorpay_order_id: orderBId,
          razorpay_payment_id: 'pay_b_new_1',
          razorpay_signature: signSignature(orderBId, 'pay_b_new_1'),
        }),
      });

      // Paid order's expired reservation is finalized (usedCount -> 1), so B is blocked (409)
      assert.equal(resB.status, 409);
      assert.equal(c.usedCount, 1);
      assert.equal(c.activeReservations.length, 0);
    });

    it('enforces perUserLimit: 1 under concurrent verification for two orders from the same user', async () => {
      seedProduct(1000, 10);
      const c = makeCouponDoc({
        code: 'USERONCE',
        discountType: 'fixed',
        discountValue: 100,
        usageLimit: 10,
        perUserLimit: 1,
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      const tokenA = signCustomerJwt(customerAId);
      carts.set(
        customerAId,
        makeCartDoc({
          userId: customerAId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 1000 }],
          totalPrice: 1000,
          coupon: { code: 'USERONCE', discountAmount: 100 },
        })
      );

      const chk1 = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      })).json();
      const chk2 = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      })).json();

      razorpayInstance.payments.fetch = async (paymentId) => ({
        id: paymentId,
        order_id: paymentId === 'pay_u1' ? chk1.order.id : chk2.order.id,
        amount: 90000,
        currency: 'INR',
        status: 'captured',
      });

      const [r1, r2] = await Promise.all([
        fetch(`${baseUrl}/api/v1/payment/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({
            razorpay_order_id: chk1.order.id,
            razorpay_payment_id: 'pay_u1',
            razorpay_signature: signSignature(chk1.order.id, 'pay_u1'),
          }),
        }),
        fetch(`${baseUrl}/api/v1/payment/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({
            razorpay_order_id: chk2.order.id,
            razorpay_payment_id: 'pay_u2',
            razorpay_signature: signSignature(chk2.order.id, 'pay_u2'),
          }),
        }),
      ]);

      assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
      assert.equal(c.usedCount, 1);
      assert.equal(c.activeReservations.length, 0);
    });

    it('rejects verification if coupon is deactivated while payment is in progress and blocks zero-total checkout', async () => {
      seedProduct(100, 10);
      const c = makeCouponDoc({
        code: 'FULL100',
        discountType: 'fixed',
        discountValue: 100,
        expiresAt: new Date(Date.now() + 86400000),
      });
      await c.save();

      const tokenA = signCustomerJwt(customerAId);
      carts.set(
        customerAId,
        makeCartDoc({
          userId: customerAId,
          items: [{ productId, variantId, size: sizeId, color: 'Blue', quantity: 1, newPrice: 100 }],
          totalPrice: 100,
          coupon: { code: 'FULL100', discountAmount: 100 },
        })
      );

      // Fixed discount >= subtotal -> zero-total order rejected cleanly at checkout (400)
      const zeroCheckout = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(zeroCheckout.status, 400);

      // Deactivating coupon mid-payment blocks verification (409) without incrementing usedCount
      seedProduct(1000, 10);
      const okCheckout = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      })).json();
      c.isActive = false;
      razorpayInstance.payments.fetch = async (paymentId) => ({
        id: paymentId,
        order_id: okCheckout.order.id,
        amount: 90000,
        currency: 'INR',
        status: 'captured',
      });
      const deactVerify = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          razorpay_order_id: okCheckout.order.id,
          razorpay_payment_id: 'pay_deact',
          razorpay_signature: signSignature(okCheckout.order.id, 'pay_deact'),
        }),
      });
      assert.equal(deactVerify.status, 409);
      assert.equal(c.usedCount, 0);
    });
  });

  describe('Admin Coupon Listing, Filtering, Pagination & Safe Delete (P1)', () => {
    it('returns 200 with empty array on empty collection and supports active/inactive, search, pagination, and query validation', async () => {
      const token = signAdminJwt(admins.get(adminId));

      // Empty collection -> 200 with []
      const emptyRes = await fetch(`${baseUrl}/api/v1/coupon`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(emptyRes.status, 200);
      const emptyBody = await emptyRes.json();
      assert.deepEqual(emptyBody.data, []);
      assert.equal(emptyBody.pagination.total, 0);

      // Seed active + inactive coupons
      await makeCouponDoc({
        code: 'SUMMER10',
        discountType: 'percentage',
        discountValue: 10,
        isActive: true,
        expiresAt: new Date(Date.now() + 86400000),
      }).save();
      await makeCouponDoc({
        code: 'WINTER20',
        discountType: 'fixed',
        discountValue: 200,
        isActive: false,
        expiresAt: new Date(Date.now() + 86400000),
      }).save();
      await makeCouponDoc({
        code: 'SUMMER30',
        discountType: 'percentage',
        discountValue: 30,
        isActive: false,
        expiresAt: new Date(Date.now() + 86400000),
      }).save();

      // Default list returns all (active + inactive)
      const allRes = await fetch(`${baseUrl}/api/v1/coupon?limit=2&page=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(allRes.status, 200);
      const allBody = await allRes.json();
      assert.equal(allBody.data.length, 2);
      assert.equal(allBody.pagination.total, 3);
      assert.equal(allBody.pagination.totalPages, 2);

      // Search + status filter
      const filterRes = await fetch(`${baseUrl}/api/v1/coupon?search=summer&status=inactive`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(filterRes.status, 200);
      const filterBody = await filterRes.json();
      assert.equal(filterBody.data.length, 1);
      assert.equal(filterBody.data[0].code, 'SUMMER30');

      // Invalid query params -> 400
      for (const qs of ['page=0', 'limit=500', 'status=unknown']) {
        const badRes = await fetch(`${baseUrl}/api/v1/coupon?${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(badRes.status, 400, `Expected 400 for ?${qs}`);
      }
    });

    it('blocks deletion of coupons with redemptions, active reservations, or order references, while allowing unused coupon deletion', async () => {
      const token = signAdminJwt(admins.get(adminId));

      const unused = await makeCouponDoc({
        code: 'UNUSED1',
        discountType: 'fixed',
        discountValue: 50,
        expiresAt: new Date(Date.now() + 86400000),
      }).save();

      const used = await makeCouponDoc({
        code: 'USED1',
        discountType: 'fixed',
        discountValue: 50,
        usedCount: 2,
        expiresAt: new Date(Date.now() + 86400000),
      }).save();

      const reserved = await makeCouponDoc({
        code: 'RESERVED1',
        discountType: 'fixed',
        discountValue: 50,
        activeReservations: [
          {
            orderId: new mongoose.Types.ObjectId(),
            userId: new mongoose.Types.ObjectId(),
            expiresAt: new Date(Date.now() + 60000),
          },
        ],
        expiresAt: new Date(Date.now() + 86400000),
      }).save();

      // Used coupon -> 409
      const delUsed = await fetch(`${baseUrl}/api/v1/coupon/${used._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delUsed.status, 409);

      // Reserved coupon -> 409
      const delReserved = await fetch(`${baseUrl}/api/v1/coupon/${reserved._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delReserved.status, 409);

      // Unused coupon -> 200
      const delUnused = await fetch(`${baseUrl}/api/v1/coupon/${unused._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(delUnused.status, 200);
      assert.equal(coupons.has(String(unused._id)), false);
    });

    it('blocks code rename when used or order-referenced, blocks usageLimit below usedCount + activeReservations, and rate-limits POST /verify (P3)', async () => {
      const token = signAdminJwt(admins.get(adminId));

      const unused = await makeCouponDoc({
        code: 'RENAMEOK',
        discountType: 'fixed',
        discountValue: 50,
        expiresAt: new Date(Date.now() + 86400000),
      }).save();

      // Unused coupon can be renamed
      const renameOk = await fetch(`${baseUrl}/api/v1/coupon/${unused._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: 'RENAMED1' }),
      });
      assert.equal(renameOk.status, 200);
      assert.equal((await renameOk.json()).data.code, 'RENAMED1');

      // Coupon with redemptions + active reservation
      const activeCoupon = await makeCouponDoc({
        code: 'LOCKED1',
        discountType: 'fixed',
        discountValue: 50,
        usedCount: 2,
        usageLimit: 5,
        activeReservations: [
          {
            orderId: new mongoose.Types.ObjectId(),
            userId: new mongoose.Types.ObjectId(),
            expiresAt: new Date(Date.now() + 60000),
          },
        ],
        expiresAt: new Date(Date.now() + 86400000),
      }).save();

      // Rename blocked (409)
      const renameBlocked = await fetch(`${baseUrl}/api/v1/coupon/${activeCoupon._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: 'LOCKED2' }),
      });
      assert.equal(renameBlocked.status, 409);

      // Lowering usageLimit below usedCount + activeReservations (2 + 1 = 3) blocked (400)
      const lowerBlocked = await fetch(`${baseUrl}/api/v1/coupon/${activeCoupon._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ usageLimit: 2 }),
      });
      assert.equal(lowerBlocked.status, 400);

      // Setting usageLimit >= 3 succeeds (200)
      const lowerOk = await fetch(`${baseUrl}/api/v1/coupon/${activeCoupon._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ usageLimit: 3 }),
      });
      assert.equal(lowerOk.status, 200);

      // Rate-limit POST /verify after 30 requests
      let saw429 = false;
      for (let i = 0; i < 32; i += 1) {
        const verifyRes = await fetch(`${baseUrl}/api/v1/coupon/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: 'RENAMED1', orderTotal: 500 }),
        });
        if (verifyRes.status === 429) {
          saw429 = true;
          break;
        }
        assert.equal(verifyRes.status, 200);
      }
      assert.equal(saw429, true);
    });
  });
});
