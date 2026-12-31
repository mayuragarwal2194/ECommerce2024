const razorpayInstance = require("../utils/razorpayInstance");
const crypto = require('crypto');
const Cart = require('../models/cart');
const Coupon = require('../models/coupon');
const Product = require('../models/product');
const Order = require('../models/order');
const { validateCouponForSubtotal } = require('./couponController');

const DEFAULT_CURRENCY = 'INR';
// Checkout UI (OrderSummary.jsx) explicitly offers free shipping; distance-based ShippingRule is not wired into checkout.
const SHIPPING_CHARGES_PAISE = 0;
const MAX_ITEM_QUANTITY = 100;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const HEX_SHA256_REGEX = /^[0-9a-fA-F]{64}$/;

const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;

const isValidObjectIdString = (value) => {
  if (!value) return false;
  return OBJECT_ID_REGEX.test(String(value));
};

const getRazorpayConfig = () => {
  if (typeof razorpayInstance.getConfig === 'function') {
    return razorpayInstance.getConfig();
  }
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!isNonEmptyString(keyId) || !isNonEmptyString(keySecret)) {
    return null;
  }
  return { keyId: keyId.trim(), keySecret: keySecret.trim() };
};

const toPaise = (amount) => {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }
  const paise = Math.round(numeric * 100);
  if (!Number.isSafeInteger(paise)) {
    return null;
  }
  return paise;
};

const getVariantSizeStockInfo = (variant, sizeKey) => {
  const sizeStock = variant && variant.sizeStock;
  if (!sizeStock) {
    return { hasMapEntries: false, stock: null };
  }

  if (sizeStock instanceof Map) {
    if (sizeStock.size === 0) {
      return { hasMapEntries: false, stock: null };
    }
    const raw = sizeStock.has(sizeKey) ? sizeStock.get(sizeKey) : undefined;
    return { hasMapEntries: true, stock: raw === undefined ? null : Number(raw) };
  }

  if (typeof sizeStock === 'object') {
    const keys = Object.keys(sizeStock);
    if (keys.length === 0) {
      return { hasMapEntries: false, stock: null };
    }
    const hasKey = Object.prototype.hasOwnProperty.call(sizeStock, sizeKey);
    return { hasMapEntries: true, stock: hasKey ? Number(sizeStock[sizeKey]) : null };
  }

  return { hasMapEntries: false, stock: null };
};

const isProductOutOfStock = (product) => {
  if (!product || !product.stockStatus) {
    return false;
  }
  if (typeof product.stockStatus === 'string') {
    return product.stockStatus === 'Out Of Stock';
  }
  if (Array.isArray(product.stockStatus) && product.stockStatus.length > 0) {
    return product.stockStatus.includes('Out Of Stock') && !product.stockStatus.includes('In Stock');
  }
  return false;
};

const findProductVariant = (product, variantIdStr) => {
  if (!product || !Array.isArray(product.variants)) {
    return null;
  }
  if (typeof product.variants.id === 'function') {
    const found = product.variants.id(variantIdStr);
    if (found) return found;
  }
  return product.variants.find((v) => v && String(v._id) === variantIdStr) || null;
};

const isTimingSafeSignatureMatch = (expectedHex, providedSignature) => {
  if (typeof expectedHex !== 'string' || typeof providedSignature !== 'string') {
    return false;
  }
  if (!HEX_SHA256_REGEX.test(expectedHex) || !HEX_SHA256_REGEX.test(providedSignature)) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedSignature, 'hex');
  if (expectedBuf.length === 0 || expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
};

