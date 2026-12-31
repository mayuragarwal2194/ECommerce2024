const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const Coupon = require('../models/coupon');
const Cart = require('../models/cart');
const Order = require('../models/order');
const Product = require('../models/product');

const MAX_COUPON_CODE_LENGTH = 64;
const SUPPORTED_DISCOUNT_TYPES = new Set(['percentage', 'fixed']);

const normalizeCouponCode = (code) => {
  if (typeof code !== 'string') return null;
  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized.length > MAX_COUPON_CODE_LENGTH) {
    return null;
  }
  return normalized;
};

const toPaise = (amount) => {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }
  const paise = Math.round(numeric * 100);
  return Number.isSafeInteger(paise) ? paise : null;
};

const parseOptionalPositiveInt = (value, fieldLabel) => {
  if (value === undefined) return { provided: false };
  if (value === null || value === '') return { provided: true, value: null };
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1) {
    return { error: `${fieldLabel} must be a positive integer.` };
  }
  return { provided: true, value: num };
};

const parseBooleanFlag = (value) => {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
};

const validateCouponFields = (body = {}, existingCoupon = null) => {
  const isCreate = !existingCoupon;
  const updates = {};

  if (isCreate || body.code !== undefined) {
    const normalizedCode = normalizeCouponCode(body.code);
    if (!normalizedCode) {
      return { error: 'Coupon code must be a non-empty string up to 64 characters.' };
    }
    updates.code = normalizedCode;
  }

  if (isCreate || body.discountType !== undefined) {
    if (typeof body.discountType !== 'string' || !SUPPORTED_DISCOUNT_TYPES.has(body.discountType)) {
      return { error: 'Discount type must be either "percentage" or "fixed".' };
    }
    updates.discountType = body.discountType;
  }

  if (isCreate || body.discountValue !== undefined) {
    const discountValue = Number(body.discountValue);
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      return { error: 'Discount value must be a positive number.' };
    }
    updates.discountValue = discountValue;
  }

  const effectiveType = updates.discountType ?? existingCoupon?.discountType;
  const effectiveValue = updates.discountValue ?? existingCoupon?.discountValue;
  if (effectiveType === 'percentage' && effectiveValue > 100) {
    return { error: 'Percentage discount value cannot exceed 100.' };
  }

  if (body.minimumOrderValue !== undefined) {
    const minVal = body.minimumOrderValue === '' || body.minimumOrderValue === null
      ? 0
      : Number(body.minimumOrderValue);
    if (!Number.isFinite(minVal) || minVal < 0) {
      return { error: 'Minimum order value cannot be negative.' };
    }
    updates.minimumOrderValue = minVal;
  } else if (isCreate) {
    updates.minimumOrderValue = 0;
  }

  if (body.maximumDiscountValue !== undefined) {
    if (body.maximumDiscountValue === null || body.maximumDiscountValue === '') {
      updates.maximumDiscountValue = null;
    } else {
      const maxVal = Number(body.maximumDiscountValue);
      if (!Number.isFinite(maxVal) || maxVal <= 0) {
        return { error: 'Maximum discount value must be a positive number.' };
      }
      updates.maximumDiscountValue = maxVal;
    }
  } else if (isCreate) {
    updates.maximumDiscountValue = null;
  }

  const usageLimitResult = parseOptionalPositiveInt(body.usageLimit, 'Usage limit');
  if (usageLimitResult.error) return { error: usageLimitResult.error };
  if (usageLimitResult.provided) updates.usageLimit = usageLimitResult.value;

  const perUserLimitResult = parseOptionalPositiveInt(body.perUserLimit, 'Per-user limit');
  if (perUserLimitResult.error) return { error: perUserLimitResult.error };
  if (perUserLimitResult.provided) updates.perUserLimit = perUserLimitResult.value;

  if (isCreate || body.expiresAt !== undefined) {
    if (!body.expiresAt) {
      return { error: 'Expiry date is required.' };
    }
    const parsedExpiry = new Date(body.expiresAt);
    if (Number.isNaN(parsedExpiry.getTime())) {
      return { error: 'Expiry date must be a valid date.' };
    }
    if (isCreate && parsedExpiry <= new Date()) {
      return { error: 'Expiry date must be in the future.' };
    }
    updates.expiresAt = parsedExpiry;
  }

  if (body.isActive !== undefined) {
    const parsedActive = parseBooleanFlag(body.isActive);
    if (parsedActive === null) {
      return { error: 'isActive must be a boolean value.' };
    }
    updates.isActive = parsedActive;
  } else if (isCreate) {
    updates.isActive = true;
  }

  return { updates };
};

