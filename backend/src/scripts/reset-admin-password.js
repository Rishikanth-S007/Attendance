#!/usr/bin/env node
/**
 * Offline recovery for a forgotten admin password.
 *
 *   docker compose exec backend node src/scripts/reset-admin-password.js admin@example.com
 *
 * You are asked for the new password twice (typing is hidden). For automation,
 * pass it in the environment instead:
 *
 *   docker compose exec -e NEW_PASSWORD='a-long-new-password' backend \
 *     node src/scripts/reset-admin-password.js admin@example.com
 *
 * Whoever can run this already controls the server and its database, so it adds
 * no new access. It also re-enables an admin account that was disabled.
 * Sessions that are already signed in keep working until their token expires
 * (JWT_EXPIRES_IN, 8h by default); changing JWT_SECRET and restarting the
 * backend signs everyone out immediately.
 */
const bcrypt = require('bcrypt');

const MIN_LENGTH = 10; // same rule as the dashboard's password forms

/** Pure part, so it can be tested without a database. `Admin` is the Mongoose model. */
async function resetPassword(Admin, rawEmail, password) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) throw new Error('Usage: reset-admin-password.js <admin-email>');
  if (typeof password !== 'string' || password.length < MIN_LENGTH) {
    throw new Error(`The new password must be at least ${MIN_LENGTH} characters.`);
  }

  const admin = await Admin.findOne({ email }).select('+passwordHash');
  if (!admin) throw new Error(`No admin with the email "${email}".`);

  admin.passwordHash = await bcrypt.hash(password, 12);
  admin.status = 'active';
  await admin.save();
  return { email: admin.email, name: admin.name, role: admin.role };
}

/** Read a line without echoing it. Needs a terminal (use NEW_PASSWORD otherwise). */
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    let value = '';
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const done = (fn, arg) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdout.write('\n');
      fn(arg);
    };
    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(resolve, value);
        if (ch === '\u0003') return done(reject, new Error('Cancelled.')); // Ctrl+C
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    }
    stdin.on('data', onData);
  });
}

async function readNewPassword() {
  if (process.env.NEW_PASSWORD) return process.env.NEW_PASSWORD;
  if (!process.stdin.isTTY) {
    throw new Error('No terminal available. Pass the password with: docker compose exec -e NEW_PASSWORD=... backend node src/scripts/reset-admin-password.js <email>');
  }
  const first = await askHidden('New password: ');
  const second = await askHidden('Repeat it:    ');
  if (first !== second) throw new Error('The two passwords do not match.');
  return first;
}

async function main() {
  const mongoose = require('mongoose');
  const env = require('../config/environment');
  const Admin = require('../models/Admin');

  const email = process.argv[2];
  if (!email) throw new Error('Usage: node src/scripts/reset-admin-password.js <admin-email>');
  const password = await readNewPassword();

  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });
  try {
    const who = await resetPassword(Admin, email, password);
    console.log(`Password updated for ${who.name} <${who.email}> (${who.role}). The account is active.`);
  } finally {
    await mongoose.disconnect();
  }
}

module.exports = { resetPassword, MIN_LENGTH };

if (require.main === module) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