const calculateServerCheckoutAmountPaise = async (userId) => {
  const cart = await Cart.findOne({ userId });
  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
    return { error: 'Cart is empty.' };
  }

  let subtotalPaise = 0;
  const verifiedItems = [];

  for (const item of cart.items) {
    if (!item || !isValidObjectIdString(item.productId) || !isValidObjectIdString(item.variantId)) {
      return { error: 'Invalid cart item.' };
    }

    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QUANTITY) {
      return { error: 'Invalid item quantity in cart.' };
    }

    const productIdStr = String(item.productId);
    const variantIdStr = String(item.variantId);
    const product = await Product.findById(productIdStr);
    if (!product) {
      return { error: 'One or more cart items are no longer available.' };
    }

    if (isProductOutOfStock(product)) {
      return { error: 'One or more cart items are out of stock.' };
    }

    const variant = findProductVariant(product, variantIdStr);
    if (!variant) {
      return { error: 'Selected product variant is unavailable.' };
    }

    const sizeKey = item.size !== undefined && item.size !== null ? String(item.size) : '';
    const { hasMapEntries, stock } = getVariantSizeStockInfo(variant, sizeKey);
    if (hasMapEntries) {
      if (stock === null || !Number.isFinite(stock) || stock <= 0) {
        return { error: 'Selected item size is out of stock.' };
      }
      if (qty > stock) {
        return { error: 'Insufficient stock for one or more cart items.' };
      }
    } else if (typeof variant.quantity === 'number' && Number.isFinite(variant.quantity)) {
      if (variant.quantity <= 0 || qty > variant.quantity) {
        return { error: 'Insufficient stock for one or more cart items.' };
      }
    } else {
      return { error: 'Product stock information is unavailable.' };
    }

    // Always use authoritative current database price; never trust cart snapshot item.newPrice.
    const rawUnitPrice =
      variant.newPrice !== undefined && variant.newPrice !== null
        ? variant.newPrice
        : product.newPrice;
    const unitPricePaise = toPaise(rawUnitPrice);
    if (unitPricePaise === null || unitPricePaise <= 0) {
      return { error: 'Invalid product pricing.' };
    }

    const lineTotalPaise = unitPricePaise * qty;
    if (!Number.isSafeInteger(lineTotalPaise) || lineTotalPaise <= 0) {
      return { error: 'Invalid cart total.' };
    }

    subtotalPaise += lineTotalPaise;
    if (!Number.isSafeInteger(subtotalPaise)) {
      return { error: 'Invalid cart total.' };
    }

    verifiedItems.push({
      productId: productIdStr,
      variantId: variantIdStr,
      size: sizeKey,
      color: item.color ? String(item.color) : '',
      quantity: qty,
      unitPricePaise,
      lineTotalPaise,
    });
  }

  if (subtotalPaise <= 0) {
    return { error: 'Invalid cart total.' };
  }

  let discountPaise = 0;
  let appliedCouponCode = null;
  if (cart.coupon && isNonEmptyString(cart.coupon.code)) {
    const validation = await validateCouponForSubtotal({
      code: cart.coupon.code,
      subtotalPaise,
      userId,
    });
    if (!validation.isValid) {
      return {
        error: validation.message || 'Applied coupon is no longer valid. Please remove or replace it.',
      };
    }
    discountPaise = validation.discountPaise;
    appliedCouponCode = validation.coupon.code;
  }

  const shippingPaise = SHIPPING_CHARGES_PAISE;
  const amountInPaise = subtotalPaise - discountPaise + shippingPaise;
  if (!Number.isSafeInteger(amountInPaise) || amountInPaise <= 0) {
    return { error: 'Invalid order total.' };
  }

  return {
    cartId: cart._id || null,
    items: verifiedItems,
    subtotalPaise,
    discountPaise,
    shippingPaise,
    amountInPaise,
    currency: DEFAULT_CURRENCY,
    couponCode: appliedCouponCode,
  };
};

exports.calculateServerCheckoutAmountPaise = calculateServerCheckoutAmountPaise;

exports.checkout = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    const config = getRazorpayConfig();
    if (!config) {
      console.error("Razorpay configuration is missing.");
      return res.status(503).json({
        success: false,
        message: "Payment service is currently unavailable",
      });
    }

    const pricing = await calculateServerCheckoutAmountPaise(req.user.id);
    if (pricing.error) {
      return res.status(400).json({
        success: false,
        message: pricing.error,
      });
    }

    const options = {
      amount: pricing.amountInPaise, // Server-computed amount in paise; ignores req.body.amount
      currency: pricing.currency,
    };

    const order = await razorpayInstance.orders.create(options);
    if (
      !order ||
      !isNonEmptyString(order.id) ||
      Number(order.amount) !== pricing.amountInPaise ||
      typeof order.currency !== 'string' ||
      order.currency.trim().toUpperCase() !== pricing.currency
    ) {
      console.error("Invalid Razorpay order response received.");
      return res.status(502).json({
        success: false,
        message: "Unable to create payment order",
      });
    }

    await Order.create({
      userId: req.user.id,
      cartId: pricing.cartId,
      items: pricing.items,
      subtotalPaise: pricing.subtotalPaise,
      discountPaise: pricing.discountPaise,
      shippingPaise: pricing.shippingPaise,
      amountPaise: pricing.amountInPaise,
      currency: pricing.currency,
      couponCode: pricing.couponCode,
      razorpayOrderId: order.id.trim(),
      status: 'created',
    });

    res.status(200).json({
      success: true,
      message: "Order created successfully",
      order,
      key: config.keyId,
    });
  } catch (error) {
    console.error("Error creating Razorpay order:", error.message);
    res.status(500).json({
      success: false,
      message: "Something went wrong while creating the order",
    });
  }
};

