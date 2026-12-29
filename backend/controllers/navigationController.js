const mongoose = require('mongoose');
const NavigationMenu = require('../models/navigationMenu');
const NavigationMenuItem = require('../models/navigationMenuItem');
const Category = require('../models/category');
const CmsPage = require('../models/cmsPage');

const VALID_LOCATIONS = new Set(['header', 'footer', 'mobile']);
const VALID_LINK_TYPES = new Set(['category', 'page', 'collection', 'customUrl']);
const UNSAFE_URL_SCHEME = /^\s*(javascript|vbscript|data|file|blob|about):/i;
const MAX_CATEGORY_SUBTREE_DEPTH = 4;
const MAX_PUBLIC_MENU_ITEMS = 500;
const MAX_PUBLIC_CATEGORIES = 1000;
const MAX_PUBLIC_PAGES = 500;

const hasControlOrBackslash = (value) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) {
      return true;
    }
  }
  return false;
};

const isSafeUrl = (value) => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1024) return false;
  if (hasControlOrBackslash(trimmed)) return false;
  if (UNSAFE_URL_SCHEME.test(trimmed)) return false;

  if (trimmed.startsWith('#')) {
    return trimmed.length >= 1 && !/\s/.test(trimmed);
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return false;
    try {
      const parsed = new URL(trimmed, 'https://marwar.local');
      return (
        parsed.origin === 'https://marwar.local' &&
        parsed.pathname.startsWith('/') &&
        !parsed.pathname.startsWith('//')
      );
    } catch {
      return false;
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        Boolean(parsed.hostname) &&
        !parsed.username &&
        !parsed.password
      );
    } catch {
      return false;
    }
  }

  return false;
};

const parseSortOrder = (rawValue) => {
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue)
      ? { value: rawValue }
      : { error: 'sortOrder must be a valid finite number.' };
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      return { error: 'sortOrder must be a valid finite number.' };
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed)
      ? { value: parsed }
      : { error: 'sortOrder must be a valid finite number.' };
  }
  return { error: 'sortOrder must be a valid finite number.' };
};

const runBoundedLeanQuery = (query, projection, limit = 0) => {
  let cursor = query;
  if (cursor && typeof cursor.select === 'function' && projection) {
    cursor = cursor.select(projection);
  }
  if (cursor && typeof cursor.limit === 'function' && limit > 0) {
    cursor = cursor.limit(limit);
  }
  if (cursor && typeof cursor.lean === 'function') {
    return cursor.lean();
  }
  return cursor;
};

const parseBoolean = (value, fallback) => {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
};

const validateLinkTarget = async ({ linkType, referenceId, url }) => {
  if (!VALID_LINK_TYPES.has(linkType)) {
    return { error: 'Invalid linkType. Allowed: category, page, collection, customUrl.' };
  }

  if (linkType === 'category') {
    if (!referenceId || !mongoose.Types.ObjectId.isValid(referenceId)) {
      return { error: 'A valid unified Category referenceId is required for category links.' };
    }
    const categoryDoc = await Category.findById(referenceId).lean();
    if (!categoryDoc) {
      return { error: 'Referenced unified Category not found.' };
    }
    if (categoryDoc.status === 'trashed' || categoryDoc.deletedAt) {
      return { error: 'Cannot link navigation item to a trashed category. Restore it first.' };
    }
    return { referenceId: categoryDoc._id, url: '' };
  }

  if (linkType === 'customUrl' || linkType === 'collection') {
    if (!isSafeUrl(url)) {
      return { error: 'A valid, safe URL starting with /, #, http://, or https:// is required.' };
    }
    return { referenceId: null, url: url.trim() };
  }

  // linkType === 'page'
  if (referenceId) {
    if (!mongoose.Types.ObjectId.isValid(referenceId)) {
      return { error: 'Invalid page referenceId.' };
    }
    const pageDoc = await CmsPage.findById(referenceId).lean();
    if (!pageDoc) {
      return { error: 'Referenced CMS Page not found.' };
    }
    if (pageDoc.status !== 'published') {
      return { error: 'Only published CMS Pages can be linked in navigation.' };
    }
    return { referenceId: pageDoc._id, url: '' };
  }

  if (!isSafeUrl(url)) {
    return { error: 'A valid page URL (e.g. /about or /contact) or referenceId is required.' };
  }
  return { referenceId: null, url: url.trim() };
};