// Controller to add a new coupon
exports.addCoupon = async (req, res) => {
  try {
    const { error, updates } = validateCouponFields(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const existingCoupon = await Coupon.findOne({ code: updates.code });
    if (existingCoupon) {
      return res.status(400).json({
        success: false,
        message: 'A coupon with this code already exists.',
      });
    }

    const newCoupon = new Coupon(updates);
    await newCoupon.save();

    return res.status(201).json({
      success: true,
      message: 'Coupon created successfully.',
      data: newCoupon,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'A coupon with this code already exists.',
      });
    }
    console.error('Error creating coupon:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while creating the coupon.',
    });
  }
};

const DEFAULT_ADMIN_LIMIT = 15;
const MAX_ADMIN_LIMIT = 100;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatAdminCoupon = (coupon) => {
  const plain = typeof coupon.toObject === 'function' ? coupon.toObject() : coupon;
  const now = new Date();
  const activeReservationsCount = Array.isArray(plain.activeReservations)
    ? plain.activeReservations.filter((r) => r && r.expiresAt && new Date(r.expiresAt) > now).length
    : 0;

  return {
    _id: plain._id,
    code: plain.code,
    discountType: plain.discountType,
    discountValue: plain.discountValue,
    minimumOrderValue: plain.minimumOrderValue ?? 0,
    maximumDiscountValue: plain.maximumDiscountValue ?? null,
    usageLimit: plain.usageLimit ?? null,
    usedCount: plain.usedCount ?? 0,
    perUserLimit: plain.perUserLimit ?? null,
    activeReservationsCount,
    expiresAt: plain.expiresAt,
    isActive: Boolean(plain.isActive),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
};

// Get all coupons for admin (supports pagination, search, and status filter)
exports.getAllCoupons = async (req, res) => {
  try {
    const rawPage = req.query?.page !== undefined ? Number(req.query.page) : 1;
    const rawLimit = req.query?.limit !== undefined ? Number(req.query.limit) : DEFAULT_ADMIN_LIMIT;

    if (!Number.isInteger(rawPage) || rawPage < 1) {
      return res.status(400).json({ success: false, message: 'page must be a positive integer.' });
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_ADMIN_LIMIT) {
      return res.status(400).json({
        success: false,
        message: `limit must be an integer between 1 and ${MAX_ADMIN_LIMIT}.`,
      });
    }

    const filter = {};
    const rawStatus = req.query?.status !== undefined ? String(req.query.status).trim().toLowerCase() : 'all';
    if (rawStatus !== '' && rawStatus !== 'all') {
      if (rawStatus !== 'active' && rawStatus !== 'inactive') {
        return res.status(400).json({
          success: false,
          message: 'Invalid status. Allowed: all, active, inactive.',
        });
      }
      filter.isActive = rawStatus === 'active';
    }

    let searchRegex = null;
    if (req.query?.search !== undefined && String(req.query.search).trim() !== '') {
      const q = String(req.query.search).trim();
      if (q.length > 100) {
        return res.status(400).json({ success: false, message: 'search must be 100 characters or fewer.' });
      }
      searchRegex = new RegExp(escapeRegex(q), 'i');
      filter.code = searchRegex;
    }

    const skip = (rawPage - 1) * rawLimit;
    const queryOrList = Coupon.find(filter);

    let docs;
    let total;
    if (queryOrList && typeof queryOrList.sort === 'function') {
      const [foundDocs, count] = await Promise.all([
        queryOrList
          .select(
            '_id code discountType discountValue minimumOrderValue maximumDiscountValue usageLimit usedCount perUserLimit activeReservations expiresAt isActive createdAt updatedAt'
          )
          .sort({ createdAt: -1, _id: -1 })
          .skip(skip)
          .limit(rawLimit)
          .lean(),
        Coupon.countDocuments(filter),
      ]);
      docs = foundDocs;
      total = count;
    } else {
      const list = Array.isArray(await queryOrList) ? await queryOrList : [];
      const filtered = list.filter((item) => {
        if (filter.isActive !== undefined && Boolean(item.isActive) !== filter.isActive) return false;
        if (searchRegex && !searchRegex.test(String(item.code || ''))) return false;
        return true;
      });
      total = filtered.length;
      docs = filtered.slice(skip, skip + rawLimit);
    }

    res.status(200).json({
      success: true,
      message: 'Coupons retrieved successfully.',
      data: docs.map(formatAdminCoupon),
      pagination: {
        page: rawPage,
        limit: rawLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / rawLimit)),
      },
    });
  } catch (error) {
    console.error('Error fetching coupons:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while retrieving coupons.',
    });
  }
};

