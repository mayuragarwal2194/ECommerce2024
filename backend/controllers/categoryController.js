const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Admin = require('../models/admin');
const Category = require('../models/category');
const Product = require('../models/product');
const NavigationMenuItem = require('../models/navigationMenuItem');
const cleanupUploadedFiles = require('../utils/cleanupUploadedFiles');
const { hasPermission } = require('../utils/adminPermissions');

const MAX_CATEGORY_NAME_LENGTH = 120;
const MAX_CATEGORY_SLUG_LENGTH = 140;

const safeCleanupUploads = async (files) => {
  if (!Array.isArray(files) || files.length === 0) return;
  try {
    await cleanupUploadedFiles(files);
  } catch (cleanupErr) {
    console.error('Category upload cleanup error:', cleanupErr.message);
  }
};

const slugify = (value) => {
  if (typeof value !== 'string') return '';
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
};

const parseBoolean = (value, fallback) => {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
};

const parseSeo = (rawSeo, body = {}, existingSeo = {}) => {
  let seoInput = rawSeo;
  if (typeof rawSeo === 'string') {
    try {
      seoInput = JSON.parse(rawSeo);
    } catch {
      seoInput = {};
    }
  }
  const source = seoInput && typeof seoInput === 'object' ? seoInput : {};
  return {
    title:
      source.title !== undefined
        ? String(source.title).trim()
        : body.seoTitle !== undefined
          ? String(body.seoTitle).trim()
          : existingSeo.title || '',
    description:
      source.description !== undefined
        ? String(source.description).trim()
        : body.seoDescription !== undefined
          ? String(body.seoDescription).trim()
          : existingSeo.description || '',
  };
};

const computeHierarchy = (parentDoc, selfId) => {
  const ancestors = parentDoc
    ? [...(parentDoc.ancestors || []), parentDoc._id]
    : [];
  const level = ancestors.length;
  const pathSegments = [...ancestors.map(String), String(selfId)];
  return {
    ancestors,
    level,
    path: pathSegments.join('/'),
  };
};

const ensureNoCycle = (categoryId, newParentDoc) => {
  const targetId = String(categoryId);
  if (String(newParentDoc._id) === targetId) {
    return false;
  }
  const ancestorIds = (newParentDoc.ancestors || []).map(String);
  return !ancestorIds.includes(targetId);
};

