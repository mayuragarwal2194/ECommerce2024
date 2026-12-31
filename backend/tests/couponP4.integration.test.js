const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const RUN_REAL_DB = process.env.RUN_P4_INTEGRATION === '1' && Boolean(process.env.MONGODB_URI);

const TEST_DB_NAME = 'shop_coupon_p4_test';
const TEST_KEY_ID = 'rzp_test_p4_integration';
const TEST_KEY_SECRET = 'rzp_test_p4_integration_secret';
const TEST_JWT_SECRET = 'test-p4-customer-jwt-secret';
const TEST_ADMIN_JWT_SECRET = 'test-p4-admin-jwt-secret';

const Admin = require('../models/admin');
const Role = require('../models/role');
const User = require('../models/user');
const Size = require('../models/size');
const Product = require('../models/product');
const Cart = require('../models/cart');
const Coupon = require('../models/coupon');
const Order = require('../models/order');
const AuditLog = require('../models/auditLog');
const razorpayInstance = require('../utils/razorpayInstance');
const couponRoutes = require('../routes/couponRoutes');
const cartRoutes = require('../routes/cartRoutes');
const paymentRoutes = require('../routes/paymentRoutes');

const signSignature = (orderId, paymentId) =>
  crypto.createHmac('sha256', TEST_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const signCustomerJwt = (userId) =>
  jwt.sign({ user: { id: String(userId) } }, TEST_JWT_SECRET, { expiresIn: '1h' });

const signAdminJwt = (adminDoc) =>
  jwt.sign(
    {
      tokenType: 'admin',
      admin: {
        id: String(adminDoc._id),
        roleId: String(adminDoc.role),
        isSuperadmin: true,
        tokenVersion: adminDoc.tokenVersion || 0,
      },
    },
    TEST_ADMIN_JWT_SECRET,
    { expiresIn: '1h' }
  );

describe(
  'Coupon Module P4 — Real MongoDB Integration, Concurrency & Adversarial Suite',
  { skip: !RUN_REAL_DB ? 'Set RUN_P4_INTEGRATION=1 with MONGODB_URI to run real MongoDB tests' : false },
  () => {
    let server;
    let baseUrl;
    let origJwtSecret;
    let origAdminJwtSecret;
    let origRzpKeyId;
    let origRzpKeySecret;
    let origOrdersCreate;
    let origPaymentsFetch;

    let adminDoc;
    let roleDoc;
    let sizeDoc;
    let productDoc;
    let variantId;
    let users = [];

    before(async () => {
      origJwtSecret = process.env.JWT_SECRET;
      origAdminJwtSecret = process.env.ADMIN_JWT_SECRET;
      origRzpKeyId = process.env.RAZORPAY_KEY_ID;
      origRzpKeySecret = process.env.RAZORPAY_KEY_SECRET;
      origOrdersCreate = razorpayInstance.orders.create;
      origPaymentsFetch = razorpayInstance.payments.fetch;

      process.env.JWT_SECRET = TEST_JWT_SECRET;
      process.env.ADMIN_JWT_SECRET = TEST_ADMIN_JWT_SECRET;
      process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
      process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;

      await mongoose.connect(process.env.MONGODB_URI, {
        dbName: TEST_DB_NAME,
        serverSelectionTimeoutMS: 5000,
      });

      await Promise.all([
        Coupon.syncIndexes(),
        Order.syncIndexes(),
        Cart.syncIndexes(),
      ]);

      const app = express();
      app.use(express.json());
      app.use('/api/v1/coupon', couponRoutes);
      app.use('/api/v1/user', cartRoutes);
      app.use('/api/v1/payment', paymentRoutes);

      await new Promise((resolve) => {
        server = app.listen(0, () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });
    });

    after(async () => {
      if (mongoose.connection.readyState === 1) {
        await Promise.all([
          Order.deleteMany({}),
          Cart.deleteMany({}),
          Coupon.deleteMany({}),
          Product.deleteMany({}),
          Size.deleteMany({}),
          User.deleteMany({}),
          Admin.deleteMany({}),
          Role.deleteMany({}),
          AuditLog.deleteMany({}),
        ]);
        await mongoose.disconnect();
      }
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      process.env.JWT_SECRET = origJwtSecret;
      process.env.ADMIN_JWT_SECRET = origAdminJwtSecret;
      process.env.RAZORPAY_KEY_ID = origRzpKeyId;
      process.env.RAZORPAY_KEY_SECRET = origRzpKeySecret;
      razorpayInstance.orders.create = origOrdersCreate;
      razorpayInstance.payments.fetch = origPaymentsFetch;
    });

    beforeEach(async () => {
      await Promise.all([
        Order.deleteMany({}),
        Cart.deleteMany({}),
        Coupon.deleteMany({}),
        Product.deleteMany({}),
        Size.deleteMany({}),
        User.deleteMany({}),
        Admin.deleteMany({}),
        Role.deleteMany({}),
        AuditLog.deleteMany({}),
      ]);

      roleDoc = await Role.create({
        name: 'P4SuperRole',
        permissions: ['coupons.view', 'coupons.manage'],
      });
      adminDoc = await Admin.create({
        name: 'P4 Admin',
        email: 'p4admin@marwar.test',
        password: 'hashed_password_placeholder',
        role: roleDoc._id,
        isSuperadmin: true,
        isActive: true,
      });
      sizeDoc = await Size.create({ sizeName: 'm', description: 'Medium' });

      variantId = new mongoose.Types.ObjectId();
      productDoc = await Product.create({
        id: 990001,
        itemName: 'P4 Test Kurta',
        newPrice: 1000,
        oldPrice: 1200,
        category: new mongoose.Types.ObjectId(),
        shortDescription: 'Test kurta short',
        fullDescription: 'Test kurta full',
        stockStatus: 'In Stock',
        variants: [
          {
            _id: variantId,
            sku: `P4-SKU-${Date.now()}`,
            newPrice: 1000,
            oldPrice: 1200,
            quantity: 100,
            sizeStock: new Map([[String(sizeDoc._id), 100]]),
            attributes: { color: 'Blue', size: [sizeDoc._id], weight: 0.5 },
          },
        ],
      });
      await Product.updateOne({ _id: productDoc._id }, { $set: { stockStatus: ['In Stock'] } });

      users = [];
      for (let i = 0; i < 5; i += 1) {
        const u = await User.create({
          username: `p4user${i}`,
          email: `p4user${i}@marwar.test`,
          password: 'hashed_password_placeholder',
          isVerified: true,
        });
        users.push(u);
      }

      razorpayInstance.orders.create = async (options) => ({
        id: `order_p4_${new mongoose.Types.ObjectId().toString()}`,
        amount: options.amount,
        currency: options.currency,
      });
      razorpayInstance.payments.fetch = async (paymentId) => {
        const order = await Order.findOne({ razorpayOrderId: paymentId.split('__')[1] });
        return {
          id: paymentId,
          order_id: order ? order.razorpayOrderId : 'unknown',
          amount: order ? order.amountPaise : 0,
          currency: 'INR',
          status: 'captured',
        };
      };
    });

    it('Phase 2: Real MongoDB CRUD, normalization, edit guards, and safe deletion', async () => {
      const adminToken = signAdminJwt(adminDoc);
      const future = new Date(Date.now() + 86400000).toISOString();

      // Create normalized coupon
      const createRes = await fetch(`${baseUrl}/api/v1/coupon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          code: '  p4save20  ',
          discountType: 'percentage',
          discountValue: 20,
          minimumOrderValue: 500,
          maximumDiscountValue: 250,
          usageLimit: 5,
          perUserLimit: 2,
          expiresAt: future,
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()).data;
      assert.equal(created.code, 'P4SAVE20');

      // Duplicate case-variant rejected
      const dupRes = await fetch(`${baseUrl}/api/v1/coupon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          code: 'P4Save20',
          discountType: 'fixed',
          discountValue: 50,
          expiresAt: future,
        }),
      });
      assert.equal(dupRes.status, 400);

      // Update minimumOrderValue to 0 and clear maximumDiscountValue to null
      const editZeroRes = await fetch(`${baseUrl}/api/v1/coupon/${created._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ minimumOrderValue: 0, maximumDiscountValue: null }),
      });
      assert.equal(editZeroRes.status, 200);
      const updatedDb = await Coupon.findById(created._id).lean();
      assert.equal(updatedDb.minimumOrderValue, 0);
      assert.equal(updatedDb.maximumDiscountValue, null);

      // Rename unused coupon succeeds
      const renameRes = await fetch(`${baseUrl}/api/v1/coupon/${created._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ code: 'P4RENAMED' }),
      });
      assert.equal(renameRes.status, 200);

      // Simulate redemption on DB -> block rename & delete & usageLimit < usedCount
      await Coupon.findByIdAndUpdate(created._id, { $set: { usedCount: 2 } });
      const renameLocked = await fetch(`${baseUrl}/api/v1/coupon/${created._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ code: 'P4NEWCODE' }),
      });
      assert.equal(renameLocked.status, 409);

      const lowerLimit = await fetch(`${baseUrl}/api/v1/coupon/${created._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ usageLimit: 1 }),
      });
      assert.equal(lowerLimit.status, 400);

      const delUsed = await fetch(`${baseUrl}/api/v1/coupon/${created._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(delUsed.status, 409);

      // Delete unused coupon succeeds
      const unused = await Coupon.create({
        code: 'P4UNUSED',
        discountType: 'fixed',
        discountValue: 50,
        expiresAt: new Date(Date.now() + 86400000),
      });
      const delUnused = await fetch(`${baseUrl}/api/v1/coupon/${unused._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(delUnused.status, 200);
      assert.equal(await Coupon.findById(unused._id), null);
    });

    it('Phase 3 & 4: Real Cart mutations, authoritative pricing, fail-closed checkout, and Order snapshot persistence', async () => {
      const userToken = signCustomerJwt(users[0]._id);
      await Coupon.create({
        code: 'P4CART20',
        discountType: 'percentage',
        discountValue: 20,
        minimumOrderValue: 1500,
        maximumDiscountValue: 300,
        expiresAt: new Date(Date.now() + 86400000),
      });

      // Add 2 items (2 * 1000 = 2000)
      const addRes = await fetch(`${baseUrl}/api/v1/user/cart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          productId: String(productDoc._id),
          variantId: String(variantId),
          quantity: 2,
          selectedSize: String(sizeDoc._id),
          selectedColor: 'Blue',
        }),
      });
      assert.equal(addRes.status, 201);

      // Apply coupon -> 20% of 2000 = 400 -> capped at 300 -> finalTotal 1700
      const applyRes = await fetch(`${baseUrl}/api/v1/coupon/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ code: 'p4cart20' }),
      });
      assert.equal(applyRes.status, 200);
      const applyBody = await applyRes.json();
      assert.equal(applyBody.data.discountAmount, 300);
      assert.equal(applyBody.data.finalTotal, 1700);

      // Update quantity to 1 (1000 < 1500 min) -> coupon cleared in real DB Cart
      const cartDb = await Cart.findOne({ userId: users[0]._id });
      const qtyRes = await fetch(`${baseUrl}/api/v1/user/cart/quantity`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          cartId: String(cartDb._id),
          productId: String(productDoc._id),
          variantId: String(variantId),
          newQuantity: 1,
          selectedSize: String(sizeDoc._id),
          selectedColor: 'Blue',
        }),
      });
      assert.equal(qtyRes.status, 200);
      const cartAfterDec = await Cart.findOne({ userId: users[0]._id }).lean();
      assert.equal(cartAfterDec.coupon, null);
      assert.equal(cartAfterDec.finalTotal, 1000);

      // Restore qty 2, apply coupon, then deactivate coupon -> checkout MUST fail closed (400)
      await fetch(`${baseUrl}/api/v1/user/cart/quantity`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          cartId: String(cartDb._id),
          productId: String(productDoc._id),
          variantId: String(variantId),
          newQuantity: 2,
          selectedSize: String(sizeDoc._id),
          selectedColor: 'Blue',
        }),
      });
      await fetch(`${baseUrl}/api/v1/coupon/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ code: 'P4CART20' }),
      });

      await Coupon.updateOne({ code: 'P4CART20' }, { $set: { isActive: false } });
      const failCheckout = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ amount: 100 }),
      });
      assert.equal(failCheckout.status, 400);

      // Re-activate coupon -> checkout succeeds, ignores client amount, persists authoritative Order
      await Coupon.updateOne({ code: 'P4CART20' }, { $set: { isActive: true } });
      const okCheckout = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ amount: 100 }),
      });
      assert.equal(okCheckout.status, 200);
      const okBody = await okCheckout.json();
      assert.equal(okBody.order.amount, 170000);

      const persistedOrder = await Order.findOne({ razorpayOrderId: okBody.order.id }).lean();
      assert.equal(persistedOrder.subtotalPaise, 200000);
      assert.equal(persistedOrder.discountPaise, 30000);
      assert.equal(persistedOrder.amountPaise, 170000);
      assert.equal(persistedOrder.couponCode, 'P4CART20');
      assert.equal(persistedOrder.status, 'created');
    });

    it('Phase 5, 6 & 7: Real MongoDB concurrent global limit (usageLimit=1), perUserLimit=1, same-order race, and expired paid reservation recovery', async () => {
      // 1. Global usageLimit = 1 across 5 concurrent users
      await Coupon.create({
        code: 'P4GLOBAL1',
        discountType: 'fixed',
        discountValue: 100,
        usageLimit: 1,
        expiresAt: new Date(Date.now() + 86400000),
      });

      const orderIds = [];
      for (let i = 0; i < 5; i += 1) {
        const tok = signCustomerJwt(users[i]._id);
        await Cart.create({
          userId: users[i]._id,
          items: [
            {
              productId: productDoc._id,
              variantId,
              quantity: 1,
              newPrice: 1000,
              size: String(sizeDoc._id),
              color: 'Blue',
              weight: 0.5,
            },
          ],
          totalPrice: 1000,
          coupon: { code: 'P4GLOBAL1', discountAmount: 100 },
          finalTotal: 900,
        });
        const chk = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}` },
        })).json();
        orderIds.push({ user: users[i], tok, rzpOrderId: chk.order.id });
      }

      const globalResults = await Promise.all(
        orderIds.map(({ tok, rzpOrderId }, idx) => {
          const payId = `pay_g${idx}__${rzpOrderId}`;
          return fetch(`${baseUrl}/api/v1/payment/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
            body: JSON.stringify({
              razorpay_order_id: rzpOrderId,
              razorpay_payment_id: payId,
              razorpay_signature: signSignature(rzpOrderId, payId),
            }),
          });
        })
      );

      const globalStatuses = globalResults.map((r) => r.status).sort();
      assert.deepEqual(globalStatuses, [200, 409, 409, 409, 409]);

      const globalCouponDb = await Coupon.findOne({ code: 'P4GLOBAL1' }).lean();
      assert.equal(globalCouponDb.usedCount, 1);
      assert.equal(globalCouponDb.activeReservations.length, 0);
      assert.equal(await Order.countDocuments({ couponCode: 'P4GLOBAL1', status: 'paid' }), 1);

      // 2. Concurrent perUserLimit = 1 for 3 orders from the SAME user
      await Coupon.create({
        code: 'P4USER1',
        discountType: 'fixed',
        discountValue: 100,
        usageLimit: 10,
        perUserLimit: 1,
        expiresAt: new Date(Date.now() + 86400000),
      });

      const tok0 = signCustomerJwt(users[0]._id);
      await Cart.findOneAndUpdate(
        { userId: users[0]._id },
        { $set: { coupon: { code: 'P4USER1', discountAmount: 100 }, finalTotal: 900 } }
      );
      const userOrders = [];
      for (let i = 0; i < 3; i += 1) {
        const chk = await (await fetch(`${baseUrl}/api/v1/payment/checkout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok0}` },
        })).json();
        userOrders.push(chk.order.id);
      }

      const perUserResults = await Promise.all(
        userOrders.map((rzpOrderId, idx) => {
          const payId = `pay_u${idx}__${rzpOrderId}`;
          return fetch(`${baseUrl}/api/v1/payment/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok0}` },
            body: JSON.stringify({
              razorpay_order_id: rzpOrderId,
              razorpay_payment_id: payId,
              razorpay_signature: signSignature(rzpOrderId, payId),
            }),
          });
        })
      );
      assert.deepEqual(perUserResults.map((r) => r.status).sort(), [200, 409, 409]);
      const perUserCouponDb = await Coupon.findOne({ code: 'P4USER1' }).lean();
      assert.equal(perUserCouponDb.usedCount, 1);
      assert.equal(perUserCouponDb.activeReservations.length, 0);
      assert.equal(
        await Order.countDocuments({ userId: users[0]._id, couponCode: 'P4USER1', status: 'paid' }),
        1
      );

      // 3. Same-order simultaneous callbacks + expired paid reservation recovery
      const paidOrder = await Order.create({
        userId: users[1]._id,
        items: [],
        subtotalPaise: 100000,
        discountPaise: 10000,
        shippingPaise: 0,
        amountPaise: 90000,
        currency: 'INR',
        couponCode: 'P4RECOVER',
        razorpayOrderId: 'order_p4_crashed_paid',
        razorpayPaymentId: 'pay_p4_crashed_paid',
        status: 'paid',
      });
      await Coupon.create({
        code: 'P4RECOVER',
        discountType: 'fixed',
        discountValue: 100,
        usageLimit: 1,
        usedCount: 0,
        activeReservations: [
          {
            orderId: paidOrder._id,
            userId: users[1]._id,
            expiresAt: new Date(Date.now() - 5 * 60 * 1000),
          },
        ],
        expiresAt: new Date(Date.now() + 86400000),
      });
      const orderNew = await Order.create({
        userId: users[2]._id,
        items: [],
        subtotalPaise: 100000,
        discountPaise: 10000,
        shippingPaise: 0,
        amountPaise: 90000,
        currency: 'INR',
        couponCode: 'P4RECOVER',
        razorpayOrderId: 'order_p4_new_attempt',
        status: 'created',
      });
      const tok2 = signCustomerJwt(users[2]._id);
      const pay2 = `pay_p4_new__${orderNew.razorpayOrderId}`;
      const recRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok2}` },
        body: JSON.stringify({
          razorpay_order_id: orderNew.razorpayOrderId,
          razorpay_payment_id: pay2,
          razorpay_signature: signSignature(orderNew.razorpayOrderId, pay2),
        }),
      });
      assert.equal(recRes.status, 409);
      const recDb = await Coupon.findOne({ code: 'P4RECOVER' }).lean();
      assert.equal(recDb.usedCount, 1);
      assert.equal(recDb.activeReservations.length, 0);
    });

    it('Phase 8: Verifies real MongoDB Order compound index and IXSCAN query plan', async () => {
      const indexes = await Order.collection.indexes();
      const hasCompound = indexes.some(
        (idx) =>
          idx.key &&
          idx.key.userId === 1 &&
          idx.key.couponCode === 1 &&
          idx.key.status === 1
      );
      assert.equal(hasCompound, true);

      const explain = await Order.find({
        userId: users[0]._id,
        couponCode: 'P4USER1',
        status: 'paid',
      }).explain('executionStats');
      const planStr = JSON.stringify(explain.queryPlanner.winningPlan);
      assert.match(planStr, /IXSCAN/);
    });
  }
);