const wouldCreateCycle = (itemId, newParentId, items = []) => {
  const targetId = String(itemId);
  let cursor = newParentId ? String(newParentId) : null;
  if (cursor === targetId) return true;

  const parentMap = new Map(
    items.map((it) => [String(it._id), it.parent ? String(it.parent) : null])
  );
  const visited = new Set();

  while (cursor) {
    if (cursor === targetId) return true;
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentMap.get(cursor) || null;
  }
  return false;
};

const buildCategorySubtree = (
  rootCategoryId,
  activeCategories,
  maxDepth,
  currentDepth = 1,
  visited = new Set()
) => {
  const effectiveMaxDepth = Math.min(MAX_CATEGORY_SUBTREE_DEPTH, Math.max(1, Number(maxDepth) || 2));
  const rootKey = String(rootCategoryId);
  if (currentDepth > effectiveMaxDepth || visited.has(rootKey)) return [];

  const nextVisited = new Set(visited);
  nextVisited.add(rootKey);

  const children = activeCategories
    .filter(
      (cat) =>
        cat &&
        cat._id &&
        cat.parent &&
        String(cat.parent) === rootKey &&
        !nextVisited.has(String(cat._id))
    )
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.name || '').localeCompare(b.name || ''));

  return children.map((cat) => ({
    _id: cat._id,
    label: cat.name,
    linkType: 'category',
    referenceId: cat._id,
    resolvedUrl: `/c/${cat.slug}`,
    openInNewTab: false,
    sortOrder: cat.sortOrder ?? 0,
    isGeneratedCategoryChild: true,
    image: cat.image || '',
    children: buildCategorySubtree(
      cat._id,
      activeCategories,
      effectiveMaxDepth,
      currentDepth + 1,
      nextVisited
    ),
  }));
};

const buildMenuTree = (items = [], categoryMap = new Map(), activeCategories = [], pageMap = new Map()) => {
  const sorted = [...items].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.label || '').localeCompare(b.label || '')
  );

  const nodeMap = new Map();
  const roots = [];

  for (const item of sorted) {
    let resolvedUrl = item.url || '';
    let categoryImage = '';
    if (item.linkType === 'category') {
      const cat = item.referenceId ? categoryMap.get(String(item.referenceId)) : null;
      if (!cat) {
        // Skip broken or inactive category links in public responses
        continue;
      }
      resolvedUrl = `/c/${cat.slug}`;
      categoryImage = cat.image || '';
    } else if (item.linkType === 'page' && item.referenceId) {
      const page = pageMap.get(String(item.referenceId));
      if (!page) {
        // Skip unpublished, archived, or missing CMS page links in public responses
        continue;
      }
      resolvedUrl = `/pages/${page.slug}`;
    }

    const node = {
      _id: item._id,
      menu: item.menu,
      parent: item.parent || null,
      label: item.label,
      linkType: item.linkType,
      referenceId: item.referenceId || null,
      url: item.url || '',
      resolvedUrl,
      openInNewTab: Boolean(item.openInNewTab),
      sortOrder: item.sortOrder ?? 0,
      isActive: item.isActive !== false,
      displaySettings: {
        isMegaMenu: Boolean(item.displaySettings?.isMegaMenu),
        includeCategoryChildren: Boolean(item.displaySettings?.includeCategoryChildren),
        maxDepth: item.displaySettings?.maxDepth ?? 2,
      },
      image: categoryImage,
      children: [],
    };
    nodeMap.set(String(item._id), node);
  }

  for (const node of nodeMap.values()) {
    if (node.parent && nodeMap.has(String(node.parent))) {
      nodeMap.get(String(node.parent)).children.push(node);
    } else if (!node.parent) {
      roots.push(node);
    }
  }

  // Optionally expand category children for items configured with includeCategoryChildren
  for (const node of nodeMap.values()) {
    if (
      node.linkType === 'category' &&
      node.referenceId &&
      node.displaySettings.includeCategoryChildren &&
      node.children.length === 0
    ) {
      const clampedDepth = Math.min(
        MAX_CATEGORY_SUBTREE_DEPTH,
        Math.max(1, Number(node.displaySettings.maxDepth) || 2)
      );
      node.children = buildCategorySubtree(
        node.referenceId,
        activeCategories,
        clampedDepth
      );
    }
  }

  return roots;
};

