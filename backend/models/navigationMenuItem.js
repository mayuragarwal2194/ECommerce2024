const mongoose = require('mongoose');

const navigationMenuItemSchema = new mongoose.Schema(
  {
    menu: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'NavigationMenu',
      required: true,
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'NavigationMenuItem',
      default: null,
    },
    label: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
    },
    linkType: {
      type: String,
      required: true,
      enum: ['category', 'page', 'collection', 'customUrl'],
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    url: {
      type: String,
      trim: true,
      default: '',
    },
    openInNewTab: {
      type: Boolean,
      default: false,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    displaySettings: {
      isMegaMenu: {
        type: Boolean,
        default: false,
      },
      includeCategoryChildren: {
        type: Boolean,
        default: false,
      },
      maxDepth: {
        type: Number,
        default: 2,
        min: 1,
        max: 4,
      },
    },
  },
  { timestamps: true }
);

navigationMenuItemSchema.index({ menu: 1, parent: 1, sortOrder: 1 });
navigationMenuItemSchema.index({ menu: 1, isActive: 1 });

module.exports = mongoose.model('NavigationMenuItem', navigationMenuItemSchema);