const buildCategoryTree = (categories = []) => {
  const map = new Map();
  const roots = [];

  for (const cat of categories) {
    const plain = typeof cat.toObject === 'function' ? cat.toObject() : { ...cat };
    plain.children = [];
    map.set(String(plain._id), plain);
  }

  for (const node of map.values()) {
    if (node.parent && map.has(String(node.parent))) {
      map.get(String(node.parent)).children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
};

const deleteLocalImage = (imagePath) => {
  if (!imagePath || typeof imagePath !== 'string' || /^https?:\/\//i.test(imagePath)) {
    return;
  }
  const uploadsRoot = path.resolve(__dirname, '..', 'uploads');
  const resolved = path.resolve(__dirname, '..', imagePath);
  if (!resolved.startsWith(uploadsRoot)) {
    return;
  }
  fs.unlink(resolved, (err) => {
    if (err && err.code !== 'ENOENT') {
      console.error('Failed to delete category image:', err.message);
    }
  });
};

const getEffectiveStatus = (cat) => {
  if (!cat) return 'active';
  if (cat.status === 'trashed' || cat.deletedAt) return 'trashed';
  if (cat.status === 'archived' || cat.isActive === false) return 'archived';
  return 'active';
};

const withEffectiveStatus = (cat) => {
  if (!cat) return cat;
  const plain = typeof cat.toObject === 'function' ? cat.toObject() : { ...cat };
  const status = getEffectiveStatus(plain);
  return {
    ...plain,
    status,
    isActive: status === 'active',
  };
};

const stripAdminLifecycleFields = (cat) => {
  if (!cat || typeof cat !== 'object') return cat;
  const { archivedAt, archivedBy, deletedAt, deletedBy, ...publicSafe } = cat;
  return publicSafe;
};

const attachSession = (query, session) => {
  if (session && query && typeof query.session === 'function') {
    return query.session(session);
  }
  return query;
};

const runInTransactionIfSupported = async (work) => {
  const isConnected = mongoose.connection?.readyState === 1;
  const hasStartSession = typeof mongoose.startSession === 'function';
  if (!isConnected || !hasStartSession) {
    return work(null);
  }
  let committed = false;
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
      committed = true;
    });
    return result;
  } catch (err) {
    if (
      !committed &&
      err &&
      (err.code === 20 || /Transaction numbers are only allowed on a replica set/i.test(err.message))
    ) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

const isNavExistsAvailable = () =>
  mongoose.connection?.readyState === 1 ||
  NavigationMenuItem.exists !== mongoose.Model.exists;

const isNavCountAvailable = () =>
  mongoose.connection?.readyState === 1 ||
  NavigationMenuItem.countDocuments !== mongoose.Model.countDocuments;

const isProdCountAvailable = () =>
  mongoose.connection?.readyState === 1 ||
  Product.countDocuments !== mongoose.Model.countDocuments;

const hasNavigationReferences = async (categoryIds, session = null) => {
  if (!Array.isArray(categoryIds) || categoryIds.length === 0 || !isNavExistsAvailable()) {
    return false;
  }
  const filter =
    categoryIds.length === 1
      ? { linkType: 'category', referenceId: categoryIds[0] }
      : { linkType: 'category', referenceId: { $in: categoryIds } };
  return Boolean(await attachSession(NavigationMenuItem.exists(filter), session));
};

const countProductsForCategories = async (categoryIds, session = null) => {
  if (!Array.isArray(categoryIds) || categoryIds.length === 0 || !isProdCountAvailable()) {
    return 0;
  }
  const filter =
    categoryIds.length === 1
      ? { category: categoryIds[0] }
      : { category: { $in: categoryIds } };
  return Number(await attachSession(Product.countDocuments(filter), session)) || 0;
};

const countNavigationForCategories = async (categoryIds, session = null) => {
  if (!Array.isArray(categoryIds) || categoryIds.length === 0 || !isNavCountAvailable()) {
    return 0;
  }
  const filter =
    categoryIds.length === 1
      ? { linkType: 'category', referenceId: categoryIds[0] }
      : { linkType: 'category', referenceId: { $in: categoryIds } };
  return Number(await attachSession(NavigationMenuItem.countDocuments(filter), session)) || 0;
};

const cascadeDescendantsHierarchy = async (updatedRoot, session = null) => {
  const descendants = await attachSession(
    Category.find({ ancestors: updatedRoot._id }).sort({ level: 1 }),
    session
  ).lean();

  if (descendants.length === 0) {
    return;
  }

  const nodeMap = new Map();
  nodeMap.set(String(updatedRoot._id), updatedRoot);

  const ops = [];
  for (const child of descendants) {
    const parentNode = nodeMap.get(String(child.parent));
    if (!parentNode) continue;

    const hierarchy = computeHierarchy(parentNode, child._id);
    const updatedChild = {
      ...child,
      ...hierarchy,
    };
    nodeMap.set(String(child._id), updatedChild);

    ops.push({
      updateOne: {
        filter: { _id: child._id },
        update: {
          $set: {
            ancestors: hierarchy.ancestors,
            level: hierarchy.level,
            path: hierarchy.path,
          },
        },
      },
    });
  }

  if (ops.length > 0) {
    if (session) {
      await Category.bulkWrite(ops, { session });
    } else {
      await Category.bulkWrite(ops);
    }
  }
};

const isAuthorizedCategoryViewer = async (req) => {
  const authHeader =
    typeof req.header === 'function' ? req.header('Authorization') : req.headers?.authorization;
  const token =
    authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!token || !secret) {
    return false;
  }
  try {
    const decoded = jwt.verify(token, secret);
    if (
      !decoded ||
      decoded.tokenType !== 'admin' ||
      !decoded.admin?.id ||
      typeof decoded.admin.tokenVersion !== 'number'
    ) {
      return false;
    }
    const query = Admin.findById(decoded.admin.id);
    const admin =
      typeof query?.populate === 'function' ? await query.populate('role') : await query;
    if (!admin || !admin.isActive || admin.tokenVersion !== decoded.admin.tokenVersion) {
      return false;
    }
    return hasPermission(admin, 'categories.view');
  } catch {
    return false;
  }
};

exports.getCategories = async (req, res) => {
  try {
    const canViewNonActive = await isAuthorizedCategoryViewer(req);
    const enforceActiveOnly = req.query.activeOnly === 'true' || !canViewNonActive;

    const filter = {};
    if (enforceActiveOnly) {
      filter.isActive = true;
    }

    const rawCategories = await Category.find(filter)
      .sort({ level: 1, sortOrder: 1, name: 1 })
      .lean();

    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const categories = rawCategories
      .map(withEffectiveStatus)
      .filter((cat) => {
        if (cat.status === 'trashed' || statusParam === 'trashed') {
          return false;
        }
        if (statusParam === 'archived') {
          return !enforceActiveOnly && cat.status === 'archived';
        }
        if (enforceActiveOnly || statusParam === 'active') {
          return cat.status === 'active';
        }
        return true;
      })
      .map((cat) => (canViewNonActive ? cat : stripAdminLifecycleFields(cat)));

    if (req.query.tree === 'true') {
      return res.json(buildCategoryTree(categories));
    }

    return res.json(categories);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch categories', error: error.message });
  }
};