// Public: GET /api/v1/navigation/:location
exports.getPublicMenuByLocation = async (req, res) => {
  try {
    const location = String(req.params.location || '').trim().toLowerCase();
    if (!VALID_LOCATIONS.has(location)) {
      return res.status(400).json({ message: 'Invalid navigation location.' });
    }

    const menu = await runBoundedLeanQuery(
      NavigationMenu.findOne({ location, isActive: true }),
      '_id name location'
    );
    if (!menu) {
      return res.status(404).json({ message: 'Navigation menu not found or inactive.' });
    }

    const [items, activeCategories, publishedPages] = await Promise.all([
      runBoundedLeanQuery(
        NavigationMenuItem.find({ menu: menu._id, isActive: true }).sort({ sortOrder: 1, label: 1 }),
        '_id menu parent label linkType referenceId url openInNewTab sortOrder isActive displaySettings',
        MAX_PUBLIC_MENU_ITEMS
      ),
      runBoundedLeanQuery(
        Category.find({ isActive: true, status: { $nin: ['archived', 'trashed'] } }).sort({ level: 1, sortOrder: 1, name: 1 }),
        '_id name slug parent level sortOrder image status',
        MAX_PUBLIC_CATEGORIES
      ),
      runBoundedLeanQuery(
        CmsPage.find({ status: 'published' }),
        '_id slug',
        MAX_PUBLIC_PAGES
      ),
    ]);

    const categoryMap = new Map(activeCategories.map((c) => [String(c._id), c]));
    const pageMap = new Map(publishedPages.map((p) => [String(p._id), p]));
    const tree = buildMenuTree(items, categoryMap, activeCategories, pageMap);

    return res.json({
      menu: {
        _id: menu._id,
        name: menu.name,
        location: menu.location,
      },
      items: tree,
    });
  } catch (error) {
    console.error('Failed to load navigation menu:', error);
    return res.status(500).json({ message: 'Failed to load navigation menu.' });
  }
};

// Admin: GET /api/v1/admin/navigation/menus
exports.getAdminMenus = async (req, res) => {
  try {
    const menus = await NavigationMenu.find().sort({ location: 1, name: 1 }).lean();
    const counts = await Promise.all(
      menus.map((m) => NavigationMenuItem.countDocuments({ menu: m._id }))
    );
    const result = menus.map((menu, idx) => ({
      ...menu,
      itemCount: counts[idx] || 0,
    }));
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch navigation menus', error: error.message });
  }
};

// Admin: POST /api/v1/admin/navigation/menus
exports.createMenu = async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const location = typeof req.body.location === 'string' ? req.body.location.trim().toLowerCase() : '';
    if (name.length < 2) {
      return res.status(400).json({ message: 'Menu name must be at least 2 characters.' });
    }
    if (!VALID_LOCATIONS.has(location)) {
      return res.status(400).json({ message: 'Invalid location. Allowed: header, footer, mobile.' });
    }

    const existing = await NavigationMenu.findOne({ location }).lean();
    if (existing) {
      return res.status(409).json({ message: `A menu already exists for location "${location}".` });
    }

    const menu = new NavigationMenu({
      name,
      location,
      isActive: parseBoolean(req.body.isActive, true),
    });
    const saved = await menu.save();
    res.locals.auditEntityId = String(saved._id);
    return res.status(201).json(saved);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A menu already exists for this location.' });
    }
    return res.status(400).json({ message: error.message });
  }
};

