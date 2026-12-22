const mongoose = require('mongoose');
const { isValidPermission } = require('../config/permissions');

const RoleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedName: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      default: function () {
        return typeof this.name === 'string' ? this.name.trim().toLowerCase() : undefined;
      },
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    permissions: {
      type: [String],
      default: [],
      set: (arr) => (Array.isArray(arr) ? Array.from(new Set(arr)) : arr),
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.every((key) => isValidPermission(key)),
        message: 'Role contains unknown permission keys.',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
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
    collection: 'roles',
  }
);

RoleSchema.pre('validate', function normalizeAndDedupe(next) {
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
    this.normalizedName = this.name.toLowerCase();
  }
  if (Array.isArray(this.permissions)) {
    this.permissions = Array.from(new Set(this.permissions));
  }
  next();
});

const Role = mongoose.model('Role', RoleSchema);

module.exports = Role;
