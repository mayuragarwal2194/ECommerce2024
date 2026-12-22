const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcrypt');
const validator = require('validator');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Admin = require('../models/admin');

const STRONG_PASSWORD_OPTIONS = {
  minLength: 8,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
};

const seedSuperadmin = async (env = process.env) => {
  const rawName = env.SUPERADMIN_NAME;
  const rawEmail = env.SUPERADMIN_EMAIL;
  const password = env.SUPERADMIN_PASSWORD;

  if (
    typeof rawName !== 'string' ||
    rawName.trim().length === 0 ||
    typeof rawEmail !== 'string' ||
    rawEmail.trim().length === 0 ||
    typeof password !== 'string' ||
    password.trim().length === 0
  ) {
    throw new Error(
      'Missing required environment variables: SUPERADMIN_NAME, SUPERADMIN_EMAIL, and SUPERADMIN_PASSWORD must be set.'
    );
  }

  const name = rawName.trim();
  const email = rawEmail.trim().toLowerCase();

  if (!validator.isEmail(email)) {
    throw new Error('SUPERADMIN_EMAIL must be a valid email address.');
  }

  if (!validator.isStrongPassword(password, STRONG_PASSWORD_OPTIONS)) {
    throw new Error(
      'SUPERADMIN_PASSWORD is not strong enough. It must be at least 8 characters and include lowercase, uppercase, number, and symbol characters.'
    );
  }

  const existingSuperadmin = await Admin.findOne({ isSuperadmin: true });
  if (existingSuperadmin) {
    console.log('Superadmin already exists; skipping creation.');
    return { created: false, reason: 'already_exists', adminId: existingSuperadmin._id };
  }

  const existingAdminWithEmail = await Admin.findOne({ email });
  if (existingAdminWithEmail) {
    throw new Error(
      'An ordinary admin account already uses SUPERADMIN_EMAIL. Aborting without silent promotion.'
    );
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const superadmin = await Admin.create({
    name,
    email,
    password: hashedPassword,
    isSuperadmin: true,
    isActive: true,
  });

  console.log(`Superadmin created successfully (${superadmin.email}).`);
  return { created: true, adminId: superadmin._id };
};

const run = async () => {
  dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not configured.');
    process.exit(1);
  }

  let exitCode = 0;
  try {
    await connectDB(process.env.MONGODB_URI);
    await seedSuperadmin(process.env);
  } catch (err) {
    console.error('Superadmin bootstrap failed:', err.message);
    exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    process.exit(exitCode);
  }
};

if (require.main === module) {
  run();
}

module.exports = { seedSuperadmin };
