const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const TEST_KEY_ID = 'rzp_test_unit_key_id';
const TEST_KEY_SECRET = 'rzp_test_unit_secret_value';
const TEST_JWT_SECRET = 'test-payment-security-jwt-secret';

process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
process.env.JWT_SECRET = TEST_JWT_SECRET;

const Cart = require('../models/cart');
const Coupon = require('../models/coupon');
const Product = require('../models/product');
const Order = require('../models/order');
const razorpayInstance = require('../utils/razorpayInstance');
const paymentRoutes = require('../routes/paymentRoutes');
const { calculateServerCheckoutAmountPaise } = require('../controllers/paymentController');

const signSignature = (orderId, paymentId, secret = TEST_KEY_SECRET) =>
  crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

const signCustomerJwt = (userId) =>
  jwt.sign({ user: { id: userId } }, TEST_JWT_SECRET, { expiresIn: '1h' });

describe('Payment Security Audit & Remediation', () => {
  let server;
  let baseUrl;

  const carts = new Map();
  const coupons = new Map();
  const products = new Map();
  const ordersByRzpId = new Map();
  const ordersByPaymentId = new Map();

  let origCartFindOne;
  let origCouponFindOne;
  let origProductFindById;
  let origOrderCreate;
  let origOrderFindOne;
  let origOrderFindOneAndUpdate;
  let origOrdersCreate;
  let origPaymentsFetch;
  let origTimingSafeEqual;

  let failOrderCreate = null;
  let failOrderUpdate = null;

  const customerAId = new mongoose.Types.ObjectId().toString();
  const customerBId = new mongoose.Types.ObjectId().toString();
  const productId = new mongoose.Types.ObjectId().toString();
  const variantId = new mongoose.Types.ObjectId().toString();
  const otherVariantId = new mongoose.Types.ObjectId().toString();
  const sizeId = new mongoose.Types.ObjectId().toString();

  const seedDefaultProductAndCart = (overrides = {}) => {
    const product = {
      _id: productId,
      itemName: 'Kurta',
      newPrice: 1500,
      stockStatus: 'In Stock',
      variants: [
        {
          _id: variantId,
          newPrice: 1200,
          sizeStock: new Map([[sizeId, 5]]),
        },
      ],
      ...overrides.product,
    };
    products.set(productId, product);

    const cart = {
      _id: new mongoose.Types.ObjectId(),
      userId: customerAId,
      items: [
        {
          productId,
          variantId,
          size: sizeId,
          color: 'Blue',
          quantity: 2,
          newPrice: 1200,
        },
      ],
      coupon: null,
      ...overrides.cart,
    };
    carts.set(customerAId, cart);
    return { product, cart };
  };

  const mockOrderPersistence = () => {
    Order.create = async (doc) => {
      if (failOrderCreate) throw failOrderCreate;
      if (ordersByRzpId.has(doc.razorpayOrderId)) {
        const err = new Error('Duplicate razorpayOrderId');
        err.code = 11000;
        throw err;
      }
      const saved = {
        _id: new mongoose.Types.ObjectId(),
        status: 'created',
        razorpayPaymentId: null,
        paidAt: null,
        ...doc,
      };
      ordersByRzpId.set(saved.razorpayOrderId, saved);
      return saved;
    };

    Order.findOne = async (query = {}) => {
      if (query.razorpayOrderId) {
        return ordersByRzpId.get(query.razorpayOrderId) || null;
      }
      return null;
    };

    Order.findOneAndUpdate = async (filter = {}, update = {}) => {
      if (failOrderUpdate) throw failOrderUpdate;
      const order = ordersByRzpId.get(filter.razorpayOrderId);
      if (!order) return null;
      if (filter._id && String(order._id) !== String(filter._id)) return null;
      if (filter.userId && String(order.userId) !== String(filter.userId)) return null;
      if (filter.status && order.status !== filter.status) return null;

      const patch = update.$set || {};
      if (patch.razorpayPaymentId && ordersByPaymentId.has(patch.razorpayPaymentId)) {
        const existingRzpOrderId = ordersByPaymentId.get(patch.razorpayPaymentId);
        if (existingRzpOrderId !== order.razorpayOrderId) {
          const err = new Error('Duplicate razorpayPaymentId');
          err.code = 11000;
          throw err;
        }
      }

      Object.assign(order, patch);
      if (order.razorpayPaymentId) {
        ordersByPaymentId.set(order.razorpayPaymentId, order.razorpayOrderId);
      }
      return order;
    };
  };

  before(async () => {
    origCartFindOne = Cart.findOne;
    origCouponFindOne = Coupon.findOne;
    origProductFindById = Product.findById;
    origOrderCreate = Order.create;
    origOrderFindOne = Order.findOne;
    origOrderFindOneAndUpdate = Order.findOneAndUpdate;
    origOrdersCreate = razorpayInstance.orders.create;
    origPaymentsFetch = razorpayInstance.payments.fetch;
    origTimingSafeEqual = crypto.timingSafeEqual;

    Cart.findOne = async (query = {}) => carts.get(String(query.userId)) || null;
    Coupon.findOne = async (query = {}) => coupons.get(String(query.code)) || null;
    Product.findById = async (id) => products.get(String(id)) || null;
    mockOrderPersistence();

    const app = express();
    app.use(express.json());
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
    Cart.findOne = origCartFindOne;
    Coupon.findOne = origCouponFindOne;
    Product.findById = origProductFindById;
    Order.create = origOrderCreate;
    Order.findOne = origOrderFindOne;
    Order.findOneAndUpdate = origOrderFindOneAndUpdate;
    razorpayInstance.orders.create = origOrdersCreate;
    razorpayInstance.payments.fetch = origPaymentsFetch;
    crypto.timingSafeEqual = origTimingSafeEqual;
    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    carts.clear();
    coupons.clear();
    products.clear();
    ordersByRzpId.clear();
    ordersByPaymentId.clear();
    failOrderCreate = null;
    failOrderUpdate = null;
    process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
    process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
    crypto.timingSafeEqual = origTimingSafeEqual;
    razorpayInstance.orders.create = async (options) => ({
      id: `order_${new mongoose.Types.ObjectId().toString()}`,
      amount: options.amount,
      currency: options.currency,
    });
    razorpayInstance.payments.fetch = async (paymentId) => {
      const order = Array.from(ordersByRzpId.values()).at(-1);
      return {
        id: paymentId,
        order_id: order ? order.razorpayOrderId : '',
        amount: order ? order.amountPaise : 0,
        currency: order ? order.currency : 'INR',
        status: 'captured',
      };
    };
  });

  it('ignores client-supplied amount and persists authoritative checkout order', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);

    const res = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ amount: 100, currency: 'USD' }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.message, 'Order created successfully');
    assert.equal(body.key, TEST_KEY_ID);
    assert.equal(body.order.amount, 240000); // 2 * Rs 1200 in paise
    assert.equal(body.order.currency, 'INR');

    const stored = ordersByRzpId.get(body.order.id);
    assert.ok(stored);
    assert.equal(String(stored.userId), customerAId);
    assert.equal(stored.amountPaise, 240000);
    assert.equal(stored.shippingPaise, 0);
    assert.equal(stored.status, 'created');
  });

  it('ignores tampered cart snapshot price and reflects updated Product/Variant price', async () => {
    seedDefaultProductAndCart({
      cart: {
        _id: new mongoose.Types.ObjectId(),
        userId: customerAId,
        items: [
          {
            productId,
            variantId,
            size: sizeId,
            quantity: 1,
            newPrice: 1, // tampered snapshot
          },
        ],
        coupon: null,
      },
    });

    const first = await calculateServerCheckoutAmountPaise(customerAId);
    assert.equal(first.error, undefined);
    assert.equal(first.amountInPaise, 120000);
    assert.equal(first.shippingPaise, 0);

    // Update authoritative variant price after cart creation
    products.get(productId).variants[0].newPrice = 1799.5;
    const second = await calculateServerCheckoutAmountPaise(customerAId);
    assert.equal(second.error, undefined);
    assert.equal(second.amountInPaise, 179950);
  });

  it('rejects invalid product/variant relationship, out-of-stock items, and invalid quantities', async () => {
    seedDefaultProductAndCart({
      cart: {
        items: [{ productId, variantId: otherVariantId, size: sizeId, quantity: 1 }],
      },
    });
    const wrongVariant = await calculateServerCheckoutAmountPaise(customerAId);
    assert.match(wrongVariant.error, /variant/i);

    seedDefaultProductAndCart({
      product: { stockStatus: 'Out Of Stock' },
    });
    const oosProduct = await calculateServerCheckoutAmountPaise(customerAId);
    assert.match(oosProduct.error, /out of stock/i);

    seedDefaultProductAndCart({
      product: {
        variants: [{ _id: variantId, newPrice: 1200, sizeStock: new Map([[sizeId, 1]]) }],
      },
      cart: {
        items: [{ productId, variantId, size: sizeId, quantity: 2 }],
      },
    });
    const insufficientStock = await calculateServerCheckoutAmountPaise(customerAId);
    assert.match(insufficientStock.error, /stock/i);

    for (const badQty of [0, -1, 1.5, 101, NaN]) {
      seedDefaultProductAndCart({
        cart: { items: [{ productId, variantId, size: sizeId, quantity: badQty }] },
      });
      const badQtyResult = await calculateServerCheckoutAmountPaise(customerAId);
      assert.match(badQtyResult.error, /quantity/i);
    }
  });

  it('recalculates valid coupons once in paise and ignores expired or below-minimum coupons', async () => {
    coupons.set('SAVE10', {
      code: 'SAVE10',
      discountType: 'percentage',
      discountValue: 10,
      minimumOrderValue: 1000,
      maximumDiscountValue: 150,
      isActive: true,
      expiresAt: new Date(Date.now() + 86400000),
    });
    seedDefaultProductAndCart({
      cart: {
        items: [{ productId, variantId, size: sizeId, quantity: 2 }],
        coupon: { code: 'SAVE10', discountAmount: 99999 }, // tampered stored discount ignored
      },
    });
    const withCap = await calculateServerCheckoutAmountPaise(customerAId);
    assert.equal(withCap.subtotalPaise, 240000);
    assert.equal(withCap.discountPaise, 15000); // capped at Rs 150
    assert.equal(withCap.shippingPaise, 0);
    assert.equal(withCap.amountInPaise, 225000);
    assert.equal(withCap.couponCode, 'SAVE10');

    coupons.set('EXPIRED', {
      code: 'EXPIRED',
      discountType: 'fixed',
      discountValue: 500,
      minimumOrderValue: 0,
      isActive: true,
      expiresAt: new Date(Date.now() - 86400000),
    });
    seedDefaultProductAndCart({
      cart: {
        items: [{ productId, variantId, size: sizeId, quantity: 1 }],
        coupon: { code: 'EXPIRED', discountAmount: 500 },
      },
    });
    const withExpired = await calculateServerCheckoutAmountPaise(customerAId);
    assert.equal(withExpired.discountPaise, 0);
    assert.equal(withExpired.amountInPaise, 120000);
    assert.equal(withExpired.couponCode, null);
  });

  it('fails safely without leaking secrets when RAZORPAY_KEY_SECRET is missing', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);
    delete process.env.RAZORPAY_KEY_SECRET;

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(checkoutRes.status, 503);
    const checkoutBody = await checkoutRes.json();
    assert.equal(checkoutBody.success, false);
    assert.equal(JSON.stringify(checkoutBody).includes('RAZORPAY_KEY_SECRET'), false);

    const verifyRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: 'order_missing_secret',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'a'.repeat(64),
      }),
    });
    assert.equal(verifyRes.status, 503);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.success, false);
    assert.equal(JSON.stringify(verifyBody).includes('RAZORPAY_KEY_SECRET'), false);
  });

  it('verifies valid signature with crypto.timingSafeEqual and rejects invalid/malformed signatures', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { order } = await checkoutRes.json();
    const paymentId = 'pay_valid_001';

    // Invalid signature (wrong secret)
    const badSigRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signSignature(order.id, paymentId, 'wrong_secret'),
      }),
    });
    assert.equal(badSigRes.status, 400);
    assert.equal(ordersByRzpId.get(order.id).status, 'created');

    // Malformed signature (non-hex / wrong length)
    const malformedRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: 'not-a-valid-hex-sig',
      }),
    });
    assert.equal(malformedRes.status, 400);
    assert.equal(ordersByRzpId.get(order.id).status, 'created');

    // Valid signature must invoke crypto.timingSafeEqual
    let timingSafeCalled = false;
    crypto.timingSafeEqual = (a, b) => {
      timingSafeCalled = true;
      return origTimingSafeEqual(a, b);
    };

    const validRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signSignature(order.id, paymentId),
      }),
    });
    assert.equal(validRes.status, 200);
    assert.equal(timingSafeCalled, true);
    const validBody = await validRes.json();
    assert.equal(validBody.success, true);
    assert.equal(validBody.message, 'Payment verified successfully');
    assert.equal(validBody.status, 'paid');
    assert.equal(ordersByRzpId.get(order.id).razorpayPaymentId, paymentId);
  });

  it('rejects cross-customer verification, unknown order ID, and mismatched amount or currency', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);
    const tokenB = signCustomerJwt(customerBId);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { order } = await checkoutRes.json();
    const paymentId = 'pay_owner_check_001';
    const validSig = signSignature(order.id, paymentId);

    // Customer B attempts to verify Customer A's order
    const crossCustomerRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig,
      }),
    });
    assert.equal(crossCustomerRes.status, 403);
    assert.equal(ordersByRzpId.get(order.id).status, 'created');

    // Wrong order ID
    const wrongOrderRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: 'order_does_not_exist',
        razorpay_payment_id: paymentId,
        razorpay_signature: signSignature('order_does_not_exist', paymentId),
      }),
    });
    assert.equal(wrongOrderRes.status, 404);

    // Mismatched amount
    const wrongAmountRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig,
        amount: 100,
      }),
    });
    assert.equal(wrongAmountRes.status, 400);

    // Mismatched currency
    const wrongCurrencyRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig,
        currency: 'USD',
      }),
    });
    assert.equal(wrongCurrencyRes.status, 400);
    assert.equal(ordersByRzpId.get(order.id).status, 'created');
  });

  it('handles duplicate verification idempotently and rejects replay with different payment ID or failed/cancelled states', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { order } = await checkoutRes.json();
    const paymentId = 'pay_replay_001';
    const sig = signSignature(order.id, paymentId);

    const first = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      }),
    });
    assert.equal(first.status, 200);

    // Duplicate same payment verification -> idempotent 200
    const duplicate = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      }),
    });
    assert.equal(duplicate.status, 200);
    const dupBody = await duplicate.json();
    assert.equal(dupBody.success, true);
    assert.equal(dupBody.status, 'paid');

    // Different payment ID on already-paid order -> 409 conflict
    const diffPayId = 'pay_replay_002';
    const diffPayRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: diffPayId,
        razorpay_signature: signSignature(order.id, diffPayId),
      }),
    });
    assert.equal(diffPayRes.status, 409);

    // Replay same payment ID on a new order -> 409 conflict via unique constraint
    const checkout2 = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { order: order2 } = await checkout2.json();
    const reusedPayRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order2.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signSignature(order2.id, paymentId),
      }),
    });
    assert.equal(reusedPayRes.status, 409);

    // Order in failed state cannot transition directly to paid via verify
    ordersByRzpId.get(order2.id).status = 'failed';
    const failedVerifyRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order2.id,
        razorpay_payment_id: 'pay_after_fail',
        razorpay_signature: signSignature(order2.id, 'pay_after_fail'),
      }),
    });
    assert.equal(failedVerifyRes.status, 409);
  });

  it('does not report success when database persistence fails on checkout or verification', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);

    failOrderCreate = new Error('Simulated DB write failure');
    const failCheckout = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(failCheckout.status, 500);
    failOrderCreate = null;

    const okCheckout = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(okCheckout.status, 200);
    const { order } = await okCheckout.json();

    failOrderUpdate = new Error('Simulated DB update failure');
    const paymentId = 'pay_db_fail_001';
    const failVerify = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signSignature(order.id, paymentId),
      }),
    });
    assert.equal(failVerify.status, 500);
    assert.equal(ordersByRzpId.get(order.id).status, 'created');
  });

  it('defines a partial unique index on razorpayPaymentId and omits default null for unpaid orders', () => {
    const paymentIdPath = Order.schema.path('razorpayPaymentId');
    assert.ok(paymentIdPath);
    assert.equal(paymentIdPath.defaultValue, undefined);

    const indexes = Order.schema.indexes();
    const paymentIdIndex = indexes.find(
      ([fields]) => fields && fields.razorpayPaymentId === 1
    );
    assert.ok(paymentIdIndex, 'Expected explicit index on razorpayPaymentId');
    const [, options] = paymentIdIndex;
    assert.equal(options.unique, true);
    assert.deepEqual(options.partialFilterExpression, {
      razorpayPaymentId: { $type: 'string' },
    });

    // Mongoose document instantiation must leave razorpayPaymentId absent (not null)
    const unpaidDoc1 = new Order({
      userId: customerAId,
      subtotalPaise: 1000,
      amountPaise: 1000,
      currency: 'INR',
      razorpayOrderId: 'order_unpaid_1',
    });
    const unpaidDoc2 = new Order({
      userId: customerBId,
      subtotalPaise: 2000,
      amountPaise: 2000,
      currency: 'INR',
      razorpayOrderId: 'order_unpaid_2',
    });
    assert.equal(unpaidDoc1.razorpayPaymentId, undefined);
    assert.equal(unpaidDoc2.razorpayPaymentId, undefined);
    assert.equal(unpaidDoc1.validateSync(), undefined);
    assert.equal(unpaidDoc2.validateSync(), undefined);
  });

  it('lazy-loads razorpayInstance without crashing when env vars are missing and returns 503', async () => {
    const savedKeyId = process.env.RAZORPAY_KEY_ID;
    const savedSecret = process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    const modulePath = require.resolve('../utils/razorpayInstance');
    const cached = require.cache[modulePath];
    delete require.cache[modulePath];

    let freshInstance;
    try {
      freshInstance = require('../utils/razorpayInstance');
      assert.equal(freshInstance.getConfig(), null);
      assert.throws(() => freshInstance.orders.create({ amount: 100, currency: 'INR' }), /not configured/i);
    } finally {
      require.cache[modulePath] = cached;
      process.env.RAZORPAY_KEY_ID = savedKeyId;
      process.env.RAZORPAY_KEY_SECRET = savedSecret;
    }

    // Also verify missing RAZORPAY_KEY_ID alone returns 503 on both checkout and verify
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);
    delete process.env.RAZORPAY_KEY_ID;

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(checkoutRes.status, 503);

    const verifyRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: 'order_missing_key_id',
        razorpay_payment_id: 'pay_missing_key_id',
        razorpay_signature: 'a'.repeat(64),
      }),
    });
    assert.equal(verifyRes.status, 503);
  });

  it('requires server-to-server captured payment matching order_id, amount, and currency', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { order } = await checkoutRes.json();
    const paymentId = 'pay_s2s_001';
    const validSig = signSignature(order.id, paymentId);

    // Non-captured statuses must be rejected with 409 and leave order as 'created'
    for (const status of ['authorized', 'created', 'failed', 'refunded']) {
      razorpayInstance.payments.fetch = async (id) => ({
        id,
        order_id: order.id,
        amount: order.amount,
        currency: 'INR',
        status,
      });
      const res = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          razorpay_order_id: order.id,
          razorpay_payment_id: paymentId,
          razorpay_signature: validSig,
        }),
      });
      assert.equal(res.status, 409, `Expected 409 for gateway status "${status}"`);
      assert.equal(ordersByRzpId.get(order.id).status, 'created');
    }

    // Gateway order_id, amount, and currency mismatches must return 400
    for (const badPayment of [
      { id: paymentId, order_id: 'order_other', amount: order.amount, currency: 'INR', status: 'captured' },
      { id: paymentId, order_id: order.id, amount: 100, currency: 'INR', status: 'captured' },
      { id: paymentId, order_id: order.id, amount: order.amount, currency: 'USD', status: 'captured' },
    ]) {
      razorpayInstance.payments.fetch = async () => badPayment;
      const res = await fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          razorpay_order_id: order.id,
          razorpay_payment_id: paymentId,
          razorpay_signature: validSig,
        }),
      });
      assert.equal(res.status, 400);
      assert.equal(ordersByRzpId.get(order.id).status, 'created');
    }

    // Gateway fetch API failure must return 502 and never mark order paid
    razorpayInstance.payments.fetch = async () => {
      throw new Error('Gateway timeout');
    };
    const apiErrRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig,
      }),
    });
    assert.equal(apiErrRes.status, 502);
    assert.equal(ordersByRzpId.get(order.id).status, 'created');

    // Valid captured payment succeeds
    razorpayInstance.payments.fetch = async (id) => ({
      id,
      order_id: order.id,
      amount: order.amount,
      currency: 'INR',
      status: 'captured',
    });
    const okRes = await fetch(`${baseUrl}/api/v1/payment/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        razorpay_order_id: order.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig,
      }),
    });
    assert.equal(okRes.status, 200);
    assert.equal(ordersByRzpId.get(order.id).status, 'paid');
  });

  it('fails closed when neither sizeStock nor variant.quantity defines stock', async () => {
    seedDefaultProductAndCart({
      product: {
        variants: [{ _id: variantId, newPrice: 1200, sizeStock: new Map() }],
      },
      cart: {
        items: [{ productId, variantId, size: sizeId, quantity: 1 }],
      },
    });
    const res = await calculateServerCheckoutAmountPaise(customerAId);
    assert.ok(res.error);
    assert.match(res.error, /stock/i);
  });

  it('handles concurrent verification requests safely and idempotently', async () => {
    seedDefaultProductAndCart();
    const tokenA = signCustomerJwt(customerAId);

    const checkoutRes = await fetch(`${baseUrl}/api/v1/payment/checkout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { order } = await checkoutRes.json();
    const paymentId = 'pay_concurrent_001';
    const validSig = signSignature(order.id, paymentId);

    const sendVerify = () =>
      fetch(`${baseUrl}/api/v1/payment/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          razorpay_order_id: order.id,
          razorpay_payment_id: paymentId,
          razorpay_signature: validSig,
        }),
      });

    const [res1, res2] = await Promise.all([sendVerify(), sendVerify()]);
    assert.equal(res1.status, 200);
    assert.equal(res2.status, 200);
    assert.equal(ordersByRzpId.get(order.id).status, 'paid');
    assert.equal(ordersByRzpId.get(order.id).razorpayPaymentId, paymentId);
  });
});