exports.getTrashedCategories = async (req, res) => {
  try {
    const trashedDocs = await Category.find({ status: 'trashed' })
      .populate('ancestors', 'name slug level status')
      .populate('deletedBy', 'name email')
      .sort({ deletedAt: -1, updatedAt: -1 })
      .lean();

    const trashed = trashedDocs
      .map(withEffectiveStatus)
      .filter((cat) => cat.status === 'trashed');

    if (trashed.length === 0) {
      return res.json([]);
    }

    const trashedIds = trashed.map((c) => c._id);
    const childCounts = new Map();
    const allChildren = await Category.find({ parent: { $in: trashedIds } }).lean();
    for (const child of allChildren) {
      const pKey = String(child.parent);
      childCounts.set(pKey, (childCounts.get(pKey) || 0) + 1);
    }

    const enriched = await Promise.all(
      trashed.map(async (cat) => {
        const directChildCount = childCounts.get(String(cat._id)) || 0;
        const [productCount, navigationCount] = await Promise.all([
          countProductsForCategories([cat._id]),
          countNavigationForCategories([cat._id]),
        ]);
        const blockers = [];
        if (directChildCount > 0) {
          blockers.push(`${directChildCount} child categor${directChildCount === 1 ? 'y' : 'ies'}`);
        }
        if (productCount > 0) {
          blockers.push(`${productCount} assigned product${productCount === 1 ? '' : 's'}`);
        }
        if (navigationCount > 0) {
          blockers.push(`${navigationCount} navigation link${navigationCount === 1 ? '' : 's'}`);
        }
        return {
          ...cat,
          directChildCount,
          productCount,
          navigationCount,
          canPermanentDelete: blockers.length === 0,
          permanentDeleteBlockers: blockers,
        };
      })
    );

    return res.json(enriched);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch trashed categories', error: error.message });
  }
};

exports.getCategoryImpact = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const rawExisting = await Category.findById(id).lean();
    if (!rawExisting) {
      return res.status(404).json({ message: 'Category not found.' });
    }

    const parentDoc = rawExisting.parent
      ? await Category.findById(rawExisting.parent)
          .select('name slug status isActive deletedAt')
          .lean()
      : null;
    const existing = {
      ...rawExisting,
      parent: parentDoc,
    };

    const currentStatus = getEffectiveStatus(rawExisting);
    const descendants = (await Category.find({ ancestors: existing._id }).sort({ level: 1 }).lean()).map(
      withEffectiveStatus
    );

    const directChildren = descendants.filter((d) => String(d.parent || '') === String(existing._id));
    const nonTrashedDescendants = descendants.filter((d) => d.status !== 'trashed');
    const activeDescendants = descendants.filter((d) => d.status === 'active');
    const archivedDescendants = descendants.filter((d) => d.status === 'archived');
    const trashedDescendants = descendants.filter((d) => d.status === 'trashed');

    const subtreeIds = [existing._id, ...descendants.map((d) => d._id)];
    const [directProductCount, subtreeProductCount, directNavigationCount, subtreeNavigationCount] =
      await Promise.all([
        countProductsForCategories([existing._id]),
        countProductsForCategories(subtreeIds),
        countNavigationForCategories([existing._id]),
        countNavigationForCategories(subtreeIds),
      ]);

    const permanentDeleteBlockers = [];
    if (currentStatus !== 'trashed') {
      permanentDeleteBlockers.push({
        code: 'NOT_TRASHED',
        message: 'Category must be moved to Trash before permanent deletion.',
      });
    }
    if (directChildren.length > 0) {
      permanentDeleteBlockers.push({
        code: 'HAS_CHILDREN',
        count: directChildren.length,
        message: `${directChildren.length} child categor${directChildren.length === 1 ? 'y still references' : 'ies still reference'} this category as parent.`,
      });
    }
    if (directProductCount > 0) {
      permanentDeleteBlockers.push({
        code: 'HAS_PRODUCTS',
        count: directProductCount,
        message: `${directProductCount} product${directProductCount === 1 ? ' is' : 's are'} currently assigned to this category. Reassign products first.`,
      });
    }
    if (directNavigationCount > 0) {
      permanentDeleteBlockers.push({
        code: 'HAS_NAVIGATION_LINKS',
        count: directNavigationCount,
        message: `${directNavigationCount} navigation menu item${directNavigationCount === 1 ? ' references' : 's reference'} this category. Remove or update navigation links first.`,
      });
    }

    const hasParent = Boolean(rawExisting.parent);
    const parentStatus = hasParent
      ? parentDoc
        ? getEffectiveStatus(parentDoc)
        : 'missing'
      : null;

    return res.json({
      category: {
        _id: existing._id,
        name: existing.name,
        slug: existing.slug,
        status: currentStatus,
        hasParent,
        parent: existing.parent || null,
        parentStatus,
      },
      directChildCount: directChildren.length,
      descendantCount: descendants.length,
      nonTrashedDescendantCount: nonTrashedDescendants.length,
      activeDescendantCount: activeDescendants.length,
      archivedDescendantCount: archivedDescendants.length,
      trashedDescendantCount: trashedDescendants.length,
      directProductCount,
      subtreeProductCount,
      directNavigationCount,
      subtreeNavigationCount,
      canArchive: currentStatus === 'active',
      canTrash: currentStatus !== 'trashed',
      canRestore: currentStatus === 'archived' || currentStatus === 'trashed',
      canPermanentDelete: permanentDeleteBlockers.length === 0,
      permanentDeleteBlockers,
      descendants: descendants.slice(0, 25).map((d) => ({
        _id: d._id,
        name: d.name,
        slug: d.slug,
        level: d.level,
        status: d.status,
      })),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to inspect category dependencies', error: error.message });
  }
};