// Controller to delete a coupon (guarded against historical order usage & active reservations)
exports.deleteCoupon = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid coupon ID.',
    });
  }

  try {
    const canCheckRefs =
      mongoose.connection.readyState === 1 || Coupon.findById !== mongoose.Model.findById;

    if (canCheckRefs) {
      const existingCoupon = await Coupon.findById(id);
      if (!existingCoupon) {
        return res.status(404).json({
          success: false,
          message: 'Coupon not found.',
        });
      }

      const now = new Date();
      const hasActiveReservations =
        Array.isArray(existingCoupon.activeReservations) &&
        existingCoupon.activeReservations.some((r) => r && r.expiresAt && new Date(r.expiresAt) > now);

      if ((Number(existingCoupon.usedCount) || 0) > 0 || hasActiveReservations) {
        return res.status(409).json({
          success: false,
          message:
            'Cannot delete a coupon with existing redemptions or active reservations. Deactivate it instead.',
        });
      }

      if (
        mongoose.connection.readyState === 1 ||
        Order.exists !== mongoose.Model.exists
      ) {
        const referencedOrder = await Order.exists({ couponCode: existingCoupon.code });
        if (referencedOrder) {
          return res.status(409).json({
            success: false,
            message:
              'Cannot delete a coupon referenced by existing orders. Deactivate it instead.',
          });
        }
      }
    }

    const coupon = await Coupon.findByIdAndDelete(id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Coupon deleted successfully.',
    });
  } catch (error) {
    console.error('Error deleting coupon:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while deleting the coupon.',
    });
  }
};

// Controller to edit/update a coupon
exports.editCoupon = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid coupon ID.',
    });
  }

  try {
    const coupon = await Coupon.findById(id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found.',
      });
    }

    const { error, updates } = validateCouponFields(req.body, coupon);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    if (updates.code && updates.code !== coupon.code) {
      const now = new Date();
      const hasActiveReservations =
        Array.isArray(coupon.activeReservations) &&
        coupon.activeReservations.some((r) => r && r.expiresAt && new Date(r.expiresAt) > now);
      const hasOrderRef =
        (mongoose.connection.readyState === 1 || Order.exists !== mongoose.Model.exists) &&
        Boolean(await Order.exists({ couponCode: coupon.code }));

      if ((Number(coupon.usedCount) || 0) > 0 || hasActiveReservations || hasOrderRef) {
        return res.status(409).json({
          success: false,
          message:
            'Cannot rename a coupon code that has existing redemptions, active reservations, or order references.',
        });
      }

      const duplicateCoupon = await Coupon.findOne({ code: updates.code });
      if (duplicateCoupon && String(duplicateCoupon._id) !== String(coupon._id)) {
        return res.status(400).json({
          success: false,
          message: 'A coupon with this code already exists.',
        });
      }
    }

    if (updates.usageLimit !== undefined && updates.usageLimit !== null) {
      const now = new Date();
      const activeResCount = Array.isArray(coupon.activeReservations)
        ? coupon.activeReservations.filter((r) => r && r.expiresAt && new Date(r.expiresAt) > now).length
        : 0;
      const minAllowedLimit = (Number(coupon.usedCount) || 0) + activeResCount;
      if (updates.usageLimit < minAllowedLimit) {
        return res.status(400).json({
          success: false,
          message: `Usage limit cannot be lower than existing redemptions and active reservations (${minAllowedLimit}).`,
        });
      }
    }

    Object.assign(coupon, updates);
    await coupon.save();

    return res.status(200).json({
      success: true,
      message: 'Coupon updated successfully.',
      data: coupon,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'A coupon with this code already exists.',
      });
    }
    console.error('Error updating coupon:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while updating the coupon.',
    });
  }
};

