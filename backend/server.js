const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const crypto = require('crypto');
const path = require('path');
const bodyParser = require('body-parser');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const ParentCategory = require('./models/parentCategory');

// Initialize Express app
const app = express();

// Load environment variables from .env file
dotenv.config({ path: './.env' });

// Constants
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI;

const normalizeOrigin = (value) =>
  typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';

const buildAllowedOrigins = () => {
  const origins = new Set();
  const candidates = [
    process.env.FRONTEND_URL,
    process.env.ADMIN_URL,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
  ];

  for (const item of candidates) {
    const normalized = normalizeOrigin(item);
    if (normalized) {
      origins.add(normalized);
    }
  }

  return origins;
};

const allowedOrigins = buildAllowedOrigins();

// Middleware
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use((req, res, next) => {
  const incomingId = req.headers['x-request-id'];
  req.requestId =
    typeof incomingId === 'string' && incomingId.trim().length > 0
      ? incomingId.trim().slice(0, 128)
      : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});
app.use(bodyParser.json());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const normalized = normalizeOrigin(origin);
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
  })
);
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Import routes
const topCategoryRoutes = require('./routes/topCategoryRoutes');
const childCategoryRoutes = require('./routes/childCategoryRoutes');
const parentCategoryRoutes = require('./routes/parentCategoryRoutes');
const productRoutes = require('./routes/productRoutes');
const sizeRoutes = require('./routes/sizeRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const contactRoutes = require('./routes/contactRoutes');
const authRoutes = require('./routes/authRoutes');
const userProfileRoutes = require('./routes/userProfileRoutes');
const passwordRoutes = require('./routes/passwordRoutes');
const googleRoutes = require('./routes/googleRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');
const cartRoutes = require('./routes/cartRoutes');
const shippingRoutes = require('./routes/shippingRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const couponRoutes = require('./routes/couponRoutes');
const adminAuthRoutes = require('./routes/adminAuthRoutes');
const {
  roleRouter: adminRoleRoutes,
  accountRouter: adminAccountRoutes,
  permissionRouter: adminPermissionRoutes,
} = require('./routes/adminRbacRoutes');
const adminAuditLogRoutes = require('./routes/adminAuditLogRoutes');

// Function to recreate indexes
const recreateIndexes = async () => {
  try {
    await ParentCategory.syncIndexes(); // This will recreate the indexes
    console.log('Indexes recreated');
  } catch (err) {
    console.error('Error recreating indexes:', err);
  }
};

// Start server function
const startServer = async () => {
  try {
    await connectDB(MONGODB_URI, PORT);
    await recreateIndexes();

    // Routes
    app.use('/api/v1/topcategories', topCategoryRoutes);
    app.use('/api/v1/parentcategories', parentCategoryRoutes);
    app.use('/api/v1/childcategories', childCategoryRoutes);
    app.use('/products', productRoutes);
    app.use('/api/v1/size', sizeRoutes);
    app.use('/api/v1/reviews', reviewRoutes);
    app.use('/api/v1/contact', contactRoutes);
    app.use('/api/v1/auth', authRoutes);
    app.use('/api/v1/auth', googleRoutes);
    app.use('/api/v1/user', userProfileRoutes);
    app.use('/api/v1/user', passwordRoutes);  // Merging user profile and password under `/user`
    app.use('/api/v1/delivery-info', deliveryRoutes);
    app.use('/api/v1/user', wishlistRoutes);
    app.use('/api/v1/user', cartRoutes);
    app.use('/api/v1/shipping', shippingRoutes);

    app.use('/api/v1/payment', paymentRoutes);
    app.use('/api/v1/coupon', couponRoutes);
    app.use('/api/v1/admin/auth', adminAuthRoutes);
    app.use('/api/v1/admin/roles', adminRoleRoutes);
    app.use('/api/v1/admin/accounts', adminAccountRoutes);
    app.use('/api/v1/admin/permissions', adminPermissionRoutes);
    app.use('/api/v1/admin/audit-logs', adminAuditLogRoutes);

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Error starting server:', err);
    process.exit(1); // Exit process with failure
  }
};

// Start the server
startServer();