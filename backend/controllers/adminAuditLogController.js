const mongoose = require('mongoose');
const AuditLog = require('../models/auditLog');

const ALLOWED_OUTCOMES = new Set(['success', 'failure']);
const ALLOWED_SORT_FIELDS = new Set(['createdAt', 'action', 'entityType', 'outcome']);
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

exports.listAuditLogs = async (req, res) => {
  try {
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

    const sortBy = req.query.sortBy ? String(req.query.sortBy).trim() : 'createdAt';
    if (!ALLOWED_SORT_FIELDS.has(sortBy)) {
      return res.status(400).json({
        message: `Unsupported sortBy field. Allowed: ${Array.from(ALLOWED_SORT_FIELDS).join(', ')}`,
      });
    }

    const sortOrderRaw = req.query.sortOrder ? String(req.query.sortOrder).trim().toLowerCase() : 'desc';
    if (sortOrderRaw !== 'asc' && sortOrderRaw !== 'desc') {
      return res.status(400).json({ message: 'sortOrder must be asc or desc.' });
    }
    const sortDirection = sortOrderRaw === 'asc' ? 1 : -1;

    const filter = {};

    if (req.query.actorId !== undefined && String(req.query.actorId).trim() !== '') {
      const actorId = String(req.query.actorId).trim();
      if (!mongoose.Types.ObjectId.isValid(actorId)) {
        return res.status(400).json({ message: 'Invalid actorId.' });
      }
      filter.actorId = actorId;
    }

    if (req.query.action !== undefined && String(req.query.action).trim() !== '') {
      filter.action = String(req.query.action).trim();
    }

    if (req.query.entityType !== undefined && String(req.query.entityType).trim() !== '') {
      filter.entityType = String(req.query.entityType).trim();
    }

    if (req.query.outcome !== undefined && String(req.query.outcome).trim() !== '') {
      const outcome = String(req.query.outcome).trim();
      if (!ALLOWED_OUTCOMES.has(outcome)) {
        return res.status(400).json({ message: 'outcome must be success or failure.' });
      }
      filter.outcome = outcome;
    }

    if (req.query.from !== undefined || req.query.to !== undefined) {
      const createdAtRange = {};
      if (req.query.from !== undefined && String(req.query.from).trim() !== '') {
        const fromDate = new Date(String(req.query.from).trim());
        if (Number.isNaN(fromDate.getTime())) {
          return res.status(400).json({ message: 'Invalid from date.' });
        }
        createdAtRange.$gte = fromDate;
      }
      if (req.query.to !== undefined && String(req.query.to).trim() !== '') {
        const toDate = new Date(String(req.query.to).trim());
        if (Number.isNaN(toDate.getTime())) {
          return res.status(400).json({ message: 'Invalid to date.' });
        }
        createdAtRange.$lte = toDate;
      }
      if (Object.keys(createdAtRange).length > 0) {
        filter.createdAt = createdAtRange;
      }
    }

    if (req.query.search !== undefined && String(req.query.search).trim() !== '') {
      const q = String(req.query.search).trim().slice(0, 100);
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { actorName: regex },
        { actorEmail: regex },
        { action: regex },
        { entityType: regex },
        { entityId: regex },
      ];
    }

    const skip = (rawPage - 1) * rawLimit;
    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ [sortBy]: sortDirection, _id: sortDirection })
        .skip(skip)
        .limit(rawLimit),
      AuditLog.countDocuments(filter),
    ]);

    return res.status(200).json({
      logs,
      pagination: {
        page: rawPage,
        limit: rawLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / rawLimit)),
      },
    });
  } catch (err) {
    console.error('List audit logs error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};

exports.getAuditLogById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid audit log ID.' });
    }

    const log = await AuditLog.findById(id);
    if (!log) {
      return res.status(404).json({ message: 'Audit log not found.' });
    }

    return res.status(200).json({ log });
  } catch (err) {
    console.error('Get audit log error:', err.message);
    return res.status(500).json({ message: 'Server Error' });
  }
};
