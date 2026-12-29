const mongoose = require('mongoose');

const navigationMenuSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
    },
    location: {
      type: String,
      required: true,
      unique: true,
      enum: ['header', 'footer', 'mobile'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

navigationMenuSchema.index({ isActive: 1 });

module.exports = mongoose.model('NavigationMenu', navigationMenuSchema);