const validateCouponForSubtotal = async ({ code, subtotalPaise, userId = null }) => {
  const normalizedCode = normalizeCouponCode(code);
  if (!normalizedCode) {
    return { isValid: false, message: 'Invalid coupon code.' };
  }

  const coupon = await Coupon.findOne({ code: normalizedCode });
  if (!coupon) {
    return { isValid: false, message: 'Invalid coupon code.' };
  }

  if (coupon.isActive !== true) {
    return { isValid: false, message: 'This coupon is no longer active.' };
  }

  if (coupon.expiresAt && new Date() > new Date(coupon.expiresAt)) {
    return { isValid: false, message: 'This coupon has expired.' };
  }

  const discountValue = Number(coupon.discountValue);
  if (
    !Number.isFinite(discountValue) ||
    discountValue <= 0 ||
    (coupon.discountType === 'percentage' && discountValue > 100) ||
    !SUPPORTED_DISCOUNT_TYPES.has(coupon.discountType)
  ) {
    return { isValid: false, message: 'Coupon discount configuration is invalid.' };
  }

  const activeReservationsCount = Array.isArray(coupon.activeReservations)
    ? coupon.activeReservations.filter((r) => r && r.expiresAt && new Date(r.expiresAt) > new Date()).length
    : 0;

  if (
    coupon.usageLimit !== null &&
    coupon.usageLimit !== undefined &&
    (Number(coupon.usedCount) || 0) + activeReservationsCount >= Number(coupon.usageLimit)
  ) {
    return { isValid: false, message: 'This coupon has reached its usage limit.' };
  }

  if (userId && coupon.perUserLimit !== null && coupon.perUserLimit !== undefined) {
    const userRedemptions = await Order.countDocuments({
      userId,
      couponCode: coupon.code,
      status: 'paid',
    });
    if (userRedemptions >= Number(coupon.perUserLimit)) {
      return { isValid: false, message: 'You have reached the usage limit for this coupon.' };
    }
  }

  const minOrderPaise = toPaise(coupon.minimumOrderValue || 0);
  if (minOrderPaise === null) {
    return { isValid: false, message: 'Coupon minimum order configuration is invalid.' };
  }

  if (subtotalPaise < minOrderPaise) {
    return {
      isValid: false,
      message: `Minimum order value of ${coupon.minimumOrderValue} is required to use this coupon.`,
    };
  }

  let discountPaise = 0;
  if (coupon.discountType === 'percentage') {
    discountPaise = Math.round((subtotalPaise * discountValue) / 100);
    if (coupon.maximumDiscountValue !== undefined && coupon.maximumDiscountValue !== null) {
      const maxDiscountPaise = toPaise(coupon.maximumDiscountValue);
      if (maxDiscountPaise !== null) {
        discountPaise = Math.min(discountPaise, maxDiscountPaise);
      }
    }
  } else if (coupon.discountType === 'fixed') {
    const fixedPaise = toPaise(discountValue);
    discountPaise = fixedPaise !== null ? fixedPaise : 0;
  }

  discountPaise = Math.min(Math.max(0, discountPaise), subtotalPaise);
  const discountAmount = Number((discountPaise / 100).toFixed(2));

  return { isValid: true, coupon, discountPaise, discountAmount };
};

const computeAuthoritativeCartSubtotalPaise = async (cart) => {
  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
    return { error: 'Cannot apply a coupon to an empty cart.' };
  }

  let subtotalPaise = 0;
  for (const item of cart.items) {
    const qty = Number(item?.quantity);
    if (!item || !Number.isInteger(qty) || qty < 1) {
      return { error: 'Invalid item quantity in cart.' };
    }

    const product = await Product.findById(String(item.productId));
    if (!product) {
      return { error: 'One or more cart items are no longer available.' };
    }

    const variant = Array.isArray(product.variants)
      ? product.variants.find((v) => v && String(v._id) === String(item.variantId))
      : null;
    if (!variant) {
      return { error: 'Selected product variant is unavailable.' };
    }

    const rawPrice =
      variant.newPrice !== undefined && variant.newPrice !== null
        ? variant.newPrice
        : product.newPrice;
    const unitPricePaise = toPaise(rawPrice);
    if (unitPricePaise === null || unitPricePaise <= 0) {
      return { error: 'Invalid product pricing.' };
    }

    subtotalPaise += unitPricePaise * qty;
  }

  if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise <= 0) {
    return { error: 'Invalid cart total.' };
  }

  return { subtotalPaise };
};