// Admin: PUT /api/v1/admin/navigation/menus/:id
exports.updateMenu = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid menu ID.' });
    }

    const menu = await NavigationMenu.findById(id);
    if (!menu) {
      return res.status(404).json({ message: 'Navigation menu not found.' });
    }

    if (req.body.name !== undefined) {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (name.length < 2) {
        return res.status(400).json({ message: 'Menu name must be at least 2 characters.' });
      }
      menu.name = name;
    }

    if (req.body.location !== undefined) {
      const location = String(req.body.location).trim().toLowerCase();
      if (!VALID_LOCATIONS.has(location)) {
        return res.status(400).json({ message: 'Invalid location. Allowed: header, footer, mobile.' });
      }
      if (location !== menu.location) {
        const conflict = await NavigationMenu.findOne({ location, _id: { $ne: menu._id } }).lean();
        if (conflict) {
          return res.status(409).json({ message: `A menu already exists for location "${location}".` });
        }
        menu.location = location;
      }
    }

    if (req.body.isActive !== undefined) {
      menu.isActive = parseBoolean(req.body.isActive, menu.isActive);
    }

    const updated = await menu.save();
    return res.json(updated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A menu already exists for this location.' });
    }
    return res.status(400).json({ message: error.message });
  }
};

// Admin: DELETE /api/v1/admin/navigation/menus/:id
exports.deleteMenu = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid menu ID.' });
    }

    const menu = await NavigationMenu.findById(id).lean();
    if (!menu) {
      return res.status(404).json({ message: 'Navigation menu not found.' });
    }

    const hasItems = await NavigationMenuItem.exists({ menu: id });
    if (hasItems && req.query.cascade !== 'true') {
      return res.status(409).json({
        message: 'Cannot delete menu with existing items. Delete items first or pass cascade=true.',
      });
    }

    if (hasItems) {
      await NavigationMenuItem.deleteMany({ menu: id });
    }
    await NavigationMenu.findByIdAndDelete(id);
    return res.json({ message: 'Navigation menu deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete navigation menu', error: error.message });
  }
};

// Admin: GET /api/v1/admin/navigation/menus/:menuId/items
exports.getMenuItems = async (req, res) => {
  try {
    const { menuId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(menuId)) {
      return res.status(400).json({ message: 'Invalid menu ID.' });
    }

    const menu = await NavigationMenu.findById(menuId).lean();
    if (!menu) {
      return res.status(404).json({ message: 'Navigation menu not found.' });
    }

    const items = await NavigationMenuItem.find({ menu: menuId })
      .sort({ sortOrder: 1, label: 1 })
      .lean();

    return res.json({ menu, items });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch menu items', error: error.message });
  }
};

