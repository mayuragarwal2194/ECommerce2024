const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const CONTACT_STATUSES = ['new', 'in_progress', 'resolved'];

const contactSchema = new Schema({
  username: {
    type: String,
    required: true,
    minlength: 3
  },
  email: {
    type: String,
    required: true,
  },
  message: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: CONTACT_STATUSES,
    default: 'new',
  },
  adminNotes: {
    type: String,
    default: '',
    maxlength: 2000,
  },
  submittedAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  }
});

contactSchema.pre('save', function updateTimestamp(next) {
  this.updatedAt = new Date();
  next();
});

const Contact = mongoose.model('Contact', contactSchema);
Contact.CONTACT_STATUSES = CONTACT_STATUSES;
module.exports = Contact;
