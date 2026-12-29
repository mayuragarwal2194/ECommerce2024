const {
  getArchiveModule,
  listAuthorizedModules,
  hasAnyModulePermission,
} = require('../services/archiveRegistry');

const DEFAULT_LIMIT = 15;
const MAX_LIMIT = 100;

exports.listArchiveItems = async (req, res) => {
  try {
    if (!req.admin) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const authorizedModules = listAuthorizedModules(req.admin);
    if (authorizedModules.length === 0) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
    }

    const rawPage = req.query.page !== undefined ? Number(req.query.page) : 1;
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : DEFAULT_LIMIT;
    if (!Number.isInteger(rawPage) || rawPage < 1) {
      return res.status(400).json({ message: 'page must be a positive integer.' });
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_LIMIT) {
      return res.status(400).json({
        message: `limit must be an integer between 1 and ${MAX_LIMIT}.`,
      });
    }

    const rawModule =
      typeof req.query.module === 'string' ? req.query.module.trim().toLowerCase() : '';
    let targetModule = authorizedModules[0];

    if (rawModule && rawModule !== 'all') {
      const requested = getArchiveModule(rawModule);
      if (!requested) {
        return res.status(400).json({ message: `Unsupported archive module "${rawModule}".` });
      }
      if (!hasAnyModulePermission(req.admin, requested.viewPermissions)) {
        return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
      }
      targetModule = requested;
    }

    const search =
      typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';

    const [{ items, total }, ...counts] = await Promise.all([
      targetModule.listArchived({ search, page: rawPage, limit: rawLimit, req }),
      ...authorizedModules.map((mod) => mod.countArchived({ req })),
    ]);

    const modules = authorizedModules.map((mod, idx) => ({
      type: mod.type,
      label: mod.label,
      count: counts[idx] ?? 0,
    }));

    return res.json({
      items,
      modules,
      activeModule: targetModule.type,
      pagination: {
        page: rawPage,
        limit: rawLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / rawLimit)),
      },
    });
  } catch (error) {
    console.error('Archive Center list error:', error.message);
    return res.status(500).json({ message: 'Failed to load archived items' });
  }
};

exports.restoreArchiveItem = async (req, res, next) => {
  try {
    const mod = getArchiveModule(req.params.entityType);
    if (!mod) {
      return res.status(400).json({ message: 'Unsupported archive entity type.' });
    }
    if (!hasAnyModulePermission(req.admin, mod.restorePermissions)) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
    }
    return mod.restore(req, res, next);
  } catch (error) {
    console.error('Archive Center restore error:', error.message);
    return res.status(500).json({ message: 'Failed to restore archived item' });
  }
};