const RESERVATION_TTL_MS = 2 * 60 * 1000;
const SAME_ORDER_RACE_WAIT_MS = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const reconcileCouponReservations = async (couponCode, now) => {
  const coupon = await Coupon.findOne({ code: couponCode });
  if (!coupon || !Array.isArray(coupon.activeReservations) || coupon.activeReservations.length === 0) {
    return coupon;
  }

  const expiredReservations = coupon.activeReservations.filter(
    (r) => r && r.orderId && (!r.expiresAt || new Date(r.expiresAt) <= now)
  );
  if (expiredReservations.length === 0) {
    return coupon;
  }

  const expiredOrderIds = expiredReservations.map((r) => r.orderId);
  const existingOrders = typeof Order.find === 'function'
    ? await Order.find({ _id: { $in: expiredOrderIds } })
    : [];
  const paidOrderIdSet = new Set(
    (Array.isArray(existingOrders) ? existingOrders : [])
      .filter((o) => o && o.status === 'paid')
      .map((o) => String(o._id))
  );

  const unpaidOrderIds = [];
  for (const r of expiredReservations) {
    const idStr = String(r.orderId);
    if (paidOrderIdSet.has(idStr)) {
      await finalizeCouponReservation(couponCode, r.orderId);
    } else {
      unpaidOrderIds.push(r.orderId);
    }
  }

  if (unpaidOrderIds.length > 0 && typeof Coupon.updateOne === 'function') {
    await Coupon.updateOne(
      { code: couponCode },
      { $pull: { activeReservations: { orderId: { $in: unpaidOrderIds } } } }
    );
  }

  return Coupon.findOne({ code: couponCode });
};

const reserveCouponSlot = async (couponCode, orderId, userId, userPaidCount, now) => {
  const reservationExpiry = new Date(now.getTime() + RESERVATION_TTL_MS);
  return Coupon.findOneAndUpdate(
    {
      code: couponCode,
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }],
      'activeReservations.orderId': { $ne: orderId },
      $expr: {
        $and: [
          {
            $or: [
              { $eq: [{ $ifNull: ['$usageLimit', null] }, null] },
              {
                $lt: [
                  { $add: ['$usedCount', { $size: { $ifNull: ['$activeReservations', []] } }] },
                  '$usageLimit',
                ],
              },
            ],
          },
          {
            $or: [
              { $eq: [{ $ifNull: ['$perUserLimit', null] }, null] },
              {
                $lt: [
                  {
                    $add: [
                      userPaidCount,
                      {
                        $size: {
                          $filter: {
                            input: { $ifNull: ['$activeReservations', []] },
                            as: 'res',
                            cond: { $eq: ['$$res.userId', userId] },
                          },
                        },
                      },
                    ],
                  },
                  '$perUserLimit',
                ],
              },
            ],
          },
        ],
      },
    },
    {
      $push: {
        activeReservations: {
          orderId,
          userId,
          expiresAt: reservationExpiry,
        },
      },
    },
    { new: true }
  );
};

const releaseCouponReservation = async (couponCode, orderId) => {
  if (!couponCode || !orderId) return;
  try {
    await Coupon.findOneAndUpdate(
      { code: couponCode, 'activeReservations.orderId': orderId },
      { $pull: { activeReservations: { orderId } } },
      { new: true }
    );
  } catch (err) {
    console.error('Error releasing coupon reservation:', err.message);
  }
};

const finalizeCouponReservation = async (couponCode, orderId) => {
  if (!couponCode || !orderId) return;
  await Coupon.findOneAndUpdate(
    { code: couponCode, 'activeReservations.orderId': orderId },
    {
      $pull: { activeReservations: { orderId } },
      $inc: { usedCount: 1 },
    },
    { new: true }
  );
};

