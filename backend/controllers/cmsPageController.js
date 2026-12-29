const mongoose = require('mongoose');
const CmsPage = require('../models/cmsPage');

const VALID_STATUSES = new Set(['draft', 'published', 'archived']);

const slugify = (value) => {
  if (typeof value !== 'string') return '';
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
};

const parseSeo = (rawSeo, body = {}, existingSeo = {}) => {
  const source = rawSeo && typeof rawSeo === 'object' ? rawSeo : {};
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

// Public: GET /api/v1/pages/:slug
exports.getPublicPageBySlug = async (req, res) => {
  try {
    const slug = slugify(req.params.slug || '');
    if (!slug) {
      return res.status(404).json({ message: 'Page not found.' });
    }

    const page = await CmsPage.findOne({ slug, status: 'published' }).lean();
    if (!page) {
      return res.status(404).json({ message: 'Page not found.' });
    }

    return res.json({
      _id: page._id,
      title: page.title,
      slug: page.slug,
      content: page.content || '',
      excerpt: page.excerpt || '',
      publishedAt: page.publishedAt,
      seo: {
        title: page.seo?.title || '',
        description: page.seo?.description || '',
      },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load page', error: error.message });
  }
};

// Admin: GET /api/v1/admin/pages
exports.getAdminPages = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && VALID_STATUSES.has(String(req.query.status))) {
      filter.status = String(req.query.status);
    }
    const pages = await CmsPage.find(filter).sort({ updatedAt: -1 }).lean();
    return res.json(pages);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch pages', error: error.message });
  }
};

// Admin: GET /api/v1/admin/pages/:id
exports.getAdminPageById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid page ID.' });
    }
    const page = await CmsPage.findById(id).lean();
    if (!page) {
      return res.status(404).json({ message: 'Page not found.' });
    }
    return res.json(page);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch page', error: error.message });
  }
};

// Admin: POST /api/v1/admin/pages
exports.createPage = async (req, res) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    if (title.length < 2) {
      return res.status(400).json({ message: 'Page title is required and must be at least 2 characters.' });
    }

    const resolvedSlug = slugify(req.body.slug || title);
    if (!resolvedSlug) {
      return res.status(400).json({ message: 'A valid page slug is required.' });
    }

    const existingSlug = await CmsPage.findOne({ slug: resolvedSlug }).lean();
    if (existingSlug) {
      return res.status(409).json({ message: 'A page with this slug already exists.' });
    }

    const status = req.body.status !== undefined ? String(req.body.status) : 'draft';
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ message: 'Invalid status. Allowed: draft, published, archived.' });
    }

    const page = new CmsPage({
      title,
      slug: resolvedSlug,
      content: typeof req.body.content === 'string' ? req.body.content : '',
      excerpt: typeof req.body.excerpt === 'string' ? req.body.excerpt.trim() : '',
      status,
      publishedAt: status === 'published' ? new Date() : null,
      seo: parseSeo(req.body.seo, req.body),
    });

    const saved = await page.save();
    return res.status(201).json(saved);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A page with this slug already exists.' });
    }
    return res.status(400).json({ message: error.message });
  }
};

// Admin: PUT /api/v1/admin/pages/:id
exports.updatePage = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid page ID.' });
    }

    const page = await CmsPage.findById(id);
    if (!page) {
      return res.status(404).json({ message: 'Page not found.' });
    }

    if (req.body.title !== undefined) {
      const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      if (title.length < 2) {
        return res.status(400).json({ message: 'Page title must be at least 2 characters.' });
      }
      page.title = title;
    }

    if (req.body.slug !== undefined) {
      const nextSlug = slugify(req.body.slug);
      if (!nextSlug) {
        return res.status(400).json({ message: 'A valid page slug is required.' });
      }
      if (nextSlug !== page.slug) {
        const conflict = await CmsPage.findOne({ slug: nextSlug, _id: { $ne: page._id } }).lean();
        if (conflict) {
          return res.status(409).json({ message: 'A page with this slug already exists.' });
        }
        page.slug = nextSlug;
      }
    }

    if (req.body.content !== undefined) {
      page.content = typeof req.body.content === 'string' ? req.body.content : '';
    }

    if (req.body.excerpt !== undefined) {
      page.excerpt = typeof req.body.excerpt === 'string' ? req.body.excerpt.trim() : '';
    }

    if (req.body.status !== undefined) {
      const nextStatus = String(req.body.status);
      if (!VALID_STATUSES.has(nextStatus)) {
        return res.status(400).json({ message: 'Invalid status. Allowed: draft, published, archived.' });
      }
      if (nextStatus === 'published' && !page.publishedAt) {
        page.publishedAt = new Date();
      }
      page.status = nextStatus;
    }

    if (
      req.body.seo !== undefined ||
      req.body.seoTitle !== undefined ||
      req.body.seoDescription !== undefined
    ) {
      page.seo = parseSeo(req.body.seo, req.body, page.seo);
    }

    const updated = await page.save();
    return res.json(updated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A page with this slug already exists.' });
    }
    return res.status(400).json({ message: error.message });
  }
};

// Admin: PATCH /api/v1/admin/pages/:id/status
exports.updatePageStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid page ID.' });
    }

    const nextStatus = typeof req.body.status === 'string' ? req.body.status.trim() : '';
    if (!VALID_STATUSES.has(nextStatus)) {
      return res.status(400).json({ message: 'Invalid status. Allowed: draft, published, archived.' });
    }

    const page = await CmsPage.findById(id);
    if (!page) {
      return res.status(404).json({ message: 'Page not found.' });
    }

    if (nextStatus === 'published' && !page.publishedAt) {
      page.publishedAt = new Date();
    }
    page.status = nextStatus;

    const updated = await page.save();
    return res.json(updated);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

// Admin: DELETE /api/v1/admin/pages/:id
exports.deletePage = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid page ID.' });
    }
    const deleted = await CmsPage.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ message: 'Page not found.' });
    }
    return res.json({ message: 'Page deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete page', error: error.message });
  }
};

exports._helpers = { slugify };