exports.getCategoryByIdOrSlug = async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    const canViewNonActive = await isAuthorizedCategoryViewer(req);
    const enforceActiveOnly = req.query.activeOnly === 'true' || !canViewNonActive;
    const query = mongoose.Types.ObjectId.isValid(idOrSlug)
      ? { _id: idOrSlug }
      : { slug: String(idOrSlug).toLowerCase().trim() };

    if (enforceActiveOnly) {
      query.isActive = true;
    }

    const rawCategory = await Category.findOne(query)
      .populate('ancestors', 'name slug level isActive status deletedAt')
      .lean();

    if (!rawCategory) {
      return res.status(404).json({ message: 'Category not found' });
    }

    const category = withEffectiveStatus(rawCategory);
    if (enforceActiveOnly && category.status !== 'active') {
      return res.status(404).json({ message: 'Category not found' });
    }
    if (category.status === 'trashed' && !canViewNonActive) {
      return res.status(404).json({ message: 'Category not found' });
    }

    if (Array.isArray(category.ancestors)) {
      const filteredAncestors = enforceActiveOnly
        ? category.ancestors.filter((anc) => anc && getEffectiveStatus(anc) === 'active')
        : category.ancestors;
      category.ancestors = canViewNonActive
        ? filteredAncestors
        : filteredAncestors.map((anc) => stripAdminLifecycleFields(anc));
    }

    const childFilter = { parent: category._id };
    if (enforceActiveOnly) {
      childFilter.isActive = true;
    }

    const rawChildren = await Category.find(childFilter)
      .sort({ sortOrder: 1, name: 1 })
      .lean();

    const children = rawChildren
      .map(withEffectiveStatus)
      .filter((child) => (enforceActiveOnly ? child.status === 'active' : child.status !== 'trashed'))
      .map((child) => (canViewNonActive ? child : stripAdminLifecycleFields(child)));

    const payload = canViewNonActive ? category : stripAdminLifecycleFields(category);
    return res.json({ ...payload, children });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch category', error: error.message });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (rawName.length < 2) {
      await safeCleanupUploads(req.files);
      return res.status(400).json({ message: 'Category name is required and must be at least 2 characters.' });
    }
    if (rawName.length > MAX_CATEGORY_NAME_LENGTH) {
      await safeCleanupUploads(req.files);
      return res.status(400).json({ message: `Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.` });
    }

    const resolvedSlug = slugify(req.body.slug || rawName);
    if (!resolvedSlug) {
      await safeCleanupUploads(req.files);
      return res.status(400).json({ message: 'A valid category slug is required.' });
    }
    if (resolvedSlug.length > MAX_CATEGORY_SLUG_LENGTH) {
      await safeCleanupUploads(req.files);
      return res.status(400).json({ message: `Category slug must be ${MAX_CATEGORY_SLUG_LENGTH} characters or fewer.` });
    }

    const existingSlug = await Category.findOne({ slug: resolvedSlug }).lean();
    if (existingSlug) {
      await safeCleanupUploads(req.files);
      const slugStatus = getEffectiveStatus(existingSlug);
      const hint =
        slugStatus === 'trashed'
          ? 'A category with this slug is currently in Trash.'
          : slugStatus === 'archived'
            ? 'An archived category with this slug already exists.'
            : 'A category with this slug already exists.';
      return res.status(409).json({ message: hint });
    }

    const sortOrder = Number.isFinite(Number(req.body.sortOrder)) ? Number(req.body.sortOrder) : 0;
    const isActive = parseBoolean(req.body.isActive, true);

    let parentDoc = null;
    const rawParent = req.body.parent;
    if (rawParent !== undefined && rawParent !== null && rawParent !== '' && rawParent !== 'null') {
      if (!mongoose.Types.ObjectId.isValid(rawParent)) {
        await safeCleanupUploads(req.files);
        return res.status(400).json({ message: 'Invalid parent category ID.' });
      }
      parentDoc = await Category.findById(rawParent).lean();
      if (!parentDoc) {
        await safeCleanupUploads(req.files);
        return res.status(400).json({ message: 'Parent category not found.' });
      }
      const parentStatus = getEffectiveStatus(parentDoc);
      if (parentStatus === 'trashed') {
        await safeCleanupUploads(req.files);
        return res.status(409).json({ message: 'Cannot create a category under a trashed parent.' });
      }
      if (isActive && parentStatus === 'archived') {
        await safeCleanupUploads(req.files);
        return res.status(409).json({
          message: 'Cannot create an active category under an archived parent. Set it inactive/archived or restore the parent first.',
        });
      }
    }

    const newId = new mongoose.Types.ObjectId();
    const hierarchy = computeHierarchy(parentDoc, newId);

    let image = '';
    if (Array.isArray(req.files) && req.files.length > 0) {
      const file = req.files.find((f) => f.fieldname === 'image');
      if (file) {
        image = file.path;
      }
    } else if (typeof req.body.image === 'string') {
      image = req.body.image.trim();
    }

    const seo = parseSeo(req.body.seo, req.body);
    const status = isActive ? 'active' : 'archived';

    const category = new Category({
      _id: newId,
      name: rawName,
      slug: resolvedSlug,
      parent: parentDoc ? parentDoc._id : null,
      ...hierarchy,
      image,
      sortOrder,
      isActive,
      status,
      archivedAt: isActive ? null : new Date(),
      archivedBy: isActive ? null : req.admin?._id || null,
      deletedAt: null,
      deletedBy: null,
      seo,
    });

    const saved = await category.save();
    res.locals.auditEntityId = String(saved._id);
    res.locals.auditMetadata = { name: saved.name, slug: saved.slug, status };
    return res.status(201).json(saved);
  } catch (error) {
    await safeCleanupUploads(req.files);
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A category with this slug already exists.' });
    }
    return res.status(400).json({ message: error.message });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      await safeCleanupUploads(req.files);
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const existing = await Category.findById(id);
    if (!existing) {
      await safeCleanupUploads(req.files);
      return res.status(404).json({ message: 'Category not found.' });
    }

    const existingStatus = getEffectiveStatus(existing);
    if (existingStatus === 'trashed') {
      await safeCleanupUploads(req.files);
      return res.status(409).json({
        message: 'Cannot edit a trashed category. Restore it from Trash first.',
      });
    }

    if (req.body.name !== undefined) {
      const trimmedName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (trimmedName.length < 2) {
        await safeCleanupUploads(req.files);
        return res.status(400).json({ message: 'Category name must be at least 2 characters.' });
      }
      if (trimmedName.length > MAX_CATEGORY_NAME_LENGTH) {
        await safeCleanupUploads(req.files);
        return res.status(400).json({ message: `Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.` });
      }
      existing.name = trimmedName;
    }

    if (req.body.slug !== undefined) {
      const nextSlug = slugify(req.body.slug);
      if (!nextSlug) {
        await safeCleanupUploads(req.files);
        return res.status(400).json({ message: 'A valid category slug is required.' });
      }
      if (nextSlug.length > MAX_CATEGORY_SLUG_LENGTH) {
        await safeCleanupUploads(req.files);
        return res.status(400).json({ message: `Category slug must be ${MAX_CATEGORY_SLUG_LENGTH} characters or fewer.` });
      }
      if (nextSlug !== existing.slug) {
        const conflict = await Category.findOne({ slug: nextSlug, _id: { $ne: existing._id } }).lean();
        if (conflict) {
          await safeCleanupUploads(req.files);
          return res.status(409).json({ message: 'A category with this slug already exists.' });
        }
        existing.slug = nextSlug;
      }
    }

    const nextIsActive =
      req.body.isActive !== undefined
        ? parseBoolean(req.body.isActive, existing.isActive)
        : existing.isActive;

    let parentChanged = false;
    let resolvedParentDoc = null;
    if (req.body.parent !== undefined) {
      const rawParent = req.body.parent;
      const nextParentId =
        rawParent === null || rawParent === '' || rawParent === 'null' ? null : String(rawParent);
      const currentParentId = existing.parent ? String(existing.parent) : null;

      if (nextParentId !== currentParentId) {
        if (nextParentId === null) {
          existing.parent = null;
          const hierarchy = computeHierarchy(null, existing._id);
          existing.ancestors = hierarchy.ancestors;
          existing.level = hierarchy.level;
          existing.path = hierarchy.path;
        } else {
          if (!mongoose.Types.ObjectId.isValid(nextParentId)) {
            await safeCleanupUploads(req.files);
            return res.status(400).json({ message: 'Invalid parent category ID.' });
          }
          const newParentDoc = await Category.findById(nextParentId).lean();
          if (!newParentDoc) {
            await safeCleanupUploads(req.files);
            return res.status(400).json({ message: 'Parent category not found.' });
          }
          const parentStatus = getEffectiveStatus(newParentDoc);
          if (parentStatus === 'trashed') {
            await safeCleanupUploads(req.files);
            return res.status(409).json({ message: 'Cannot move category under a trashed parent.' });
          }
          if (nextIsActive && parentStatus !== 'active') {
            await safeCleanupUploads(req.files);
            return res.status(409).json({
              message: `Cannot move an active category under ${parentStatus} parent "${newParentDoc.name}".`,
            });
          }
          if (!ensureNoCycle(existing._id, newParentDoc)) {
            await safeCleanupUploads(req.files);
            return res.status(400).json({ message: 'Circular parent relationship is not allowed.' });
          }
          resolvedParentDoc = newParentDoc;
          existing.parent = newParentDoc._id;
          const hierarchy = computeHierarchy(newParentDoc, existing._id);
          existing.ancestors = hierarchy.ancestors;
          existing.level = hierarchy.level;
          existing.path = hierarchy.path;
        }
        parentChanged = true;
      }
    }

    if (req.body.isActive !== undefined && nextIsActive && !parentChanged && existing.parent) {
      resolvedParentDoc = resolvedParentDoc || (await Category.findById(existing.parent).lean());
      if (!resolvedParentDoc || getEffectiveStatus(resolvedParentDoc) !== 'active') {
        await safeCleanupUploads(req.files);
        return res.status(409).json({
          message: 'Cannot activate category while its parent category is archived, trashed, or missing.',
        });
      }
    }

    if (req.body.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))) {
      existing.sortOrder = Number(req.body.sortOrder);
    }

    let archivedViaUpdate = false;
    if (req.body.isActive !== undefined) {
      existing.isActive = nextIsActive;
      if (!nextIsActive) {
        archivedViaUpdate = existingStatus === 'active';
        existing.status = 'archived';
        existing.archivedAt = existing.archivedAt || new Date();
        existing.archivedBy = req.admin?._id || null;
      } else {
        existing.status = 'active';
        existing.archivedAt = null;
        existing.archivedBy = null;
      }
    } else if (!existing.status) {
      existing.status = existing.isActive !== false ? 'active' : 'archived';
    }

    if (
      req.body.seo !== undefined ||
      req.body.seoTitle !== undefined ||
      req.body.seoDescription !== undefined
    ) {
      existing.seo = parseSeo(req.body.seo, req.body, existing.seo);
    }

    let oldImageToDelete = null;
    const uploadedImage = Array.isArray(req.files)
      ? req.files.find((f) => f.fieldname === 'image')
      : null;
    if (uploadedImage) {
      if (existing.image) {
        oldImageToDelete = existing.image;
      }
      existing.image = uploadedImage.path;
    } else if (parseBoolean(req.body.removeImage, false)) {
      if (existing.image) {
        oldImageToDelete = existing.image;
      }
      existing.image = '';
    }

    const updated = await runInTransactionIfSupported(async (session) => {
      const savedDoc = await existing.save(session ? { session } : undefined);

      if (parentChanged) {
        await cascadeDescendantsHierarchy(
          typeof savedDoc.toObject === 'function' ? savedDoc.toObject() : savedDoc,
          session
        );
      }

      if (archivedViaUpdate) {
        const descendants = await attachSession(
          Category.find({ ancestors: existing._id }),
          session
        ).lean();
        const activeDescendantIds = descendants
          .filter((d) => getEffectiveStatus(d) === 'active')
          .map((d) => d._id);
        if (activeDescendantIds.length > 0) {
          const ops = activeDescendantIds.map((descId) => ({
            updateOne: {
              filter: { _id: descId },
              update: {
                $set: {
                  isActive: false,
                  status: 'archived',
                  archivedAt: existing.archivedAt || new Date(),
                  archivedBy: req.admin?._id || null,
                },
              },
            },
          }));
          if (session) {
            await Category.bulkWrite(ops, { session });
          } else {
            await Category.bulkWrite(ops);
          }
        }
      }

      return savedDoc;
    });

    if (oldImageToDelete) {
      deleteLocalImage(oldImageToDelete);
    }

    res.locals.auditEntityId = String(existing._id);
    res.locals.auditMetadata = {
      name: existing.name,
      slug: existing.slug,
      status: existing.status,
      parentChanged,
    };
    return res.json(updated);
  } catch (error) {
    await safeCleanupUploads(req.files);
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A category with this slug already exists.' });
    }
    return res.status(400).json({ message: error.message });
  }
};

