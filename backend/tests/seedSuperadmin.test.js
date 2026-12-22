const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');

const Admin = require('../models/admin');
const { seedSuperadmin } = require('../scripts/seedSuperadmin');

describe('Superadmin Bootstrap Script', () => {
  const records = [];
  const origFindOne = Admin.findOne;
  const origCreate = Admin.create;
  const origConsoleLog = console.log;
  const origConsoleError = console.error;
  let capturedLogs = [];

  beforeEach(() => {
    records.length = 0;
    capturedLogs = [];

    console.log = (...args) => capturedLogs.push(args.join(' '));
    console.error = (...args) => capturedLogs.push(args.join(' '));

    Admin.findOne = async (query) => {
      return (
        records.find((doc) => {
          if (query.isSuperadmin !== undefined && doc.isSuperadmin !== query.isSuperadmin) {
            return false;
          }
          if (query.email !== undefined && doc.email !== query.email) {
            return false;
          }
          return true;
        }) || null
      );
    };

    Admin.create = async (data) => {
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        email: String(data.email).trim().toLowerCase(),
      };
      records.push(doc);
      return doc;
    };
  });

  afterEach(() => {
    Admin.findOne = origFindOne;
    Admin.create = origCreate;
    console.log = origConsoleLog;
    console.error = origConsoleError;
  });

  it('creates Superadmin on first run, hashes password, and never logs the password', async () => {
    const secretPassword = 'Super!SecretPassword99';
    const result = await seedSuperadmin({
      SUPERADMIN_NAME: 'Root Admin',
      SUPERADMIN_EMAIL: '  SUPERADMIN@MARWAR.TEST ',
      SUPERADMIN_PASSWORD: secretPassword,
    });

    assert.equal(result.created, true);
    assert.equal(records.length, 1);
    assert.equal(records[0].email, 'superadmin@marwar.test');
    assert.equal(records[0].isSuperadmin, true);
    assert.equal(records[0].isActive, true);
    assert.notEqual(records[0].password, secretPassword);
    assert.equal(await bcrypt.compare(secretPassword, records[0].password), true);

    const allLogs = capturedLogs.join('\n');
    assert.equal(allLogs.includes(secretPassword), false);
    assert.equal(allLogs.includes(records[0].password), false);
  });

  it('is idempotent on repeated runs and does not reset password or duplicate', async () => {
    await seedSuperadmin({
      SUPERADMIN_NAME: 'Root Admin',
      SUPERADMIN_EMAIL: 'super@marwar.test',
      SUPERADMIN_PASSWORD: 'Super!SecretPassword99',
    });

    const originalHash = records[0].password;

    const second = await seedSuperadmin({
      SUPERADMIN_NAME: 'Root Admin',
      SUPERADMIN_EMAIL: 'super@marwar.test',
      SUPERADMIN_PASSWORD: 'Different!Password88',
    });

    assert.equal(second.created, false);
    assert.equal(second.reason, 'already_exists');
    assert.equal(records.length, 1);
    assert.equal(records[0].password, originalHash);
  });

  it('aborts if an ordinary admin already uses the target email', async () => {
    records.push({
      _id: new mongoose.Types.ObjectId(),
      name: 'Ordinary Admin',
      email: 'existing@marwar.test',
      password: 'hash',
      isSuperadmin: false,
      isActive: true,
    });

    await assert.rejects(
      () =>
        seedSuperadmin({
          SUPERADMIN_NAME: 'Root Admin',
          SUPERADMIN_EMAIL: 'existing@marwar.test',
          SUPERADMIN_PASSWORD: 'Super!SecretPassword99',
        }),
      /ordinary admin/i
    );

    assert.equal(records.length, 1);
    assert.equal(records[0].isSuperadmin, false);
  });

  it('fails safely on missing environment variables, invalid email, or weak password', async () => {
    await assert.rejects(() => seedSuperadmin({}), /Missing required environment variables/i);

    await assert.rejects(
      () =>
        seedSuperadmin({
          SUPERADMIN_NAME: 'Root Admin',
          SUPERADMIN_EMAIL: 'not-an-email',
          SUPERADMIN_PASSWORD: 'Super!SecretPassword99',
        }),
      /valid email address/i
    );

    await assert.rejects(
      () =>
        seedSuperadmin({
          SUPERADMIN_NAME: 'Root Admin',
          SUPERADMIN_EMAIL: 'super@marwar.test',
          SUPERADMIN_PASSWORD: 'weak',
        }),
      /not strong enough/i
    );
  });
});
