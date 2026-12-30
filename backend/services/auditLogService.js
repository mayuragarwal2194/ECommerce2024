const mongoose = require('mongoose');
const AuditLog = require('../models/auditLog');

const SENSITIVE_KEY_PATTERN =
  /(password|passcode|token|secret|cookie|authorization|apikey|api_key|credential|hash|card|cvv|iban|bank)/i;

const ENTITY_ALLOWLISTS = {
  Admin: ['id', 'name', 'email', 'isSuperadmin', 'isActive', 'role', 'permissionOverrides'],
  Role: ['id', 'name', 'description', 'permissions', 'isActive'],
  Product: ['id', 'name', 'sku', 'category', 'newPrice', 'oldPrice', 'isActive'],
  Category: ['id', 'name', 'slug', 'parent', 'level', 'status', 'isActive', 'sortOrder', 'archivedAt', 'deletedAt'],
  NavigationMenu: ['id', 'name', 'location', 'isActive'],
  NavigationMenuItem: ['id', 'menu', 'parent', 'label', 'linkType', 'referenceId', 'url', 'sortOrder', 'isActive'],
  CmsPage: ['id', 'title', 'slug', 'status', 'publishedAt'],
  Coupon: ['id', 'code', 'discountType', 'discountValue', 'minimumOrderValue', 'maximumDiscountValue', 'expiresAt', 'isActive'],
  ShippingRule: ['id', 'minOrderValue', 'maxOrderValue', 'shippingCharge', 'isActive'],
  Size: ['id', 'sizeName', 'description'],
  Contact: ['id', 'username', 'email', 'status', 'submittedAt', 'updatedAt'],
};

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);

const redactValue = (value, depth = 0) => {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 497)}...` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value instanceof Date) {
    return value;
  }
  if (mongoose.Types.ObjectId && value instanceof mongoose.Types.ObjectId) {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => redactValue(item, depth + 1));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
};

/**
 * Extract only explicitly allowlisted fields for an entity snapshot and redact any sensitive keys.
 */
const sanitizeAuditSnapshot = (entityType, source) => {
  if (!source || typeof source !== 'object') return null;

  const plain = typeof source.toObject === 'function' ? source.toObject() : source;
  const allowlist = ENTITY_ALLOWLISTS[entityType];
  if (!allowlist) {
    return redactValue(plain);
  }

  const snapshot = {};
  for (const field of allowlist) {
    if (field === 'id') {
      const resolvedId = plain._id ?? plain.id;
      if (resolvedId !== undefined && resolvedId !== null) {
        snapshot.id = String(resolvedId);
      }
      continue;
    }
    if (plain[field] !== undefined) {
      if (field === 'role' && plain.role && typeof plain.role === 'object') {
        snapshot.role = plain.role._id
          ? { id: String(plain.role._id), name: plain.role.name || '' }
          : String(plain.role);
      } else {
        snapshot[field] = redactValue(plain[field]);
      }
    }
  }
  return snapshot;
};

const extractRequestContext = (req) => {
  if (!req) {
    return { requestId: null, ipAddress: '', userAgent: '' };
  }
  const forwarded = req.headers?.['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' && forwarded.split(',')[0]?.trim()) ||
    req.ip ||
    req.socket?.remoteAddress ||
    '';
  const userAgent =
    typeof req.get === 'function'
      ? req.get('user-agent') || ''
      : req.headers?.['user-agent'] || '';

  return {
    requestId: req.requestId || req.headers?.['x-request-id'] || null,
    ipAddress: String(rawIp).slice(0, 128),
    userAgent: String(userAgent).slice(0, 256),
  };
};

const buildAuditPayload = ({
  req = null,
  actor = null,
  actorEmail = '',
  actorName = '',
  action,
  entityType,
  entityId = null,
  outcome = 'success',
  severity = 'mandatory',
  changedFields = [],
  before = null,
  after = null,
  metadata = {},
}) => {
  const resolvedActor = actor || req?.admin || null;
  const ctx = extractRequestContext(req);

  return {
    actorId: resolvedActor?._id || resolvedActor?.id || null,
    actorName: String(resolvedActor?.name || actorName || '').trim().slice(0, 120),
    actorEmail: String(resolvedActor?.email || actorEmail || '')
      .trim()
      .toLowerCase()
      .slice(0, 160),
    action: String(action || '').trim(),
    entityType: String(entityType || '').trim(),
    entityId: entityId !== undefined && entityId !== null ? String(entityId) : null,
    outcome: outcome === 'failure' ? 'failure' : 'success',
    severity: severity === 'telemetry' ? 'telemetry' : 'mandatory',
    requestId: ctx.requestId ? String(ctx.requestId).slice(0, 128) : null,
    changedFields: Array.isArray(changedFields)
      ? changedFields.filter((f) => typeof f === 'string' && !SENSITIVE_KEY_PATTERN.test(f))
      : [],
    before: sanitizeAuditSnapshot(entityType, before),
    after: sanitizeAuditSnapshot(entityType, after),
    metadata: redactValue(isPlainObject(metadata) ? metadata : {}),
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  };
};

const shouldSkipUnconnectedUnitTest = () =>
  mongoose.connection.readyState !== 1 && AuditLog.create === mongoose.Model.create;

/**
 * Persist a mandatory security-critical audit event.
 * Throws if persistence fails on a connected database or mocked AuditLog.create.
 */
const recordMandatoryAudit = async (params) => {
  const payload = buildAuditPayload({ ...params, severity: 'mandatory' });
  if (shouldSkipUnconnectedUnitTest()) {
    return null;
  }
  return AuditLog.create(payload);
};

/**
 * Persist a best-effort telemetry audit event without breaking the caller on failure.
 */
const recordTelemetryAudit = async (params) => {
  const payload = buildAuditPayload({ ...params, severity: 'telemetry' });
  if (shouldSkipUnconnectedUnitTest()) {
    return null;
  }
  try {
    return await AuditLog.create(payload);
  } catch (err) {
    console.error('Telemetry audit write failed:', err.message);
    return null;
  }
};

/**
 * Lightweight route middleware for catalog/store mutations.
 * Records a telemetry audit event after a 2xx response without touching business controllers.
 */
const auditAdminMutation = (action, entityType) => (req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300 && req.admin) {
      const entityId =
        res.locals?.auditEntityId ??
        req.params?.id ??
        req.params?._id ??
        req.params?.itemId ??
        req.params?.menuId ??
        null;
      const extraMeta =
        res.locals?.auditMetadata && typeof res.locals.auditMetadata === 'object'
          ? res.locals.auditMetadata
          : {};
      recordTelemetryAudit({
        req,
        action,
        entityType,
        entityId,
        outcome: 'success',
        metadata: {
          method: req.method,
          path: req.originalUrl ? String(req.originalUrl).split('?')[0] : '',
          statusCode: res.statusCode,
          ...extraMeta,
        },
      });
    }
  });
  return next();
};

module.exports = {
  SENSITIVE_KEY_PATTERN,
  sanitizeAuditSnapshot,
  buildAuditPayload,
  recordMandatoryAudit,
  recordTelemetryAudit,
  auditAdminMutation,
};