exports.archiveCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const result = await runInTransactionIfSupported(async (session) => {
      const existing = await attachSession(Category.findById(id), session).lean();
      if (!existing) {
        return { errorStatus: 404, message: 'Category not found.' };
      }

      const previousStatus = getEffectiveStatus(existing);
      if (previousStatus === 'trashed') {
        return {
          errorStatus: 409,
          message: 'Cannot archive a trashed category. Restore it from Trash first.',
        };
      }
      if (previousStatus === 'archived') {
        return { errorStatus: 409, message: 'Category is already archived.' };
      }

      const descendants = await attachSession(
        Category.find({ ancestors: existing._id }),
        session
      ).lean();
      const targetDescendantIds = descendants
        .filter((d) => getEffectiveStatus(d) === 'active')
        .map((d) => d._id);

      const now = new Date();
      const actorId = req.admin?._id || null;
      const allIdsToArchive = [existing._id, ...targetDescendantIds];

      const ops = allIdsToArchive.map((catId) => ({
        updateOne: {
          filter: { _id: catId },
          update: {
            $set: {
              status: 'archived',
              isActive: false,
              archivedAt: now,
              archivedBy: actorId,
            },
          },
        },
      }));

      if (session) {
        await Category.bulkWrite(ops, { session });
      } else {
        await Category.bulkWrite(ops);
      }

      const [preservedProductsCount, navigationRefsCount] = await Promise.all([
        countProductsForCategories(allIdsToArchive, session),
        countNavigationForCategories(allIdsToArchive, session),
      ]);

      return {
        existing,
        previousStatus,
        now,
        affectedDescendantsCount: targetDescendantIds.length,
        affectedIds: allIdsToArchive.map(String),
        preservedProductsCount,
        navigationRefsCount,
      };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ message: result.message });
    }

    res.locals.auditEntityId = String(result.existing._id);
    res.locals.auditMetadata = {
      name: result.existing.name,
      slug: result.existing.slug,
      previousStatus: result.previousStatus,
      newStatus: 'archived',
      affectedDescendantsCount: result.affectedDescendantsCount,
      preservedProductsCount: result.preservedProductsCount,
      navigationRefsCount: result.navigationRefsCount,
    };

    return res.json({
      message:
        result.affectedDescendantsCount > 0
          ? `Category and ${result.affectedDescendantsCount} descendant(s) archived successfully.`
          : 'Category archived successfully.',
      category: {
        ...result.existing,
        status: 'archived',
        isActive: false,
        archivedAt: result.now,
      },
      affectedDescendantsCount: result.affectedDescendantsCount,
      preservedProductsCount: result.preservedProductsCount,
      navigationRefsCount: result.navigationRefsCount,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to archive category', error: error.message });
  }
};