// Admin: POST /api/v1/admin/navigation/menus/:menuId/items
exports.createMenuItem = async (req, res) => {
  try {
    const { menuId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(menuId)) {
      return res.status(400).json({ message: 'Invalid menu ID.' });
    }

    const menu = await NavigationMenu.findById(menuId).lean();
    if (!menu) {
      return res.status(404).json({ message: 'Navigation menu not found.' });
    }

    const label = typeof req.body.label === 'string' ? req.body.label.trim() : '';
    if (!label) {
      return res.status(400).json({ message: 'Menu item label is required.' });
    }

    let parentId = null;
    const rawParent = req.body.parent;
    if (rawParent !== undefined && rawParent !== null && rawParent !== '' && rawParent !== 'null') {
      if (!mongoose.Types.ObjectId.isValid(rawParent)) {
        return res.status(400).json({ message: 'Invalid parent menu item ID.' });
      }
      const parentItem = await NavigationMenuItem.findById(rawParent).lean();
      if (!parentItem || String(parentItem.menu) !== String(menuId)) {
        return res.status(400).json({ message: 'Parent item must exist within the same menu.' });
      }
      parentId = parentItem._id;
    }

    const targetResult = await validateLinkTarget({
      linkType: req.body.linkType,
      referenceId: req.body.referenceId,
      url: req.body.url,
    });
    if (targetResult.error) {
      return res.status(400).json({ message: targetResult.error });
    }

    let sortOrder = 0;
    if (req.body.sortOrder !== undefined) {
      const sortOrderResult = parseSortOrder(req.body.sortOrder);
      if (sortOrderResult.error) {
        return res.status(400).json({ message: sortOrderResult.error });
      }
      sortOrder = sortOrderResult.value;
    }
    const rawDisplay = req.body.displaySettings || {};
    const maxDepth = Math.min(4, Math.max(1, Number(rawDisplay.maxDepth) || 2));

    const item = new NavigationMenuItem({
      menu: menu._id,
      parent: parentId,
      label,
      linkType: req.body.linkType,
      referenceId: targetResult.referenceId,
      url: targetResult.url,
      openInNewTab: parseBoolean(req.body.openInNewTab, false),
      sortOrder,
      isActive: parseBoolean(req.body.isActive, true),
      displaySettings: {
        isMegaMenu: parseBoolean(rawDisplay.isMegaMenu, false),
        includeCategoryChildren: parseBoolean(rawDisplay.includeCategoryChildren, false),
        maxDepth,
      },
    });

    const saved = await item.save();
    res.locals.auditEntityId = String(saved._id);
    res.locals.auditMetadata = {
      menuId: String(menu._id),
      parentId: parentId ? String(parentId) : null,
    };
    return res.status(201).json(saved);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

// Admin: PUT /api/v1/admin/navigation/items/:itemId
exports.updateMenuItem = async (req, res) => {
  try {
    const { itemId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({ message: 'Invalid menu item ID.' });
    }

    const item = await NavigationMenuItem.findById(itemId);
    if (!item) {
      return res.status(404).json({ message: 'Menu item not found.' });
    }

    if (req.body.label !== undefined) {
      const label = typeof req.body.label === 'string' ? req.body.label.trim() : '';
      if (!label) {
        return res.status(400).json({ message: 'Menu item label is required.' });
      }
      item.label = label;
    }

    if (req.body.parent !== undefined) {
      const rawParent = req.body.parent;
      const nextParentId =
        rawParent === null || rawParent === '' || rawParent === 'null' ? null : String(rawParent);
      if (nextParentId !== (item.parent ? String(item.parent) : null)) {
        if (nextParentId === null) {
          item.parent = null;
        } else {
          if (!mongoose.Types.ObjectId.isValid(nextParentId)) {
            return res.status(400).json({ message: 'Invalid parent menu item ID.' });
          }
          const menuItems = await NavigationMenuItem.find({ menu: item.menu }).lean();
          const parentExists = menuItems.some((it) => String(it._id) === nextParentId);
          if (!parentExists) {
            return res.status(400).json({ message: 'Parent item must exist within the same menu.' });
          }
          if (wouldCreateCycle(item._id, nextParentId, menuItems)) {
            return res.status(400).json({ message: 'Circular menu nesting is not allowed.' });
          }
          item.parent = nextParentId;
        }
      }
    }

    if (
      req.body.linkType !== undefined ||
      req.body.referenceId !== undefined ||
      req.body.url !== undefined
    ) {
      const nextLinkType = req.body.linkType ?? item.linkType;
      const nextReferenceId =
        req.body.referenceId !== undefined ? req.body.referenceId : item.referenceId;
      const nextUrl = req.body.url !== undefined ? req.body.url : item.url;
      const targetResult = await validateLinkTarget({
        linkType: nextLinkType,
        referenceId: nextReferenceId,
        url: nextUrl,
      });
      if (targetResult.error) {
        return res.status(400).json({ message: targetResult.error });
      }
      item.linkType = nextLinkType;
      item.referenceId = targetResult.referenceId;
      item.url = targetResult.url;
    }

    if (req.body.sortOrder !== undefined) {
      const sortOrderResult = parseSortOrder(req.body.sortOrder);
      if (sortOrderResult.error) {
        return res.status(400).json({ message: sortOrderResult.error });
      }
      item.sortOrder = sortOrderResult.value;
    }

    if (req.body.isActive !== undefined) {
      item.isActive = parseBoolean(req.body.isActive, item.isActive);
    }

    if (req.body.openInNewTab !== undefined) {
      item.openInNewTab = parseBoolean(req.body.openInNewTab, item.openInNewTab);
    }

    if (req.body.displaySettings && typeof req.body.displaySettings === 'object') {
      const rawDisplay = req.body.displaySettings;
      item.displaySettings = {
        isMegaMenu: parseBoolean(rawDisplay.isMegaMenu, item.displaySettings?.isMegaMenu || false),
        includeCategoryChildren: parseBoolean(
          rawDisplay.includeCategoryChildren,
          item.displaySettings?.includeCategoryChildren || false
        ),
        maxDepth:
          rawDisplay.maxDepth !== undefined
            ? Math.min(4, Math.max(1, Number(rawDisplay.maxDepth) || 2))
            : item.displaySettings?.maxDepth || 2,
      };
    }

    const updated = await item.save();
    res.locals.auditEntityId = String(updated._id);
    res.locals.auditMetadata = { menuId: String(item.menu) };
    return res.json(updated);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

// Admin: DELETE /api/v1/admin/navigation/items/:itemId
exports.deleteMenuItem = async (req, res) => {
  try {
    const { itemId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).json({ message: 'Invalid menu item ID.' });
    }

    const item = await NavigationMenuItem.findById(itemId).lean();
    if (!item) {
      return res.status(404).json({ message: 'Menu item not found.' });
    }

    const hasChildren = await NavigationMenuItem.exists({ parent: itemId });
    if (hasChildren && req.query.cascade !== 'true') {
      return res.status(409).json({
        message: 'Cannot delete menu item with nested child items. Delete or move children first.',
      });
    }

    let deletedCount = 1;
    if (hasChildren) {
      const allMenuItems = await NavigationMenuItem.find({ menu: item.menu }).lean();
      const toDelete = new Set([String(itemId)]);
      let added = true;
      while (added) {
        added = false;
        for (const row of allMenuItems) {
          if (row.parent && toDelete.has(String(row.parent)) && !toDelete.has(String(row._id))) {
            toDelete.add(String(row._id));
            added = true;
          }
        }
      }
      deletedCount = toDelete.size;
      await NavigationMenuItem.deleteMany({ _id: { $in: Array.from(toDelete) } });
    } else {
      await NavigationMenuItem.findByIdAndDelete(itemId);
    }

    res.locals.auditEntityId = String(item._id);
    res.locals.auditMetadata = { menuId: String(item.menu), deletedCount };
    return res.json({ message: 'Menu item deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete menu item', error: error.message });
  }
};

// Admin: PATCH /api/v1/admin/navigation/menus/:id/reorder
exports.reorderMenuItems = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid menu ID.' });
    }

    const menu = await NavigationMenu.findById(id).lean();
    if (!menu) {
      return res.status(404).json({ message: 'Navigation menu not found.' });
    }

    const rawParentId = req.body?.parentId;
    const normalizedParentId =
      rawParentId === undefined || rawParentId === null || rawParentId === '' || rawParentId === 'null'
        ? null
        : String(rawParentId);

    if (normalizedParentId !== null) {
      if (!mongoose.Types.ObjectId.isValid(normalizedParentId)) {
        return res.status(400).json({ message: 'Invalid parent menu item ID.' });
      }
      const parentItem = await NavigationMenuItem.findById(normalizedParentId).lean();
      if (!parentItem || String(parentItem.menu) !== String(menu._id)) {
        return res.status(400).json({ message: 'Parent item must exist within the same menu.' });
      }
    }

    const rawIds = req.body?.orderedItemIds;
    if (!Array.isArray(rawIds)) {
      return res.status(400).json({ message: 'orderedItemIds must be an array of menu item IDs.' });
    }

    const normalizedIds = rawIds.map((value) => (typeof value === 'string' ? value.trim() : String(value || '')));
    for (const itemId of normalizedIds) {
      if (!mongoose.Types.ObjectId.isValid(itemId)) {
        return res.status(400).json({ message: 'Invalid menu item ID in orderedItemIds.' });
      }
    }

    const submittedSet = new Set(normalizedIds);
    if (submittedSet.size !== normalizedIds.length) {
      return res.status(400).json({ message: 'Duplicate menu item IDs are not allowed.' });
    }

    const allMenuItems = await NavigationMenuItem.find({ menu: menu._id }).lean();
    const menuItemMap = new Map(allMenuItems.map((it) => [String(it._id), it]));
    const dbSiblings = allMenuItems.filter(
      (it) => (it.parent ? String(it.parent) : null) === normalizedParentId
    );
    const dbSiblingSet = new Set(dbSiblings.map((it) => String(it._id)));

    const unknownIds = [];
    for (const itemId of normalizedIds) {
      const inMenu = menuItemMap.get(itemId);
      if (!inMenu) {
        unknownIds.push(itemId);
        continue;
      }
      const itemParentKey = inMenu.parent ? String(inMenu.parent) : null;
      if (itemParentKey !== normalizedParentId) {
        return res.status(400).json({
          message: 'All reordered items must belong to the specified parent group.',
        });
      }
    }

    if (unknownIds.length > 0) {
      const externalItems = await Promise.all(
        unknownIds.map((uid) => NavigationMenuItem.findById(uid).lean())
      );
      if (externalItems.some((doc) => doc && String(doc.menu) !== String(menu._id))) {
        return res.status(400).json({
          message: 'All reordered items must belong to this menu.',
        });
      }
    }

    if (dbSiblings.length === 0 && normalizedIds.length === 0) {
      return res.json({
        message: 'No items to reorder.',
        menuId: menu._id,
        parentId: normalizedParentId,
        updatedCount: 0,
        items: [],
      });
    }

    const setsMatch =
      normalizedIds.length === dbSiblings.length &&
      normalizedIds.every((itemId) => dbSiblingSet.has(itemId)) &&
      dbSiblings.every((sibling) => submittedSet.has(String(sibling._id)));

    if (!setsMatch) {
      return res.status(409).json({
        message: 'Menu items have changed. Reloading the latest sibling order.',
      });
    }

    const bulkOps = [];
    const updatedItems = [];
    normalizedIds.forEach((itemId, index) => {
      const nextSortOrder = index + 1;
      const currentItem = menuItemMap.get(itemId);
      if (Number(currentItem.sortOrder) !== nextSortOrder) {
        bulkOps.push({
          updateOne: {
            filter: { _id: currentItem._id, menu: menu._id },
            update: { $set: { sortOrder: nextSortOrder } },
          },
        });
      }
      updatedItems.push({ _id: currentItem._id, sortOrder: nextSortOrder });
    });

    if (bulkOps.length > 0) {
      await NavigationMenuItem.bulkWrite(bulkOps);
    }

    res.locals.auditEntityId = String(menu._id);
    res.locals.auditMetadata = {
      parentId: normalizedParentId,
      itemCount: normalizedIds.length,
      updatedCount: bulkOps.length,
    };

    return res.json({
      message: bulkOps.length > 0 ? 'Menu items reordered successfully.' : 'Menu order is unchanged.',
      menuId: menu._id,
      parentId: normalizedParentId,
      updatedCount: bulkOps.length,
      items: updatedItems,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to reorder menu items', error: error.message });
  }
};

exports._helpers = {
  isSafeUrl,
  parseSortOrder,
  wouldCreateCycle,
  buildCategorySubtree,
  buildMenuTree,
};
