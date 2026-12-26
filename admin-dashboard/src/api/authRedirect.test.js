import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRedirectToLogin } from './authRedirect.js';

const e401 = (url) => ({ response: { status: 401 }, config: { url } });

test('expired session on a normal call redirects to login', () => {
  assert.equal(shouldRedirectToLogin(e401('/employees'), '/dashboard'), true);
});

test('wrong password on the login call does NOT redirect (the error must stay visible)', () => {
  assert.equal(shouldRedirectToLogin(e401('/auth/login'), '/login'), false);
});

test('already on /login: no redirect loop', () => {
  assert.equal(shouldRedirectToLogin(e401('/employees'), '/login'), false);
});

test('other statuses and network errors never redirect', () => {
  assert.equal(shouldRedirectToLogin({ response: { status: 500 }, config: { url: '/x' } }, '/'), false);
  assert.equal(shouldRedirectToLogin({ config: { url: '/x' } }, '/'), false);
  assert.equal(shouldRedirectToLogin(null, '/'), false);
});