exports.trashCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const result = await runInTransactionIfSupported(async (session) => {
      const existing = await attachSession(Category.findById(id), session).lean();
      if (!existing) {
        return { errorStatus: 404, message: 'Category not found.' };
      }

      const previousStatus = getEffectiveStatus(existing);
      if (previousStatus === 'trashed') {
        return { errorStatus: 409, message: 'Category is already in Trash.' };
      }

      const descendants = await attachSession(
        Category.find({ ancestors: existing._id }),
        session
      ).lean();
      const nonTrashedDescendantIds = descendants
        .filter((d) => getEffectiveStatus(d) !== 'trashed')
        .map((d) => d._id);

      const now = new Date();
      const actorId = req.admin?._id || null;
      const allIdsToTrash = [existing._id, ...nonTrashedDescendantIds];

      const ops = allIdsToTrash.map((catId) => ({
        updateOne: {
          filter: { _id: catId },
          update: {
            $set: {
              status: 'trashed',
              isActive: false,
              deletedAt: now,
              deletedBy: actorId,
            },
          },
        },
      }));

      if (session) {
        await Category.bulkWrite(ops, { session });
      } else {
        await Category.bulkWrite(ops);
      }

      const [preservedProductsCount, navigationRefsCount] = await Promise.all([
        countProductsForCategories(allIdsToTrash, session),
        countNavigationForCategories(allIdsToTrash, session),
      ]);

      return {
        existing,
        previousStatus,
        now,
        affectedDescendantsCount: nonTrashedDescendantIds.length,
        preservedProductsCount,
        navigationRefsCount,
      };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ message: result.message });
    }

    res.locals.auditEntityId = String(result.existing._id);
    res.locals.auditMetadata = {
      name: result.existing.name,
      slug: result.existing.slug,
      previousStatus: result.previousStatus,
      newStatus: 'trashed',
      affectedDescendantsCount: result.affectedDescendantsCount,
      preservedProductsCount: result.preservedProductsCount,
      navigationRefsCount: result.navigationRefsCount,
    };

    return res.json({
      message:
        result.affectedDescendantsCount > 0
          ? `Category and ${result.affectedDescendantsCount} descendant(s) moved to Trash.`
          : 'Category moved to Trash.',
      category: {
        ...result.existing,
        status: 'trashed',
        isActive: false,
        deletedAt: result.now,
      },
      affectedDescendantsCount: result.affectedDescendantsCount,
      preservedProductsCount: result.preservedProductsCount,
      navigationRefsCount: result.navigationRefsCount,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to move category to Trash', error: error.message });
  }
};

