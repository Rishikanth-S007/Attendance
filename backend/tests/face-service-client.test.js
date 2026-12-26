const test = require('node:test');
const assert = require('node:assert/strict');

// environment.js reads process.env when first required, so set it before loading.
function load(token) {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'x'.repeat(40);
  if (token === undefined) delete process.env.FACE_SERVICE_TOKEN;
  else process.env.FACE_SERVICE_TOKEN = token;
  for (const k of Object.keys(require.cache)) {
    if (k.includes('/src/config/environment') || k.includes('/src/services/faceService')) delete require.cache[k];
  }
  return require('../src/services/faceService');
}

test('sends X-Service-Token when FACE_SERVICE_TOKEN is set', () => {
  const fs = load('s3cret-token');
  assert.deepEqual(fs.authHeaders(), { 'X-Service-Token': 's3cret-token' });
});

test('sends no auth header when the token is unset (local docker-compose)', () => {
  const fs = load(undefined);
  assert.deepEqual(fs.authHeaders(), {});
});

test('warmUp never throws and never rejects, even when the service is unreachable', async () => {
  process.env.FACE_SERVICE_URL = 'http://127.0.0.1:9'; // closed port
  const fs = load('t');
  assert.doesNotThrow(() => fs.warmUp());
  await new Promise((r) => setTimeout(r, 200)); // an unhandled rejection would fail the run
});