exports.verifyPayment = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    const config = getRazorpayConfig();
    if (!config) {
      console.error("Razorpay configuration is missing.");
      return res.status(503).json({
        success: false,
        message: "Payment verification service is currently unavailable",
      });
    }
    const { keySecret } = config;

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      amount,
      currency,
    } = req.body || {};

    if (
      !isNonEmptyString(razorpay_order_id) ||
      !isNonEmptyString(razorpay_payment_id) ||
      !isNonEmptyString(razorpay_signature)
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required parameters",
      });
    }

    const orderId = razorpay_order_id.trim();
    const paymentId = razorpay_payment_id.trim();
    const providedSignature = razorpay_signature.trim();

    const order = await Order.findOne({ razorpayOrderId: orderId });
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    if (String(order.userId) !== String(req.user.id)) {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
      });
    }

    if (amount !== undefined && Number(amount) !== order.amountPaise) {
      return res.status(400).json({
        success: false,
        message: "Payment amount mismatch",
      });
    }

    if (
      currency !== undefined &&
      (typeof currency !== 'string' || currency.trim().toUpperCase() !== order.currency)
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment currency mismatch",
      });
    }

    const body = `${order.razorpayOrderId}|${paymentId}`;
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(body)
      .digest("hex");

    if (!isTimingSafeSignatureMatch(expectedSignature, providedSignature)) {
      return res.status(400).json({
        success: false,
        message: "Invalid signature",
      });
    }

    if (order.status === 'paid') {
      if (order.razorpayPaymentId === paymentId) {
        if (order.couponCode) {
          try {
            await finalizeCouponReservation(order.couponCode, order._id);
          } catch (_) {
            // Best-effort finalization if an earlier crash left a reservation behind.
          }
        }
        return res.status(200).json({
          success: true,
          message: "Payment already verified",
          orderId: order.razorpayOrderId,
          paymentId: order.razorpayPaymentId,
          status: order.status,
        });
      }
      return res.status(409).json({
        success: false,
        message: "Order has already been paid",
      });
    }

    if (order.status !== 'created') {
      return res.status(409).json({
        success: false,
        message: "Order cannot be verified in its current state",
      });
    }

    let gatewayPayment;
    try {
      gatewayPayment = await razorpayInstance.payments.fetch(paymentId);
    } catch (fetchError) {
      console.error("Error fetching Razorpay payment status:", fetchError.message);
      return res.status(502).json({
        success: false,
        message: "Unable to confirm payment status",
      });
    }

    if (
      !gatewayPayment ||
      String(gatewayPayment.id) !== paymentId ||
      String(gatewayPayment.order_id) !== order.razorpayOrderId ||
      Number(gatewayPayment.amount) !== order.amountPaise ||
      typeof gatewayPayment.currency !== 'string' ||
      gatewayPayment.currency.trim().toUpperCase() !== order.currency
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment details do not match order",
      });
    }

    if (
      typeof gatewayPayment.status !== 'string' ||
      gatewayPayment.status.trim().toLowerCase() !== 'captured'
    ) {
      return res.status(409).json({
        success: false,
        message: "Payment has not been captured",
      });
    }

    let couponReserved = false;
    const now = new Date();

    if (order.couponCode) {
      const coupon = await reconcileCouponReservations(order.couponCode, now);
      if (
        !coupon ||
        coupon.isActive !== true ||
        (coupon.expiresAt && now > new Date(coupon.expiresAt))
      ) {
        return res.status(409).json({
          success: false,
          message: "Applied coupon is no longer valid for redemption",
        });
      }

      let userPaidCount = 0;
      if (coupon.perUserLimit !== null && coupon.perUserLimit !== undefined) {
        userPaidCount = await Order.countDocuments({
          userId: order.userId,
          couponCode: order.couponCode,
          status: 'paid',
        });
        if (userPaidCount >= Number(coupon.perUserLimit)) {
          return res.status(409).json({
            success: false,
            message: "You have reached the usage limit for this coupon",
          });
        }
      }

      const reservedCoupon = await reserveCouponSlot(
        order.couponCode,
        order._id,
        order.userId,
        userPaidCount,
        now
      );
      if (!reservedCoupon) {
        // Re-read order in case a simultaneous callback for this same order already won or is in flight
        let latestOrder = await Order.findOne({ razorpayOrderId: orderId });
        if (
          latestOrder &&
          String(latestOrder.userId) === String(req.user.id) &&
          latestOrder.status === 'paid' &&
          latestOrder.razorpayPaymentId === paymentId
        ) {
          return res.status(200).json({
            success: true,
            message: "Payment already verified",
            orderId: latestOrder.razorpayOrderId,
            paymentId: latestOrder.razorpayPaymentId,
            status: latestOrder.status,
          });
        }

        const refreshedCoupon = await Coupon.findOne({ code: order.couponCode });
        const hasSameOrderInFlight =
          refreshedCoupon &&
          Array.isArray(refreshedCoupon.activeReservations) &&
          refreshedCoupon.activeReservations.some(
            (r) => r && String(r.orderId) === String(order._id)
          );

        if (hasSameOrderInFlight) {
          await sleep(SAME_ORDER_RACE_WAIT_MS);
          latestOrder = await Order.findOne({ razorpayOrderId: orderId });
          if (
            latestOrder &&
            String(latestOrder.userId) === String(req.user.id) &&
            latestOrder.status === 'paid' &&
            latestOrder.razorpayPaymentId === paymentId
          ) {
            return res.status(200).json({
              success: true,
              message: "Payment already verified",
              orderId: latestOrder.razorpayOrderId,
              paymentId: latestOrder.razorpayPaymentId,
              status: latestOrder.status,
            });
          }
        }

        return res.status(409).json({
          success: false,
          message: "This coupon has reached its usage limit",
        });
      }
      couponReserved = true;

      // Re-verify perUserLimit after acquiring the lock in case another order finalized just before reservation
      if (coupon.perUserLimit !== null && coupon.perUserLimit !== undefined) {
        const latestPaidCount = await Order.countDocuments({
          userId: order.userId,
          couponCode: order.couponCode,
          status: 'paid',
        });
        if (latestPaidCount >= Number(coupon.perUserLimit)) {
          await releaseCouponReservation(order.couponCode, order._id);
          couponReserved = false;
          return res.status(409).json({
            success: false,
            message: "You have reached the usage limit for this coupon",
          });
        }
      }
    }

    let updatedOrder;
    try {
      updatedOrder = await Order.findOneAndUpdate(
        {
          _id: order._id,
          userId: req.user.id,
          razorpayOrderId: orderId,
          status: 'created',
        },
        {
          $set: {
            status: 'paid',
            razorpayPaymentId: paymentId,
            paidAt: new Date(),
          },
        },
        { new: true }
      );
    } catch (updateError) {
      if (couponReserved) {
        await releaseCouponReservation(order.couponCode, order._id);
      }
      throw updateError;
    }

    if (!updatedOrder) {
      if (couponReserved) {
        await releaseCouponReservation(order.couponCode, order._id);
      }
      const latestOrder = await Order.findOne({ razorpayOrderId: orderId });
      if (
        latestOrder &&
        String(latestOrder.userId) === String(req.user.id) &&
        latestOrder.status === 'paid' &&
        latestOrder.razorpayPaymentId === paymentId
      ) {
        return res.status(200).json({
          success: true,
          message: "Payment already verified",
          orderId: latestOrder.razorpayOrderId,
          paymentId: latestOrder.razorpayPaymentId,
          status: latestOrder.status,
        });
      }
      return res.status(409).json({
        success: false,
        message: "Order cannot be verified in its current state",
      });
    }

    if (order.couponCode && couponReserved) {
      await finalizeCouponReservation(order.couponCode, order._id);
    }

    if (order.couponCode) {
      try {
        const userCart = await Cart.findOne({ userId: req.user.id });
        if (userCart && userCart.coupon?.code === order.couponCode && typeof userCart.save === 'function') {
          userCart.coupon = null;
          await userCart.save();
        }
      } catch (_) {
        // Non-fatal: do not fail verified payment if cart cleanup fails.
      }
    }

    res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      orderId: updatedOrder.razorpayOrderId,
      paymentId: updatedOrder.razorpayPaymentId,
      status: updatedOrder.status,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Payment has already been processed",
      });
    }
    console.error("Error verifying payment:", error.message);
    res.status(500).json({
      success: false,
      message: "Verification failed",
    });
  }
};