exports.restoreCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const restoreDescendants = parseBoolean(req.body?.restoreDescendants, false);

    const result = await runInTransactionIfSupported(async (session) => {
      const existing = await attachSession(Category.findById(id), session).lean();
      if (!existing) {
        return { errorStatus: 404, message: 'Category not found.' };
      }

      const previousStatus = getEffectiveStatus(existing);
      if (previousStatus === 'active') {
        return { errorStatus: 409, message: 'Category is already active.' };
      }

      const canUpdate = hasPermission(req.admin, 'categories.update');
      const canDelete = hasPermission(req.admin, 'categories.delete');
      if (previousStatus === 'archived' && !canUpdate) {
        return { errorStatus: 403, message: 'Forbidden: insufficient permissions' };
      }
      if (previousStatus === 'trashed' && !canUpdate && !canDelete) {
        return { errorStatus: 403, message: 'Forbidden: insufficient permissions' };
      }

      const slugConflict = await attachSession(
        Category.findOne({ slug: existing.slug, _id: { $ne: existing._id } }),
        session
      ).lean();
      if (slugConflict) {
        return {
          errorStatus: 409,
          message: `Cannot restore category because slug "/${existing.slug}" conflicts with an existing category.`,
        };
      }

      let parentDoc = null;
      if (existing.parent) {
        parentDoc = await attachSession(Category.findById(existing.parent), session).lean();
        if (!parentDoc) {
          return {
            errorStatus: 409,
            message: 'Cannot restore category because its parent category no longer exists.',
          };
        }
        const parentStatus = getEffectiveStatus(parentDoc);
        if (parentStatus !== 'active') {
          return {
            errorStatus: 409,
            message: `Cannot restore "${existing.name}" while parent category "${parentDoc.name}" is ${parentStatus}. Restore the parent category first.`,
          };
        }
      }

      const rootHierarchy = computeHierarchy(parentDoc, existing._id);
      const restoredRoot = {
        ...existing,
        ...rootHierarchy,
        status: 'active',
        isActive: true,
        archivedAt: null,
        archivedBy: null,
        deletedAt: null,
        deletedBy: null,
      };

      const ops = [
        {
          updateOne: {
            filter: { _id: existing._id },
            update: {
              $set: {
                ...rootHierarchy,
                status: 'active',
                isActive: true,
                archivedAt: null,
                archivedBy: null,
                deletedAt: null,
                deletedBy: null,
              },
            },
          },
        },
      ];

      let restoredDescendantsCount = 0;
      if (restoreDescendants) {
        const descendants = await attachSession(
          Category.find({ ancestors: existing._id }).sort({ level: 1 }),
          session
        ).lean();
        const activeNodeMap = new Map([[String(existing._id), restoredRoot]]);
        const parentBatchTs =
          previousStatus === 'archived'
            ? existing.archivedAt
              ? new Date(existing.archivedAt).getTime()
              : null
            : existing.deletedAt
              ? new Date(existing.deletedAt).getTime()
              : null;

        for (const child of descendants) {
          const parentNode = activeNodeMap.get(String(child.parent));
          if (!parentNode) {
            continue;
          }
          const childStatus = getEffectiveStatus(child);
          if (childStatus === 'active') {
            const childHierarchy = computeHierarchy(parentNode, child._id);
            activeNodeMap.set(String(child._id), { ...child, ...childHierarchy });
            continue;
          }
          if (childStatus !== previousStatus) {
            continue;
          }

          const childBatchTsRaw =
            previousStatus === 'archived' ? child.archivedAt : child.deletedAt;
          const childBatchTs = childBatchTsRaw ? new Date(childBatchTsRaw).getTime() : null;
          if (
            parentBatchTs !== null &&
            childBatchTs !== null &&
            Math.abs(childBatchTs - parentBatchTs) > 2000
          ) {
            // Preserve descendants that were archived/trashed independently in a different batch
            continue;
          }

          const childHierarchy = computeHierarchy(parentNode, child._id);
          const nextChild = { ...child, ...childHierarchy };
          activeNodeMap.set(String(child._id), nextChild);
          restoredDescendantsCount += 1;
          ops.push({
            updateOne: {
              filter: { _id: child._id },
              update: {
                $set: {
                  ...childHierarchy,
                  status: 'active',
                  isActive: true,
                  archivedAt: null,
                  archivedBy: null,
                  deletedAt: null,
                  deletedBy: null,
                },
              },
            },
          });
        }
      }

      if (session) {
        await Category.bulkWrite(ops, { session });
      } else {
        await Category.bulkWrite(ops);
      }

      await cascadeDescendantsHierarchy(restoredRoot, session);

      return {
        existing,
        restoredRoot,
        previousStatus,
        restoredDescendantsCount,
      };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ message: result.message });
    }

    res.locals.auditEntityId = String(result.existing._id);
    res.locals.auditMetadata = {
      name: result.existing.name,
      slug: result.existing.slug,
      previousStatus: result.previousStatus,
      newStatus: 'active',
      restoredDescendantsCount: result.restoredDescendantsCount,
    };

    return res.json({
      message:
        result.restoredDescendantsCount > 0
          ? `Category and ${result.restoredDescendantsCount} descendant(s) restored successfully.`
          : 'Category restored successfully.',
      category: result.restoredRoot,
      restoredDescendantsCount: result.restoredDescendantsCount,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Cannot restore category due to a slug conflict.' });
    }
    return res.status(500).json({ message: 'Failed to restore category', error: error.message });
  }
};

