const mongoose = require('mongoose');

const permissionOverridesSchema = new mongoose.Schema(
  {
    grant: {
      type: [String],
      default: [],
    },
    deny: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

const AdminSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    isSuperadmin: {
      type: Boolean,
      default: false,
    },
    role: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      default: null,
    },
    permissionOverrides: {
      type: permissionOverridesSchema,
      default: () => ({ grant: [], deny: [] }),
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'admins',
  }
);

const Admin = mongoose.model('Admin', AdminSchema);

module.exports = Admin;
