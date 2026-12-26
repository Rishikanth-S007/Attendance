const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { resetPassword } = require('../src/scripts/reset-admin-password');

// A stand-in for the Mongoose model: findOne(...).select(...) resolves to a record.
function fakeAdmin(record) {
  const admin = { ...record, saved: 0, async save() { this.saved += 1; } };
  const Admin = { lastQuery: null, findOne(q) { Admin.lastQuery = q; return { select: async () => (record ? admin : null) }; } };
  return { Admin, admin };
}

test('sets a new bcrypt hash that matches the password, and saves', async () => {
  const { Admin, admin } = fakeAdmin({ email: 'boss@example.com', name: 'Boss', role: 'super_admin', status: 'active', passwordHash: 'old' });
  const who = await resetPassword(Admin, 'boss@example.com', 'a-long-new-password');
  assert.equal(admin.saved, 1);
  assert.notEqual(admin.passwordHash, 'old');
  assert.equal(await bcrypt.compare('a-long-new-password', admin.passwordHash), true);
  assert.deepEqual(who, { email: 'boss@example.com', name: 'Boss', role: 'super_admin' });
});

test('re-enables a disabled admin', async () => {
  const { Admin, admin } = fakeAdmin({ email: 'a@b.co', name: 'A', role: 'admin', status: 'disabled', passwordHash: 'old' });
  await resetPassword(Admin, 'a@b.co', 'another-long-pass');
  assert.equal(admin.status, 'active');
});

test('looks the email up trimmed and lower-cased, like the Admin model stores it', async () => {
  const { Admin } = fakeAdmin({ email: 'a@b.co', name: 'A', role: 'admin', status: 'active', passwordHash: 'old' });
  await resetPassword(Admin, '  A@B.CO ', 'another-long-pass');
  assert.deepEqual(Admin.lastQuery, { email: 'a@b.co' });
});

test('rejects a short password before touching the database', async () => {
  const { Admin, admin } = fakeAdmin({ email: 'a@b.co', passwordHash: 'old' });
  await assert.rejects(resetPassword(Admin, 'a@b.co', 'short'), /at least 10 characters/);
  assert.equal(Admin.lastQuery, null);
  assert.equal(admin.saved, 0);
});

test('rejects an unknown email and a missing email', async () => {
  const { Admin } = fakeAdmin(null);
  await assert.rejects(resetPassword(Admin, 'nobody@x.co', 'a-long-new-password'), /No admin with the email/);
  await assert.rejects(resetPassword(Admin, '', 'a-long-new-password'), /Usage/);
});