exports.permanentDeleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid category ID.' });
    }

    const result = await runInTransactionIfSupported(async (session) => {
      const existing = await attachSession(Category.findById(id), session).lean();
      if (!existing) {
        return { errorStatus: 404, message: 'Category not found.' };
      }

      const currentStatus = getEffectiveStatus(existing);
      if (currentStatus !== 'trashed') {
        return {
          errorStatus: 409,
          message: 'Category must be moved to Trash before permanent deletion.',
        };
      }

      const rawConfirmName =
        typeof req.body?.confirmName === 'string'
          ? req.body.confirmName.trim()
          : typeof req.query?.confirmName === 'string'
            ? req.query.confirmName.trim()
            : '';
      if (!rawConfirmName || rawConfirmName !== String(existing.name || '').trim()) {
        return {
          errorStatus: 400,
          message: `Confirmation failed. Please enter the exact category name "${existing.name}" to permanently delete.`,
        };
      }

      const hasChildren = await attachSession(Category.exists({ parent: id }), session);
      if (hasChildren) {
        return {
          errorStatus: 409,
          message: 'Cannot permanently delete category with child categories. Move, restore, or delete children first.',
        };
      }

      const hasProducts = await attachSession(Product.exists({ category: id }), session);
      if (hasProducts) {
        return {
          errorStatus: 409,
          message: 'Cannot permanently delete category that still has assigned products. Reassign products first.',
        };
      }

      const hasNavRefs = await hasNavigationReferences([id], session);
      if (hasNavRefs) {
        return {
          errorStatus: 409,
          message: 'Cannot permanently delete category referenced by navigation menu items. Remove or update navigation links first.',
        };
      }

      await attachSession(Category.findByIdAndDelete(id), session);
      return { existing };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ message: result.message });
    }

    if (result.existing.image) {
      deleteLocalImage(result.existing.image);
    }

    res.locals.auditEntityId = String(result.existing._id);
    res.locals.auditMetadata = {
      name: result.existing.name,
      slug: result.existing.slug,
      previousStatus: 'trashed',
      permanent: true,
    };

    return res.json({ message: 'Category permanently deleted successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to permanently delete category', error: error.message });
  }
};

exports.deleteCategory = async (req, res) => {
  if (!hasPermission(req.admin, 'categories.permanent_delete')) {
    return res.status(403).json({
      message: 'Forbidden: permanent category deletion requires elevated permission.',
    });
  }
  return exports.permanentDeleteCategory(req, res);
};

exports._helpers = {
  slugify,
  computeHierarchy,
  ensureNoCycle,
  buildCategoryTree,
  getEffectiveStatus,
  withEffectiveStatus,
};