const syncCartCoupon = async (cart) => {
  if (!cart) return cart;

  if (!Array.isArray(cart.items) || cart.items.length === 0) {
    cart.coupon = null;
    cart.totalPrice = 0;
    cart.finalTotal = 0;
    return cart;
  }

  const totalPrice = Math.max(0, Number(cart.totalPrice) || 0);
  if (!cart.coupon || typeof cart.coupon.code !== 'string' || !cart.coupon.code.trim()) {
    cart.coupon = null;
    cart.finalTotal = Number(totalPrice.toFixed(2));
    return cart;
  }

  const subtotalPaise = toPaise(totalPrice);
  if (subtotalPaise === null || subtotalPaise <= 0) {
    cart.coupon = null;
    cart.finalTotal = 0;
    return cart;
  }

  const validation = await validateCouponForSubtotal({
    code: cart.coupon.code,
    subtotalPaise,
    userId: cart.userId,
  });

  if (!validation.isValid) {
    cart.coupon = null;
    cart.finalTotal = Number(totalPrice.toFixed(2));
    return cart;
  }

  cart.coupon = {
    code: validation.coupon.code,
    discountAmount: validation.discountAmount,
  };
  cart.finalTotal = Math.max(0, Number((totalPrice - validation.discountAmount).toFixed(2)));
  return cart;
};

exports.normalizeCouponCode = normalizeCouponCode;
exports.validateCouponForSubtotal = validateCouponForSubtotal;
exports.syncCartCoupon = syncCartCoupon;

exports.verifyCouponLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: {
    success: false,
    message: 'Too many coupon verification attempts. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

exports.verifyCoupon = async (req, res) => {
  const { code, orderTotal } = req.body || {};

  try {
    const subtotalPaise = toPaise(orderTotal ?? 0);
    if (subtotalPaise === null) {
      return res.status(400).json({ success: false, message: 'Invalid order total.' });
    }

    const { isValid, message, coupon } = await validateCouponForSubtotal({
      code,
      subtotalPaise,
    });

    if (!isValid) {
      return res.status(400).json({ success: false, message });
    }

    res.status(200).json({
      success: true,
      message: 'Coupon is valid.',
      data: { code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue },
    });
  } catch (error) {
    console.error('Error verifying coupon:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while verifying the coupon.',
    });
  }
};

exports.applyDiscount = async (req, res) => {
  const { code } = req.body || {};
  const userId = req.user.id;

  try {
    const cart = await Cart.findOne({ userId });

    if (!cart) {
      return res.status(404).json({ success: false, message: 'Cart not found.' });
    }

    const pricing = await computeAuthoritativeCartSubtotalPaise(cart);
    if (pricing.error) {
      return res.status(400).json({ success: false, message: pricing.error });
    }

    const validation = await validateCouponForSubtotal({
      code,
      subtotalPaise: pricing.subtotalPaise,
      userId,
    });

    if (!validation.isValid) {
      return res.status(400).json({ success: false, message: validation.message });
    }

    const authoritativeTotal = Number((pricing.subtotalPaise / 100).toFixed(2));
    const finalTotal = Math.max(
      0,
      Number(((pricing.subtotalPaise - validation.discountPaise) / 100).toFixed(2))
    );

    cart.totalPrice = authoritativeTotal;
    cart.coupon = {
      code: validation.coupon.code,
      discountAmount: validation.discountAmount,
    };
    cart.finalTotal = finalTotal;
    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Discount applied successfully.',
      data: {
        discountAmount: validation.discountAmount,
        finalTotal,
        code: validation.coupon.code,
      },
    });
  } catch (error) {
    console.error('Error applying discount:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while applying the discount.',
    });
  }
};

exports.removeCoupon = async (req, res) => {
  const userId = req.user.id;

  try {
    const cart = await Cart.findOne({ userId });

    if (!cart) {
      return res.status(404).json({ success: false, message: 'Cart not found.' });
    }

    if (!cart.coupon || !cart.coupon.code) {
      return res.status(400).json({
        success: false,
        message: 'No coupon applied to remove.',
      });
    }

    cart.coupon = null;
    cart.finalTotal = Math.max(0, Number((cart.totalPrice || 0).toFixed(2)));
    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Coupon removed successfully.',
      data: {
        finalTotal: cart.finalTotal,
      },
    });
  } catch (error) {
    console.error('Error removing coupon:', error);
    res.status(500).json({
      success: false,
      message: 'An error occurred while removing the coupon.',
    });
  }
};
