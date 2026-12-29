const Category = require('../models/category');
const categoryController = require('../controllers/categoryController');
const { hasPermission } = require('../utils/adminPermissions');

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const { getEffectiveStatus } = categoryController._helpers;

/**
 * Global Archive Center Adapter Contract
 *
 * Future modules (e.g., products, brands, pages) integrate by registering an adapter
 * here while keeping lifecycle state, validation, dependency checks, and audit logs
 * inside their own module models and controllers:
 * - type: string                 Unique module key (used in query ?module= and routes)
 * - label: string                UI tab / filter display name
 * - entityLabel: string          Singular entity label
 * - viewPermissions: string[]    Permissions granting read access (any match)
 * - restorePermissions: string[] Permissions granting restore access (any match)
 * - auditRestore: { action: string, entityType: string }
 * - countArchived: async () => number
 * - listArchived: async ({ search, page, limit, req }) => ({ items, total })
 * - restore: async (req, res, next) => void  (delegates to module lifecycle controller)
 */
const buildArchivedCategoryFilter = (search = '') => {
  const archivedOnly = {
    deletedAt: null,
    $or: [
      { status: 'archived' },
      { status: { $exists: false }, isActive: false },
      { status: null, isActive: false },
    ],
  };

  const trimmed = typeof search === 'string' ? search.trim().slice(0, 100) : '';
  if (!trimmed) {
    return archivedOnly;
  }

  const regex = new RegExp(escapeRegex(trimmed), 'i');
  return {
    $and: [
      archivedOnly,
      {
        $or: [{ name: regex }, { slug: regex }],
      },
    ],
  };
};

const normalizeCategoryArchiveItem = (doc, canRestore) => {
  const ancestors = Array.isArray(doc.ancestors)
    ? doc.ancestors
        .filter((anc) => anc && typeof anc === 'object' && anc.name)
        .map((anc) => ({
          _id: String(anc._id),
          name: anc.name,
          slug: anc.slug || '',
          level: anc.level ?? 0,
          status: getEffectiveStatus(anc),
        }))
    : [];

  const directParent =
    doc.parent && ancestors.length > 0
      ? ancestors[ancestors.length - 1]
      : null;

  const archivedByName =
    doc.archivedBy && typeof doc.archivedBy === 'object' && doc.archivedBy.name
      ? doc.archivedBy.name
      : 'System';

  return {
    _id: String(doc._id),
    entityType: 'categories',
    entityLabel: 'Category',
    name: doc.name || '',
    slug: doc.slug || '',
    status: 'archived',
    archivedAt: doc.archivedAt || null,
    archivedByName,
    canRestore: Boolean(canRestore),
    metadata: {
      level: doc.level ?? ancestors.length ?? 0,
      parent: doc.parent ? String(doc.parent) : null,
      parentName: directParent?.name || null,
      parentStatus: doc.parent ? directParent?.status || 'missing' : null,
      ancestors,
      hierarchyPath: ancestors.map((a) => a.name).join(' › '),
      image: doc.image || '',
      sortOrder: doc.sortOrder ?? 0,
    },
  };
};

const ARCHIVE_MODULES = Object.freeze({
  categories: Object.freeze({
    type: 'categories',
    label: 'Categories',
    entityLabel: 'Category',
    viewPermissions: Object.freeze(['categories.view']),
    restorePermissions: Object.freeze(['categories.update']),
    auditRestore: Object.freeze({
      action: 'category.restored',
      entityType: 'Category',
    }),
    countArchived: async () => {
      const filter = buildArchivedCategoryFilter('');
      return Category.countDocuments(filter);
    },
    listArchived: async ({ search = '', page = 1, limit = 15, req }) => {
      const filter = buildArchivedCategoryFilter(search);
      const skip = (page - 1) * limit;

      const [rawDocs, total] = await Promise.all([
        Category.find(filter)
          .populate('ancestors', 'name slug level status isActive deletedAt')
          .populate('archivedBy', 'name')
          .sort({ archivedAt: -1, updatedAt: -1, name: 1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Category.countDocuments(filter),
      ]);

      const archivedDocs = rawDocs.filter((doc) => getEffectiveStatus(doc) === 'archived');
      const canRestore = hasPermission(req?.admin, 'categories.update');

      return {
        items: archivedDocs.map((doc) => normalizeCategoryArchiveItem(doc, canRestore)),
        total,
      };
    },
    restore: (req, res, next) => categoryController.restoreCategory(req, res, next),
  }),
});

const ARCHIVE_MODULE_LIST = Object.freeze(Object.values(ARCHIVE_MODULES));

const hasAnyModulePermission = (admin, permissions = []) =>
  Boolean(admin) && permissions.some((perm) => hasPermission(admin, perm));

const getArchiveModule = (entityType) => {
  if (typeof entityType !== 'string') return null;
  const key = entityType.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ARCHIVE_MODULES, key)
    ? ARCHIVE_MODULES[key]
    : null;
};

const listAuthorizedModules = (admin) =>
  ARCHIVE_MODULE_LIST.filter((mod) => hasAnyModulePermission(admin, mod.viewPermissions));

const getAllArchiveViewPermissions = () =>
  Array.from(new Set(ARCHIVE_MODULE_LIST.flatMap((mod) => mod.viewPermissions)));

module.exports = {
  ARCHIVE_MODULES,
  ARCHIVE_MODULE_LIST,
  getArchiveModule,
  listAuthorizedModules,
  hasAnyModulePermission,
  getAllArchiveViewPermissions,
};
